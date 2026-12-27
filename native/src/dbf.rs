//! DBX connection-scoped DBF access. Only files selected by the connection
//! and their adjacent memo files are addressable from the workbench.
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Instant, SystemTime},
};
use tempfile::NamedTempFile;
type R<T> = Result<T, String>;
const BLOCK: usize = 1024 * 1024;
fn io(e: std::io::Error) -> String {
    e.to_string()
}
fn string<'a>(p: &'a Value, k: &str) -> &'a str {
    p[k].as_str().unwrap_or("").trim()
}
fn ext(path: &Path) -> String {
    path.extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase()
}
fn leaf(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string()
}
fn modified(meta: &fs::Metadata) -> String {
    let ns = meta
        .modified()
        .ok()
        .and_then(|m| m.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    ns.to_string()
}
fn side_files(path: &Path, types: &[&str]) -> Vec<String> {
    types
        .iter()
        .filter_map(|k| {
            let f = path.with_extension(k);
            fs::symlink_metadata(&f)
                .ok()
                .filter(|m| m.is_file())
                .map(|_| leaf(&f))
        })
        .collect()
}
fn header(path: &Path) -> R<Value> {
    let meta = fs::symlink_metadata(path).map_err(io)?;
    if !meta.is_file() {
        return Err("需要普通 DBF 文件".into());
    }
    let mut f = File::open(path).map_err(io)?;
    let mut h = [0u8; 32];
    f.read_exact(&mut h).map_err(io)?;
    if !matches!(h[0],2..=5|7|0x30..=0x32|0x43|0x63|0x7b|0x83|0x8b|0xcb|0xe5|0xf5|0xfb) {
        return Err("DBF 版本无效".into());
    }
    let count = u32::from_le_bytes(h[4..8].try_into().unwrap());
    let len = u16::from_le_bytes([h[8], h[9]]) as usize;
    let width = u16::from_le_bytes([h[10], h[11]]) as u64;
    if len < 33 || width == 0 || len as u64 + count as u64 * width > meta.len() {
        return Err("DBF 文件头或记录不完整".into());
    }
    let mut fields = vec![0; len - 32];
    f.read_exact(&mut fields).map_err(io)?;
    let n = fields
        .chunks(32)
        .position(|chunk| chunk[0] == 13)
        .ok_or("字段描述不完整")?;
    let memo = side_files(path, &["dbt", "fpt"]).into_iter().next();
    let indexes = side_files(path, &["ndx", "mdx", "cdx"]);
    Ok(
        json!({"name":leaf(path),"size":meta.len(),"modified":modified(&meta),"records":count,
        "fields":n,"version":format!("0x{:02X}",h[0]),"memo":memo,"indexes":indexes}),
    )
}
fn resolve(cfg: &Value, name: &str) -> R<PathBuf> {
    let path = Path::new(string(cfg, "path"));
    if !path.is_absolute() || name.contains(['/', '\\', ':', '\0']) || matches!(name, "." | "..") {
        return Err("非法的数据表名".into());
    }
    let dir = if cfg["source"] == "folder" {
        path
    } else {
        if name.is_empty() || leaf(path).eq_ignore_ascii_case(name) {
            if ext(path) != "dbf" || !fs::symlink_metadata(path).map_err(io)?.is_file() {
                return Err("不是有效 DBF 文件".into());
            }
            return Ok(path.to_owned());
        }
        if !side_files(path, &["dbt", "fpt"])
            .iter()
            .any(|s| s.eq_ignore_ascii_case(name))
        {
            return Err("该连接只允许访问配置的单个文件".into());
        }
        path.parent().ok_or("连接目录无效")?
    };
    let target = dir.join(name);
    if !matches!(ext(&target).as_str(), "dbf" | "dbt" | "fpt")
        || !fs::symlink_metadata(&target).map_err(io)?.is_file()
        || target.canonicalize().map_err(io)?.parent()
            != Some(dir.canonicalize().map_err(io)?.as_path())
    {
        return Err("非法数据表路径".into());
    }
    Ok(target)
}
fn describe(cfg: &Value, id: &str) -> R<Value> {
    let path = Path::new(string(cfg, "path"));
    if !path.is_absolute() {
        return Err("请选择绝对路径".into());
    }
    let mut tables = vec![];
    let folder = if cfg["source"] == "folder" {
        for entry in fs::read_dir(path).map_err(io)? {
            let f = entry.map_err(io)?.path();
            if ext(&f) == "dbf" {
                if let Ok(item) = header(&f) {
                    tables.push(item)
                }
            }
        }
        tables.sort_by(|a, b| string(a, "name").cmp(string(b, "name")));
        if tables.is_empty() {
            return Err("目录中没有可用的 DBF 文件".into());
        }
        path
    } else {
        tables.push(header(&resolve(cfg, "")?)?);
        path.parent().ok_or("连接目录无效")?
    };
    Ok(
        json!({"source":cfg["source"],"path":path,"folder":folder,"tables":tables,
        "allowWrite":cfg["allowWrite"],"connectionId":id,"encoding":cfg["encoding"]}),
    )
}
struct Pending {
    connection: String,
    generation: Value,
    target: PathBuf,
    file: NamedTempFile,
    len: u64,
    received: u64,
    original: (u64, String),
    started: Instant,
}
#[derive(Default)]
struct State {
    connections: HashMap<String, Value>,
    writes: HashMap<String, Pending>,
}
pub struct Dbf {
    state: Mutex<State>,
    dir: PathBuf,
}
impl Dbf {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            state: Mutex::default(),
            dir,
        }
    }
    fn read_configs(&self) -> R<HashMap<String, Value>> {
        match File::open(self.dir.join("dbf-connections.json")) {
            Ok(f) => serde_json::from_reader(f).map_err(|e| e.to_string()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(HashMap::new()),
            Err(e) => Err(io(e)),
        }
    }
    fn store(&self, connections: &HashMap<String, Value>) -> R<()> {
        fs::create_dir_all(&self.dir).map_err(io)?;
        let mut f = NamedTempFile::new_in(&self.dir).map_err(io)?;
        serde_json::to_writer(&mut f, connections).map_err(|e| e.to_string())?;
        f.as_file().sync_all().map_err(io)?;
        f.persist(self.dir.join("dbf-connections.json"))
            .map_err(|e| io(e.error))?;
        Ok(())
    }
    pub fn request(&self, m: &str, p: &Value) -> R<Value> {
        let mut state = self.state.lock().map_err(|_| "DBF 服务异常")?;
        // Different DBX windows can have independent sidecars. Serialize the
        // config read/modify/write and final check/replace across processes.
        let _gate = if matches!(
            m,
            "connection/connect" | "connection/disconnect" | "dbf/write-commit"
        ) {
            let gate = File::options()
                .read(true)
                .write(true)
                .create(true)
                .truncate(false)
                .open(self.dir.join("dbf.lock"))
                .map_err(io)?;
            gate.lock().map_err(io)?;
            Some(gate)
        } else {
            None
        };
        state
            .writes
            .retain(|_, w| w.started.elapsed().as_secs() < 3600);
        if m.starts_with("connection/") {
            let c = &p["connection"];
            let id = string(c, "id");
            if m != "connection/test" && id.is_empty() {
                return Err("缺少连接标识".into());
            }
            let mut updated = self.read_configs()?;
            if m == "connection/disconnect" {
                updated.remove(id);
            } else {
                if !matches!(m, "connection/test" | "connection/connect") {
                    return Err("不支持的连接操作".into());
                }
                let source = &c["external_config"];
                let kind = if source["source"] == "folder" {
                    "folder"
                } else {
                    "file"
                };
                let encoding = string(source, "encoding");
                let generation = SystemTime::now()
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .map_err(|e| e.to_string())?
                    .as_nanos()
                    .to_string();
                let cfg = json!({"source":kind,"path":string(source,kind),"generation":generation,"encoding":if encoding.is_empty(){"auto"}else{encoding},
                    "allowWrite":source["allow_write"]==true&&c["read_only"]!=true});
                let info = match describe(&cfg, id) {
                    Ok(v) => v,
                    Err(message) => return Ok(json!({"success":false,"message":message})),
                };
                if m == "connection/test" {
                    return Ok(
                        json!({"success":true,"message":format!("发现 {} 个数据表",info["tables"].as_array().unwrap().len())}),
                    );
                }
                updated.insert(id.into(), cfg);
            }
            self.store(&updated)?;
            state.writes.retain(|_, w| w.connection != id);
            state.connections = updated;
            return Ok(json!({"success":true}));
        }
        let token = string(p, "token");
        if m == "dbf/write-abort" {
            state.writes.remove(token);
            return Ok(json!({"success":true}));
        }
        if m == "dbf/write-chunk" {
            let w = state.writes.get_mut(token).ok_or("写入会话已失效")?;
            let bytes = STANDARD
                .decode(string(p, "dataBase64"))
                .map_err(|_| "写入编码无效")?;
            if p["offset"].as_u64() != Some(w.received)
                || bytes.is_empty()
                || bytes.len() > BLOCK
                || w.received + bytes.len() as u64 > w.len
            {
                return Err("写入位置或长度非法".into());
            }
            w.file
                .as_file_mut()
                .seek(SeekFrom::Start(w.received))
                .map_err(io)?;
            w.file.write_all(&bytes).map_err(io)?;
            w.received += bytes.len() as u64;
            return Ok(json!({"written":bytes.len()}));
        }
        if m == "dbf/write-commit" {
            let w = state.writes.remove(token).ok_or("写入会话已失效")?;
            if w.received != w.len {
                return Err("文件未写入完整".into());
            }
            let configs = self.read_configs()?;
            let cfg = configs.get(&w.connection).ok_or("连接已关闭")?;
            if cfg["generation"] != w.generation
                || cfg["allowWrite"] != true
                || resolve(cfg, &leaf(&w.target))? != w.target
            {
                return Err("连接路径已改变".into());
            }
            w.file.as_file().sync_all().map_err(io)?;
            header(w.file.path())?;
            let current = fs::metadata(&w.target).map_err(io)?;
            if (current.len(), modified(&current)) != w.original {
                return Err("原文件已修改".into());
            }
            let mut backup = w.target.as_os_str().to_owned();
            backup.push(".bak");
            let mut copy = NamedTempFile::new_in(w.target.parent().unwrap()).map_err(io)?;
            let mut source = File::open(&w.target).map_err(io)?;
            std::io::copy(&mut source, &mut copy).map_err(io)?;
            copy.as_file().sync_all().map_err(io)?;
            drop(source);
            let current = fs::metadata(&w.target).map_err(io)?;
            if (current.len(), modified(&current)) != w.original {
                return Err("原文件已修改".into());
            }
            copy.persist(&backup).map_err(|e| io(e.error))?;
            let new = w.file.persist(&w.target).map_err(|e| io(e.error))?;
            return Ok(
                json!({"success":true,"size":w.len,"backup":PathBuf::from(backup),"modified":modified(&new.metadata().map_err(io)?)}),
            );
        }
        let id = string(p, "connectionId");
        state.connections = self.read_configs()?;
        let cfg = state.connections.get(id).ok_or("连接已失效，请重新打开")?;
        if m == "dbf/info" {
            return describe(cfg, id);
        }
        let target = resolve(cfg, string(p, "name"))?;
        let meta = fs::metadata(&target).map_err(io)?;
        if m == "dbf/read" {
            let mut f = File::open(target).map_err(io)?;
            let offset = if p["offset"].is_null() {
                0
            } else {
                p["offset"].as_u64().ok_or("偏移非法")?
            }
            .min(meta.len());
            let len = if p["length"].is_null() {
                0
            } else {
                p["length"].as_u64().ok_or("长度非法")?
            } as usize;
            let mut bytes = vec![];
            f.seek(SeekFrom::Start(offset)).map_err(io)?;
            f.take(if len == 0 { BLOCK } else { len.min(BLOCK) } as u64)
                .read_to_end(&mut bytes)
                .map_err(io)?;
            return Ok(
                json!({"length":bytes.len(),"total":meta.len(),"eof":offset+bytes.len() as u64>=meta.len(),"dataBase64":STANDARD.encode(bytes)}),
            );
        }
        if m != "dbf/write-begin" {
            return Err("未知 DBF 操作".into());
        }
        if cfg["allowWrite"] != true || ext(&target) != "dbf" {
            return Err("连接为只读".into());
        }
        if !string(p, "expectedPath").is_empty() && cfg["path"] != p["expectedPath"] {
            return Err("连接路径已改变".into());
        }
        let stamp = modified(&meta);
        if p["expectedSize"].as_u64().is_some_and(|v| v != meta.len())
            || (!string(p, "expectedModified").is_empty() && p["expectedModified"] != stamp)
        {
            return Err("原文件已修改".into());
        }
        if state.writes.values().any(|w| w.target == target) {
            return Err("已有写入会话".into());
        }
        let len = p["size"]
            .as_u64()
            .filter(|v| *v >= 33)
            .ok_or("文件大小非法")?;
        let generation = cfg["generation"].clone();
        let file = NamedTempFile::new_in(target.parent().ok_or("非法目录")?).map_err(io)?;
        let token = leaf(file.path());
        state.writes.insert(
            token.clone(),
            Pending {
                file,
                target,
                connection: id.into(),
                generation,
                len,
                received: 0,
                original: (meta.len(), stamp),
                started: Instant::now(),
            },
        );
        Ok(json!({"token":token,"chunkBytes":BLOCK}))
    }
}
