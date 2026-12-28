use super::*;

#[derive(Clone, Copy, Debug)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}
impl Rect {
    pub fn fit(self, w: f64, h: f64, clamp: bool) -> Self {
        let r = (self.w / w)
            .min(self.h / h)
            .min(if clamp { 1. } else { f64::INFINITY });
        Self {
            x: self.x + (self.w - w * r) / 2.,
            y: self.y + (self.h - h * r) / 2.,
            w: w * r,
            h: h * r,
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Placement {
    pub rect: Rect,
    pub index: usize,
    pub rotation: u32,
}
#[derive(Clone)]
pub struct Plan {
    pub w: f64,
    pub h: f64,
    pub sheets: Vec<Vec<Placement>>,
    pub copies: usize,
    pub pixels: u32,
    pub cuts: Vec<[f64; 4]>,
    pub gray: bool,
}
impl Plan {
    pub fn count(&self) -> usize {
        self.sheets.len() * self.copies
    }
    pub fn describe(&self) -> Value {
        let pages=self.sheets.iter().enumerate().map(|(i,items)|json!({"index":i,"items":items.iter().map(|p|json!({"pageIndex":p.index,"xMM":p.rect.x,"yMM":p.rect.y,"renderWMM":p.rect.w,"renderHMM":p.rect.h,"rotation":p.rotation})).collect::<Vec<_>>()})).collect::<Vec<_>>();
        json!({"widthMm":self.w,"heightMm":self.h,"pages":pages,"total":self.count()})
    }
}
pub fn number(p: &Value, key: &str, default: f64, min: f64, max: f64) -> R<f64> {
    if p.get(key).is_none() {
        return Ok(default);
    }
    p[key]
        .as_f64()
        .filter(|v| v.is_finite() && *v >= min && *v <= max)
        .ok_or_else(|| format!("{key} 应在 {min} 至 {max} 之间"))
}
fn copies(s: &Value) -> R<usize> {
    let n = number(s, "copies", 1., 1., 99.)?;
    if n.fract() != 0. {
        return Err("打印份数必须为整数".into());
    }
    Ok(n as usize)
}
pub fn rotation(p: &Value) -> R<u32> {
    let n = number(p, "rotation", 0., 0., 270.)?;
    if n % 90. != 0. {
        return Err("旋转必须为 0、90、180 或 270 度".into());
    }
    Ok(n as u32)
}
pub fn invoice(s: &Value, dims: &[(f64, f64, u32)]) -> R<Plan> {
    let mut w = number(s, "paperWidthMm", 210., 25., 1000.)?;
    let mut h = number(s, "paperHeightMm", 297., 25., 1000.)?;
    let landscape = match s["orientation"].as_str() {
        Some("landscape") => true,
        Some("portrait") => false,
        None => w > h,
        _ => return Err("方向无效".into()),
    };
    if landscape != (w > h) {
        std::mem::swap(&mut w, &mut h)
    }
    let mode = number(s, "layout", 2., 1., 4.)?;
    let (cols, rows) = if mode == 4. {
        (2, 2)
    } else if mode == 2. {
        (1, 2)
    } else if mode == 1. {
        (1, 1)
    } else {
        return Err("每页只能排版 1、2 或 4 张".into());
    };
    let margin = |k| number(s, k, 0., 0., 500.);
    let l = margin("marginLeftMm")?;
    let t = margin("marginTopMm")?;
    let norm_w = w - l - margin("marginRightMm")?;
    let norm_h = h - t - margin("marginBottomMm")?;
    let x = l + number(s, "offsetXmm", 0., -100., 100.)?;
    let y = t + number(s, "offsetYmm", 0., -100., 100.)?;
    let gap = number(s, "gapMm", 4., 0., 100.)?;
    let width = norm_w - (cols - 1) as f64 * gap;
    let height = norm_h - (rows - 1) as f64 * gap;
    if width <= 1. || height <= 1. {
        return Err("纸张扣除边距与间距后没有足够的排版空间".into());
    }
    let cw = width / cols as f64;
    let ch = height / rows as f64;
    let mut cuts = vec![];
    if s["cutLines"] == true {
        if cols == 2 {
            cuts.push([x + norm_w / 2., y, x + norm_w / 2., y + norm_h])
        }
        if rows == 2 {
            cuts.push([x, y + norm_h / 2., x + norm_w, y + norm_h / 2.])
        }
    }
    let mut sheets = Vec::new();
    for (index, &(a, b, r)) in dims.iter().enumerate() {
        let slot = index % (cols * rows);
        if slot == 0 {
            sheets.push(Vec::new())
        }
        let (a, b) = if r % 180 == 90 { (b, a) } else { (a, b) };
        let rect = Rect {
            x: x + (slot % cols) as f64 * (cw + gap),
            y: y + (slot / cols) as f64 * (ch + gap),
            w: cw,
            h: ch,
        }
        .fit(a, b, false);
        sheets.last_mut().unwrap().push(Placement {
            rect,
            index,
            rotation: r,
        })
    }
    let pixels = match s["quality"].as_str() {
        Some("draft") => 1100,
        Some("high") => 2600,
        _ => 1754,
    };
    Ok(Plan {
        w,
        h,
        sheets,
        copies: copies(s)?,
        pixels,
        cuts,
        gray: s["colorMode"] == "bw",
    })
}
pub fn tickets(p: &Value) -> R<Plan> {
    let (w, h) = if p["orientation"] == "landscape" {
        (297., 210.)
    } else {
        (210., 297.)
    };
    let (uw, uh) = (w - 20., h - 20.);
    let (half_w, half_h) = ((uw - 8.) / 2., (uh - 8.) / 2.);
    let items = p["items"].as_array().ok_or("缺少素材")?;
    let tab = field(p, "tab")?;
    let mode = field(p, "mode")?;
    if items.len() > 1000 || (tab == "id" && items.len() > 4) {
        return Err("素材数量超过限制".into());
    }
    let id = tab == "id";
    let mut sizes = vec![];
    for v in items {
        let width = number(v, "width", 0., 0.001, 100000.)?;
        let height = number(v, "height", 0., 0.001, 100000.)?;
        if width * height <= 0. {
            return Err("素材尺寸无效".into());
        }
        let r = rotation(v)?;
        sizes.push(if r % 180 == 90 && !id {
            (height, width, r)
        } else {
            (width, height, r)
        })
    }
    let mut sheets: Vec<Vec<Placement>> = vec![];
    let mut y = 10.;
    let cell = |x, y, w, h| Rect { x, y, w, h };
    match (tab, mode) {
        ("invoice", "auto") | ("id", "center") | ("id", "double-col") => {
            let cols = if mode == "double-col" { 2 } else { 1 };
            for (i, row) in sizes.chunks(cols).enumerate() {
                let mut group = vec![];
                let mut row_h: f64 = 0.;
                for (k, &(a, b, r)) in row.iter().enumerate() {
                    let mut rect =
                        cell(10., 0., if cols == 2 { half_w } else { uw }, uh).fit(a, b, id);
                    if cols == 2 {
                        rect.x = 10. + k as f64 * (half_w + 8.)
                    }
                    row_h = row_h.max(rect.h);
                    group.push(Placement {
                        rect,
                        index: i * cols + k,
                        rotation: r,
                    });
                }
                if sheets.is_empty() || y + row_h > h - 10. {
                    sheets.push(vec![]);
                    y = 10.
                }
                for item in &mut group {
                    item.rect.y = y
                }
                sheets.last_mut().unwrap().extend(group);
                y += row_h + 8.;
            }
            if mode == "center" {
                for sheet in &mut sheets {
                    let last = sheet.last().unwrap().rect;
                    let dy = (h - 10. - last.y - last.h).max(0.) / 2.;
                    for item in sheet {
                        item.rect.y += dy
                    }
                }
            }
        }
        _ => {
            let (cols, capacity, repeat, bw, bh) = match (tab, mode) {
                ("invoice" | "ticket", "single") => (1, 1, 1, uw, half_h),
                ("invoice", "double") => (1, 1, 2, uw, half_h),
                ("invoice", "merge2")
                | ("ticket", "top-bottom")
                | ("id", "double-row" | "auto") => (1, 2, 1, uw, half_h),
                ("ticket", "left-right") => (2, 2, 1, half_w, uh),
                ("ticket", "grid2x2") => (2, 4, 1, half_w, half_h),
                _ => return Err("不支持的排版方式".into()),
            };
            for (index, &(a, b, r)) in sizes.iter().enumerate() {
                if index % capacity == 0 {
                    sheets.push(vec![])
                }
                for k in 0..repeat {
                    let pos = index % capacity + k;
                    let rect = cell(
                        10. + (pos % cols) as f64 * (bw + 8.),
                        10. + (pos / cols) as f64 * (bh + 8.),
                        bw,
                        bh,
                    )
                    .fit(a, b, id);
                    sheets.last_mut().unwrap().push(Placement {
                        rect,
                        index,
                        rotation: r,
                    });
                }
            }
        }
    }
    let plan = Plan {
        w,
        h,
        sheets,
        copies: copies(p)?,
        pixels: 3508,
        cuts: vec![],
        gray: p["colorMode"] == "bw",
    };
    if plan.count() > 10000 {
        return Err("打印用 PDF 最多 10000 页".into());
    }
    Ok(plan)
}
