# 겨울특강 페이지 담당자께

안녕하세요. 렛츠코딩 공간대여 사이트(room.letscoding.kr)를 맡고 있는 쪽입니다.

학부모님과 학생들이 수업이 열리는 301호 교실을 미리 둘러볼 수 있도록, 공간대여 사이트의 "3D 공간 둘러보기"를 겨울특강 페이지(winter.letscoding.kr)에도 넣고자 합니다. 저희 쪽 준비는 마쳤습니다. 겨울특강 페이지에서 해 주실 일은 두 가지입니다. 보안 헤더 한 줄을 고치고 iframe 하나를 넣는 것입니다.

## 저희가 준비한 것

겨울특강용 투어 주소는 다음과 같습니다.

```
https://room.letscoding.kr/tour-embed?from=winter
```

- 3D 화면이 iframe을 가득 채우고, 교실 동선을 따라 혼자 걸어갑니다. 한 바퀴를 돌면 출발점으로 걸어 돌아와, 끊김 없이 다음 바퀴로 이어지며 끝없이 반복합니다.
- 버튼, 메뉴, 안내 패널, 글자는 하나도 나오지 않습니다. 대관 안내 문구도 없습니다.
- 마우스나 키보드로 조작할 수 없는 영상 같은 화면입니다. 화면을 눌러도 멈추지 않습니다.
- 투어 안에 수강신청 버튼이 없으므로, 신청 안내는 iframe 위아래에 겨울특강 페이지의 글과 버튼으로 넣어 주세요.
- 이 주소는 room.letscoding.kr 자신과 `https://winter.letscoding.kr`에서만 iframe으로 넣을 수 있습니다. 미리보기 도메인 같은 다른 주소에서는 열리지 않습니다. 필요하면 알려 주세요. 허용 목록에 추가하겠습니다.

## 해 주실 일

### 1. 보안 헤더에 room 주소 추가

지금 겨울특강 페이지의 `Content-Security-Policy`는 `frame-src`로 유튜브만 허용하고 있습니다. 여기에 room 주소를 추가해 주세요.

```
frame-src https://www.youtube-nocookie.com https://room.letscoding.kr
```

나머지 정책은 그대로 두셔도 됩니다. 투어의 스크립트, 이미지, 3D 모델은 모두 iframe 안에서 room.letscoding.kr이 직접 불러옵니다.

### 2. 투어 넣기

원하시는 위치에 아래 코드를 넣어 주세요. 수업 소개(`#method`)와 반 목록(`#classes`) 사이를 권합니다. 교실을 보고 바로 반을 고르는 흐름이 자연스럽습니다.

```html
<section class="tour wrap" id="tour" aria-labelledby="tour-title">
  <h2 id="tour-title">수업이 열리는 교실을 3D로 둘러보세요</h2>
  <iframe
    class="tour-frame"
    src="https://room.letscoding.kr/tour-embed?from=winter"
    title="렛츠코딩 301호 3D 공간 투어"
    loading="lazy"
  ></iframe>
</section>
```

겨울특강 페이지의 CSP에 `style-src 'self'`가 있어서 `style="..."`처럼 태그에 직접 쓴 스타일은 적용되지 않습니다. 크기는 기존 CSS 파일에 넣어 주세요.

```css
.tour-frame {
  display: block;
  width: 100%;
  height: min(80vh, 720px);
  border: 0;
  border-radius: 16px;
  background: #f6f8fc;
}
@media (max-width: 640px) {
  .tour-frame {
    height: 75vh;
  }
}
```

원하시면 메뉴에 `#tour`로 가는 "교실 둘러보기" 링크를 추가해 주세요.

## 확인 방법

반영 후 다음을 확인해 주세요.

1. 겨울특강 페이지에서 투어가 iframe을 가득 채우고, 버튼이나 글자 없이 교실 안을 혼자 걸어간다.
2. 40초쯤 걸려 한 바퀴를 돈 뒤 출발점으로 걸어 돌아와, 끊김 없이 다음 바퀴로 이어진다.
3. 화면을 눌러도 멈추지 않고, 페이지 스크롤도 평소처럼 된다.
4. 브라우저 개발자 도구 콘솔에 `Refused to frame` 같은 CSP 오류가 없다.

투어가 회색 빈 칸으로 나오거나 "연결을 거부했습니다"라고 나오면, 1번 보안 헤더가 아직 반영되지 않은 것입니다. 3D를 지원하지 않는 기기에서는 투어 대신 "이 환경에서는 3D를 표시할 수 없어요"라는 문구가 나옵니다. 이건 정상입니다.

## 함께 알아 두실 점

- 투어에 보이는 교실 배치는 공간대여 사이트 운영자가 관리합니다. 배치가 바뀌면 겨울특강 페이지에도 따로 손대지 않아도 바로 반영됩니다.
- 걷는 동선이나 속도를 바꾸고 싶으시면 저희에게 알려 주세요. 저희 쪽에서 바꾸면 겨울특강 페이지에도 그대로 반영됩니다.
- 투어는 iframe이 화면 가까이 올 때 불러오므로(`loading="lazy"`), 겨울특강 페이지의 첫 화면 속도에는 영향이 거의 없습니다.

궁금한 점이 있으면 언제든 말씀해 주세요. 수강 신청을 고민하는 분들께 좋은 안내가 되기를 바랍니다.

렛츠코딩 공간대여 사이트 드림
