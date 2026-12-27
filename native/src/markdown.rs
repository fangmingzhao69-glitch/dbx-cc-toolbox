//! Markdown file access is scoped to the native pickers and the editor's own
//! settings/session. No client-supplied path can register a grant.
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant, SystemTime},
};
use tempfile::NamedTempFile;
type R<T> = Result<T, String>;
const TEXT: usize = 16 << 20;
const BLOCK: usize = 65536;
const STREAM: usize = 40 << 20;
fn io(e: std::io::Error) -> String {
    e.to_string()
}
fn field<'a>(v: &'a Value, k: &str) -> R<&'a str> {
    v[k].as_str().ok_or_else(|| format!("缺少参数 {k}"))
}
fn ext(p: &Path) -> String {
    p.extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase()
}
fn category(p: &Path) -> &'static str {
    match ext(p).as_str() {
        "md" | "markdown" | "mdown" | "mkd" | "txt" => "document",
        "png" | "jpg" | "jpeg" | "gif" | "svg" | "webp" | "bmp" | "ico" => "image",
        "pdf" | "docx" | "html" | "htm" => "export",
        _ => "",
    }
}
fn stamp(m: &fs::Metadata) -> u64 {
    m.modified()
        .unwrap_or(SystemTime::UNIX_EPOCH)
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn normalize(p: &Path) -> R<PathBuf> {
    if !p.is_absolute() {
        return Err("需要绝对路径".into());
    }
    let mut walk = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                if !walk.pop() {
                    return Err("路径超出根目录".into());
                }
            }
            std::path::Component::Normal(n) => {
                let name = n.to_string_lossy();
                if name.contains(':') || name.ends_with(['.', ' ']) {
                    return Err("文件名无效".into());
                }
                walk.push(n);
                match fs::symlink_metadata(&walk) {
                    Ok(m) => {
                        #[cfg(windows)]
                        {
                            use std::os::windows::fs::MetadataExt;
                            if m.file_attributes() & 0x400 != 0 {
                                return Err("请直接选择目标路径，不能通过重解析点访问".into());
                            }
                        }
                        if m.is_symlink() {
                            return Err("不允许符号链接".into());
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(io(e)),
                }
            }
            _ => walk.push(c),
        }
    }
    Ok(walk)
}
fn read(p: &Path, limit: usize) -> R<Vec<u8>> {
    let mut data = vec![];
    File::open(p)
        .map_err(io)?
        .take(limit as u64 + 1)
        .read_to_end(&mut data)
        .map_err(io)?;
    if data.len() > limit {
        return Err("文件超过大小限制".into());
    }
    Ok(data)
}
fn atomic(p: &Path, data: &[u8]) -> R<()> {
    let dir = p.parent().ok_or("无效路径")?;
    fs::create_dir_all(dir).map_err(io)?;
    let mut f = NamedTempFile::new_in(dir).map_err(io)?;
    f.write_all(data).map_err(io)?;
    f.as_file().sync_all().map_err(io)?;
    f.persist(p).map_err(|e| io(e.error))?;
    Ok(())
}
#[derive(Default)]
struct Scope {
    roots: HashMap<PathBuf, String>,
    opened: HashMap<PathBuf, (SystemTime, u64)>,
}
struct Transfer {
    last: Instant,
    bytes: Vec<u8>,
    output: bool,
}
pub struct Markdown {
    dir: PathBuf,
    grants: Mutex<Scope>,
    streams: Mutex<HashMap<u64, Transfer>>,
}
impl Markdown {
    pub fn new(dir: PathBuf) -> Self {
        let roots = read(&dir.join("chosen-paths.json"), 1 << 20)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Self {
            dir,
            grants: Mutex::new(Scope {
                roots,
                ..Default::default()
            }),
            streams: Mutex::default(),
        }
    }
    fn persist(&self, s: &Scope) -> R<()> {
        let durable: HashMap<_, _> = s
            .roots
            .iter()
            .filter(|(_, kind)| kind.as_str() != "export")
            .collect();
        atomic(
            &self.dir.join("chosen-paths.json"),
            &serde_json::to_vec(&durable).map_err(|e| e.to_string())?,
        )
    }
    fn allow(&self, scope: &Scope, p: &Path, m: &str) -> bool {
        if p.starts_with(&self.dir) {
            return p.parent() == Some(self.dir.as_path())
                && matches!(
                    p.file_name().and_then(|s| s.to_str()),
                    Some("session.json" | "settings.json")
                )
                && matches!(m, "fs/read" | "fs/write" | "fs/delete" | "fs/stat");
        }
        let kind = category(p);
        scope
            .roots
            .iter()
            .any(|(root, grant)| match grant.as_str() {
                "folder" if p.starts_with(root) => match m {
                    "fs/stat" | "fs/readDir" | "fs/list" => true,
                    "fs/mkdir" => p != root,
                    "fs/read" | "fs/write" => kind == "document",
                    "fs/readImage" | "fs/writeBytes" => kind == "image",
                    "fs/rename" | "fs/copy" | "fs/delete" => {
                        p != root
                            && (kind == "document"
                                || kind == "image"
                                || p.is_dir()
                                || p.extension().is_none())
                    }
                    _ => false,
                },
                "document" if p == root => matches!(m, "fs/stat" | "fs/read" | "fs/write"),
                "document" if kind == "image" => match m {
                    "fs/readImage" => root.parent().is_some_and(|dir| p.starts_with(dir)),
                    "fs/writeBytes" => p.parent() == root.parent() && !p.exists(),
                    _ => false,
                },
                "export" if p == root => {
                    matches!(m, "fs/stat" | "fs/write" | "fs/writeBytes" | "export/pdf")
                }
                "export"
                    if m == "fs/writeBytes"
                        && ext(root) == "png"
                        && ext(p) == "png"
                        && p.parent() == root.parent()
                        && !p.exists() =>
                {
                    let prefix = format!(
                        "{}-",
                        root.file_stem().unwrap_or_default().to_string_lossy()
                    );
                    p.file_stem()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .strip_prefix(&prefix)
                        .is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()))
                }
                _ => false,
            })
    }
    #[cfg(windows)]
    fn pick(&self, m: &str, p: &Value) -> R<Value> {
        let mut dialog = rfd::FileDialog::new();
        let result = match m {
            "fs/pickDir" => dialog.pick_folder(),
            "fs/pickFile" => dialog
                .add_filter("Markdown", &["md", "markdown", "mdown", "mkd", "txt"])
                .pick_file(),
            _ => {
                let name = field(p, "name")
                    .or_else(|_| field(p, "defaultName"))
                    .unwrap_or("笔记.md");
                if let Some(leaf) = Path::new(name).file_name() {
                    dialog = dialog.set_file_name(leaf.to_string_lossy())
                }
                let extensions: &[&str] = match p["filter"].as_str() {
                    Some("html") => &["html", "htm"],
                    Some("docx") => &["docx"],
                    Some("pdf") => &["pdf"],
                    Some("image") => &["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp"],
                    _ => &["md", "markdown", "mdown", "txt"],
                };
                dialog.add_filter("保存文件", extensions).save_file()
            }
        };
        let Some(path) = result else {
            return Ok(json!({"cancelled":true}));
        };
        let path = normalize(&path)?;
        let kind = if m == "fs/pickDir" {
            "folder"
        } else {
            match category(&path) {
                "document" => "document",
                "image" | "export" if m == "fs/pickSaveFile" => "export",
                _ => return Err("不支持的文件类型".into()),
            }
        };
        let mut s = self.grants.lock().map_err(|_| "文件服务异常")?;
        s.roots.insert(path.clone(), kind.into());
        if m == "fs/pickSaveFile" {
            s.opened.remove(&path);
        }
        self.persist(&s)?;
        Ok(json!({"cancelled":false,"path":path}))
    }
    pub fn request(&self, m: &str, p: &Value) -> R<Value> {
        if m == "stream" {
            return self.stream(p);
        }
        if m == "app/dataDir" {
            fs::create_dir_all(&self.dir).map_err(io)?;
            return Ok(json!({"dir":self.dir}));
        }
        #[cfg(windows)]
        if matches!(m, "fs/pickFile" | "fs/pickDir" | "fs/pickSaveFile") {
            return self.pick(m, p);
        }
        let mut s = self.grants.lock().map_err(|_| "文件服务异常")?;
        if m == "revoke" {
            self.persist(&Scope::default())?;
            *s = Scope::default();
            return Ok(json!(true));
        }
        let resolve = |key: &str| -> R<PathBuf> {
            let target = normalize(Path::new(field(p, key)?))?;
            if !self.allow(&s, &target, m) {
                return Err("请先在 Markdown 编辑器中选择文件或文件夹".into());
            }
            Ok(target)
        };
        let path = resolve(match m {
            "fs/list" => "dir",
            "fs/copy" => "sourcePath",
            "export/pdf" => "target",
            _ => "path",
        })?;
        let text_limit = if path == self.dir.join("session.json") {
            32 << 20
        } else {
            TEXT
        };
        match m {
            "fs/stat" => match fs::metadata(&path) {
                Ok(info) => Ok(
                    json!({"exists":true,"isDir":info.is_dir(),"mtime":stamp(&info),"size":info.len()}),
                ),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({"exists":false})),
                Err(e) => Err(io(e)),
            },
            "fs/read" => {
                let meta = fs::metadata(&path).map_err(io)?;
                let content =
                    String::from_utf8(read(&path, text_limit)?).map_err(|_| "文件不是 UTF-8")?;
                if !path.starts_with(&self.dir) {
                    s.opened
                        .insert(path, (meta.modified().map_err(io)?, meta.len()));
                }
                Ok(json!({"content":content,"size":meta.len(),"mtime":stamp(&meta)}))
            }
            "fs/write" | "fs/writeBytes" => {
                let bytes = if m == "fs/write" {
                    field(p, "content")?.as_bytes().to_owned()
                } else {
                    STANDARD
                        .decode(field(p, "base64")?)
                        .map_err(|_| "无效的图片或文档编码")?
                };
                if bytes.len() > text_limit && m == "fs/write" {
                    return Err(format!("文件超过 {} MiB", text_limit >> 20));
                }
                if let Some(previous) = s.opened.get(&path) {
                    let meta = fs::metadata(&path).map_err(io)?;
                    if *previous != (meta.modified().map_err(io)?, meta.len()) {
                        return Err("原文已在外部修改，请重新打开或另存".into());
                    }
                }
                atomic(&path, &bytes)?;
                let meta = fs::metadata(&path).map_err(io)?;
                if !path.starts_with(&self.dir) {
                    s.opened
                        .insert(path.clone(), (meta.modified().map_err(io)?, meta.len()));
                }
                Ok(json!({"success":true,"path":path,"size":meta.len(),"mtime":stamp(&meta)}))
            }
            "fs/readImage" => {
                let b = read(&path, 2 << 20)?;
                let mime = match ext(&path).as_str() {
                    "jpg" | "jpeg" => "image/jpeg",
                    "svg" => "image/svg+xml",
                    "bmp" => "image/bmp",
                    "gif" => "image/gif",
                    "webp" => "image/webp",
                    "ico" => "image/x-icon",
                    _ => "image/png",
                };
                let mut v = json!({"dataUrl":format!("data:{mime};base64,{}",STANDARD.encode(&b)),"mime":mime,"size":b.len()});
                if mime == "image/svg+xml" {
                    v["svgText"] = json!(String::from_utf8_lossy(&b))
                }
                Ok(v)
            }
            "fs/mkdir" => {
                fs::create_dir_all(&path).map_err(io)?;
                Ok(json!({"success":true,"path":path}))
            }
            "fs/rename" | "fs/copy" => {
                let next = resolve(if m == "fs/copy" {
                    "targetPath"
                } else {
                    "newPath"
                })?;
                if next.exists() {
                    return Err("目标已存在，请更换名称".into());
                }
                if m == "fs/copy" {
                    let bytes = read(&path, TEXT)?;
                    let mut file = File::options()
                        .write(true)
                        .create_new(true)
                        .open(&next)
                        .map_err(io)?;
                    file.write_all(&bytes).map_err(io)?;
                } else {
                    fs::rename(&path, &next).map_err(io)?;
                    if let Some(value) = s.opened.remove(&path) {
                        s.opened.insert(next.clone(), value);
                    }
                }
                Ok(
                    json!({"success":true,"sourcePath":path,"targetPath":next,"oldPath":path,"newPath":next}),
                )
            }
            "fs/delete" => {
                if path.is_dir() {
                    fs::remove_dir(&path)
                } else {
                    fs::remove_file(&path)
                }
                .map_err(io)?;
                s.opened.remove(&path);
                Ok(json!({"success":true,"path":path,"permanently":true}))
            }
            "fs/list" | "fs/readDir" => {
                let mut files = vec![];
                let mut queue = vec![path.clone()];
                let mut truncated = false;
                'outer: while let Some(dir) = queue.pop() {
                    for item in fs::read_dir(dir).map_err(io)? {
                        let entry = item.map_err(io)?;
                        let Ok(target) = normalize(&entry.path()) else {
                            continue;
                        };
                        let meta = entry.metadata().map_err(io)?;
                        let name = entry.file_name().to_string_lossy().to_string();
                        if m == "fs/list" {
                            if meta.is_dir() {
                                if !matches!(
                                    name.as_str(),
                                    ".git" | "node_modules" | "target" | ".cache"
                                ) {
                                    queue.push(target)
                                }
                                continue;
                            }
                            if category(&target) != "document" {
                                continue;
                            }
                        }
                        if files.len() >= 5000 {
                            truncated = true;
                            break 'outer;
                        }
                        files.push(json!({"path":target,"name":name,"isDirectory":meta.is_dir(),"isDir":meta.is_dir(),"mtime":stamp(&meta),"size":meta.len()}))
                    }
                }
                files.sort_by_key(|v| {
                    (
                        v["isDir"] != true,
                        v["name"].as_str().unwrap_or("").to_lowercase(),
                    )
                });
                if m == "fs/list" {
                    Ok(json!({"root":path,"entries":files,"truncated":truncated}))
                } else {
                    Ok(json!({"success":true,"path":path,"files":files,"truncated":truncated}))
                }
            }
            "export/pdf" => pdf(&path, field(p, "html")?),
            _ => Err("Markdown 操作不可用".into()),
        }
    }
    fn stream(&self, p: &Value) -> R<Value> {
        let id = p["id"].as_u64().ok_or("无效传输 ID")?;
        let op = field(p, "op")?;
        let mut streams = self.streams.lock().map_err(|_| "传输异常")?;
        streams.retain(|_, s| s.last.elapsed().as_secs() < 180);
        if op == "release" {
            streams.remove(&id);
            return Ok(json!(true));
        }
        if op == "begin" {
            if streams.len() >= 6 || streams.contains_key(&id) {
                return Err("传输忙".into());
            }
            streams.insert(
                id,
                Transfer {
                    last: Instant::now(),
                    bytes: vec![],
                    output: false,
                },
            );
            return Ok(json!(true));
        }
        let entry = streams.get_mut(&id).ok_or("传输已失效")?;
        entry.last = Instant::now();
        let at = p["offset"].as_u64().unwrap_or_default() as usize;
        if op == "push" && !entry.output {
            let b = STANDARD
                .decode(field(p, "data")?)
                .map_err(|_| "传输编码错误")?;
            if b.len() > BLOCK || at != entry.bytes.len() || at + b.len() > STREAM {
                return Err("传输偏移或大小错误".into());
            }
            entry.bytes.extend(b);
            return Ok(json!(entry.bytes.len()));
        }
        if op == "read" && entry.output && at < entry.bytes.len() {
            return Ok(json!(
                STANDARD.encode(&entry.bytes[at..(at + BLOCK).min(entry.bytes.len())])
            ));
        }
        if op != "commit" || entry.output || at != entry.bytes.len() {
            return Err("传输不完整".into());
        }
        let data = streams.remove(&id).unwrap();
        drop(streams);
        let args: Value = serde_json::from_slice(&data.bytes).map_err(|_| "无效传输内容")?;
        let method = field(p, "method")?;
        if method == "stream" {
            return Err("无效操作".into());
        }
        let result = self.request(method, &args)?;
        let bytes = serde_json::to_vec(&result).map_err(|e| e.to_string())?;
        if bytes.len() > STREAM {
            return Err("返回数据超限".into());
        }
        let size = bytes.len();
        self.streams.lock().map_err(|_| "传输异常")?.insert(
            id,
            Transfer {
                bytes,
                last: Instant::now(),
                output: true,
            },
        );
        Ok(json!(size))
    }
}
fn pdf(target: &Path, html: &str) -> R<Value> {
    let cleaned = html.replace("<meta charset=\"utf-8\">", "");
    if ext(target) != "pdf" || cleaned.len() > TEXT || cleaned.to_lowercase().contains("<meta") {
        return Err("PDF 内容或目标无效".into());
    }
    let browser = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    ]
    .into_iter()
    .find(|s| Path::new(s).is_file())
    .ok_or("未找到 Edge 或 Chrome")?;
    let dir = tempfile::tempdir().map_err(io)?;
    let src = dir.path().join("page.html");
    let output = dir.path().join("result.pdf");
    fs::write(&src,format!("<!doctype html><meta charset=utf-8><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">{cleaned}")).map_err(io)?;
    let mut cmd = std::process::Command::new(browser);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .args([
            "--headless=new",
            "--no-first-run",
            "--disable-extensions",
            "--disable-background-networking",
            "--no-pdf-header-footer",
        ])
        .arg(format!(
            "--user-data-dir={}",
            dir.path().join("profile").display()
        ))
        .arg(format!("--print-to-pdf={}", output.display()))
        .arg(src)
        .stderr(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .spawn()
        .map_err(io)?;
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(io)? {
            if !status.success() {
                return Err("PDF 生成失败".into());
            }
            break;
        }
        if start.elapsed() > Duration::from_secs(90) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("PDF 生成超时".into());
        }
        std::thread::sleep(Duration::from_millis(80))
    }
    let bytes = read(&output, 128 << 20)?;
    if !bytes.starts_with(b"%PDF-") {
        return Err("无效 PDF 输出".into());
    }
    atomic(target, &bytes)?;
    Ok(json!({"success":true,"path":target}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn export_grants_are_temporary() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("config");
        let target = root.path().join("document.pdf");
        let md = Markdown::new(dir.clone());
        let params = json!({"target":target,"html":"<meta charset=\"utf-8\"><h1>Offline Markdown</h1><p>工作台</p>"});
        assert!(md.request("export/pdf", &params).is_err());
        {
            let mut scope = md.grants.lock().unwrap();
            scope.roots.insert(target.clone(), "export".into());
            md.persist(&scope).unwrap();
        }
        assert!(
            md.request(
                "export/pdf",
                &json!({"target":target,"html":"<meta http-equiv=refresh>"})
            )
            .is_err()
        );
        #[cfg(windows)]
        {
            md.request("export/pdf", &params).unwrap();
            assert!(std::fs::read(&target).unwrap().starts_with(b"%PDF-"));
        }
        assert!(Markdown::new(dir).request("export/pdf", &params).is_err());
    }
}
