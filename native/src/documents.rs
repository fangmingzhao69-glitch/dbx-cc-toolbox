use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
type R<T> = Result<T, String>;
const CHUNK: usize = 65536;
struct Upload {
    rev: u64,
    committing: bool,
    id: u64,
    len: usize,
    file: Option<tempfile::NamedTempFile>,
    received: usize,
    cancel: Arc<AtomicBool>,
}
enum Data {
    Json(index::Tree),
    Csv(index::Table),
    Text,
}
struct Doc {
    rev: u64,
    text: String,
    index: Data,
}
#[derive(Default)]
struct Slot {
    pending: Option<Upload>,
    doc: Option<Arc<Doc>>,
}
pub struct Store {
    dir: PathBuf,
    slots: Mutex<HashMap<String, Slot>>,
}
fn num(p: &Value, k: &str) -> R<u64> {
    p[k].as_u64().ok_or_else(|| format!("缺少参数 {k}"))
}
fn io(e: std::io::Error) -> String {
    e.to_string()
}
impl Store {
    pub fn new(dir: PathBuf) -> std::io::Result<Self> {
        fs::create_dir_all(&dir)?;
        Ok(Self {
            dir,
            slots: Mutex::default(),
        })
    }
    fn path(&self, name: &str, rev: u64) -> PathBuf {
        self.dir.join(format!("{name}-{rev}.txt"))
    }
    fn latest(&self, name: &str) -> R<u64> {
        let mut last = 0;
        for e in fs::read_dir(&self.dir).map_err(io)? {
            let f = e.map_err(io)?.file_name();
            if let Some(n) = f
                .to_str()
                .and_then(|s| s.strip_prefix(&format!("{name}-")))
                .and_then(|s| s.strip_suffix(".txt"))
                .and_then(|s| s.parse::<u64>().ok())
            {
                last = last.max(n)
            }
        }
        Ok(last)
    }
    pub fn request(&self, m: &str, p: &Value) -> R<Value> {
        let name = p["name"].as_str().ok_or("未指定文档")?;
        let limit = match name {
            "json" | "left" | "right" => 64,
            "csv" => 256,
            _ => return Err("未知文档".into()),
        } * 1024
            * 1024;
        let mut slots = self.slots.lock().map_err(|_| "服务异常")?;
        let slot = slots.entry(name.into()).or_default();
        if m == "cr/info" {
            let rev = self.latest(name)?;
            return Ok(
                json!({"rev":rev,"size":if rev==0{0}else{fs::metadata(self.path(name,rev)).map_err(io)?.len()}}),
            );
        }
        if m == "cr/read" {
            let rev = num(p, "rev")?;
            let offset = num(p, "offset")?;
            drop(slots);
            use std::io::{Read, Seek, SeekFrom};
            let mut file = fs::File::open(self.path(name, rev)).map_err(io)?;
            file.seek(SeekFrom::Start(offset)).map_err(io)?;
            let mut bytes = vec![];
            file.take(CHUNK as u64)
                .read_to_end(&mut bytes)
                .map_err(io)?;
            return Ok(json!(STANDARD.encode(bytes)));
        }
        if m == "cr/page" {
            let doc = slot.doc.clone().ok_or("请先解析")?;
            drop(slots);
            if doc.rev != num(p, "rev")? {
                return Err("文档版本已变化".into());
            }
            let offset = num(p, "offset")? as usize;
            return match &doc.index {
                Data::Json(t) => t.page(&doc.text, num(p, "node")? as usize, offset),
                Data::Csv(t) if p["query"].is_string() => t.search(
                    fs::File::open(self.path(name, doc.rev)).map_err(io)?,
                    offset,
                    p["query"].as_str().unwrap(),
                ),
                Data::Csv(t) if p["indices"].is_array() => t.selected(
                    fs::File::open(self.path(name, doc.rev)).map_err(io)?,
                    p["indices"].as_array().unwrap(),
                ),
                Data::Csv(t) => t.page(
                    fs::File::open(self.path(name, doc.rev)).map_err(io)?,
                    offset,
                ),
                _ => Err("非表格".into()),
            };
        }
        let id = num(p, "id")?;
        if m == "cr/begin" {
            let len = num(p, "size")? as usize;
            if len > limit {
                return Err("超过预览版容量".into());
            }
            if slot.pending.is_some() {
                return Err("该文档正在处理".into());
            }
            if self.latest(name)? != num(p, "rev")? {
                return Err("草稿已被更新，请重新打开".into());
            }
            slot.pending = Some(Upload {
                rev: num(p, "rev")?,
                committing: false,
                id,
                len,
                file: Some(tempfile::NamedTempFile::new_in(&self.dir).map_err(io)?),
                received: 0,
                cancel: Arc::default(),
            });
            return Ok(json!(true));
        }
        if m == "cr/cancel" {
            if slot.pending.as_ref().is_some_and(|u| u.id == id) {
                slot.pending
                    .take()
                    .unwrap()
                    .cancel
                    .store(true, Ordering::Relaxed)
            }
            return Ok(json!(true));
        }
        let u = slot
            .pending
            .as_mut()
            .filter(|u| u.id == id)
            .ok_or("任务不存在")?;
        if u.committing {
            return Err("正在提交".into());
        }
        if m == "cr/chunk" {
            let offset = num(p, "offset")? as usize;
            let b = STANDARD
                .decode(p["data"].as_str().ok_or("缺少块")?)
                .map_err(|_| "编码无效")?;
            let end = offset.checked_add(b.len()).ok_or("偏移无效")?;
            if b.is_empty() || b.len() > CHUNK || end > u.len {
                return Err("块大小无效".into());
            }
            let file = u.file.as_mut().ok_or("任务不可写")?;
            file.seek(SeekFrom::Start(offset as u64)).map_err(io)?;
            if offset == u.received {
                file.write_all(&b).map_err(io)?;
                u.received = end;
            } else if end <= u.received {
                let mut old = vec![0; b.len()];
                file.read_exact(&mut old).map_err(io)?;
                if old != b {
                    return Err("块冲突".into());
                }
            } else {
                return Err("块冲突或缺失".into());
            }
            return Ok(json!(u.received));
        }
        if m != "cr/commit" {
            return Err("未知方法".into());
        }
        if u.len != u.received {
            return Err("文件未传完".into());
        }
        let rev = num(p, "rev")?;
        if u.rev != rev || self.latest(name)? != rev {
            return Err("版本冲突".into());
        }
        let cancel = u.cancel.clone();
        u.committing = true;
        let mut file = u.file.take().ok_or("任务不可写")?;
        drop(slots);
        let result = (|| -> R<_> {
            file.as_file().sync_all().map_err(io)?;
            file.rewind().map_err(io)?;
            let mut text = String::new();
            if name != "csv" {
                file.read_to_string(&mut text).map_err(io)?;
            }
            let index = match name {
                "json" => Data::Json(index::Tree::parse(&text, &cancel)?),
                "csv" => Data::Csv(index::Table::parse(&mut file, &cancel)?),
                _ => Data::Text,
            };
            let next = rev.checked_add(1).ok_or("版本号溢出")?;
            let mut slots = self.slots.lock().map_err(|_| "服务异常")?;
            if cancel.load(Ordering::Relaxed) {
                return Err("已取消".into());
            }
            if self.latest(name)? != rev {
                return Err("版本冲突".into());
            }
            file.persist_noclobber(self.path(name, next))
                .map_err(|e| io(e.error))?;
            if name != "json" {
                text = String::new();
            }
            let slot = slots.get_mut(name).unwrap();
            slot.doc = Some(Arc::new(Doc {
                rev: next,
                text,
                index,
            }));
            slot.pending = None;
            if rev > 1 {
                let _ = fs::remove_file(self.path(name, rev - 1));
            }
            Ok(json!({"rev":next}))
        })();
        if result.is_err() {
            if let Ok(mut slots) = self.slots.lock() {
                let slot = slots.get_mut(name).unwrap();
                if slot
                    .pending
                    .as_ref()
                    .is_some_and(|u| Arc::ptr_eq(&cancel, &u.cancel))
                {
                    slot.pending = None
                }
            }
        }
        result
    }
}
