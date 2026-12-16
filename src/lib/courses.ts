// Lectures the resident instructors can teach in the lab.
// video is the YouTube id of the preview lecture. While it is empty the card says the preview is being prepared.
export type Course = {
  id: string
  title: string
  summary: string
  audience: string
  length?: string
  steps: string[]
  video: string
  link?: { href: string; label: string }
  tour?: boolean
}
export const courses: Course[] = [
  {
    id: 'tour3d',
    title: '웹에서 둘러보는 3D 공간 투어 만들기',
    summary:
      '이 사이트의 3D 공간 투어를 만든 기술 그대로 배웁니다. 사진과 실측 치수만으로 내 매장·교실·사무실을 웹에 옮깁니다.',
    audience: '공간 운영자 · 웹 제작자',
    steps: [
      '사진과 실측으로 평면도 그리기',
      '벽·가구·모니터를 3D로 세우기',
      '조명을 미리 구워 사실감 더하기',
      '걸어서 둘러보는 동선과 시점 만들기',
      '웹에 올리고 예약 화면과 연결하기',
    ],
    video: '',
    tour: true,
  },
  {
    id: 'homepage',
    title: '내 홈페이지 직접 만들기',
    summary: '랜딩페이지, 상세페이지, 인터넷강의 페이지를 AI와 대화하며 직접 만들고 공개합니다.',
    audience: '소상공인 · 1인 창업자 · 강사',
    steps: [
      '목적과 참고 사이트 정리하기',
      'AI에게 화면을 요청하고 고치는 법',
      '랜딩페이지 만들기',
      '상품·서비스 상세페이지 만들기',
      '인터넷강의 페이지 만들기',
      '모바일 화면 점검과 공개',
    ],
    video: '',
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
    video: '',
  },
  {
    id: 'stack',
    title: '바이브코딩에 필요한 기반 기술',
    summary:
      '코드를 보관하고, 배포하고, 데이터를 저장하고, 내 주소로 연결하는 과정을 처음부터 끝까지 익힙니다.',
    audience: '바이브코딩 입문자',
    steps: [
      'GitHub로 코드 보관하고 되돌리기',
      'Vercel로 배포하기',
      'Supabase로 회원과 데이터 저장하기',
      '도메인 구입과 연결',
      '비밀키와 환경변수 안전하게 다루기',
    ],
    video: '',
  },
  {
    id: 'office',
    title: '엑셀·파워포인트 업무 자동화',
    summary:
      '보낸 메일에서 반복 업무를 찾고, 매달 다시 쓸 수 있는 엑셀 취합 도구와 매출 대시보드를 직접 만듭니다.',
    audience: '직장인',
    length: '7시간 · 7교시 · 실습 8개',
    steps: ['메일 분석', 'PC 기록과 용량', '매출 취합', '대시보드', '파일 분리', '수료증 발급', 'AI 검산'],
    video: '',
    link: { href: 'https://ai.letscoding.kr', label: '7시간 커리큘럼과 실습 예시' },
  },
  {
    id: 'marketing',
    title: '셀프 마케팅 자동화 에이전트',
    summary: '대행사 없이 내 가게를 알리는 글과 이미지를 AI 에이전트가 꾸준히 만들고 올리게 합니다.',
    audience: '소상공인 · 마케팅 담당자',
    steps: [
      '내 고객과 홍보 채널 정리하기',
      '블로그·SNS 글과 이미지 만들기',
      '정해진 요일에 자동으로 발행하기',
      '반응을 모아 주간 보고서 받기',
    ],
    video: '',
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
    video: '',
  },
]
