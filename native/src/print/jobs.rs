use super::*;
use std::ptr::{null, null_mut};
use std::sync::atomic::AtomicBool;
use windows_sys::Win32::{
    Graphics::{Gdi::*, Printing::*},
    Storage::Xps::*,
};
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn error(label: &str) -> String {
    format!("{label}：{}", std::io::Error::last_os_error())
}
fn buf(n: u32) -> R<Vec<usize>> {
    if n == 0 || n > 16 * 1024 * 1024 {
        return Err("打印驱动返回了无效长度".into());
    }
    Ok(vec![0; (n as usize).div_ceil(size_of::<usize>())])
}
// The spooler returns pointers into the supplied allocation. Bound the scan
// even when a driver reports malformed metadata.
fn name(data: &[usize], ptr: *const u16) -> Option<String> {
    let start = data.as_ptr() as usize;
    let end = start + std::mem::size_of_val(data);
    let addr = ptr as usize;
    if addr < start || addr >= end || addr % 2 != 0 {
        return None;
    }
    let chars = unsafe { std::slice::from_raw_parts(ptr, (end - addr) / 2) };
    Some(String::from_utf16_lossy(
        &chars[..chars.iter().position(|c| *c == 0)?],
    ))
}
pub fn printers() -> R<Value> {
    let mut list = vec![];
    // SAFETY: level 4 PRINTER_INFO_4W buffers are aligned and validated below.
    unsafe {
        let mut needed = 0;
        let mut count = 0;
        EnumPrintersW(
            PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS,
            null(),
            4,
            null_mut(),
            0,
            &mut needed,
            &mut count,
        );
        if needed > 0 {
            let mut data = buf(needed)?;
            if EnumPrintersW(
                PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS,
                null(),
                4,
                data.as_mut_ptr().cast(),
                needed,
                &mut needed,
                &mut count,
            ) == 0
            {
                return Err(error("读取打印机失败"));
            }
            if count as usize * size_of::<PRINTER_INFO_4W>() > data.len() * size_of::<usize>() {
                return Err("无效设备数".into());
            }
            let mut n = 0;
            GetDefaultPrinterW(null_mut(), &mut n);
            let mut default = vec![0; n.min(32768) as usize];
            let default =
                if n > 0 && n <= 32768 && GetDefaultPrinterW(default.as_mut_ptr(), &mut n) != 0 {
                    String::from_utf16_lossy(default.split(|v| *v == 0).next().unwrap_or_default())
                } else {
                    String::new()
                };
            for p in
                std::slice::from_raw_parts(data.as_ptr().cast::<PRINTER_INFO_4W>(), count as usize)
            {
                if let Some(s) = name(&data, p.pPrinterName) {
                    list.push(json!({"name":s,"isDefault":s==default}))
                }
            }
        }
    }
    Ok(json!({"printers":list,"workspaces":true}))
}
struct Printer(PRINTER_HANDLE);
impl Drop for Printer {
    fn drop(&mut self) {
        unsafe {
            ClosePrinter(self.0);
        }
    }
}
struct Dc(HDC, bool);
impl Drop for Dc {
    fn drop(&mut self) {
        unsafe {
            if self.1 {
                AbortDoc(self.0);
            }
            DeleteDC(self.0);
        }
    }
}
struct Job {
    id: String,
    printer: String,
    request: String,
    created: u64,
    total: usize,
    cancelled: AtomicBool,
    status: Mutex<(usize, String, String, bool)>,
}
impl Job {
    fn update(&self, state: &str, message: &str, terminal: bool) {
        let mut s = self.status.lock().unwrap();
        if !s.3 {
            s.1 = state.into();
            s.2 = message.into();
            s.3 = terminal
        }
    }
    fn render(&self) {
        self.status.lock().unwrap().0 += 1
    }
    fn snapshot(&self) -> Value {
        let s = self.status.lock().unwrap();
        json!({"id":self.id,"printer":self.printer,"created":self.created,"total":self.total,"rendered":s.0,"state":s.1,"message":s.2,"terminal":s.3})
    }
    fn stopped(&self) -> bool {
        self.cancelled.load(Ordering::Acquire)
    }
}
#[derive(Default)]
pub struct Queue(Mutex<Vec<Arc<Job>>>);
impl Queue {
    pub fn status(&self, id: &str, cancel: bool) -> R<Value> {
        let jobs = self.0.lock().map_err(|_| "任务服务异常")?;
        let job = jobs
            .iter()
            .find(|j| j.id == id)
            .ok_or("任务状态未知，请核对系统队列，勿重复打印")?;
        if cancel {
            job.cancelled.store(true, Ordering::Release);
            job.update("cancelling", "已请求取消，已出纸部分无法撤回", false)
        }
        Ok(job.snapshot())
    }
    pub fn start(&self, p: &Value, plan: Plan, pages: Vec<Page>) -> R<Value> {
        let chosen = field(&p["settings"], "printer")?;
        let request = p["requestId"].as_str().unwrap_or("");
        let mut jobs = self.0.lock().map_err(|_| "任务服务异常")?;
        if !request.is_empty() {
            if let Some(job) = jobs.iter().find(|j| j.request == request) {
                return Ok(job.snapshot());
            }
        }
        if jobs.iter().any(|j| !j.status.lock().unwrap().3) {
            return Err("已有打印任务正在处理中".into());
        }
        if jobs.len() >= 50 {
            jobs.remove(0);
        }
        let job = Arc::new(Job {
            id: id(),
            request: request.into(),
            printer: chosen.into(),
            created: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            total: plan.count(),
            cancelled: AtomicBool::new(false),
            status: Mutex::new((0, "rendering".into(), "正在准备页面".into(), false)),
        });
        let confirmed = p["confirmed"] == true && !request.is_empty();
        let worker = job.clone();
        std::thread::Builder::new()
            .name("cc-print".into())
            .spawn(move || {
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    if std::env::var_os("CC_CR_NO_SPOOL").is_some() {
                        return simulate(&worker, &plan, &pages);
                    }
                    if !confirmed {
                        return Err("尚未确认打印，未提交作业".into());
                    }
                    spool(&worker, &plan, &pages)
                }));
                match outcome {
                    Ok(Ok(())) => {}
                    Ok(Err(e)) => worker.update("failed", &e, true),
                    Err(_) => {
                        worker.update("unknown", "打印服务异常，请检查队列，勿重复提交", true)
                    }
                }
            })
            .map_err(err)?;
        let result = job.snapshot();
        jobs.push(job);
        Ok(result)
    }
}
fn issue(flags: u32) -> Option<&'static str> {
    if flags & 0x40 != 0 {
        Some("打印机缺纸")
    } else if flags & 0x20 != 0 {
        Some("打印机离线")
    } else if flags & 0x400 != 0 {
        Some("需要人工处理")
    } else if flags & 0x200 != 0 {
        Some("打印受阻")
    } else if flags & 0x2 != 0 {
        Some("打印机报错")
    } else if flags & 1 != 0 {
        Some("任务暂停")
    } else {
        None
    }
}
// Only reachable in a process explicitly started with physical spooling disabled.
fn simulate(job: &Job, plan: &Plan, pages: &[Page]) -> R<()> {
    let name = job.printer.as_str();
    let flags = match name {
        "TEST_OFFLINE" => 32,
        "TEST_PAPER" => 64,
        "TEST_ERROR" => 2,
        "TEST_READY" | "TEST_CANCEL" | "TEST_UNKNOWN" => 0,
        _ => return Err("打印机不可用".into()),
    };
    if let Some(reason) = issue(flags) {
        return Err(reason.into());
    }
    for i in 0..plan.count() {
        if name == "TEST_CANCEL" {
            std::thread::sleep(Duration::from_millis(150))
        }
        if job.stopped() {
            job.update("cancelled", "模拟任务已取消", true);
            return Ok(());
        }
        let _ = render::sheet(plan, pages, i % plan.sheets.len(), false)?;
        job.render();
    }
    if name == "TEST_UNKNOWN" {
        job.update("unknown", "状态未知，勿重复提交", true)
    } else {
        job.update("completed", "模拟输出完成", true)
    }
    Ok(())
}
fn spool(job: &Job, plan: &Plan, pages: &[Page]) -> R<()> {
    if !printers()?["printers"]
        .as_array()
        .unwrap()
        .iter()
        .any(|v| v["name"] == job.printer)
    {
        return Err("打印机不可用".into());
    }
    let printer = wide(&job.printer);
    let title = format!("CC Toolbox {}", job.id);
    let title_w = wide(&title);
    // SAFETY: all driver buffers are aligned, sized by the Win32 size query and
    // kept alive for the corresponding calls. Active DCs abort on early return.
    unsafe {
        let mut h = PRINTER_HANDLE::default();
        if OpenPrinterW(printer.as_ptr(), &mut h, null()) == 0 {
            return Err(error("打开打印机失败"));
        }
        let device = Printer(h);
        let bytes = DocumentPropertiesW(null_mut(), h, printer.as_ptr(), null_mut(), null(), 0);
        if bytes < size_of::<DEVMODEW>() as i32 {
            return Err("无法读取驱动配置".into());
        }
        let mut storage = buf(bytes as u32)?;
        let dm = storage.as_mut_ptr().cast::<DEVMODEW>();
        if DocumentPropertiesW(null_mut(), h, printer.as_ptr(), dm, null(), DM_OUT_BUFFER) != 1 {
            return Err(error("读取纸型失败"));
        }
        (*dm).dmFields |= DM_COPIES | DM_ORIENTATION | DM_PAPERSIZE;
        let cfg = &mut (*dm).Anonymous1.Anonymous1;
        cfg.dmCopies = 1;
        cfg.dmOrientation = if plan.w > plan.h { 2 } else { 1 };
        if plan.pixels != 1754 {
            // Negative DMRES_* values let the driver choose a supported DPI.
            cfg.dmPrintQuality = if plan.pixels == 1100 { -1 } else { -4 };
            (*dm).dmFields = ((*dm).dmFields | DM_PRINTQUALITY) & !DM_YRESOLUTION;
        }
        let a = (plan.w.min(plan.h) * 10.).round() as i16;
        let b = (plan.w.max(plan.h) * 10.).round() as i16;
        if (a, b) == (2100, 2970) {
            cfg.dmPaperSize = DMPAPER_A4 as i16;
            (*dm).dmFields &= !(DM_PAPERWIDTH | DM_PAPERLENGTH)
        } else {
            cfg.dmPaperSize = 0;
            cfg.dmPaperWidth = a;
            cfg.dmPaperLength = b;
            (*dm).dmFields |= DM_PAPERWIDTH | DM_PAPERLENGTH
        }
        if DocumentPropertiesW(
            null_mut(),
            h,
            printer.as_ptr(),
            dm,
            dm,
            DM_IN_BUFFER | DM_OUT_BUFFER,
        ) != 1
            || (*dm).Anonymous1.Anonymous1.dmCopies > 1
        {
            return Err("驱动未接受纸张或单份模式".into());
        }
        let dc = CreateDCW(wide("WINSPOOL").as_ptr(), printer.as_ptr(), null(), dm);
        if dc.is_null() {
            return Err(error("创建设备上下文失败"));
        }
        let mut surface = Dc(dc, false);
        let cap = |i: u32| GetDeviceCaps(dc, i as i32);
        let (w, h) = (cap(PHYSICALWIDTH), cap(PHYSICALHEIGHT));
        for (px, dpi, mm) in [(w, cap(LOGPIXELSX), plan.w), (h, cap(LOGPIXELSY), plan.h)] {
            if px <= 0 || dpi <= 0 || (px as f64 * 25.4 / dpi as f64 - mm).abs() > 2. {
                return Err("打印机未接受纸张尺寸或方向".into());
            }
        }
        if job.stopped() {
            job.update("cancelled", "提交前取消", true);
            return Ok(());
        }
        let info = DOCINFOW {
            cbSize: size_of::<DOCINFOW>() as i32,
            lpszDocName: title_w.as_ptr(),
            ..Default::default()
        };
        let queue_id = StartDocW(dc, &info);
        if queue_id <= 0 {
            return Err(error("未能创建打印任务"));
        }
        surface.1 = true;
        for i in 0..plan.count() {
            if job.stopped() {
                job.update("cancelled", "已中止后续输出，已出纸部分无法撤回", true);
                return Ok(());
            }
            let mut img = render::sheet(plan, pages, i % plan.sheets.len(), false)?;
            for p in img.pixels_mut() {
                p.0.swap(0, 2)
            }
            if job.stopped() {
                job.update("cancelled", "已取消后续输出", true);
                return Ok(());
            }
            if StartPage(dc) <= 0 {
                return Err(error("开始打印页失败"));
            }
            let mut bitmap = BITMAPINFO::default();
            let header = &mut bitmap.bmiHeader;
            header.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            header.biWidth = img.width() as i32;
            header.biHeight = -(img.height() as i32);
            header.biPlanes = 1;
            header.biBitCount = 32;
            header.biCompression = BI_RGB;
            let drawn = StretchDIBits(
                dc,
                -cap(PHYSICALOFFSETX),
                -cap(PHYSICALOFFSETY),
                w,
                h,
                0,
                0,
                img.width() as i32,
                img.height() as i32,
                img.as_ptr().cast(),
                &bitmap,
                DIB_RGB_COLORS,
                SRCCOPY,
            );
            if drawn == 0 || drawn == -1 || EndPage(dc) <= 0 {
                return Err(error("打印页面失败，请核对队列"));
            }
            job.render();
        }
        let result = EndDoc(dc);
        surface.1 = false;
        if result <= 0 {
            job.update(
                "unknown",
                "提交结果不明确，请检查系统队列，勿重复提交",
                true,
            );
            return Ok(());
        }
        drop(surface);
        job.update("submitted", "已提交，正在查询队列", false);
        for _ in 0..30 {
            let mut n = 0;
            let q = queue_id as u32;
            GetJobW(device.0, q, 1, null_mut(), 0, &mut n);
            if n < size_of::<JOB_INFO_1W>() as u32 {
                break;
            }
            let mut data = buf(n)?;
            if GetJobW(device.0, q, 1, data.as_mut_ptr().cast(), n, &mut n) == 0 {
                break;
            }
            let state = &*data.as_ptr().cast::<JOB_INFO_1W>();
            if state.JobId != q || name(&data, state.pDocument).as_deref() != Some(&title) {
                break;
            }
            if state.Status & 0x1080 != 0 {
                job.update("completed", "队列报告已完成", true);
                return Ok(());
            }
            if state.Status & 0x100 != 0 {
                job.update("cancelled", "任务已删除", true);
                return Ok(());
            }
            if job.stopped() {
                if SetJobW(device.0, q, 0, null(), JOB_CONTROL_CANCEL) != 0 {
                    job.update("cancelled", "已请求系统取消，请核对出纸情况", true);
                    return Ok(());
                }
                break;
            }
            if let Some(msg) = issue(state.Status) {
                job.update("attention", msg, false)
            }
            std::thread::sleep(Duration::from_millis(500))
        }
        job.update("unknown", "队列无法确认最终状态，请核对后再操作", true)
    }
    Ok(())
}
