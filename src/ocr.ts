// Reads a business registration certificate in the browser. The file never leaves the
// device: a PDF issued by 홈택스 carries its text, anything else is read with Tesseract.
// Loaded only when a visitor picks a file, so the booking page stays small.
import * as pdfjs from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'
import { looksLikeCertificate, parseCertificate, type BizFields } from './lib/bizcert'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

export type Progress = (text: string) => void
export class ScanError extends Error {
  name = 'ScanError'
}

// Lines of a PDF page, rebuilt from the positions of its text runs.
async function pdfText(page: pdfjs.PDFPageProxy) {
  const content = await page.getTextContent()
  const rows: { y: number; parts: { x: number; s: string }[] }[] = []
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue
    const [x, y] = [item.transform[4], item.transform[5]]
    const row = rows.find((r) => Math.abs(r.y - y) < 3)
    if (row) row.parts.push({ x, s: item.str })
    else rows.push({ y, parts: [{ x, s: item.str }] })
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.s)
        .join(' '),
    )
    .join('\n')
}

async function pdfPage(file: File) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(1)
  const text = await pdfText(page)
  if (/[가-힣]{2}/.test(text) && /[0-9]{3}/.test(text)) return { text }
  // A scanned PDF: draw the page and read it like a photo.
  const viewport = page.getViewport({ scale: 2.5 })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvas, viewport }).promise
  return { canvas }
}

// Large phone photos are slow to read and no clearer; grey and a fixed width help Tesseract.
async function prepared(source: File | HTMLCanvasElement) {
  const image = source instanceof File ? await createImageBitmap(source) : source
  const scale = Math.min(1, 2400 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.filter = 'grayscale(1) contrast(1.25)'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  if ('close' in image) image.close()
  return canvas
}

async function recognize(source: File | HTMLCanvasElement, progress: Progress) {
  progress('글자 인식 준비 중…')
  const worker = await createWorker('kor', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') progress('글자를 읽는 중… ' + Math.round(m.progress * 100) + '%')
    },
  })
  try {
    const { data } = await worker.recognize(await prepared(source))
    return data.text
  } finally {
    await worker.terminate()
  }
}

export async function scanCertificate(file: File, progress: Progress): Promise<BizFields> {
  let text: string
  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      progress('PDF를 여는 중…')
      const page = await pdfPage(file)
      text = page.text ?? (await recognize(page.canvas!, progress))
    } else text = await recognize(file, progress)
  } catch (error) {
    console.warn('scan', error instanceof Error ? error.name : error)
    throw new ScanError('파일을 읽지 못했습니다. JPG·PNG 사진이나 PDF로 다시 올려 주세요.')
  }
  const fields = parseCertificate(text)
  if (!looksLikeCertificate(text, fields))
    throw new ScanError(
      '사업자등록증을 찾지 못했습니다. 글자가 잘 보이도록 정면에서 찍은 사진을 올려 주세요.',
    )
  return fields
}
