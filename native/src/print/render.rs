use super::*;
use image::{
    ImageDecoder, ImageReader, Rgba, RgbaImage,
    imageops::{self, FilterType},
};
use std::{
    ffi::c_void,
    io::{BufReader, Cursor},
    process::{Command, Stdio},
    ptr::null_mut,
};
type Ptr = *mut c_void;
const MAX_PIXELS: u64 = 40_000_000;
pub fn dimensions(w: f64, h: f64) -> R<(f64, f64)> {
    if !w.is_finite() || !h.is_finite() || w <= 0. || h <= 0. || w.max(h) > 100000. {
        return Err("页面尺寸无效".into());
    }
    Ok((w, h))
}
fn check(w: u32, h: u32) -> R<()> {
    if w == 0 || h == 0 || w as u64 * h as u64 > MAX_PIXELS {
        return Err("图片尺寸超过 4000 万像素".into());
    }
    Ok(())
}
pub fn png(img: RgbaImage) -> R<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .map_err(err)?;
    Ok(buf.into_inner())
}
fn image_reader(path: &Path) -> R<impl ImageDecoder> {
    let mut r = ImageReader::open(path)
        .map_err(err)?
        .with_guessed_format()
        .map_err(err)?;
    let mut limits = image::Limits::default();
    limits.max_alloc = Some(192 * 1024 * 1024);
    limits.max_image_width = Some(100000);
    limits.max_image_height = Some(100000);
    r.limits(limits);
    let d = r.into_decoder().map_err(err)?;
    let (w, h) = d.dimensions();
    check(w, h)?;
    Ok(d)
}
fn tiff_reader(path: &Path) -> R<tiff::decoder::Decoder<BufReader<File>>> {
    tiff::decoder::Decoder::new(BufReader::new(File::open(path).map_err(err)?)).map_err(err)
}
pub fn inspect(path: &Path, limit: usize) -> R<(Kind, Vec<(f64, f64)>)> {
    let mut head = [0; 5];
    File::open(path)
        .map_err(err)?
        .read_exact(&mut head)
        .map_err(err)?;
    if &head == b"%PDF-" {
        let raw = pdf_call(path, 0, 0)?;
        let dims: Vec<(f64, f64)> = serde_json::from_slice(&raw).map_err(err)?;
        if dims.len() > limit {
            return Err(format!("单个 PDF 最多导入 {limit} 页，请先拆分"));
        }
        return Ok((Kind::Pdf, dims));
    }
    if matches!(&head[..4], b"II*\0" | b"MM\0*") {
        let mut d = tiff_reader(path)?;
        let mut dims = vec![];
        loop {
            let (w, h) = d.dimensions().map_err(err)?;
            check(w, h)?;
            dims.push((w as f64, h as f64));
            if !d.more_images() {
                break;
            }
            if dims.len() >= limit {
                return Err("TIFF 页数超过限制".into());
            }
            d.next_image().map_err(err)?
        }
        return Ok((Kind::Tiff, dims));
    }
    let (w, h) = image_reader(path)?.dimensions();
    Ok((Kind::Image, vec![(w as f64, h as f64)]))
}
fn tiff_frame(path: &Path, index: usize) -> R<RgbaImage> {
    use tiff::decoder::DecodingResult;
    let mut d = tiff_reader(path)?;
    for _ in 0..index {
        d.next_image().map_err(err)?
    }
    let (w, h) = d.dimensions().map_err(err)?;
    check(w, h)?;
    let color = d.colortype().map_err(err)?;
    let bytes = match d.read_image().map_err(err)? {
        DecodingResult::U8(v) => v,
        DecodingResult::U16(v) => v.iter().map(|x| (x >> 8) as u8).collect(),
        _ => return Err("不支持的 TIFF 像素格式".into()),
    };
    let n = bytes.len() / (w as usize * h as usize);
    if !(1..=4).contains(&n) {
        return Err("TIFF 通道数无效".into());
    }
    let mut out = RgbaImage::new(w, h);
    for (p, b) in out.pixels_mut().zip(bytes.chunks_exact(n)) {
        *p = match b {
            [x] => Rgba([*x, *x, *x, 255]),
            [x, a] => Rgba([*x, *x, *x, *a]),
            [r, g, b] => Rgba([*r, *g, *b, 255]),
            [c, m, y, k] if matches!(color, tiff::ColorType::CMYK(_)) => {
                let v = |x: u8| (((255 - x as u16) * (255 - *k as u16)) / 255) as u8;
                Rgba([v(*c), v(*m), v(*y), 255])
            }
            [r, g, b, a] => Rgba([*r, *g, *b, *a]),
            _ => unreachable!(),
        }
    }
    Ok(out)
}
pub fn rotate(img: RgbaImage, angle: u32) -> RgbaImage {
    match angle {
        90 => imageops::rotate90(&img),
        180 => imageops::rotate180(&img),
        270 => imageops::rotate270(&img),
        _ => img,
    }
}
pub fn raster(page: &Page, edge: u32, angle: u32) -> R<RgbaImage> {
    let path = page.src.path.path();
    let img = match page.src.kind {
        Kind::Pdf => {
            let mut bytes = pdf_call(path, page.index + 1, edge)?;
            if bytes.len() < 8 {
                return Err("PDF 渲染结果不完整".into());
            }
            let w = u32::from_le_bytes(bytes[..4].try_into().unwrap());
            let h = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
            check(w, h)?;
            bytes.drain(..8);
            RgbaImage::from_raw(w, h, bytes).ok_or("PDF 像素数据不完整")?
        }
        Kind::Image => image::DynamicImage::from_decoder(image_reader(path)?)
            .map_err(err)?
            .into_rgba8(),
        Kind::Tiff => tiff_frame(path, page.index)?,
    };
    let (w, h) = img.dimensions();
    let img = if w.max(h) > edge {
        let r = edge as f64 / w.max(h) as f64;
        imageops::resize(
            &img,
            (w as f64 * r).round().max(1.) as u32,
            (h as f64 * r).round().max(1.) as u32,
            FilterType::Triangle,
        )
    } else {
        img
    };
    Ok(rotate(img, angle))
}
pub fn gray(img: &mut RgbaImage) {
    for p in img.pixels_mut() {
        let v = ((p[0] as u32 * 299 + p[1] as u32 * 587 + p[2] as u32 * 114 + 500) / 1000) as u8;
        p.0[..3].fill(v)
    }
}
pub fn sheet(plan: &Plan, pages: &[Page], index: usize, preview: bool) -> R<RgbaImage> {
    let scale = if preview {
        (1400. / plan.w.max(plan.h)).min(5.)
    } else {
        plan.pixels as f64 / plan.w.max(plan.h)
    };
    let px = |mm: f64| (mm * scale).round() as i64;
    let mut out = RgbaImage::from_pixel(
        (plan.w * scale).ceil() as u32,
        (plan.h * scale).ceil() as u32,
        Rgba([255; 4]),
    );
    for &[x, y, r, b] in &plan.cuts {
        let (x, y, r, b) = (px(x), px(y), px(r), px(b));
        for k in 0..=(r - x).max(b - y) {
            if k % 8 >= 4 {
                continue;
            }
            let i = x + if r == x { 0 } else { k };
            let j = y + if b == y { 0 } else { k };
            if i >= 0 && j >= 0 && (i as u32) < out.width() && (j as u32) < out.height() {
                out.put_pixel(i as u32, j as u32, Rgba([128, 128, 128, 255]))
            }
        }
    }
    for item in plan.sheets.get(index).ok_or("排版页码超出范围")? {
        let a = item.rect;
        let (w, h) = (px(a.w).max(1) as u32, px(a.h).max(1) as u32);
        let original = raster(&pages[item.index], w.max(h), item.rotation)?;
        let scaled = imageops::resize(&original, w, h, FilterType::Triangle);
        imageops::overlay(&mut out, &scaled, px(a.x), px(a.y));
    }
    if plan.gray {
        gray(&mut out)
    }
    Ok(out)
}

