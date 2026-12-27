//! Windows x64 offline probe. Only the synthetic 150 x 70 pt fixture is accepted.
use std::ffi::c_void;
use std::ptr::null_mut;
type Handle = *mut c_void;

#[link(name = "pdfium", kind = "raw-dylib")]
unsafe extern "system" {
    fn FPDF_InitLibrary();
    fn FPDF_DestroyLibrary();
    fn FPDF_LoadMemDocument(bytes: *const u8, size: i32, pwd: *const u8) -> Handle;
    fn FPDF_CloseDocument(doc: Handle);
    fn FPDF_GetPageCount(doc: Handle) -> i32;
    fn FPDF_LoadPage(doc: Handle, num: i32) -> Handle;
    fn FPDF_ClosePage(page: Handle);
    fn FPDF_GetPageWidth(page: Handle) -> f64;
    fn FPDF_GetPageHeight(page: Handle) -> f64;
    fn FPDFBitmap_CreateEx(
        width: i32,
        height: i32,
        format: i32,
        pixels: *mut u8,
        stride: i32,
    ) -> Handle;
    fn FPDFBitmap_Destroy(b: Handle);
    fn FPDF_RenderPageBitmap(
        b: Handle,
        page: Handle,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        rotation: i32,
        flags: i32,
    );
}
#[link(name = "winspool.drv", kind = "raw-dylib", modifiers = "+verbatim")]
unsafe extern "system" {
    fn EnumPrintersW(
        flags: u32,
        name: *const u16,
        level: u32,
        data: *mut u8,
        cap: u32,
        needed: *mut u32,
        returned: *mut u32,
    ) -> i32;
}
fn main() {
    let bytes = std::fs::read("dist/cr-print-fixture.pdf").unwrap();
    let mut pixels = vec![255u8; 300 * 140 * 4];
    // SAFETY: bytes and the 4-byte BGRA pixel buffer outlive their native handles.
    // All resources belong to this short-lived probe process. No printer job is submitted.
    unsafe {
        FPDF_InitLibrary();
        let doc = FPDF_LoadMemDocument(
            bytes.as_ptr(),
            i32::try_from(bytes.len()).unwrap(),
            std::ptr::null(),
        );
        assert!(!doc.is_null());
        assert_eq!(FPDF_GetPageCount(doc), 2);
        let page = FPDF_LoadPage(doc, 0);
        assert!(!page.is_null());
        assert_eq!(
            (FPDF_GetPageWidth(page), FPDF_GetPageHeight(page)),
            (150., 70.)
        );
        let bitmap = FPDFBitmap_CreateEx(300, 140, 4, pixels.as_mut_ptr(), 1200);
        assert!(!bitmap.is_null());
        FPDF_RenderPageBitmap(bitmap, page, 0, 0, 300, 140, 0, 0);
        FPDFBitmap_Destroy(bitmap);
        FPDF_ClosePage(page);
        FPDF_CloseDocument(doc);
        FPDF_DestroyLibrary();
        let count = pixels.chunks_exact(4).filter(|p| p[0] > p[2]).count();
        assert!((24000..=24500).contains(&count));
        let (mut n, mut drivers) = (0, 0);
        EnumPrintersW(2 | 4, null_mut(), 4, null_mut(), 0, &mut n, &mut drivers);
        if n > 0 {
            assert!(n < 16 * 1024 * 1024);
            let mut data = vec![0usize; (n as usize).div_ceil(size_of::<usize>())];
            assert_ne!(
                EnumPrintersW(
                    2 | 4,
                    null_mut(),
                    4,
                    data.as_mut_ptr().cast(),
                    n,
                    &mut n,
                    &mut drivers
                ),
                0
            );
        }
        println!("PDFium 2 pages, 150x70 pt, blue pixels={count}, printer queues={drivers}");
    }
}
