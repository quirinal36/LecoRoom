export const siteName = '렛츠코딩 공간대여'

// The operator's public details, shown in the footer and the policies.
// An empty value is left off the screen, so fill in only what is confirmed.
export const venue = {
  address: '전북특별자치도 완주군 이서면 출판로 46-5, 대온빌딩 301호',
  coordinates: '35.8390641,127.0581796',
  parking: '지하 1층과 지하 2층 주차장은 유료예요. 출차 전에 학원에서 주차 등록을 하시면 무료로 출차할 수 있어요.',
}

export const company = {
  name: '주식회사 렛츠코딩',
  service: '렛츠코딩라운지',
  ceo: '이형구',
  businessNo: '377-86-04119',
  mailOrder: '2026-전주덕진-0865',
  address: '전북특별자치도 전주시 덕진구 권삼득로 333, 3층 304-8호',
  phone: '063-714-2536',
  email: 'leehg@letscoding.kr',
  privacyOfficer: '이형구',
}
const labels: [keyof typeof company, string][] = [
  ['ceo', '대표'],
  ['businessNo', '사업자등록번호'],
  ['mailOrder', '통신판매업 신고'],
  ['address', '주소'],
  ['phone', '전화'],
  ['email', '이메일'],
]
export const companyFacts = labels
  .filter(([key]) => company[key])
  .map(([key, label]) => label + ' ' + company[key])
export const policyDate = '2026년 12월 16일'
