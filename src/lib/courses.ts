// Lectures the resident instructors can teach in the lab.
export type Course = {
  id: string
  title: string
  summary: string
  audience: string
  steps: string[]
}
export const courseFee = 600000
export const courseInfo =
  '데이 대관 시 하루 한 과정(6시간)을 추가할 수 있어요. 강의료는 1~15명 모두 한 팀에 60만 원이며, 부가세 포함 66만 원이에요. 주말 할인은 대관료에만 적용돼요.'
export const courseById = (id: string) => courses.find((c) => c.id === id)
export const courses: Course[] = [
  {
    id: 'homepage',
    title: '내 홈페이지 직접 만들기',
    summary: '바이브코딩에 필요한 기반 기술을 익히고 AI와 함께 내 홈페이지를 만들어 공개합니다.',
    audience: '소상공인 · 1인 창업자 · 강사',
    steps: [
      '홈페이지 목적을 정하고 AI로 첫 화면 만들기',
      '상품·서비스 상세페이지와 인터넷 강의 페이지 만들기',
      'GitHub에 코드 저장하고 이전 버전으로 되돌리기',
      'Supabase로 회원 정보와 데이터 관리하기',
      '환경변수로 비밀키 관리하고 Vercel에 배포하기',
      '도메인 연결하고 모바일 화면 점검하기',
    ],
  },
  {
    id: 'features',
    title: '바이브코딩 웹페이지에 기능 붙이기',
    summary: '만든 페이지가 실제로 돈을 받고 고객에게 연락할 수 있도록 필요한 기능을 하나씩 붙입니다.',
    audience: '홈페이지를 이미 만든 분',
    steps: [
      '온라인 결제 붙이기',
      '문자·알림톡 보내기',
      '본인인증 적용하기',
      '세금계산서·현금영수증 발행하기',
      '테스트 환경에서 실서비스로 전환하기',
    ],
  },
  {
    id: 'office',
    title: '엑셀·파워포인트 업무 자동화',
    summary:
      '여러 엑셀 파일에 흩어진 매출을 취합하고, 차트와 요약을 넣은 파워포인트 보고서를 자동으로 만듭니다.',
    audience: '반복 보고 업무가 많은 직장인',
    steps: [
      '반복 업무를 정리하고 엑셀 원본 데이터 점검하기',
      '여러 파일을 하나로 합치고 중복과 누락 찾기',
      '월별 매출 집계와 대시보드 만들기',
      '파워포인트 보고서 양식과 슬라이드 구성하기',
      '엑셀 표와 차트를 슬라이드에 자동으로 넣기',
      'AI로 수치를 검산하고 다음 달 보고서에 재사용하기',
    ],
  },
  {
    id: 'marketing',
    title: '셀프 마케팅 자동화 에이전트 만들기',
    summary: '대행사 없이 내 가게를 알리는 글과 이미지를 AI 에이전트가 꾸준히 만들고 올리게 합니다.',
    audience: '소상공인 · 마케팅 담당자',
    steps: [
      '내 고객과 홍보 채널 정리하기',
      '블로그·SNS 글과 이미지 만들기',
      '정해진 요일에 자동으로 발행하기',
      '반응을 모아 주간 보고서 받기',
    ],
  },
  {
    id: 'academy',
    title: '학원 업무 시스템 AI 에이전트',
    summary: '출결, 결제, 홍보처럼 매일 반복되는 학원 업무를 AI 에이전트에게 맡기는 시스템을 만듭니다.',
    audience: '학원 원장 · 교습소 운영자',
    steps: [
      '출결 기록과 학부모 알림 자동화',
      '수강료 결제 안내와 미납 관리',
      '모집 홍보 글과 상담 응대 자동화',
      '한 화면에서 보는 운영 현황',
    ],
  },
]
