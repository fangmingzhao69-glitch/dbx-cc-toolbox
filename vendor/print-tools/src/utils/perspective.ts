import type { Corner } from '@/types'
import { nativePrinting } from './host'

export function outputToSource(corners: Corner[]): number[] {
  if (corners.length !== 4 || corners.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error('请选择有效的四个角点')
  }
  const turns = corners.map((point, index) => {
    const next = corners[(index + 1) % 4]
    const third = corners[(index + 2) % 4]
    return (next.x - point.x) * (third.y - next.y) - (next.y - point.y) * (third.x - next.x)
  })
  if (turns.some(turn => turn <= 0.001)) throw new Error('请按左上、右上、右下、左下依次调整角点')

  const positions = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const equations = positions.flatMap(([u, v], index) => {
    const { x, y } = corners[index]
    return [[u, v, 1, 0, 0, 0, -x * u, -x * v, x], [0, 0, 0, u, v, 1, -y * u, -y * v, y]]
  })
  for (let col = 0; col < 8; col++) {
    let pivot = col
    for (let row = col + 1; row < 8; row++) {
      if (Math.abs(equations[row][col]) > Math.abs(equations[pivot][col])) pivot = row
    }
    if (Math.abs(equations[pivot][col]) < 1e-10) throw new Error('角点过近，请重新调整')
    ;[equations[col], equations[pivot]] = [equations[pivot], equations[col]]
    const divisor = equations[col][col]
    for (let k = col; k <= 8; k++) equations[col][k] /= divisor
    for (let row = 0; row < 8; row++) {
      if (row === col) continue
      const scale = equations[row][col]
      for (let k = col; k <= 8; k++) equations[row][k] -= scale * equations[col][k]
    }
  }
  return equations.map(row => row[8])
}

/** Inverse homography with bilinear sampling, without loading WASM or evaluated code in DBX. */
export async function warp(canvas: HTMLCanvasElement, corners: Corner[]): Promise<HTMLCanvasElement> {
  const native=nativePrinting()
  if(native)return native.warp(canvas,corners)
  const [a, b, c, d, e, f, g, h] = outputToSource(corners)
  const distance = (p: Corner, q: Corner) => Math.hypot(p.x - q.x, p.y - q.y)
  const width = Math.max(distance(corners[0], corners[1]), distance(corners[3], corners[2]))
  const height = Math.max(distance(corners[0], corners[3]), distance(corners[1], corners[2]))
  if (width < 2 || height < 2) throw new Error('校正区域过小，请重新调整角点')
  if (canvas.width * canvas.height > 24_000_000) throw new Error('图像像素过多，请先缩小图像')
  const scale = Math.min(1, Math.sqrt(8_000_000 / (width * height)))
  const out = document.createElement('canvas')
  out.width = Math.max(2, Math.round(width * scale))
  out.height = Math.max(2, Math.round(height * scale))
  const from = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
  const ctx = out.getContext('2d')!
  const result = ctx.createImageData(out.width, out.height)
  const to = result.data
  for (let y = 0; y < out.height; y++) {
    const v = (y + 0.5) / out.height
    for (let x = 0; x < out.width; x++) {
      const u = (x + 0.5) / out.width
      const denominator = g * u + h * v + 1
      const sx = Math.min(canvas.width - 1, Math.max(0, (a * u + b * v + c) / denominator - 0.5))
      const sy = Math.min(canvas.height - 1, Math.max(0, (d * u + e * v + f) / denominator - 0.5))
      const left = Math.floor(sx), top = Math.floor(sy)
      const right = Math.min(canvas.width - 1, left + 1), bottom = Math.min(canvas.height - 1, top + 1)
      const dx = sx - left, dy = sy - top
      const p00 = 4 * (top * canvas.width + left), p10 = 4 * (top * canvas.width + right)
      const p01 = 4 * (bottom * canvas.width + left), p11 = 4 * (bottom * canvas.width + right)
      const offset = 4 * (y * out.width + x)
      for (let channel = 0; channel < 4; channel++) {
        const upper = from[p00 + channel] * (1 - dx) + from[p10 + channel] * dx
        const lower = from[p01 + channel] * (1 - dx) + from[p11 + channel] * dx
        to[offset + channel] = upper * (1 - dy) + lower * dy
      }
    }
    if (y && y % 128 === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
  ctx.putImageData(result, 0, 0)
  return out
}
