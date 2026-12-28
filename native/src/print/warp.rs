use super::*;
use image::{Rgba, RgbaImage};
// Unit square -> source quadrilateral, then inverse sampling at pixel centres.
pub fn apply(img: &RgbaImage, p: &Value) -> R<RgbaImage> {
    let corners = p["corners"]
        .as_array()
        .filter(|v| v.len() == 4)
        .ok_or("请选择四个角点")?;
    let mut pts = [[0.; 2]; 4];
    for (i, c) in corners.iter().enumerate() {
        pts[i] = [
            c["x"].as_f64().ok_or("角点无效")?,
            c["y"].as_f64().ok_or("角点无效")?,
        ];
        if pts[i][0] < 0.
            || pts[i][1] < 0.
            || pts[i][0] > img.width() as f64
            || pts[i][1] > img.height() as f64
        {
            return Err("角点越界".into());
        }
    }
    let mut rows = [[0.; 9]; 8];
    for i in 0..4 {
        let [x, y] = pts[i];
        let [x1, y1] = pts[(i + 1) % 4];
        let [x2, y2] = pts[(i + 2) % 4];
        if (x1 - x) * (y2 - y1) - (y1 - y) * (x2 - x1) <= 0.001 {
            return Err("请按左上、右上、右下、左下调整角点".into());
        }
        let (u, v) = [(0., 0.), (1., 0.), (1., 1.), (0., 1.)][i];
        rows[i * 2] = [u, v, 1., 0., 0., 0., -x * u, -x * v, x];
        rows[i * 2 + 1] = [0., 0., 0., u, v, 1., -y * u, -y * v, y];
    }
    for col in 0..8 {
        let pivot = (col..8)
            .max_by(|&a, &b| rows[a][col].abs().total_cmp(&rows[b][col].abs()))
            .unwrap();
        rows.swap(col, pivot);
        let d = rows[col][col];
        if d.abs() < 1e-10 {
            return Err("角点过近".into());
        }
        for x in &mut rows[col] {
            *x /= d
        }
        let pivot_row = rows[col];
        for (i, row) in rows.iter_mut().enumerate() {
            if i != col {
                let factor = row[col];
                for (x, k) in row.iter_mut().zip(pivot_row) {
                    *x -= factor * k
                }
            }
        }
    }
    let [a, b, c, d, e, f, g, h] = rows.map(|v| v[8]);
    let len = |i: usize, j: usize| (pts[i][0] - pts[j][0]).hypot(pts[i][1] - pts[j][1]);
    let (w, hgt) = (len(0, 1).max(len(3, 2)), len(0, 3).max(len(1, 2)));
    if w < 2. || hgt < 2. {
        return Err("校正区域过小".into());
    }
    let r = (8_000_000. / (w * hgt)).sqrt().min(1.);
    let (w, height) = (
        (w * r).round().max(2.) as u32,
        (hgt * r).round().max(2.) as u32,
    );
    Ok(RgbaImage::from_fn(w, height, |x, y| {
        let (u, v) = (
            (x as f64 + 0.5) / w as f64,
            (y as f64 + 0.5) / height as f64,
        );
        let depth = g * u + h * v + 1.;
        let sx = ((a * u + b * v + c) / depth - 0.5).clamp(0., (img.width() - 1) as f64);
        let sy = ((d * u + e * v + f) / depth - 0.5).clamp(0., (img.height() - 1) as f64);
        let (l, t) = (sx as u32, sy as u32);
        let (r, bottom) = ((l + 1).min(img.width() - 1), (t + 1).min(img.height() - 1));
        let (dx, dy) = (sx.fract(), sy.fract());
        Rgba(std::array::from_fn(|i| {
            let sample = |yy| {
                img.get_pixel(l, yy)[i] as f64 * (1. - dx) + img.get_pixel(r, yy)[i] as f64 * dx
            };
            (sample(t) * (1. - dy) + sample(bottom) * dy).round() as u8
        }))
    }))
}
