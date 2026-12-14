import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb } from 'pdf-lib'
import { dateLabel, kstDay, plan, totals, won, type Quote } from '../src/lib/booking'
import type { Env } from './env'

export async function makePDF(env: Env, q: Quote) {
  const file = await env.ASSETS.fetch(new Request(env.SITE_URL + '/fonts/Pretendard-Regular.ttf'))
  if (!file.ok) throw new Error('Font unavailable')
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle('렛츠코딩라운지 대관 견적서 ' + q.id)
  // Pretendard contains composite Hangul glyphs that fontkit can drop when subsetting.
  const font = await doc.embedFont(await file.arrayBuffer(), { subset: false })
  const ink = rgb(0.08, 0.13, 0.24),
    blue = rgb(0.13, 0.31, 0.9),
    grey = rgb(0.33, 0.39, 0.48),
    line = rgb(0.87, 0.89, 0.94)
  const pages = Math.ceil(q.lines.length / 14)
  const buyer = q.company,
    sum = totals(q.lines)
  for (let i = 0; i < pages; i++) {
    const pg = doc.addPage([595, 842])
    function label(s: string, x: number, y: number, size = 10, color = ink, right = false, max = 505) {
      const width = font.widthOfTextAtSize(s, size)
      const fit = width > max ? (size * max) / width : size
      pg.drawText(s, { font, size: fit, x: right ? x - Math.min(max, width) : x, y: 842 - y, color })
    }
    const rule = (y: number) =>
      pg.drawLine({ start: { x: 42, y: 842 - y }, end: { x: 553, y: 842 - y }, thickness: 0.65, color: line })
    label('렛츠코딩라운지    /    전북 혁신도시', 42, 52, 11, blue)
    label(q.demo ? '테스트용 견적서' : '대관 견적서', 42, 96, 26)
    label(q.id, 553, 74, 11, grey, true)
    label('작성일   ' + dateLabel(kstDay(q.created), true), 553, 96, 10, grey, true)
    rule(115)
    label('공급자', 42, 137, 10, grey)
    label('주식회사 렛츠코딩', 106, 137, 11)
    label('수신 기관', 42, 160, 10, grey)
    label(buyer.company + '  (' + buyer.businessNo + ')', 106, 160, 11, ink, false, 445)
    label('담당자', 42, 182, 10, grey)
    label(buyer.contact + '    ' + buyer.phone, 106, 182, 10)
    label('이메일', 42, 204, 10, grey)
    label(buyer.email, 106, 204, 10, ink, false, 443)
    pg.drawRectangle({ x: 42, y: 842 - 264, width: 511, height: 44, color: rgb(0.93, 0.95, 1) })
    label('총 견적금액  (부가세 포함)', 55, 247, 11, blue)
    label(won(sum.total), 540, 249, 18, blue, true)
    label('이용일', 46, 294, 9, grey)
    label('호실 및 구간', 137, 294, 9, grey)
    label('인원', 302, 294, 9, grey, true)
    label('기본료', 385, 294, 9, grey, true)
    label('주말 할인', 463, 294, 9, grey, true)
    label('공급가액', 549, 294, 9, grey, true)
    rule(305)
    q.lines.slice(i * 14, i * 14 + 14).forEach((l, j) => {
      const y = 322 + j * 23
      label(l.day, 46, y)
      label(l.room + '실   ' + plan[l.period].name + '   ' + plan[l.period].hours, 137, y, 9)
      label(l.people + '명', 302, y, 10, ink, true)
      label(won(l.base), 385, y, 10, ink, true)
      label(l.discount ? '−' + won(l.discount) : '—', 463, y, 10, grey, true)
      label(won(l.net), 549, y, 10, ink, true)
      rule(y + 7)
    })
    if (i === pages - 1) {
      label('공급가액 합계', 359, 656, 10, grey)
      label(won(sum.net), 549, 656, 11, ink, true)
      label('부가세 10%', 359, 679, 10, grey)
      label(won(sum.tax), 549, 679, 11, ink, true)
      label('총 견적금액', 359, 706, 12, blue)
      label(won(sum.total), 549, 706, 14, blue, true)
    }
    rule(738)
    label('견적서 발급 시 일정은 확보되지 않으며, 결제 완료 후 예약이 확정됩니다.', 42, 760, 10, grey)
    label('room.letscoding.kr', 42, 797, 10, blue)
    label(i + 1 + ' / ' + pages, 553, 797, 10, grey, true)
  }
  return doc.save()
}
