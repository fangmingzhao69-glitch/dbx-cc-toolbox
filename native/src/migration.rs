//! v0.2.x is immutable. Only a verified staging tree is renamed into service.
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};
fn save(path: &Path, data: &[u8]) -> io::Result<()> {
    let mut f = File::create_new(path)?;
    f.write_all(data)?;
    f.sync_all()?;
    if fs::read(path)? != data {
        return Err(io::Error::other("迁移后数据校验失败"));
    }
    Ok(())
}
fn source(
    root: &Path,
    key: &str,
    limit: u64,
    warnings: &mut Vec<String>,
) -> io::Result<Option<Vec<u8>>> {
    let file = root.join(key);
    if !file.try_exists()? {
        return Ok(None);
    }
    let m = fs::symlink_metadata(&file)?;
    if !m.is_file() || m.len() > limit || !file.canonicalize()?.starts_with(root.canonicalize()?) {
        warnings.push(format!("{key} 未导入，原件保留"));
        return Ok(None);
    }
    Ok(Some(fs::read(file)?))
}
fn parse(bytes: &[u8], label: &str, warnings: &mut Vec<String>) -> Value {
    serde_json::from_slice(bytes.strip_prefix(&[239, 187, 191]).unwrap_or(bytes)).unwrap_or_else(
        |_| {
            warnings.push(format!("{label} 无法解析，原件保留"));
            Value::Null
        },
    )
}
pub fn prepare(root: &Path) -> io::Result<PathBuf> {
    let base = root.join("cr");
    fs::create_dir_all(&base)?;
    let dir = base.join("v1");
    if dir.join("migration.json").is_file() {
        return Ok(dir);
    }
    let gate = File::options()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(base.join("migration.lock"))?;
    gate.lock()?;
    if dir.join("migration.json").is_file() {
        return Ok(dir);
    }
    if dir.exists() {
        return Err(io::Error::other("新数据目录不完整，保留现场避免覆盖"));
    }
    let tmp = tempfile::Builder::new()
        .prefix("import-")
        .tempdir_in(&base)?;
    let dest = tmp.path();
    let mut warnings = Vec::new();
    let mut tabs = Vec::new();
    let mut active = String::new();
    let mut prefs = Value::Null;
    if let Some(b) = source(root, "ui-storage.json", 2 << 20, &mut warnings)? {
        prefs = parse(&b, "工作台偏好", &mut warnings);
    }
    if let Some(b) = source(root, "json-workbench/session.json", 40 << 20, &mut warnings)? {
        let session = parse(&b, "JSON 会话", &mut warnings);
        if let Some(items) = session["tabs"].as_array() {
            for (i, t) in items.iter().take(50).enumerate() {
                let Some(text) = t["text"].as_str() else {
                    warnings.push(format!("第 {} 个 JSON 页签正文损坏，已跳过", i + 1));
                    continue;
                };
                let id = if i == 0 {
                    "json".into()
                } else {
                    format!("json_{i:016x}")
                };
                save(&dest.join(format!("{id}-1.txt")), text.as_bytes())?;
                if t["id"] == session["activeId"] {
                    active = id.clone()
                }
                let title = t["title"]
                    .as_str()
                    .unwrap_or("JSON")
                    .chars()
                    .take(80)
                    .collect::<String>();
                tabs.push(json!({"id":id,"tool":"json","title":title,"ratio":t["splitRatio"].as_f64().unwrap_or(45.)}));
                let view = json!({"selection":t["editorSelection"],"top":t["editorScrollTop"],"gridTop":t["gridScrollTop"],"gridLeft":t["gridScrollLeft"],"code":t["filterCode"]});
                save(
                    &dest.join(format!("{id}.view.json")),
                    &serde_json::to_vec(&view)?,
                )?;
            }
            if items.len() > 50 {
                warnings.push("JSON 页签超过 50 个，超出部分保留在原件".into())
            }
        } else if !session.is_null() {
            warnings.push("JSON 会话缺少页签，原件保留".into())
        }
    }
    let split = &prefs["cc-toolbox-spliteditor"];
    if split.is_object() {
        for side in ["left", "right"] {
            if let Some(text) = split[side]["text"].as_str() {
                save(&dest.join(format!("{side}-1.txt")), text.as_bytes())?
            }
        }
        tabs.push(json!({"id":"split","tool":"split","title":"拆分编辑器","ratio":split["ratio"],"sync":split["sync"],"mirror":split["mirror"]}));
        if prefs["cc-toolbox-tool"] == "spliteditor" {
            active = "split".into()
        }
    }
    if let Some(b) = source(root, "dbf-connections.json", 4 << 20, &mut warnings)? {
        let raw = parse(&b, "DBF 连接", &mut warnings);
        let mut entries = json!({});
        if let Some(map) = raw.as_object() {
            for (id, v) in map {
                let kind = if v["source"] == "folder" {
                    "folder"
                } else {
                    "file"
                };
                if let Some(path) = v[kind].as_str().filter(|s| Path::new(s).is_absolute()) {
                    // An upgraded connection must be reconnected to enable writing.
                    entries[id] = json!({"source":kind,"path":path,"encoding":v["encoding"].as_str().unwrap_or("auto"),"allowWrite":false,"generation":"imported"});
                } else {
                    warnings.push("无效 DBF 路径已跳过，请重新连接".into())
                }
            }
        }
        save(
            &dest.join("dbf-connections.json"),
            &serde_json::to_vec(&entries)?,
        )?;
    }
    let md = dest.join("markdown-editor");
    fs::create_dir(&md)?;
    for name in ["settings.json", "session.json", "chosen-paths.json"] {
        let rel = format!("markdown-editor/{name}");
        if let Some(b) = source(
            root,
            &rel,
            if name == "session.json" {
                32 << 20
            } else {
                1 << 20
            },
            &mut warnings,
        )? {
            let mut data = parse(&b, &rel, &mut warnings);
            if !data.is_object() {
                continue;
            }
            if name == "chosen-paths.json" {
                data.as_object_mut().unwrap().retain(|k, v| {
                    Path::new(k).is_absolute() && matches!(v.as_str(), Some("document" | "folder"))
                });
                save(&md.join(name), &serde_json::to_vec(&data)?)?
            } else {
                save(&md.join(name), &b)?
            }
        }
    }
    if active == "split" && tabs.len() > 50 {
        tabs.rotate_right(1)
    }
    if tabs.len() > 50 {
        tabs.truncate(50);
        warnings.push("超过 50 个页签的正文可在恢复草稿中找回".into())
    }
    let info = json!({"version":1,"tabs":tabs,"active":active,"warnings":warnings,"tool":prefs["cc-toolbox-tool"]});
    save(&dest.join("migration.json"), &serde_json::to_vec(&info)?)?;
    fs::rename(dest, &dir)?;
    Ok(dir)
}
