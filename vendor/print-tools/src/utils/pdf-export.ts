// PDF 导出：基于 pdf-lib 直接吃 layout() 的 mm 坐标
import { PDFDocument, PDFPage, degrees, type PDFImage } from 'pdf-lib'
import { A4_H_MM, A4_W_MM, PRINT_DPI } from '@/units'
import { buildWatermarkCanvas, toGrayscale } from '@/utils/canvas-helpers'
import type { ColorMode, LayoutPage, Orientation } from '@/types'

/** 水印覆盖参数（与预览共用同一份配置） */
export interface PdfWatermark {
  text: string
  fontSizeRatio: number
  opacity: number
  color: string
}

async function pngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('无法编码页面图像')), 'image/png')
  })
  return new Uint8Array(await blob.arrayBuffer())
}

export async function exportPdf(
  pages: LayoutPage[],
  orientation: Orientation,
  watermark?: PdfWatermark,
  { colorMode = 'color', copies = 1 }: { colorMode?: ColorMode; copies?: number } = {}
): Promise<Blob> {
  const pdf = await PDFDocument.create()
  const [wMM, hMM] = orientation === 'portrait' ? [A4_W_MM, A4_H_MM] : [A4_H_MM, A4_W_MM]

  // 水印：按 PRINT_DPI 生成透明 PNG，整页铺满（pdf-lib 无法直接写中文）
  let wmPng: Awaited<ReturnType<typeof pdf.embedPng>> | null = null
  if (watermark && watermark.text.trim()) {
    const wPx = Math.ceil(wMM * (PRINT_DPI / 25.4))
    const hPx = Math.ceil(hMM * (PRINT_DPI / 25.4))
    const wmCanvas = buildWatermarkCanvas(
      wPx,
      hPx,
      watermark.text,
      watermark.fontSizeRatio,
      watermark.opacity,
      watermark.color
    )
    wmPng = await pdf.embedPng(await pngBytes(colorMode === 'bw' ? toGrayscale(wmCanvas) : wmCanvas))
  }

  const images = new WeakMap<HTMLCanvasElement, PDFImage>()
  for (const layoutPage of pages) {
    const pdfPage = pdf.addPage([wMM, hMM])
    for (const item of layoutPage.items) {
      let png = images.get(item.bitmap)
      if (!png) {
        png = await pdf.embedPng(await pngBytes(colorMode === 'bw' ? toGrayscale(item.bitmap) : item.bitmap))
        images.set(item.bitmap, png)
      }
      // pdf-lib 原点在左下
      pdfPage.drawImage(png, {
        x: item.xMM,
        y: hMM - item.yMM - item.renderHMM,
        width: item.renderWMM,
        height: item.renderHMM,
        rotate: item.rotation ? degrees(item.rotation) : undefined
      })
    }
    // 水印最后叠加在最上层
    if (wmPng) {
      pdfPage.drawImage(wmPng, { x: 0, y: 0, width: wMM, height: hMM })
    }
  }
  // 按份装订，复用第一份的图像和页面内容。
  const originals = pdf.getPages()
  for (let copy = 1; copy < copies; copy++) {
    for (const original of originals) {
      const node = original.node.clone(pdf.context)
      pdf.addPage(PDFPage.of(node, pdf.context.register(node), pdf))
    }
  }
  const bytes = await pdf.save()
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/**
 * 触发文件保存。
 * 保留旧函数名以兼容既有调用；实际能力走宿主适配层：
 * DBX 桌面端走原生保存对话框（fileTransfer），Web 走浏览器下载。
 */
export async function downloadBlob(
  blob: Blob,
  filename: string
): Promise<{ saved: boolean; cancelled: boolean }> {
  const { saveBlob } = await import('@/utils/host')
  return saveBlob(blob, filename)
}
