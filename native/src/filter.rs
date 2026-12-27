//! Short-lived JavaScript engine. No module loader, IO globals or host objects.
use rquickjs::{Context, Runtime};
use serde_json::{Value, json};
use std::{
    io::{BufRead, Read, Write},
    process::{Command, Stdio},
    time::{Duration, Instant},
};
type R<T> = Result<T, String>;
const RUN: &str = r#"(function(){
  const data=JSON.parse(__input);
  const stringify=JSON.stringify,finite=Number.isFinite;
  const result=Function('data','_',__code)(data,_);
  if(result && typeof result.then==='function')throw Error('不支持异步返回值');
  const text=stringify(result,(k,v)=>{
    if(typeof v==='undefined'||typeof v==='function'||typeof v==='symbol'||typeof v==='bigint'||
      (typeof v==='number'&&!finite(v)))throw Error('返回值无法保真转换为 JSON');
    return v;
  });
  if(text.length>4194304)throw Error('筛选结果超过 4 Mi 字符');
  return text
})()"#;
fn execute() -> R<String> {
    let mut input = std::io::stdin().lock();
    let mut line = String::new();
    input.read_line(&mut line).map_err(|e| e.to_string())?;
    let code: String = serde_json::from_str(&line).map_err(|_| "无效筛选请求")?;
    let mut text = String::new();
    input
        .take(80 * 1024 * 1024)
        .read_to_string(&mut text)
        .map_err(|e| e.to_string())?;
    if code.encode_utf16().count() > 100000 || text.encode_utf16().count() > 20 * 1024 * 1024 {
        return Err("筛选输入或代码超过限制".into());
    }
    let tree = crate::index::Tree::parse(&text, &Default::default())?;
    tree.check_script(&text)?;
    drop(tree);
    let rt = Runtime::new().map_err(|e| e.to_string())?;
    rt.set_memory_limit(128 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    let start = Instant::now();
    rt.set_interrupt_handler(Some(Box::new(move || {
        start.elapsed() >= Duration::from_secs(2)
    })));
    let ctx = Context::full(&rt).map_err(|e| e.to_string())?;
    ctx.with(|c| {
        c.globals()
            .set("__input", text)
            .map_err(|e| e.to_string())?;
        c.globals().set("__code", code).map_err(|e| e.to_string())?;
        c.eval::<(), _>(include_str!("../../ui/assets/lodash.min.js"))
            .map_err(|_| "加载 lodash 失败")?;
        let out = c.eval::<String, _>(RUN).map_err(|_| {
            if start.elapsed() >= Duration::from_secs(2) {
                "脚本运行超时".to_string()
            } else {
                c.catch()
                    .as_exception()
                    .and_then(|e| e.message())
                    .unwrap_or_else(|| "脚本运行失败，请检查语法与返回值".into())
                    .chars()
                    .take(500)
                    .collect()
            }
        })?;
        if out.len() > 16 * 1024 * 1024 {
            return Err("结果过大".into());
        }
        crate::index::Tree::parse(&out, &Default::default())?;
        Ok(out)
    })
}
pub fn worker() {
    let response = match execute() {
        Ok(text) => json!({"text":text}),
        Err(message) => json!({"error":message}),
    };
    let _ = serde_json::to_writer(std::io::stdout().lock(), &response);
}
pub fn evaluate(text: &str, code: &str) -> R<String> {
    if code.is_empty()
        || code.encode_utf16().count() > 100000
        || text.encode_utf16().count() > 20 * 1024 * 1024
    {
        return Err("筛选内容超过限制或脚本为空".into());
    }
    let mut cmd = Command::new(std::env::current_exe().map_err(|e| e.to_string())?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .arg("--cc-filter")
        .env_clear()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    let reader = std::thread::spawn(move || {
        let mut bytes = vec![];
        output
            .take(40 * 1024 * 1024)
            .read_to_end(&mut bytes)
            .map(|_| bytes)
    });
    let sent = writeln!(input, "{}", json!(code)).and_then(|_| input.write_all(text.as_bytes()));
    drop(input);
    let deadline = Instant::now() + Duration::from_secs(6);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = reader.join();
                return Err("脚本进程超时".into());
            }
        }
    }
    sent.map_err(|_| "脚本进程中断")?;
    let bytes = reader
        .join()
        .map_err(|_| "读取脚本响应失败")?
        .map_err(|e| e.to_string())?;
    let result: Value = serde_json::from_slice(&bytes).map_err(|_| "脚本进程异常退出")?;
    if let Some(err) = result["error"].as_str() {
        return Err(err.into());
    }
    Ok(result["text"].as_str().ok_or("结果无效")?.to_owned())
}
