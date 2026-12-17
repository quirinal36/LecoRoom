import { company, companyFacts, policyDate } from './lib/company'

const reach = [company.phone, company.email].filter(Boolean).join(' · ')

export function Terms() {
  return (
    <div className="policy">
      <p>
        {company.name}(이하 “회사”)가 운영하는 {company.service} 실습실 대관 서비스의 이용 기준입니다.
      </p>
      <h3>1. 예약과 결제</h3>
      <ul>
        <li>예약은 오늘부터 60일 뒤까지의 날짜에 대해 받으며, 실습실 한 곳을 구간 단위로 통째로 빌립니다.</li>
        <li>견적서 발급만으로는 일정이 확보되지 않습니다. 결제가 완료되어야 예약이 확정됩니다.</li>
        <li>
          결제를 시작하면 선택한 구간을 최대 10분 동안 확보하며, 그 안에 결제하지 않으면 자동으로 풀립니다.
        </li>
        <li>요금은 부가세를 포함한 금액이며 토·일요일에는 10% 할인을 적용합니다.</li>
      </ul>
      <h3>2. 취소와 환불</h3>
      <ul>
        <li>결제 전 예약은 ‘내 예약’에서 바로 취소할 수 있습니다.</li>
        <li>이용일 하루 전까지 취소를 신청하면 결제 금액의 100%를 환불합니다.</li>
        <li>이용일 당일에는 취소와 환불이 불가능합니다.</li>
        <li>여러 날짜를 한 번에 결제한 예약은 첫 번째 이용일을 기준으로 합니다.</li>
        <li>
          결제를 마친 예약은 ‘내 예약’에서 취소를 신청하면 회사가 확인한 뒤 처리하며, 환불은 결제한 수단으로
          돌려드립니다.
        </li>
      </ul>
      <h3>3. 시설 이용</h3>
      <ul>
        <li>예약한 구간의 시작과 종료 시각을 지켜 주세요. 정리와 퇴실은 이용 시간 안에 마칩니다.</li>
        <li>실습실 정원은 최대 15명이며 PC와 장비는 대관료에 포함됩니다.</li>
        <li>이용 중 시설이나 장비가 파손·분실되면 이용자가 복구 비용을 부담할 수 있습니다.</li>
        <li>PC에 남긴 자료는 보관하지 않습니다. 필요한 자료는 퇴실 전에 직접 옮겨 주세요.</li>
      </ul>
      <h3>4. 증빙</h3>
      <ul>
        <li>카드 매출전표, 전자세금계산서, 현금영수증 가운데 결제 단계에서 선택한 증빙을 발급합니다.</li>
      </ul>
      <h3>5. 문의</h3>
      <p>
        {company.name}
        {reach && ' · ' + reach}
      </p>
      <p className="notice">시행일 {policyDate}</p>
    </div>
  )
}

export function Privacy() {
  return (
    <div className="policy">
      <p>
        {company.name}(이하 “회사”)는 실습실 대관 예약을 처리하는 데 필요한 최소한의 개인정보만 수집하고, 아래
        기준에 따라 처리합니다.
      </p>
      <h3>1. 수집하는 항목과 목적</h3>
      <table>
        <thead>
          <tr>
            <th>구분</th>
            <th>항목</th>
            <th>목적</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>간편 로그인</th>
            <td>카카오·Google 계정 식별값, 이름(닉네임), 이메일(Google)</td>
            <td>본인 확인, 내 예약 조회</td>
          </tr>
          <tr>
            <th>견적서</th>
            <td>기관명, 사업자등록번호, 담당자명, 전화번호, 이메일</td>
            <td>견적서 작성과 전송</td>
          </tr>
          <tr>
            <th>예약·결제</th>
            <td>담당자명, 휴대전화 번호, 결제 내역</td>
            <td>예약 확정, 이용 안내 알림, 취소·환불 처리</td>
          </tr>
          <tr>
            <th>증빙 발급</th>
            <td>상호, 사업자등록번호, 대표자명, 사업장 주소, 담당자 연락처와 이메일</td>
            <td>전자세금계산서·현금영수증 발급</td>
          </tr>
        </tbody>
      </table>
      <p>카드 번호 등 결제 수단 정보는 결제대행사가 직접 처리하며 회사는 저장하지 않습니다.</p>
      <p>
        세금계산서 신청 시 올린 사업자등록증 파일은 이용자의 브라우저 안에서만 글자를 읽는 데 쓰이며 회사로
        전송하거나 저장하지 않습니다. 회사는 확인을 마친 위 항목만 받습니다.
      </p>
      <h3>2. 보유 기간</h3>
      <ul>
        <li>계약·청약철회, 대금 결제와 재화 공급에 관한 기록: 5년 (전자상거래법)</li>
        <li>소비자 불만 또는 분쟁 처리에 관한 기록: 3년 (전자상거래법)</li>
        <li>세금계산서 등 거래 증빙: 5년 (국세기본법·부가가치세법)</li>
        <li>그 밖의 정보는 목적을 달성하거나 삭제를 요청하시면 지체 없이 파기합니다.</li>
      </ul>
      <h3>3. 처리 위탁과 국외 이전</h3>
      <table>
        <thead>
          <tr>
            <th>수탁자</th>
            <th>업무</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>토스페이먼츠</th>
            <td>결제 처리</td>
          </tr>
          <tr>
            <th>SOLAPI</th>
            <td>예약 확정·이용일 알림(알림톡·문자) 발송</td>
          </tr>
          <tr>
            <th>바로빌</th>
            <td>전자세금계산서·현금영수증 발급</td>
          </tr>
          <tr>
            <th>Resend (미국)</th>
            <td>견적서 이메일 발송</td>
          </tr>
          <tr>
            <th>Cloudflare (미국 등)</th>
            <td>서비스 운영과 데이터 보관</td>
          </tr>
        </tbody>
      </table>
      <p>회사는 위 경우와 법령에 따른 요청 외에는 개인정보를 제3자에게 제공하지 않습니다.</p>
      <h3>4. 이용자의 권리</h3>
      <p>
        이용자는 언제든지 자신의 개인정보 열람·정정·삭제·처리 정지를 요청할 수 있으며, 회사는 법령이 정한 기간
        안에 조치합니다. 법령에 따라 보관해야 하는 정보는 해당 기간이 지난 뒤 파기합니다.
      </p>
      <h3>5. 쿠키</h3>
      <p>로그인 유지와 견적서 조회를 위한 필수 쿠키만 사용하며, 광고·분석용 쿠키는 사용하지 않습니다.</p>
      <h3>6. 개인정보 보호책임자</h3>
      <p>
        {company.privacyOfficer || company.name}
        {reach && ' · ' + reach}
      </p>
      <p className="notice">시행일 {policyDate}</p>
    </div>
  )
}

export function Footer({ demo, open }: { demo: boolean; open: (page: 'terms' | 'privacy') => void }) {
  return (
    <footer className="wrap">
      <div className="row">
        <b>{company.name}</b>
        <nav>
          <button onClick={() => open('terms')}>운영 정책</button>
          <button onClick={() => open('privacy')}>
            <b>개인정보처리방침</b>
          </button>
        </nav>
      </div>
      {companyFacts.length > 0 && <p>{companyFacts.join('　|　')}</p>}
      <p>
        © {company.name} · {company.service}
        {demo && '　·　로컬 테스트 환경'}
      </p>
    </footer>
  )
}
