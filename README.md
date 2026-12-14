# 렛츠코딩라운지

전북 혁신도시 AI 실습실 두 곳의 [대관 예약 사이트](https://room.letscoding.kr/)다. React와 TypeScript로 만든 화면과 Hono API를 하나의 Cloudflare Worker에서 제공한다. 예약과 인증은 D1에 저장한다.

## 로컬 실행

Node.js 22.19 이상과 npm을 사용한다. 저장소 루트에서 아래 명령을 실행하고 [로컬 예약 화면](http://127.0.0.1:8787)을 연다.

```sh
npm ci
npm run dev
```

`dev`는 로컬 D1 마이그레이션, 화면 빌드와 Wrangler 실행을 순서대로 처리한다. 화면 소스를 변경한 경우 새 터미널에서 `npm run build`를 실행하고 브라우저를 새로고침한다. Worker 소스는 자동으로 반영된다.

- 키 없이 확인하려면 **토요일 → B실 이브닝 → 견적서 작성**을 선택한다. 세전 150,000원에 주말 할인 15,000원과 부가세 13,500원을 반영해 148,500원이 된다.
- 예시 정보로 견적서를 만들고 인쇄, PDF 다운로드, 전송 테스트를 진행한다. 견적서는 일정을 점유하지 않는다.
- **이 견적으로 예약하기 → 로컬 테스트 로그인 → 전자세금계산서**에서 다섯 항목이 채워지는지 확인한다. 휴대전화와 대표자명, 주소를 확인하고 테스트 결제를 진행한다.
- 내 예약에서 테스트 예약을 취소하면 다시 예약할 수 있다. 테스트 계정에서는 운영 관리 메뉴로 내부 수업 구간도 차단·해제할 수 있다.
- 로컬 데이터는 `.wrangler/state`에 남는다. 실명과 실제 연락처는 테스트에 사용하지 않는다. 로컬 데모는 루프백 주소와 `LOCAL_DEMO=true` 두 조건이 모두 필요하며 외부로 결제·메일·알림·증빙을 보내지 않는다.

## 코드와 검증

| 위치 | 내용 |
| --- | --- |
| [src/lib/booking.ts](src/lib/booking.ts) | 서울 시간으로 오늘부터 60일 뒤까지, 나잇의 실제 입실일, 일요일 B실, 주말 할인과 부가세 계산 |
| [src](src) | 반응형 달력, 여러 구간 선택, 인원, 기관 견적서, 결제, 내 예약과 운영 관리 |
| [worker/index.ts](worker/index.ts) | API 라우팅, 요청 출처 확인, 관리자와 본인 권한 |
| [migrations](migrations) | Better Auth, 견적, 주문, 호실 점유와 후속 작업 스키마 |
| [worker/store.ts](worker/store.ts) | 날짜·호실·구간 기본키와 D1 batch로 동시에 한 주문만 점유 |
| [worker/quotes.ts](worker/quotes.ts) · [worker/pdf.ts](worker/pdf.ts) | 비회원용 HttpOnly 쿠키 검증, 견적 내용 보존, 한글 PDF 생성 및 이메일 접수 |
| [worker/payments.ts](worker/payments.ts) · [worker/jobs.ts](worker/jobs.ts) | 토스 승인·조회, 알림과 증빙 작업 처리 |
| [PLAN.md](PLAN.md) · [기존 시안](output/LecoRoom-preview.html) | 제품 기획과 초기 독립형 시안. 실행 앱은 `src`와 `worker`에 있다. |

```sh
npm test
npm run check
```

`check`는 단위 테스트, 타입 검사, 화면 빌드, Wrangler 배포 모의 실행, Miniflare의 격리된 D1과 모의 공급자 응답을 이용한 운영 주소 테스트를 수행한다. 외부 주소 복귀 거절 테스트에서 Better Auth의 `Invalid callbackURL` 로그가 한 번 출력된다.

개발 서버가 실행 중일 때 아래 테스트를 별도 터미널에서 실행한다. Playwright에서 사용할 Chromium이 이미 있으면 `CHROMIUM_PATH`를 지정할 수 있다.

```sh
npm run test:api
npx playwright install chromium
npm run test:browser
```

동시 예약, 일부 구간 충돌 시 전체 롤백, 금액 변조, 타인 견적과 주문 접근, 승인 재시도, 브라우저 폭별 화면과 예약 흐름을 검사한다. 테스트 결과는 `test-results/`에 저장되며 로컬 D1에는 테스트 이력이 남는다.

## Cloudflare 운영 설정

[Wrangler 설정](wrangler.jsonc)에 운영 주소 `room.letscoding.kr`, 정적 파일, API 우선 처리, 5분 주기 작업을 선언했다. Worker 이름은 `leco-room`이며 바인딩 `DB`는 같은 이름의 운영 D1을 가리킨다. 로컬 데이터는 운영으로 복사하지 않는다.

### GitHub 자동 배포

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)의 Git 연결은 Cloudflare 대시보드에서 관리한다. 대상은 [quirinal36/LecoRoom](https://github.com/quirinal36/LecoRoom)의 `master` 브랜치다.

| 항목 | 설정 |
| --- | --- |
| 루트 | 저장소 최상위, `/` |
| Node.js | [.node-version](.node-version) |
| 빌드 | `npm run build:ci`로 단위 테스트, 타입 검사, Vite 빌드 |
| 운영 배포 | `npm run deploy:ci`로 미적용 D1 마이그레이션 실행 후 Worker 배포 |

스키마 변경은 배포 직전 적용되므로 직전 Worker도 동작하도록 호환성을 유지한다. 배포 후 `npm run test:live`로 웹 자산, [일정 API](https://room.letscoding.kr/api/snapshot), 운영 환경의 데모 비활성화와 비회원 주문 조회 차단을 확인한다. 수동 복구가 필요하면 `npm run check`로 검증한 뒤 `npm run deploy`를 실행한다.

[.dev.vars.example](.dev.vars.example)의 변수명을 참고해 런타임 키는 [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)로 등록한다. 예를 들어 `npx wrangler secret put BETTER_AUTH_SECRET`을 실행하고 긴 무작위 비밀값을 입력한다. `LOCAL_DEMO`는 운영에 설정하지 않는다.

### 로그인

| 제공자 | 설정값 | 등록할 리다이렉트 URI |
| --- | --- | --- |
| [카카오](https://better-auth.com/docs/authentication/kakao) | REST API 키를 `KAKAO_CLIENT_ID`로 등록하고 Client Secret과 닉네임 동의를 설정 | `https://room.letscoding.kr/api/auth/callback/kakao` |
| [Google](https://better-auth.com/docs/authentication/google) | 웹 애플리케이션용 OAuth 클라이언트 ID와 Secret | `https://room.letscoding.kr/api/auth/callback/google` |

카카오 이메일 없이도 로그인하도록 내부 계정 식별에는 카카오 회원번호 기반의 발송 불가 주소를 쓴다. 이메일 자동 계정 연결은 껐다. 문서 수신처에는 담당자가 입력한 주소만 쓴다. 관리자 권한은 로그인 후 D1의 `user.id`를 검증해 `ADMIN_USER_IDS`에 쉼표로 구분해 등록한다.

### 견적·결제·알림·세금계산서

- **견적**은 로그인 없이 발급한다. 비회원은 작성 브라우저의 쿠키로 최대 24시간 조회할 수 있다. 주문 단계에서 견적을 로그인 계정에 귀속한다. 원본 데이터는 D1에 두고 PDF는 요청 시 생성한다. R2는 현재 사용하지 않는다. [Resend](https://resend.com/docs/api-reference/emails/send-email)를 첫 발송 어댑터로 사용하며 이메일 전송에는 도메인을 인증한 `QUOTE_FROM`과 API 키가 필요하다. 중복 발송을 막고 접수 여부를 저장한다.
- **[토스페이먼츠](https://docs.tosspayments.com/guides/v2/get-started/payment-flow)** 결제창용 클라이언트 키와 시크릿 키는 같은 환경의 쌍으로 등록한다. 카드와 계좌이체를 지원한다. 주문은 최대 10분 또는 입실 시각까지 확보한다. 응답이 불분명하면 점유를 유지하고 거래를 재조회한다. 운영 건의 취소는 검토 요청으로 기록하며 환불을 자동 실행하지 않는다.
- **[SOLAPI](https://solapi.com/developers/api/messages-ata)** 예약 확정 알림은 운영 결제에서만 보낸다. 등록한 발신번호와 API 키·시크릿을 설정한다. 알림톡을 사용하면 채널과 템플릿 ID를 추가하고 `#{예약번호}`, `#{이용일정}`, `#{결제금액}`을 승인 문안에 맞춘다. 대체 문자는 SOLAPI가 처리한다. 채널·템플릿을 생략하면 문자로 요청한다.
- **[바로빌](https://testws.baroservice.com/TI.asmx?op=RegistAndIssueTaxInvoice)**은 기본 비활성이다. 증빙을 신청한 계좌이체 건에서 현금영수증 중복 여부를 확인한다. 테스트 결제와 `BAROBILL_MODE=test`를 조합하면 테스트 서버를 사용한다. 단일 이용일의 당일 발급 기준을 확정하고 공급자 정보를 등록한 후에만 운영 결제와 `live-on-use`를 조합한다. 여러 날짜가 섞인 주문, 날짜가 지난 건, 중복 가능성이 있거나 결과가 불명확한 건은 검토 대상으로 남긴다. 관리번호에는 주문번호를 사용한다.

### 출시 전 남은 일

- 카카오와 Google 실계정 복귀, 토스 대관 상품·사전 결제 계약과 MID, 실제 테스트 결제·취소, 발신 도메인, 승인 템플릿, 바로빌 인증서와 발급시기 확인
- 취소 및 환불 기준, 개인정보 보관·삭제와 동의 문안, 나잇 입실 안내, 상세 주소와 담당자 연락처 확정
- 운영자의 환불 완료 처리와 부분 취소, 수정세금계산서, 국세청 전송 조회, 메일 반송과 알림 도달 확인, 실패 작업 재처리, 기기 간 견적 이어받기
- 실측 자료와 사진을 확보한 뒤 공간 소개에 3D 투어 추가
