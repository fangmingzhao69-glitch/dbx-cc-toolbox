// 文件解析：PDF 拆页 + 图片加载 + 去重 key
import { nanoid } from 'nanoid'
import { nativePrinting } from './host'
import * as pdfjsLib from 'pdfjs-dist'
import { PDF_RASTER_DPI, PRINT_DPI } from '@/units'
import type { ParsedPage } from '@/types'

let workerModule: Promise<unknown> | undefined
const MAX_FILE_BYTES = 256 * 1024 * 1024
const MAX_PDF_PAGES = 120
const MAX_PDF_PIXELS = 96_000_000
const MAX_CANVAS_EDGE = 8192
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
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error(`单个 PDF 最多导入 ${MAX_PDF_PAGES} 页，请先拆分`)
    const out: ParsedPage[] = []
    const pageSizes = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const { width, height } = page.getViewport({ scale: 1 })
      if (!Number.isFinite(width * height) || width <= 0 || height <= 0) throw new Error(`第 ${i} 页尺寸无效`)
      pageSizes.push({ width, height })
    }
    const totalArea = pageSizes.reduce((sum, page) => sum + page.width * page.height, 0)
    // 按整份 PDF 的页尺寸分配渲染像素。较长的文档保留所有内容和物理尺寸。
    const scale = Math.min(PDF_RASTER_DPI / 72, Math.sqrt(MAX_PDF_PIXELS / totalArea))
    for (const [index, { width, height }] of pageSizes.entries()) {
      const i = index + 1
      const page = await pdf.getPage(i)
      const widthMM = (width / 72) * 25.4
      const heightMM = (height / 72) * 25.4
      const vp = page.getViewport({
        scale: Math.min(scale, Math.sqrt(12_000_000 / (width * height)), MAX_CANVAS_EDGE / Math.max(width, height))
      })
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
    const scale = Math.min(1, Math.sqrt(24_000_000 / (img.width * img.height)), MAX_CANVAS_EDGE / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(img.width * scale))
    canvas.height = Math.max(1, Math.floor(img.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return {
      id: nanoid(),
      name: file.name,
      size: file.size,
      width: canvas.width,
      height: canvas.height,
      widthMM: (img.width / PRINT_DPI) * 25.4,
      heightMM: (img.height / PRINT_DPI) * 25.4,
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
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error('文件为空或超过 256 MiB')
  const native=nativePrinting()
  if(native)return native.parse(file)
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
