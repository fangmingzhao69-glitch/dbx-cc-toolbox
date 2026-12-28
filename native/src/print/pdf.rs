//! Raster images are embedded once. Page content streams and image objects
//! are shared across collated copies. Every MediaBox is expressed in points.
use super::*;
use flate2::{Compression, write::ZlibEncoder};
use std::collections::BTreeMap;
struct Writer {
    out: File,
    positions: Vec<u64>,
}
impl Writer {
    fn object(&mut self, n: usize, body: &str, stream: Option<&[u8]>) -> R<()> {
        let pos = self.out.stream_position().map_err(err)?;
        if pos > 512 * 1024 * 1024 {
            return Err("输出 PDF 超过 512 MiB，请分批导出".into());
        }
        self.positions[n] = pos;
        writeln!(self.out, "{n} 0 obj\n<< {body}").map_err(err)?;
        if let Some(bytes) = stream {
            writeln!(self.out, "/Length {} >>\nstream", bytes.len()).map_err(err)?;
            self.out.write_all(bytes).map_err(err)?;
            writeln!(self.out, "\nendstream\nendobj").map_err(err)?
        } else {
            writeln!(self.out, ">>\nendobj").map_err(err)?
        }
        Ok(())
    }
    fn image(&mut self, img: image::RgbaImage, gray: bool) -> R<usize> {
        let (w, h) = img.dimensions();
        let mut data = ZlibEncoder::new(Vec::new(), Compression::fast());
        let mut alpha = ZlibEncoder::new(Vec::new(), Compression::fast());
        let mut transparent = false;
        let mut row = Vec::with_capacity(3 * w as usize);
        let mut mask = Vec::with_capacity(w as usize);
        for line in img.rows() {
            row.clear();
            mask.clear();
            for p in line {
                if gray {
                    row.push(
                        ((p[0] as u32 * 299 + p[1] as u32 * 587 + p[2] as u32 * 114 + 500) / 1000)
                            as u8,
                    )
                } else {
                    row.extend_from_slice(&p.0[..3])
                }
                mask.push(p[3]);
                transparent |= p[3] != 255;
            }
            data.write_all(&row).map_err(err)?;
            alpha.write_all(&mask).map_err(err)?;
        }
        let info = format!(
            "/Type /XObject /Subtype /Image /Width {w} /Height {h} /BitsPerComponent 8 /Filter /FlateDecode"
        );
        let mut extra = String::new();
        if transparent {
            let a = self.positions.len();
            self.positions.push(0);
            self.object(
                a,
                &format!("{info} /ColorSpace /DeviceGray"),
                Some(&alpha.finish().map_err(err)?),
            )?;
            extra = format!("/SMask {a} 0 R");
        }
        let n = self.positions.len();
        self.positions.push(0);
        let color = if gray { "DeviceGray" } else { "DeviceRGB" };
        self.object(
            n,
            &format!("{info} /ColorSpace /{color} {extra}"),
            Some(&data.finish().map_err(err)?),
        )?;
        Ok(n)
    }
}
pub fn create(plan: &Plan, pages: &[Page], mark: Option<&Page>) -> R<File> {
    let count = plan.count();
    if count == 0 || count > 10000 {
        return Err("导出范围必须为 1 至 10000 页".into());
    }
    let mut writer = Writer {
        out: tempfile::tempfile().map_err(err)?,
        positions: vec![0; 3 + count + plan.sheets.len()],
    };
    writer
        .out
        .write_all(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        .map_err(err)?;
    writer.object(1, "/Type /Catalog /Pages 2 0 R", None)?;
    let kids = (3..3 + count)
        .map(|n| format!("{n} 0 R "))
        .collect::<String>();
    writer.object(
        2,
        &format!("/Type /Pages /Count {count} /Kids [{kids}]"),
        None,
    )?;
    let pt = |v: f64| v * 72. / 25.4;
    let (w, h) = (pt(plan.w), pt(plan.h));
    let wm = mark
        .map(|page| render::raster(page, 3508, 0).and_then(|img| writer.image(img, plan.gray)))
        .transpose()?;
    let mut cache = BTreeMap::new();
    for (sheet, items) in plan.sheets.iter().enumerate() {
        let mut resources = String::new();
        let mut ops = String::new();
        for [x, y, r, b] in &plan.cuts {
            ops += &format!(
                "q 0.5 G 0.57 w [2 2] 0 d {:.4} {:.4} m {:.4} {:.4} l S Q\n",
                pt(*x),
                h - pt(*y),
                pt(*r),
                h - pt(*b)
            );
        }
        for (slot, item) in items.iter().enumerate() {
            let key = (item.index, item.rotation);
            let id = if let Some(id) = cache.get(&key) {
                *id
            } else {
                let img = render::raster(&pages[item.index], plan.pixels, item.rotation)?;
                let id = writer.image(img, plan.gray)?;
                cache.insert(key, id);
                id
            };
            let a = item.rect;
            resources += &format!("/I{slot} {id} 0 R ");
            ops += &format!(
                "q {:.5} 0 0 {:.5} {:.5} {:.5} cm /I{slot} Do Q\n",
                pt(a.w),
                pt(a.h),
                pt(a.x),
                h - pt(a.y + a.h)
            );
        }
        if let Some(id) = wm {
            resources += &format!("/W {id} 0 R ");
            ops += &format!("q {w:.5} 0 0 {h:.5} 0 0 cm /W Do Q\n")
        }
        let stream = 3 + count + sheet;
        writer.object(stream, "", Some(ops.as_bytes()))?;
        let body = format!(
            "/Type /Page /Parent 2 0 R /MediaBox [0 0 {w:.5} {h:.5}] /Resources << /XObject << {resources} >> >> /Contents {stream} 0 R"
        );
        for copy in 0..plan.copies {
            writer.object(3 + sheet + copy * plan.sheets.len(), &body, None)?
        }
    }
    let at = writer.out.stream_position().map_err(err)?;
    let size = writer.positions.len();
    writeln!(writer.out, "xref\n0 {size}\n0000000000 65535 f ").map_err(err)?;
    for offset in &writer.positions[1..] {
        writeln!(writer.out, "{offset:010} 00000 n ").map_err(err)?
    }
    writeln!(
        writer.out,
        "trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{at}\n%%EOF"
    )
    .map_err(err)?;
    writer.out.rewind().map_err(err)?;
    Ok(writer.out)
}
