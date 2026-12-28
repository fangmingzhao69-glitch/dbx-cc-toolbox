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
    export: Option<(u64, Arc<AtomicBool>, Option<fs::File>)>,
    pending: Option<Upload>,
    doc: Option<Arc<Doc>>,
}
pub struct Store {
    printing: crate::print::Printing,
    markdown: crate::markdown::Markdown,
    dbf: crate::dbf::Dbf,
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
    pub fn new(root: PathBuf) -> std::io::Result<Self> {
        let dir = crate::migration::prepare(&root)?;
        fs::create_dir_all(&dir)?;
        Ok(Self {
            printing: crate::print::Printing::default(),
            markdown: crate::markdown::Markdown::new(dir.join("markdown-editor")),
            dbf: crate::dbf::Dbf::new(dir.clone()),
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
        if let Some(method) = m.strip_prefix("invoice/") {
            return self.printing.request(method, p);
        }
        if let Some(method) = m.strip_prefix("markdown/") {
            return self.markdown.request(method, p);
        }
        if m.starts_with("dbf/") || m.starts_with("connection/") {
            return self.dbf.request(m, p);
        }
        if m == "cr/migration" {
            return serde_json::from_slice(&fs::read(self.dir.join("migration.json")).map_err(io)?)
                .map_err(|e| e.to_string());
        }
        if m == "cr/legacyView" {
            let name = p["name"].as_str().ok_or("无效名称")?;
            if valid_kind(name) != Some("json") {
                return Err("无效页签".into());
            }
            return Ok(fs::read(self.dir.join(format!("{name}.view.json")))
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or(Value::Null));
        }
        if m == "cr/list" {
            let mut names = std::collections::BTreeSet::new();
            for item in fs::read_dir(&self.dir).map_err(io)? {
                let file = item.map_err(io)?.file_name();
                if let Some((n, r)) = file
                    .to_str()
                    .and_then(|s| s.strip_suffix(".txt"))
                    .and_then(|s| s.rsplit_once('-'))
                {
                    if r.parse::<u64>().is_ok() && valid_kind(n).is_some() {
                        names.insert(n.to_owned());
                    }
                }
            }
            return Ok(json!(names));
        }
        let name = p["name"].as_str().ok_or("未指定文档")?;
        let kind = valid_kind(name).ok_or("未知文档")?;
        if m == "cr/filter" {
            let rev = num(p, "rev")?;
            let target = p["target"].as_str().ok_or("缺少结果页签")?;
            if kind != "json"
                || valid_kind(target) != Some("json")
                || target == name
                || rev == 0
                || self.latest(name)? != rev
            {
                return Err("请先保存当前 JSON 版本".into());
            }
            let input = fs::read_to_string(self.path(name, rev)).map_err(io)?;
            let output = crate::filter::evaluate(&input, p["code"].as_str().ok_or("请输入脚本")?)?;
            if self.latest(name)? != rev {
                return Err("源文档已变化，请重新筛选".into());
            }
            let mut f = tempfile::NamedTempFile::new_in(&self.dir).map_err(io)?;
            f.write_all(output.as_bytes()).map_err(io)?;
            f.as_file().sync_all().map_err(io)?;
            if self.latest(target)? != 0 {
                return Err("结果页签已存在".into());
            }
            f.persist_noclobber(self.path(target, 1))
                .map_err(|e| io(e.error))?;
            return Ok(json!({"rev":1,"size":output.len()}));
        }
        // DBX can dispose the workbench before a multi-message save completes.
        // Use a single RPC for small drafts, with the same commit rules as uploads.
        if m == "cr/checkpoint" {
            let text = p["text"]
                .as_str()
                .filter(|s| s.len() <= CHUNK && kind != "csv")
                .ok_or("草稿超过单块限制")?;
            let mut data = json!({"name":name,"id":num(p,"id")?,"rev":num(p,"rev")?,"size":text.len(),"raw":true});
            self.request("cr/begin", &data)?;
            let result = (|| {
                if !text.is_empty() {
                    data["offset"] = json!(0);
                    data["data"] = json!(STANDARD.encode(text));
                    self.request("cr/chunk", &data)?;
                }
                self.request("cr/commit", &data)
            })();
            if result.is_err() {
                let _ = self.request("cr/cancel", &data);
            }
            return result;
        }
        let limit = match kind {
            "json" | "left" | "right" => 64,
            "csv" => 256,
            _ => return Err("未知文档".into()),
        } * 1024
            * 1024;
        let mut slots = self.slots.lock().map_err(|_| "服务异常")?;
        let slot = slots.entry(name.into()).or_default();
        if m == "cr/delete" {
            let rev = num(p, "rev")?;
            if rev == 0 || self.latest(name)? != rev || p["confirm"] != name {
                return Err("草稿版本已变化，请重新确认".into());
            }
            if slot.pending.is_some() || slot.doc.is_some() || slot.export.is_some() {
                return Err("草稿仍在使用，请先关闭".into());
            }
            // Remove older snapshots first so a failed deletion cannot expose
            // an older revision as the current document.
            if rev > 1 {
                match fs::remove_file(self.path(name, rev - 1)) {
                    Ok(()) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(io(e)),
                }
            }
            fs::remove_file(self.path(name, rev)).map_err(io)?;
            slots.remove(name);
            return Ok(json!(true));
        }
        if m == "cr/release" {
            if slot.pending.is_some() {
                return Err("文档仍在保存".into());
            }
            if let Some((_, token, _)) = slot.export.take() {
                token.store(true, Ordering::Relaxed)
            }
            slots.remove(name);
            return Ok(json!(true));
        }
        if m == "cr/reopen" {
            let rev = num(p, "rev")?;
            if rev == 0 || self.latest(name)? != rev {
                return Err("版本冲突".into());
            }
            if slot
                .doc
                .as_ref()
                .is_some_and(|d| d.rev == rev && !matches!(d.index, Data::Text))
            {
                return Ok(json!(true));
            }
            drop(slots);
            let file = fs::File::open(self.path(name, rev)).map_err(io)?;
            let mut text = String::new();
            let index = match kind {
                "json" => {
                    file.take(limit as u64 + 1)
                        .read_to_string(&mut text)
                        .map_err(io)?;
                    if text.len() > limit {
                        return Err("文件过大".into());
                    }
                    Data::Json(index::Tree::parse(&text, &AtomicBool::new(false))?)
                }
                "csv" => Data::Csv(index::Table::open(
                    file,
                    &self.dir,
                    &AtomicBool::new(false),
                )?),
                _ => return Err("无需索引".into()),
            };
            let mut slots = self.slots.lock().map_err(|_| "服务异常")?;
            if self.latest(name)? != rev {
                return Err("文档版本已变化".into());
            }
            slots.get_mut(name).ok_or("文档已关闭")?.doc = Some(Arc::new(Doc { rev, text, index }));
            return Ok(json!(true));
        }
        if m == "cr/info" {
            let rev = self.latest(name)?;
            return Ok(
                json!({"rev":rev,"size":if rev==0{0}else{fs::metadata(self.path(name,rev)).map_err(io)?.len()}}),
            );
        }
        if m == "cr/read" {
            let rev = num(p, "rev")?;
            let offset = num(p, "offset")?;
            if let Some(id) = p["exportId"].as_u64() {
                let file = slot
                    .export
                    .as_mut()
                    .filter(|v| v.0 == id)
                    .and_then(|v| v.2.as_mut())
                    .ok_or("导出任务已结束")?;
                file.seek(SeekFrom::Start(offset)).map_err(io)?;
                let mut bytes = vec![];
                file.take(CHUNK as u64)
                    .read_to_end(&mut bytes)
                    .map_err(io)?;
                return Ok(json!(STANDARD.encode(bytes)));
            }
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
        if m == "cr/page" || m == "cr/locate" {
            let doc = slot.doc.clone().ok_or("请先解析")?;
            drop(slots);
            if doc.rev != num(p, "rev")? {
                return Err("文档版本已变化".into());
            }
            if m == "cr/locate" {
                if let Data::Json(tree) = &doc.index {
                    return tree.locate(&doc.text, num(p, "node")? as usize);
                }
                return Err("非 JSON 文档".into());
            }
            let offset = num(p, "offset")? as usize;
            let column = p["column"].as_u64().unwrap_or(0) as usize;
            return match &doc.index {
                Data::Json(t) => t.page(&doc.text, num(p, "node")? as usize, offset),
                Data::Csv(t) if p["query"].is_string() => t.search(
                    t.source(self.path(name, doc.rev))?,
                    offset,
                    p["query"].as_str().unwrap(),
                ),
                Data::Csv(t) if p["indices"].is_array() => t.selected(
                    t.source(self.path(name, doc.rev))?,
                    p["indices"].as_array().unwrap(),
                    column,
                ),
                Data::Csv(t) => t.page(t.source(self.path(name, doc.rev))?, offset, column),
                _ => Err("非表格".into()),
            };
        }
        let id = num(p, "id")?;
        if m == "cr/export" {
            let rev = num(p, "rev")?;
            if kind != "csv" || rev == 0 || self.latest(name)? != rev {
                return Err("导出版本无效".into());
            }
            let query = p["query"]
                .as_str()
                .filter(|q| !q.is_empty() && q.len() <= 4096)
                .ok_or("查询内容无效")?;
            let token = Arc::new(AtomicBool::new(false));
            let doc = slot
                .doc
                .clone()
                .filter(|d| d.rev == rev)
                .ok_or("请先打开文件")?;
            let Data::Csv(table) = &doc.index else {
                return Err("非 CSV".into());
            };
            if let Some((_, old, _)) = slot.export.replace((id, token.clone(), None)) {
                old.store(true, Ordering::Relaxed)
            }
            drop(slots);
            let mut output = tempfile::tempfile_in(&self.dir).map_err(io)?;
            let count = index::filter_csv(
                table.source(self.path(name, rev))?,
                &mut output,
                query,
                &token,
            )?;
            let size = output.metadata().map_err(io)?.len();
            let mut slots = self.slots.lock().map_err(|_| "服务异常")?;
            let entry = slots
                .get_mut(name)
                .and_then(|s| s.export.as_mut())
                .filter(|v| Arc::ptr_eq(&v.1, &token))
                .ok_or("已取消")?;
            entry.2 = Some(output);
            return Ok(json!({"size":size,"count":count}));
        }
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
            if slot.export.as_ref().is_some_and(|v| v.0 == id) {
                slot.export.take().unwrap().1.store(true, Ordering::Relaxed);
            }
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
        if m == "cr/preview" && kind == "csv" {
            let file = u.file.as_ref().ok_or("无法预览")?.reopen().map_err(io)?;
            drop(slots);
            return index::preview_csv(file.take(CHUNK as u64));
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
            if kind != "csv" {
                file.read_to_string(&mut text).map_err(io)?;
            }
            let mut formatted = false;
            let index = match kind {
                "json" if p["raw"] == true => Data::Text,
                "json" if p["pretty"] == true => {
                    let tree = index::Tree::parse(&text, &cancel)?;
                    if let Some(s) = index::pretty(&text, limit, &cancel)? {
                        drop(tree);
                        text = s;
                        let tree = index::Tree::parse(&text, &cancel)?;
                        file.rewind().map_err(io)?;
                        file.as_file().set_len(0).map_err(io)?;
                        file.write_all(text.as_bytes()).map_err(io)?;
                        file.as_file().sync_all().map_err(io)?;
                        formatted = true;
                        Data::Json(tree)
                    } else {
                        Data::Json(tree)
                    }
                }
                "json" => Data::Json(index::Tree::parse(&text, &cancel)?),
                "csv" => Data::Csv(index::Table::open(&mut file, &self.dir, &cancel)?),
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
            #[cfg(test)]
            if let Some(code) = p["testFileError"].as_i64() {
                return Err(io(std::io::Error::from_raw_os_error(code as i32)));
            }
            file.persist_noclobber(self.path(name, next))
                .map_err(|e| io(e.error))?;
            if kind != "json" || matches!(index, Data::Text) {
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
            Ok(json!({"rev":next,"formatted":formatted}))
        })();
        if result.is_err() {
            if let Ok(mut slots) = self.slots.lock() {
                let Some(slot) = slots.get_mut(name) else {
                    return result;
                };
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

fn valid_kind(name: &str) -> Option<&str> {
    let kind = if let Some((kind, token)) = name.split_once('_') {
        if token.len() != 16
            || !token
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
        {
            return None;
        }
        kind
    } else {
        name
    };
    matches!(kind, "json" | "csv" | "left" | "right").then_some(kind)
}

#[cfg(test)]
mod failure_tests {
    use super::*;
    #[test]
    fn checkpoint_preserves_incomplete_edits_and_checks_utf8_size() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path().to_owned()).unwrap();
        let mut p = json!({"name":"json","id":1,"rev":0,"text":"数据😀["});
        assert_eq!(store.request("cr/checkpoint", &p).unwrap()["rev"], 1);
        assert_eq!(
            fs::read_to_string(store.path("json", 1)).unwrap(),
            "数据😀["
        );
        assert!(store.request("cr/checkpoint", &p).is_err());
        p["rev"] = json!(1);
        p["text"] = json!("汉".repeat(CHUNK / 3 + 1));
        assert!(store.request("cr/checkpoint", &p).is_err());
        p["text"] = json!("");
        assert_eq!(store.request("cr/checkpoint", &p).unwrap()["rev"], 2);
        assert_eq!(fs::metadata(store.path("json", 2)).unwrap().len(), 0);
        p["name"] = json!("csv");
        p["rev"] = json!(0);
        assert!(store.request("cr/checkpoint", &p).is_err());
    }
    #[test]
    fn failed_publish_preserves_previous_version() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path().to_owned()).unwrap();
        fs::write(store.path("left", 1), "old").unwrap();
        let original_count = fs::read_dir(&store.dir).unwrap().count();
        for code in [5, 112] {
            let p = json!({"id":code,"name":"left","size":3,"offset":0,"data":"bmV3","rev":1,"testFileError":code});
            store.request("cr/begin", &p).unwrap();
            store.request("cr/chunk", &p).unwrap();
            assert!(
                store
                    .request("cr/commit", &p)
                    .unwrap_err()
                    .contains(&format!("os error {code}"))
            );
            assert_eq!(store.latest("left").unwrap(), 1);
            assert_eq!(fs::read(store.path("left", 1)).unwrap(), b"old");
            assert_eq!(fs::read_dir(&store.dir).unwrap().count(), original_count);
        }
    }
}
