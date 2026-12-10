// 文件解析：PDF 拆页 + 图片加载 + 去重 key
import { nanoid } from 'nanoid'
import * as pdfjsLib from 'pdfjs-dist'
import { PDF_RASTER_DPI, PRINT_DPI } from '@/units'
import type { ParsedPage } from '@/types'

let workerModule: Promise<unknown> | undefined
async function ensurePdfRenderer() {
  // The PDF.js in-process worker loads as a local ES module under DBX CSP.
  workerModule ??= import('pdfjs-dist/build/pdf.worker.min.mjs').then(module => {
    Object.assign(globalThis, { pdfjsWorker: module })
  }).catch(error => { workerModule = undefined; throw error })
  await workerModule
}

export function dedupKey(f: File): string {
  return `${f.name}_${f.size}`
}

async function parsePdf(file: File): Promise<ParsedPage[]> {
  await ensurePdfRenderer()
  const buf = await file.arrayBuffer()
  const task = pdfjsLib.getDocument({ data: buf, isEvalSupported: false, useWorkerFetch: false, useSystemFonts: true })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 60) throw new Error('单个 PDF 最多导入 60 页，请先拆分')
    const out: ParsedPage[] = []
    // PDF 页尺寸使用 point，72 point 等于 1 英寸
    const scale = PDF_RASTER_DPI / 72
    let usedPixels = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      // 物理尺寸：取 scale=1 的视口（72 DPI），换算成 mm
      const baseVp = page.getViewport({ scale: 1 })
      const widthMM = (baseVp.width / 72) * 25.4
      const heightMM = (baseVp.height / 72) * 25.4

      const vp = page.getViewport({ scale: Math.min(scale, Math.sqrt(12_000_000 / (baseVp.width * baseVp.height))) })
      usedPixels += Math.ceil(vp.width) * Math.ceil(vp.height)
      if (usedPixels > 60_000_000) throw new Error('PDF 渲染后的图像过大，请按页拆分后导入')
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(vp.width)
      canvas.height = Math.ceil(vp.height)
      const ctx = canvas.getContext('2d')!
      try { await page.render({ canvasContext: ctx, viewport: vp }).promise }
      finally { page.cleanup() }
      out.push({
        id: nanoid(),
        name: `${file.name}#${i}`,
        size: file.size,
        width: canvas.width,
        height: canvas.height,
        widthMM,
        heightMM,
        bitmap: canvas,
        rotation: 0,
        mime: 'pdf'
      })
    }
    return out
  } finally { await task.destroy() }
}

async function parseImage(file: File): Promise<ParsedPage> {
  // 始终保留原始分辨率位图；物理尺寸按 PRINT_DPI 由像素换算
  const img = await createImageBitmap(file)
  try {
    if (img.width * img.height > 24_000_000) throw new Error('单张图片像素过多，请先缩小图像')
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return {
      id: nanoid(),
      name: file.name,
      size: file.size,
      width: canvas.width,
      height: canvas.height,
      widthMM: (canvas.width / PRINT_DPI) * 25.4,
      heightMM: (canvas.height / PRINT_DPI) * 25.4,
      bitmap: canvas,
      rotation: 0,
      mime: file.type.includes('png') ? 'png' : 'jpg'
    }
  } finally {
    img.close?.()
  }
}

/** 统一入口：自动识别类型 */
export async function parseFile(file: File): Promise<ParsedPage[]> {
  if (!file.size || file.size > 64 * 1024 * 1024) throw new Error('文件为空或超过 64 MiB')
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return parsePdf(file)
  }
  if (
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    file.type.startsWith('image/')
  ) {
    return [await parseImage(file)]
  }
  throw new Error('不支持的文件类型')
}

/** 应用旋转到 bitmap（旋转后替换原图） */
export function applyRotation(page: ParsedPage): HTMLCanvasElement {
  if (page.rotation === 0) return page.bitmap
  const { width, height } = page
  const swap = page.rotation === 90 || page.rotation === 270
  const out = document.createElement('canvas')
  out.width = swap ? height : width
  out.height = swap ? width : height
  const ctx = out.getContext('2d')!
  ctx.translate(out.width / 2, out.height / 2)
  ctx.rotate((page.rotation * Math.PI) / 180)
  ctx.drawImage(page.bitmap, -width / 2, -height / 2)
  page.width = out.width
  page.height = out.height
  // 物理尺寸同步互换
  if (swap) {
    const w = page.widthMM
    page.widthMM = page.heightMM
    page.heightMM = w
  }
  page.bitmap = out
  page.rotation = 0
  return out
}
