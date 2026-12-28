mod jobs;
mod layout;
mod pdf;
mod render;
mod warp;
use base64::{Engine, engine::general_purpose::STANDARD};
use layout::Plan;
pub use render::pdf_worker;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use tempfile::NamedTempFile;

type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn field<'a>(p: &'a Value, k: &str) -> R<&'a str> {
    p[k].as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("缺少参数 {k}"))
}
fn num(p: &Value, k: &str) -> R<usize> {
    p[k].as_u64()
        .and_then(|n| usize::try_from(n).ok())
        .ok_or_else(|| format!("{k} 必须为非负整数"))
}
static NEXT: AtomicU64 = AtomicU64::new(1);
fn id() -> String {
    format!(
        "cc-{}-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    )
}
const CHUNK: usize = 384 * 1024;
const MIB: usize = 1024 * 1024;
pub const METHODS: &[&str] = &[
    "version",
    "printers",
    "workspace/open",
    "workspace/close",
    "files/open",
    "files/write",
    "files/finish",
    "files/remove",
    "file/preview",
    "preview",
    "print",
    "job/status",
    "job/cancel",
    "layout",
    "export",
    "output/read",
    "output/close",
    "raster",
    "warp",
];
enum Kind {
    Image,
    Pdf,
    Tiff,
}
struct Source {
    path: NamedTempFile,
    kind: Kind,
    dims: Vec<(f64, f64)>,
}
#[derive(Clone)]
struct Page {
    src: Arc<Source>,
    index: usize,
}
struct Upload {
    len: usize,
    received: usize,
    temp: Option<NamedTempFile>,
    source: Option<Arc<Source>>,
}
struct Batch {
    ticket: bool,
    last: Instant,
    files: HashMap<String, Upload>,
    output: Option<(String, File)>,
}
impl Batch {
    fn limits(&self) -> (usize, usize, usize) {
        if self.ticket {
            (256 * MIB, 512 * MIB, 1001)
        } else {
            (32 * MIB, 128 * MIB, 100)
        }
    }
    fn get(&self, p: &Value) -> R<Arc<Source>> {
        self.files
            .get(field(p, "fileId")?)
            .and_then(|u| u.source.clone())
            .ok_or("文件已移除或尚未导入".into())
    }
    fn add(&mut self, p: &Value) -> R<Value> {
        let len = num(p, "length")?;
        let (single, total, count) = self.limits();
        if len == 0 || len > single {
            return Err(format!("文件不能为空且上限为 {} MiB", single / MIB));
        }
        if self.files.len() >= count
            || self.files.values().map(|v| v.len).sum::<usize>() + len > total
        {
            return Err(format!(
                "工作区最多 {count} 个文件，合计 {} MiB",
                total / MIB
            ));
        }
        let key = id();
        self.files.insert(
            key.clone(),
            Upload {
                len,
                received: 0,
                temp: Some(NamedTempFile::new().map_err(err)?),
                source: None,
            },
        );
        Ok(json!({"id":key}))
    }
    fn write(&mut self, p: &Value) -> R<Value> {
        let u = self
            .files
            .get_mut(field(p, "fileId")?)
            .ok_or("文件已移除")?;
        let data = field(p, "data")?;
        if data.len() > 4 * CHUNK / 3 || num(p, "offset")? != u.received {
            return Err("文件分块大小或偏移不正确".into());
        }
        let buf = STANDARD.decode(data).map_err(|_| "文件分块编码无效")?;
        if u.received + buf.len() > u.len {
            return Err("文件分块超出范围".into());
        }
        let f = u.temp.as_mut().ok_or("已完成导入")?;
        f.seek(SeekFrom::Start(u.received as u64)).map_err(err)?;
        f.write_all(&buf).map_err(err)?;
        u.received += buf.len();
        Ok(json!({"written":buf.len()}))
    }
    fn finish(&mut self, p: &Value) -> R<Value> {
        let key = field(p, "fileId")?;
        let u = self.files.get(key).ok_or("文件已移除")?;
        if u.len != u.received {
            return Err("文件尚未传输完整".into());
        }
        if let Some(temp) = &u.temp {
            if !self.ticket {
                for other in self.files.values().filter(|o| o.len == u.len) {
                    if let Some(existing) = &other.source {
                        let mut a = temp.reopen().map_err(err)?;
                        let mut b = existing.path.reopen().map_err(err)?;
                        let mut same = true;
                        let mut x = [0; 32768];
                        let mut y = [0; 32768];
                        loop {
                            let n = a.read(&mut x).map_err(err)?;
                            if n == 0 {
                                break;
                            }
                            b.read_exact(&mut y[..n]).map_err(err)?;
                            if x[..n] != y[..n] {
                                same = false;
                                break;
                            }
                        }
                        if same {
                            self.files.remove(key);
                            return Ok(json!({"duplicate":true,"pages":0}));
                        }
                    }
                }
            }
            let (kind, dims) = render::inspect(temp.path(), if self.ticket { 120 } else { 1000 })?;
            let u = self.files.get_mut(key).unwrap();
            u.source = Some(Arc::new(Source {
                path: u.temp.take().unwrap(),
                kind,
                dims,
            }));
        }
        let src = self.get(p)?;
        Ok(
            json!({"duplicate":false,"pages":src.dims.len(),"sizes":src.dims,"pdf":matches!(src.kind,Kind::Pdf)}),
        )
    }
    fn select(&self, p: &Value) -> R<(Plan, Vec<Page>, Option<Page>)> {
        let mut pages = vec![];
        let mut dims = vec![];
        for f in p[if self.ticket { "items" } else { "files" }]
            .as_array()
            .ok_or("缺少原稿")?
        {
            let src = self.get(f)?;
            let (first, last) = if self.ticket {
                (1, 1)
            } else {
                (num(f, "first")?, num(f, "last")?)
            };
            if first < 1 || last < first || last > src.dims.len() {
                return Err("打印页码超出文件范围".into());
            }
            let rotation = layout::rotation(f)?;
            for index in first - 1..last {
                if pages.len() >= 1000 {
                    return Err("最多处理 1000 张原稿".into());
                }
                pages.push(Page {
                    src: src.clone(),
                    index,
                });
                let (w, h) = src.dims[index];
                dims.push((w, h, rotation))
            }
        }
        if pages.is_empty() {
            return Err("请至少选择一个文件".into());
        }
        let plan = if self.ticket {
            layout::tickets(p)?
        } else {
            layout::invoice(&p["settings"], &dims)?
        };
        let mark = if self.ticket && !p["watermark"].is_null() {
            Some(Page {
                src: self.get(&p["watermark"])?,
                index: 0,
            })
        } else {
            None
        };
        Ok((plan, pages, mark))
    }
    fn store(&mut self, file: File) -> R<Value> {
        let key = id();
        let size = file.metadata().map_err(err)?.len();
        if size > 512 * 1024 * 1024 {
            return Err("输出文件超过 512 MiB".into());
        }
        self.output = Some((key.clone(), file));
        Ok(json!({"outputId":key,"size":size}))
    }
    fn image(&mut self, img: image::RgbaImage, p: &Value) -> R<Value> {
        let (width, height) = img.dimensions();
        let data = render::png(img)?;
        if p["chunked"] == true && data.len() > MIB {
            let mut f = tempfile::tempfile().map_err(err)?;
            f.write_all(&data).map_err(err)?;
            let mut result = self.store(f)?;
            result["width"] = json!(width);
            result["height"] = json!(height);
            return Ok(result);
        }
        if data.len() > 5 * MIB {
            return Err("请使用分块预览".into());
        }
        Ok(json!({"png":STANDARD.encode(data),"width":width,"height":height}))
    }
    fn call(&mut self, m: &str, p: &Value, queue: &jobs::Queue) -> R<Value> {
        self.last = Instant::now();
        match m {
            "files/open" => self.add(p),
            "files/write" => self.write(p),
            "files/finish" => self.finish(p),
            "files/remove" => {
                Ok(json!({"removed":self.files.remove(field(p,"fileId")?).is_some()}))
            }
            "output/close" => {
                if self.output.as_ref().is_some_and(|x| x.0 == p["outputId"]) {
                    self.output = None
                }
                Ok(json!(true))
            }
            "output/read" => {
                let f = &mut self
                    .output
                    .as_mut()
                    .filter(|x| x.0 == p["outputId"])
                    .ok_or("输出已过期")?
                    .1;
                let at = num(p, "offset")?;
                f.seek(SeekFrom::Start(at as u64)).map_err(err)?;
                let mut bytes = vec![];
                f.take(65536).read_to_end(&mut bytes).map_err(err)?;
                Ok(json!(STANDARD.encode(bytes)))
            }
            "file/preview" | "raster" | "warp" => {
                let src = self.get(p)?;
                let index = num(p, "page")?
                    .checked_sub(1)
                    .filter(|i| *i < src.dims.len())
                    .ok_or("原稿页码超出范围")?;
                let edge = if m == "file/preview" {
                    1100
                } else {
                    num(p, "edge")?.clamp(1, 8192) as u32
                };
                let mut img = render::raster(&Page { src, index }, edge, layout::rotation(p)?)?;
                if m == "warp" {
                    img = warp::apply(&img, p)?
                }
                self.image(img, p)
            }
            "preview" => {
                let (plan, pages, _) = self.select(p)?;
                let sheet = num(p, "sheet")?;
                let img =
                    render::sheet(&plan, &pages, sheet.checked_sub(1).ok_or("页码无效")?, true)?;
                let mut result = self.image(img, p)?;
                result["sheet"] = json!(sheet);
                result["sheets"] = json!(plan.sheets.len());
                result["widthMm"] = json!(plan.w);
                result["heightMm"] = json!(plan.h);
                Ok(result)
            }
            "export" => {
                let (plan, pages, wm) = self.select(p)?;
                let file = pdf::create(&plan, &pages, wm.as_ref())?;
                let mut result = self.store(file)?;
                result["pages"] = json!(plan.count());
                Ok(result)
            }
            "print" if !self.ticket => {
                let (plan, pages, _) = self.select(p)?;
                queue.start(p, plan, pages)
            }
            _ => Err("未知排版操作".into()),
        }
    }
}
#[derive(Default)]
pub struct Printing {
    batches: Mutex<HashMap<String, Arc<Mutex<Batch>>>>,
    queue: jobs::Queue,
}
impl Printing {
    pub fn request(&self, m: &str, p: &Value) -> R<Value> {
        match m {
            "layout" => return Ok(layout::tickets(p)?.describe()),
            "version" => {
                return Ok(
                    json!({"version":env!("CARGO_PKG_VERSION"),"workspaces":true,"nativeLayout":true}),
                );
            }
            "printers" => return jobs::printers(),
            "job/status" | "job/cancel" => {
                return self.queue.status(field(p, "jobId")?, m == "job/cancel");
            }
            _ => {}
        }
        let mut map = self.batches.lock().map_err(|_| "工作区异常")?;
        if m == "workspace/open" {
            map.retain(|_, b| {
                b.try_lock()
                    .map(|s| s.last.elapsed().as_secs() < 7200)
                    .unwrap_or(true)
            });
            if map.len() >= 8 {
                return Err("工作区过多，请关闭未使用的窗口".into());
            }
            let batch = Batch {
                files: HashMap::new(),
                ticket: p["kind"] == "ticket",
                last: Instant::now(),
                output: None,
            };
            let (single, total, count) = batch.limits();
            let key = id();
            map.insert(key.clone(), Arc::new(Mutex::new(batch)));
            return Ok(
                json!({"id":key,"fileBytes":single,"totalBytes":total,"chunkBytes":CHUNK,"maxFiles":count}),
            );
        }
        let key = field(p, "workspaceId")?;
        if m == "workspace/close" {
            return Ok(json!({"closed":map.remove(key).is_some()}));
        }
        let b = map
            .get(key)
            .ok_or("发票工作区已失效，请重新导入文件")?
            .clone();
        drop(map);
        b.lock().map_err(|_| "工作区异常")?.call(m, p, &self.queue)
    }
}