// A separate process owns the PDFium library and document, including on
// timeout or a malformed PDF. Only a managed upload file is passed to it.
fn pdf_call(path: &Path, page: usize, edge: u32) -> R<Vec<u8>> {
    let mut cmd = Command::new(std::env::current_exe().map_err(err)?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut file = tempfile::tempfile().map_err(err)?;
    let mut child = cmd
        .arg("--cc-pdf")
        .arg(page.to_string())
        .arg(edge.to_string())
        .stdin(File::open(path).map_err(err)?)
        .stdout(file.try_clone().map_err(err)?)
        .stderr(Stdio::null())
        .spawn()
        .map_err(err)?;
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(err)? {
            if !status.success() {
                return Err("PDF 解析失败，请确认文件完整、未加密且包含 1 至 1000 页".into());
            }
            break;
        }
        if start.elapsed().as_secs() >= 40 {
            let _ = child.kill();
            let _ = child.wait();
            return Err("PDF 渲染超时".into());
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    file.rewind().map_err(err)?;
    let mut bytes = Vec::new();
    file.take(161_000_000)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    Ok(bytes)
}
#[allow(non_snake_case)]
pub fn pdf_worker() -> R<()> {
    let page = std::env::args()
        .nth(2)
        .and_then(|s| s.parse::<usize>().ok())
        .ok_or("缺少页码")?;
    let edge = std::env::args()
        .nth(3)
        .and_then(|s| s.parse::<u32>().ok())
        .ok_or("缺少尺寸")?;
    let mut bytes = Vec::new();
    std::io::stdin()
        .take(256 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    if bytes.len() > 256 * 1024 * 1024 {
        return Err("文件过大".into());
    }
    let dll = std::env::current_exe()
        .map_err(err)?
        .with_file_name("pdfium.dll");
    let mut out = std::io::stdout().lock();
    // SAFETY: the C ABI signatures match the bundled PDFium public API. All
    // pointers stay in this one-shot worker. Source and BGRA buffers outlive use.
    unsafe {
        let lib = libloading::Library::new(dll).map_err(err)?;
        macro_rules! api {
            ($sym:ident,$ty:ty) => {
                let $sym = lib.get::<$ty>(stringify!($sym).as_bytes()).map_err(err)?;
            };
        }
        api!(FPDF_InitLibrary, unsafe extern "system" fn());
        api!(
            FPDF_LoadMemDocument,
            unsafe extern "system" fn(*const u8, i32, *const u8) -> Ptr
        );
        api!(FPDF_GetPageCount, unsafe extern "system" fn(Ptr) -> i32);
        api!(FPDF_LoadPage, unsafe extern "system" fn(Ptr, i32) -> Ptr);
        api!(FPDF_GetPageWidth, unsafe extern "system" fn(Ptr) -> f64);
        api!(FPDF_GetPageHeight, unsafe extern "system" fn(Ptr) -> f64);
        api!(FPDF_ClosePage, unsafe extern "system" fn(Ptr));
        api!(FPDF_CloseDocument, unsafe extern "system" fn(Ptr));
        api!(FPDF_DestroyLibrary, unsafe extern "system" fn());
        api!(
            FPDFBitmap_CreateEx,
            unsafe extern "system" fn(i32, i32, i32, *mut u8, i32) -> Ptr
        );
        api!(FPDFBitmap_Destroy, unsafe extern "system" fn(Ptr));
        api!(
            FPDF_RenderPageBitmap,
            unsafe extern "system" fn(Ptr, Ptr, i32, i32, i32, i32, i32, i32)
        );
        FPDF_InitLibrary();
        let doc = FPDF_LoadMemDocument(bytes.as_ptr(), bytes.len() as i32, null_mut());
        if doc.is_null() {
            return Err("无效 PDF".into());
        }
        let n = FPDF_GetPageCount(doc);
        if !(1..=1000).contains(&n) || page > n as usize {
            return Err("无效页数".into());
        }
        let mut sizes = vec![];
        for i in 0..n {
            if page != 0 && page != i as usize + 1 {
                continue;
            }
            let handle = FPDF_LoadPage(doc, i);
            if handle.is_null() {
                return Err("无法打开页面".into());
            }
            let (w, h) = dimensions(FPDF_GetPageWidth(handle), FPDF_GetPageHeight(handle))?;
            sizes.push((w, h));
            if page != 0 {
                let scale = edge.clamp(1, 8192) as f64 / w.max(h);
                let (w, h) = (
                    (w * scale).round().max(1.) as u32,
                    (h * scale).round().max(1.) as u32,
                );
                check(w, h)?;
                let mut pixels = vec![255u8; w as usize * h as usize * 4];
                let bitmap =
                    FPDFBitmap_CreateEx(w as i32, h as i32, 4, pixels.as_mut_ptr(), (w * 4) as i32);
                if bitmap.is_null() {
                    return Err("无法创建位图".into());
                }
                FPDF_RenderPageBitmap(bitmap, handle, 0, 0, w as i32, h as i32, 0, 1);
                FPDFBitmap_Destroy(bitmap);
                for b in pixels.chunks_exact_mut(4) {
                    b.swap(0, 2)
                }
                out.write_all(&w.to_le_bytes()).map_err(err)?;
                out.write_all(&h.to_le_bytes()).map_err(err)?;
                out.write_all(&pixels).map_err(err)?;
            }
            FPDF_ClosePage(handle);
        }
        if page == 0 {
            serde_json::to_writer(&mut out, &sizes).map_err(err)?
        }
        FPDF_CloseDocument(doc);
        FPDF_DestroyLibrary();
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multipage_tiff_has_distinct_frames() {
        let mut f = NamedTempFile::new().unwrap();
        {
            let mut enc = tiff::encoder::TiffEncoder::new(f.as_file_mut()).unwrap();
            enc.write_image::<tiff::encoder::colortype::RGB8>(2, 1, &[255, 0, 0, 0, 255, 0])
                .unwrap();
            enc.write_image::<tiff::encoder::colortype::Gray8>(1, 2, &[64, 128])
                .unwrap();
        }
        let (kind, dims) = inspect(f.path(), 1000).unwrap();
        assert_eq!(dims, vec![(2., 1.), (1., 2.)]);
        let src = Arc::new(Source {
            path: f,
            kind,
            dims,
        });
        let a = raster(
            &Page {
                src: src.clone(),
                index: 0,
            },
            100,
            90,
        )
        .unwrap();
        let b = raster(&Page { src, index: 1 }, 100, 0).unwrap();
        assert_eq!(a.dimensions(), (1, 2));
        assert_eq!(a.get_pixel(0, 0).0, [255, 0, 0, 255]);
        assert_eq!(b.get_pixel(0, 1).0, [128, 128, 128, 255]);
    }
    #[test]
    fn rotate_and_grayscale_keep_alpha() {
        let image = RgbaImage::from_fn(6, 4, |x, y| Rgba([x as u8, 55, y as u8, 67]));
        let mut restored = rotate(rotate(image.clone(), 270), 90);
        assert_eq!(restored, image);
        gray(&mut restored);
        assert!(
            restored
                .pixels()
                .all(|p| p[0] == p[1] && p[1] == p[2] && p[3] == 67)
        )
    }
}
