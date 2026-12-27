use super::*;
use std::sync::atomic::{AtomicBool, Ordering};
type R<T> = Result<T, String>;
#[derive(Default, Clone, Copy)]
struct Node {
    start: u32,
    end: u32,
    key: u32,
    key_end: u32,
    next: u32,
    count: u32,
}
struct Parser<'a> {
    src: &'a [u8],
    i: usize,
    nodes: Vec<Node>,
    cancel: &'a AtomicBool,
}
impl Parser<'_> {
    fn at(&self) -> u8 {
        self.src.get(self.i).copied().unwrap_or(0)
    }
    fn eat(&mut self, c: u8) -> bool {
        if self.at() == c {
            self.i += 1;
            true
        } else {
            false
        }
    }
    fn ws(&mut self) {
        while matches!(self.at(), b' ' | b'\n' | b'\r' | b'\t') {
            self.i += 1
        }
    }
    fn err<T>(&self) -> R<T> {
        Err(format!("JSON 格式错误，字节位置 {}", self.i + 1))
    }
    fn string(&mut self) -> R<()> {
        if !self.eat(b'"') {
            return self.err();
        }
        while !self.eat(b'"') {
            if self.eat(b'\\') {
                if self.eat(b'u') {
                    for _ in 0..4 {
                        if !self.at().is_ascii_hexdigit() {
                            return self.err();
                        }
                        self.i += 1
                    }
                } else if br#""\/bfnrt"#.contains(&self.at()) {
                    self.i += 1
                } else {
                    return self.err();
                }
            } else if self.at() < 32 {
                return self.err();
            } else {
                self.i += 1
            }
            if self.i % 65536 == 0 && self.cancel.load(Ordering::Relaxed) {
                return Err("已取消".into());
            }
        }
        Ok(())
    }
    fn digits(&mut self) -> R<()> {
        if !self.at().is_ascii_digit() {
            return self.err();
        }
        while self.at().is_ascii_digit() {
            self.i += 1
        }
        Ok(())
    }
    fn value(&mut self, depth: u32, key: u32, key_end: u32) -> R<()> {
        if depth > 256 || self.nodes.len() >= 500000 {
            return Err("超过深度或节点限制".into());
        }
        if self.cancel.load(Ordering::Relaxed) {
            return Err("已取消".into());
        }
        self.ws();
        let n = self.nodes.len();
        let mut node = Node {
            start: self.i as u32,
            key,
            key_end,
            ..Node::default()
        };
        self.nodes.push(node);
        match self.at() {
            c @ (b'{' | b'[') => {
                let end = if c == b'{' { b'}' } else { b']' };
                self.i += 1;
                self.ws();
                if !self.eat(end) {
                    loop {
                        self.ws();
                        let k = self.i as u32;
                        if c == b'{' {
                            self.string()?
                        }
                        let ke = self.i as u32;
                        if c == b'{' {
                            self.ws();
                            if !self.eat(b':') {
                                return self.err();
                            }
                        }
                        self.value(depth + 1, k, ke)?;
                        node.count += 1;
                        self.ws();
                        if self.eat(end) {
                            break;
                        }
                        if !self.eat(b',') {
                            return self.err();
                        }
                    }
                }
            }
            b'"' => self.string()?,
            b't' | b'f' | b'n' => {
                let literal: &[u8] = match self.at() {
                    b't' => b"true",
                    b'f' => b"false",
                    _ => b"null",
                };
                if !self.src[self.i..].starts_with(literal) {
                    return self.err();
                }
                self.i += literal.len()
            }
            _ => {
                self.eat(b'-');
                if !self.eat(b'0') {
                    self.digits()?
                }
                if self.eat(b'.') {
                    self.digits()?
                }
                if self.eat(b'e') || self.eat(b'E') {
                    if !self.eat(b'+') {
                        self.eat(b'-');
                    }
                    self.digits()?
                }
            }
        }
        node.end = self.i as u32;
        node.next = self.nodes.len() as u32;
        self.nodes[n] = node;
        Ok(())
    }
}
pub struct Tree(Vec<Node>);
fn preview(s: &str, n: usize) -> String {
    if s.len() <= n {
        s.to_owned()
    } else {
        format!("{}…", &s[..s.floor_char_boundary(n)])
    }
}
impl Tree {
    pub fn check_script(&self, s: &str) -> R<()> {
        let mut objects = 0;
        for (id, node) in self.0.iter().enumerate() {
            let raw = &s[node.start as usize..node.end as usize];
            let first = raw.as_bytes()[0];
            if matches!(first, b'[' | b'{') {
                objects += 1;
                if objects > 100000 {
                    return Err("筛选对象超过限制".into());
                }
            }
            if first == b'{' {
                let mut names = std::collections::HashSet::new();
                let mut i = id + 1;
                for _ in 0..node.count {
                    let child = self.0[i];
                    let key = serde_json::from_str::<String>(
                        &s[child.key as usize..child.key_end as usize],
                    )
                    .map_err(|_| "字段名无法解码")?;
                    if !names.insert(key) {
                        return Err("包含重复字段，无法安全筛选".into());
                    }
                    i = child.next as usize;
                }
            }
            if first.is_ascii_digit() || first == b'-' {
                let value = raw.parse::<f64>().map_err(|_| "无效数字")?;
                if !value.is_finite() || decimal(raw)? != decimal(&value.to_string())? {
                    return Err("数字无法保真转换为 JavaScript Number".into());
                }
            }
        }
        Ok(())
    }
    pub fn locate(&self, s: &str, id: usize) -> R<Value> {
        let node = self.0.get(id).ok_or("无效节点")?;
        let prefix = &s[..node.start as usize];
        let start = prefix.encode_utf16().count();
        let end = start
            + s[node.start as usize..node.end as usize]
                .encode_utf16()
                .count();
        Ok(json!({"start":start,"end":end}))
    }
    pub fn parse(text: &str, cancel: &AtomicBool) -> R<Self> {
        let mut p = Parser {
            src: text.as_bytes(),
            i: 0,
            nodes: vec![],
            cancel,
        };
        p.value(0, 0, 0)?;
        p.ws();
        if p.i != text.len() {
            return p.err();
        }
        Ok(Self(p.nodes))
    }
    // Align the current page by field name and occurrence, retaining duplicate keys.
    // Fall back to the ordinary drill-down list for wide or mixed records.
    fn grid(&self, s: &str, rows: &[Value]) -> Option<Value> {
        let mut columns = Vec::<(String, usize)>::new();
        let mut body = Vec::new();
        let mut kind = None;
        for row in rows {
            let id = row[2].as_u64()? as usize;
            let rec = self.0[id];
            let tag = s.as_bytes()[rec.start as usize];
            if !matches!(tag, b'{' | b'[') || rec.count > 20 || kind.is_some_and(|v| v != tag) {
                return None;
            }
            kind = Some(tag);
            let mut cells = vec![Value::Null; 20];
            let mut i = id + 1;
            for k in 0..rec.count {
                let n = self.0[i];
                if n.key_end - n.key > 160 {
                    return None;
                }
                let key = if tag == b'[' {
                    format!("[{k}]")
                } else {
                    let raw = &s[n.key as usize..n.key_end as usize];
                    let decoded = serde_json::from_str::<String>(raw).ok()?;
                    serde_json::to_string(&decoded).ok()?
                };
                let occurrence = columns
                    .iter()
                    .enumerate()
                    .filter(|(j, c)| c.0 == key && !cells[*j].is_null())
                    .count();
                let col = columns
                    .iter()
                    .position(|(name, no)| *name == key && *no == occurrence)
                    .unwrap_or_else(|| {
                        columns.push((key, occurrence));
                        columns.len() - 1
                    });
                if col >= 20 {
                    return None;
                }
                let value = &s[n.start as usize..n.end as usize];
                let display = if n.count > 0 {
                    format!(
                        "{} ({})",
                        if value.starts_with('[') {
                            "数组"
                        } else {
                            "对象"
                        },
                        n.count
                    )
                } else {
                    preview(value, 96)
                };
                cells[col] = json!([display, i, n.count]);
                i = n.next as usize;
            }
            body.push(cells);
        }
        if columns.is_empty() {
            return None;
        }
        for row in &mut body {
            row.truncate(columns.len())
        }
        let headers = columns
            .into_iter()
            .map(|(name, no)| {
                if no == 0 {
                    name
                } else {
                    format!("{name} #{}", no + 1)
                }
            })
            .collect::<Vec<_>>();
        Some(json!({"headers":headers,"body":body}))
    }
    pub fn page(&self, s: &str, id: usize, offset: usize) -> R<Value> {
        let node = *self.0.get(id).ok_or("节点不存在")?;
        let mut i = id + 1;
        let mut rows = vec![];
        let total = node.count as usize;
        for k in 0..total.min(offset.saturating_add(100)) {
            let c = self.0[i];
            if k >= offset {
                let key = if c.key == c.key_end {
                    k.to_string()
                } else {
                    preview(&s[c.key as usize..c.key_end as usize], 256)
                };
                let v = &s[c.start as usize..c.end as usize];
                rows.push(json!([
                    key,
                    if c.count > 0 {
                        format!(
                            "{} ({})",
                            if v.starts_with('[') {
                                "数组"
                            } else {
                                "对象"
                            },
                            c.count
                        )
                    } else {
                        preview(v, 1024)
                    },
                    i,
                    c.count,
                    c.start,
                    c.end
                ]));
            }
            i = c.next as usize;
        }
        if total == 0 {
            rows.push(json!([
                "$",
                preview(&s[node.start as usize..node.end as usize], 1024),
                id,
                0,
                node.start,
                node.end
            ]))
        }
        let grid = if total > 0 && s.as_bytes()[node.start as usize] == b'[' {
            self.grid(s, &rows)
        } else {
            None
        };
        Ok(json!({"rows":rows,"total":total,"nodes":self.0.len(),"grid":grid}))
    }
}
fn decimal(s: &str) -> R<(String, i64)> {
    let (sig, exp) = s.split_once(['e', 'E']).unwrap_or((s, "0"));
    let exp = exp.parse::<i32>().map_err(|_| "数字指数过大")? as i64;
    let (integer, fraction) = sig.split_once('.').unwrap_or((sig, ""));
    let digits = format!("{integer}{fraction}");
    let digits = digits.trim_start_matches('-').trim_start_matches('0');
    if digits.is_empty() {
        return Ok((String::new(), 0));
    }
    let trimmed = digits.trim_end_matches('0');
    Ok((
        trimmed.to_string(),
        exp - fraction.len() as i64 + (digits.len() - trimmed.len()) as i64,
    ))
}
pub struct Table(
    Vec<u64>,
    usize,
    &'static str,
    Option<tempfile::NamedTempFile>,
);
pub fn preview_csv(input: impl std::io::Read) -> R<Value> {
    // Keep one record in reserve because the last record may span chunks.
    let mut rows = vec![];
    let mut records = reader(input);
    let mut iter = records.byte_records().peekable();
    while let Some(Ok(row)) = iter.next() {
        if iter.peek().is_none() || rows.len() >= 100 {
            break;
        }
        if row
            .iter()
            .any(|s| s.contains(&0) || std::str::from_utf8(s).is_err())
        {
            return Ok(json!({"rows":[],"total":0,"offset":0}));
        }
        let cells = row
            .iter()
            .take(50)
            .map(|v| {
                std::str::from_utf8(v)
                    .map(|s| preview(s, 48))
                    .map_err(|_| "仅支持 UTF-8".to_owned())
            })
            .collect::<R<Vec<_>>>()?;
        rows.push(cells)
    }
    Ok(json!({"rows":rows,"total":rows.len(),"offset":0}))
}
// The caller has validated the grammar. Copy string and number tokens verbatim.
pub fn pretty(s: &str, limit: usize, cancel: &AtomicBool) -> R<Option<String>> {
    let mut out = String::with_capacity(s.len());
    let mut depth = 0usize;
    let mut inside = false;
    let mut escaped = false;
    let mut previous = ' ';
    let spaces = " ".repeat(516);
    for (i, c) in s.char_indices() {
        if i % 4096 == 0 && cancel.load(Ordering::Relaxed) {
            return Err("已取消".into());
        }
        if inside {
            out.push(c);
            if escaped {
                escaped = false
            } else if c == '\\' {
                escaped = true
            } else if c == '"' {
                inside = false
            }
        } else {
            if c.is_ascii_whitespace() {
                continue;
            }
            let closing = matches!(c, '}' | ']');
            if closing {
                depth -= 1
            }
            let open = matches!(previous, '{' | '[');
            if previous == ',' || open != closing {
                out.push('\n');
                out.push_str(&spaces[..depth * 2]);
            }
            out.push(c);
            if c == ':' {
                out.push(' ')
            }
            if matches!(c, '{' | '[') {
                depth += 1
            }
            inside = c == '"';
            previous = c;
        }
        if out.len() > limit {
            return Ok(None);
        }
    }
    Ok((out != s).then_some(out))
}
pub fn filter_csv(
    input: impl std::io::Read,
    output: impl std::io::Write,
    query: &str,
    token: &AtomicBool,
) -> R<usize> {
    let mut src = reader(input);
    let mut dest = csv::WriterBuilder::new().flexible(true).from_writer(output);
    let mut record = csv::StringRecord::new();
    let mut count = 0;
    while src.read_record(&mut record).map_err(|e| e.to_string())? {
        if token.load(Ordering::Relaxed) {
            return Err("已取消".into());
        }
        if record.iter().any(|cell| cell.contains(query)) {
            dest.write_record(&record).map_err(|e| e.to_string())?;
            count += 1
        }
    }
    dest.flush().map_err(|e| e.to_string())?;
    Ok(count)
}
fn reader<T: std::io::Read>(bytes: T) -> csv::Reader<T> {
    csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .from_reader(bytes)
}
impl Table {
    pub fn source(&self, path: std::path::PathBuf) -> R<std::fs::File> {
        match &self.3 {
            Some(temp) => temp.reopen(),
            None => std::fs::File::open(path),
        }
        .map_err(|e| e.to_string())
    }
    pub fn open(
        mut input: impl std::io::Read + std::io::Seek,
        dir: &std::path::Path,
        cancel: &AtomicBool,
    ) -> R<Self> {
        use encoding_rs::{DecoderResult, GB18030, UTF_16BE, UTF_16LE};
        use std::io::{Seek, Write};
        let mut bom = [0; 3];
        input.read(&mut bom).map_err(|e| e.to_string())?;
        input.rewind().map_err(|e| e.to_string())?;
        let enc = if bom.starts_with(&[255, 254]) {
            UTF_16LE
        } else if bom.starts_with(&[254, 255]) {
            UTF_16BE
        } else {
            match Self::parse(&mut input, cancel) {
                Ok(t) => return Ok(t),
                Err(e) if e == "非 UTF-8" && bom != [239, 187, 191] => {}
                Err(e) => return Err(e),
            }
            input.rewind().map_err(|e| e.to_string())?;
            GB18030
        };
        let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        let mut decoder = enc.new_decoder_with_bom_removal();
        let mut buf = vec![0; 65536];
        let mut out = vec![0; 65536];
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err("已取消".into());
            }
            let n = input.read(&mut buf).map_err(|e| e.to_string())?;
            let mut pos = 0;
            loop {
                let (result, read, written) =
                    decoder.decode_to_utf8_without_replacement(&buf[pos..n], &mut out, n == 0);
                file.write_all(&out[..written]).map_err(|e| e.to_string())?;
                pos += read;
                match result {
                    DecoderResult::InputEmpty => break,
                    DecoderResult::OutputFull => continue,
                    DecoderResult::Malformed(_, _) => {
                        return Err("文件编码不完整，无法无损解码".into());
                    }
                }
            }
            if n == 0 {
                break;
            }
        }
        file.rewind().map_err(|e| e.to_string())?;
        let mut t = Self::parse(&mut file, cancel)?;
        t.2 = enc.name();
        t.3 = Some(file);
        Ok(t)
    }
    pub fn search(&self, mut file: std::fs::File, offset: usize, query: &str) -> R<Value> {
        use std::io::Seek;
        if query.is_empty() || query.len() > 4096 {
            return Err("查询内容必须在 1 至 4096 字节之间".into());
        }
        let mut hits = Vec::new();
        let mut next = offset;
        if let Some(start) = self.0.get(offset) {
            file.seek(std::io::SeekFrom::Start(*start))
                .map_err(|e| e.to_string())?;
            let mut input = reader(file);
            let mut record = csv::StringRecord::new();
            while next - offset < 16384
                && input.read_record(&mut record).map_err(|e| e.to_string())?
            {
                if record.iter().any(|value| value.contains(query)) {
                    hits.push(next)
                }
                next += 1;
                if record.position().unwrap().byte() >= 4 * 1024 * 1024 {
                    break;
                }
            }
            if next == offset {
                return Err("文件内容已变化".into());
            }
        }
        Ok(json!({"hits":hits,"next":next,"total":self.0.len()}))
    }
    pub fn selected(&self, mut file: std::fs::File, indices: &[Value], column: usize) -> R<Value> {
        use std::io::Seek;
        if indices.len() > 100 {
            return Err("请求行数过多".into());
        }
        let mut rows = vec![];
        for v in indices {
            let n = v.as_u64().ok_or("行号无效")? as usize;
            let start = *self.0.get(n).ok_or("行号超出范围")?;
            file.seek(std::io::SeekFrom::Start(start))
                .map_err(|e| e.to_string())?;
            let rec = reader(&mut file)
                .records()
                .next()
                .ok_or("文件内容已变化")?
                .map_err(|e| e.to_string())?;
            rows.push(
                rec.iter()
                    .skip(column)
                    .take(50)
                    .map(|v| preview(v, 48))
                    .collect::<Vec<_>>(),
            )
        }
        Ok(json!({"rows":rows,"columns":self.1,"encoding":self.2}))
    }
    pub fn parse(s: impl std::io::Read, cancel: &AtomicBool) -> R<Self> {
        let mut pos = vec![];
        let mut columns = 0;
        let mut r = reader(s);
        let mut rec = csv::StringRecord::new();
        while r.read_record(&mut rec).map_err(|e| match e.kind() {
            csv::ErrorKind::Utf8 { .. } => "非 UTF-8".to_string(),
            _ => e.to_string(),
        })? {
            columns = columns.max(rec.len());
            if cancel.load(Ordering::Relaxed) {
                return Err("已取消".into());
            }
            if pos.len() >= 4000000 {
                return Err("预览版最多 400 万行".into());
            }
            pos.push(rec.position().unwrap().byte());
        }
        Ok(Self(pos, columns, "UTF-8", None))
    }
    pub fn page(
        &self,
        mut s: impl std::io::Read + std::io::Seek,
        offset: usize,
        column: usize,
    ) -> R<Value> {
        let mut rows = vec![];
        if let Some(start) = self.0.get(offset) {
            s.seek(std::io::SeekFrom::Start(*start))
                .map_err(|e| e.to_string())?;
            for record in reader(s).records().take(100) {
                let rec = record.map_err(|e| e.to_string())?;
                rows.push(
                    rec.iter()
                        .skip(column)
                        .take(50)
                        .map(|v| preview(v, 48))
                        .collect::<Vec<_>>(),
                )
            }
        }
        Ok(json!({"rows":rows,"total":self.0.len(),"columns":self.1,"encoding":self.2}))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn verbatim_format() {
        let c = AtomicBool::new(false);
        let s = r#"{"中文😀":"\\\"{}", "x":[1e+8,{},[]],"x":9007199254740993}"#;
        let a = pretty(s, 1024, &c).unwrap().unwrap();
        assert!(a.contains("1e+8"));
        assert!(a.contains("9007199254740993"));
        assert!(pretty(&a, 1024, &c).unwrap().is_none());
        let tree = Tree::parse(&a, &c).unwrap();
        let pos = tree.locate(&a, 3).unwrap();
        assert_eq!(
            pos["start"],
            a.split("1e+8").next().unwrap().encode_utf16().count()
        );
        assert!(pretty(s, 16, &c).unwrap().is_none());
    }
    #[test]
    fn lexical() {
        let c = AtomicBool::new(false);
        let s = r#"{"名":12345678901234567890,"名":[false,null,1e-8,"\ud800"]}"#;
        let t = Tree::parse(s, &c).unwrap();
        assert_eq!(
            t.page(s, 0, 0).unwrap()["rows"][0][1],
            "12345678901234567890"
        );
        assert_eq!(t.page(s, 2, 0).unwrap()["rows"][2][1], "1e-8");
        for bad in [
            "[1,]",
            "01",
            "1.e3",
            "1e",
            "{bad}",
            "true false",
            "\"\\q\"",
            "[",
            "-",
        ] {
            assert!(Tree::parse(bad, &c).is_err())
        }
    }
    #[test]
    fn grid_alignment() {
        let s = r#"[{"a":1,"a":2,"b":[1]},{"b":null,"a":0}]"#;
        let t = Tree::parse(s, &AtomicBool::new(false)).unwrap();
        let page = t.page(s, 0, 0).unwrap();
        let body = &page["grid"]["body"];
        assert_eq!(body[0][1][0], "2");
        assert_eq!(body[1][0][0], "0");
        assert!(body[1][1].is_null());
        assert_eq!(body[1][2][0], "null");
        assert_eq!(body[0][2][2], 1);
    }
    #[test]
    fn encoded_wide_csv() {
        let dir = tempfile::tempdir().unwrap();
        let text = format!("{}\"中文\n内容\",末尾", "值,".repeat(50));
        let gb = encoding_rs::GB18030.encode(&text).0.into_owned();
        let utf16: Vec<_> = std::iter::once(0xfeff)
            .chain(text.encode_utf16())
            .flat_map(u16::to_le_bytes)
            .collect();
        for bytes in [gb, utf16] {
            let t = Table::open(
                std::io::Cursor::new(bytes),
                dir.path(),
                &AtomicBool::new(false),
            )
            .unwrap();
            let open = || t.source(dir.path().join("unused")).unwrap();
            let page = t.page(open(), 0, 50).unwrap();
            assert_eq!(page["columns"], 52);
            assert_eq!(page["rows"][0], json!(["中文\n内容", "末尾"]));
            assert_eq!(t.search(open(), 0, "内容").unwrap()["hits"], json!([0]));
            assert_eq!(
                t.selected(open(), &[json!(0)], 50).unwrap()["rows"],
                page["rows"]
            );
        }
    }
    #[test]
    fn multiline() {
        let s = "a,b\r\n\"x\ny\",1\r\n末,2";
        let t = Table::parse(s.as_bytes(), &AtomicBool::new(false)).unwrap();
        assert_eq!(
            t.page(std::io::Cursor::new(s), 1, 0).unwrap()["rows"],
            json!([["x\ny", "1"], ["末", "2"]])
        );
    }
}
