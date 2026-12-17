// Reads the fields a tax invoice needs out of the text of a 사업자등록증, 사업자등록증명 or
// 고유번호증, whether it came from a PDF's text layer or from OCR. Pure, so it runs in tests.

export type BizFields = { company: string; businessNo: string; ceo: string; address: string }
export const bizKeys = ['company', 'businessNo', 'ceo', 'address'] as const

// A label may be printed with spaces between its letters (대 표 자) and followed by a
// bracketed note (법인명(단체명)).
const label = (word: string) =>
  word
    .split('')
    .map((ch) => (ch === '(' ? '\\(' : ch === ')' ? '\\)' : ch))
    .join('\\s*') + '(?:\\s*\\([^)]{0,12}\\))?'

// Every label on the certificates, so a value stops where the next one starts.
const others = [
  '개업연월일',
  '개업일',
  '생년월일',
  '법인등록번호',
  '주민등록번호',
  '주민(법인)등록번호',
  '주민',
  '사업의종류',
  '업태',
  '종목',
  '본점소재지',
  '발급사유',
  '공동사업자',
  '사업자단위과세적용사업자여부',
  '전자세금계산서전용메일주소',
  '등록번호',
  '사업자등록번호',
  '고유번호',
  '상호',
  '법인명',
  '단체명',
  '대표자',
  '성명',
  '사업장소재지',
  '소재지',
]
const any = '(?:' + others.map(label).join('|') + ')'
// Labels end in a colon, or in a table cell with nothing after them on the line.
const stop = new RegExp('\\s' + any + '(?:\\s*[:：]|\\s|$)')
const leading = new RegExp('^' + any + '(?:\\s*[:：]|\\s|$)')

const patterns: Record<Exclude<keyof BizFields, 'businessNo'>, string[]> = {
  company: ['상호(법인명)', '법인명(단체명)', '법인명', '단체명', '상호'],
  ceo: ['성명(대표자)', '대표자성명', '대표자', '성명'],
  address: ['사업장소재지', '사업장주소', '소재지'],
}

const tidy = (text: string) =>
  text
    .replace(/[|｜_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function valueAfter(lines: string[], words: string[], key: keyof BizFields) {
  for (const word of words) {
    // 소재지 alone must not pick up the head office line.
    const head = new RegExp('(^|[^가-힣])(' + label(word) + ')\\s*[:：;.]?\\s*', '')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const found = head.exec(line)
      if (!found) continue
      if (key === 'address' && /본\s*점\s*$/.test(line.slice(0, found.index + found[1].length))) continue
      let value = line.slice(found.index + found[0].length)
      const cut = stop.exec(' ' + value)
      if (cut) value = value.slice(0, Math.max(0, cut.index - 1))
      // The label sat in one table cell and the value in the next row.
      if (!tidy(value) && lines[i + 1] && !leading.test(lines[i + 1])) value = lines[i + 1]
      // An address can wrap onto lines that carry no label.
      if (key === 'address')
        for (let j = i + 1; j < lines.length && j <= i + 2; j++) {
          const next = lines[j]
          if (!tidy(next) || leading.test(next) || stop.test(' ' + next) || /[:：]/.test(next)) break
          value += ' ' + next
        }
      const clean = tidy(value).replace(/^[:：;.\s]+/, '')
      if (clean) return clean
    }
  }
  return ''
}

// The tenth digit of a business registration number is a check digit.
export function validBusinessNo(no: string) {
  const d = no.replace(/\D/g, '')
  if (d.length !== 10) return false
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5]
  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i]
  sum += Math.floor((Number(d[8]) * 5) / 10)
  return (10 - (sum % 10)) % 10 === Number(d[9])
}
export const formatBusinessNo = (no: string) => {
  const d = no.replace(/\D/g, '')
  return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : no
}

function businessNumber(text: string) {
  // OCR reads dashes as dots, tildes or spaces; 법인등록번호 has 13 digits and is skipped.
  const candidates = [
    ...text.matchAll(/(?<![0-9])([0-9]{3})\s*[-–—~.·]?\s*([0-9]{2})\s*[-–—~.·]?\s*([0-9]{5})(?![0-9])/g),
  ]
    .filter((m) => !/[0-9]{6}\s*-\s*$/.test(text.slice(Math.max(0, m.index - 8), m.index)))
    .map((m) => m[1] + m[2] + m[3])
  const near = /(?:등\s*록\s*번\s*호|고\s*유\s*번\s*호)[^0-9]{0,12}([0-9][0-9\s\-–—~.·]{9,14})/.exec(text)
  const labelled = near?.[1].replace(/\D/g, '').slice(0, 10)
  const pick =
    [labelled, ...candidates].find((no) => no && no.length === 10 && validBusinessNo(no)) ??
    (labelled?.length === 10 ? labelled : candidates[0])
  return pick ? formatBusinessNo(pick) : ''
}

export function parseCertificate(text: string): BizFields {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
  const fields: BizFields = {
    company: valueAfter(lines, patterns.company, 'company'),
    businessNo: businessNumber(lines.join('\n')),
    ceo: valueAfter(lines, patterns.ceo, 'ceo'),
    address: valueAfter(lines, patterns.address, 'address'),
  }
  // OCR leaves spaces inside a person's name (홍 길 동).
  if (/^[가-힣](?:\s[가-힣]){1,4}$/.test(fields.ceo)) fields.ceo = fields.ceo.replace(/\s/g, '')
  // A joint business lists more names than the invoice needs; keep the first.
  fields.ceo = fields.ceo.split(/\s*(?:외\s*\d+\s*명|,)/)[0].trim()
  fields.company = fields.company.replace(/\s*\(?\s*(?:법인|개인)사업자\s*\)?$/, '').slice(0, 60)
  fields.ceo = fields.ceo.slice(0, 30)
  fields.address = fields.address.slice(0, 130)
  return fields
}

// Whether the text came from a certificate at all, so a random photo is not filled in.
export const looksLikeCertificate = (text: string, f: BizFields) =>
  /사\s*업\s*자|고\s*유\s*번\s*호|등\s*록\s*번\s*호/.test(text) &&
  [f.businessNo, f.company, f.ceo].some(Boolean)
