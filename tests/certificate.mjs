// A made-up business registration certificate, as a PDF with a text layer and as a photo,
// for the tax invoice upload in the browser tests.
import { PDFDocument } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { readFile, writeFile } from 'node:fs/promises'

export const sample = {
  company: '주식회사 테스트교육',
  businessNo: '123-81-12341',
  ceo: '김테스트',
  address: '전북특별자치도 전주시 덕진구 기린대로 100, 3층',
}
const lines = [
  ['사 업 자 등 록 증', 20],
  ['(법인사업자)', 12],
  ['등록번호 : ' + sample.businessNo, 14],
  ['법인명(단체명) : ' + sample.company, 13],
  ['대 표 자 : ' + sample.ceo, 13],
  ['개 업 연 월 일 : 2020 년 03 월 02 일     법인등록번호 : 110111-1234567', 13],
  ['사업장 소재지 : ' + sample.address, 13],
  ['사업의 종류 : 업태 서비스업   종목 교육서비스', 13],
]

export async function certificatePDF(path) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(
    await readFile('node_modules/pretendard/dist/public/static/alternative/Pretendard-Regular.ttf'),
    { subset: true },
  )
  const page = doc.addPage([595, 842])
  let y = 760
  for (const [text, size] of lines) {
    page.drawText(text, { x: 60, y, size, font })
    y -= 40
  }
  await writeFile(path, await doc.save())
  return path
}

export async function certificatePhoto(browser, path) {
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } })
  await page.setContent(
    '<body style="font-family:sans-serif;padding:40px;background:#fff">' +
      lines.map(([t, s]) => `<p style="font-size:${s * 1.6}px;margin:0 0 22px">${t}</p>`).join('') +
      '</body>',
  )
  await page.screenshot({ path })
  await page.close()
  return path
}
