# 🐰 우사기 다이어리 오피스 (My Morning Dashboard)

폰에서 여는 개인용 PWA 대시보드. 모든 개인 데이터는 **암호화된 `data.enc.json` 한 파일**에만 담기고,
브라우저에서 PIN 을 입력해야 그 자리에서 복호화된다. 저장소에는 평문 개인정보가 없다.

- 잠금 화면: 🐰 마스코트 + 숫자 키패드 + 입력 점 4개
- 복호화: Web Crypto — PBKDF2-SHA256(200,000회) → AES-256-GCM
- 화면: 버터크림 파스텔 배경 + 🐰 우사기 아바타 헤더, 요약 2칸, 층별 바로가기(그림 없이)
- 섹션(위에서부터): 📌 매일 고정(`pinned: true`, 2F에서 제외) → 3F 체험 일정 / 1F 다가오는 일정 / 2F 남은 할 일
- 상단 버튼: 새로고침(`data.enc.json` 을 `cache: 'no-store'` 로 재조회), 잠금

## 구조

```
index.html               잠금 화면 + 대시보드 껍데기
styles.css               우사기 버터크림 모바일 테마
app.js                   PBKDF2 유도 · AES-GCM 복호화 · 렌더링(매일 고정 영역 포함)
sw.js                    서비스 워커 (am-shell-v11 · HTML/CSS/JS 네트워크 우선, data.enc.json 은 항상 네트워크)
manifest.webmanifest     PWA 매니페스트
house-illustration.png   3층 아지트 일러스트 (파일 보존, 화면에는 표시하지 않음)
icon-*.png               앱 아이콘 (리본 곰돌이 · 192/512/maskable/180)
data.enc.json            암호화된 대시보드 데이터
update_data.py           평문 JSON → data.enc.json 생성 스크립트
```

## 이주·이사 대시보드 (`moving.html`)

가족 공유용 페이지. `index.html`(잠금 대시보드)과 매니페스트·서비스 워커·캐시를 섞지 않는 별도 PWA다.

```
moving.html              개포6·7 이주·이사 체크리스트 (17종 서류 · 제출일 전환 · 메모)
manifest-moving.json     이 페이지 전용 매니페스트 (start_url·scope = ./moving.html, standalone)
sw-moving.js             이 페이지 전용 서비스 워커 (scope: ./moving.html · 오프라인에서도 열림)
assets/moving-icon-*.png 이사 트럭 아이콘 192 / 512 / maskable-512
tools/make_moving_icons.py  아이콘 PNG 생성(Pillow) 스크립트
```

주소: <https://skcjadla-cloud.github.io/my-morning-dashboard/moving.html>
체크·메모는 브라우저 localStorage(`move_*`)에 기기별로 저장되므로, 링크를 받은 사람의 체크는 그 사람 폰에만 남는다.
`sw.js` 는 `moving.html`·`manifest-moving.json`·`moving-icon-*` 요청을 가로채지 않고 통과시킨다.

## 겨울방학 공부 대시보드 (`study.html`)

초4(2027년 초5) 아들이 겨울방학(2026-12-24~2027-01-31) 동안 스스로 쓰는 공부 페이지.
`index.html`·`moving.html`·`oita.html` 과 매니페스트·서비스 워커·캐시를 섞지 않는 별도 PWA다.

```
study.html                게임시간 / 공부 달력·엄마의 한마디 / 오늘 할 공부 3단, 6과목·요일별 구분,
                          예상·실제 시간 타이머, 사진 인증(닥터정·수학·문예원), 책읽기 제목 입력,
                          스토리한국사 EBS 초등 ①·②편 직통(매일 1강)·오늘 들은 강 진도(study_hist_ep_*)
manifest-study.json       이 페이지 전용 매니페스트 (start_url = ./study.html, standalone)
sw-study.js               이 페이지 전용 서비스 워커 (study-shell-v8 · scope: ./study.html)
assets/study-icon-*.png   몽글이 얼굴 아이콘 180 / 192 / 512 / maskable-512
tools/make_study_icons.py 아이콘 PNG 생성(Pillow) 스크립트
```

주소: <https://skcjadla-cloud.github.io/my-morning-dashboard/study.html>
체크·시간·사진·엄마의 한마디는 브라우저 localStorage(`study_*`)에만 남고 어디로도 전송되지 않는다.
저장소에는 이름·연락처·주소 같은 개인정보가 없다(공개 저장소).
`sw.js` 는 `study.html`·`manifest-study.json`·`study-icon-*` 요청을 가로채지 않고 통과시킨다.

## 데이터 갱신

아침 브리핑이나 5시 뉴스가 끝난 뒤, 평문 JSON 을 고쳐서 다시 암호화하면 된다.

```bash
DASHBOARD_PIN=**** python3 update_data.py data.json
DASHBOARD_PIN=**** python3 update_data.py data.json --publish   # 커밋 + 푸시까지
```

PIN 은 코드에 저장하지 않는다. 인자로 주지 않으면 실행 중에 안전하게 입력받는다.
(`--pin` 인자는 셸 히스토리에 남으니 `DASHBOARD_PIN` 환경변수나 대화형 입력을 권장.)

푸시 후 GitHub Pages 반영까지 보통 30~60초. 앱에서 **새로고침(⟳)** 을 누르면 즉시 최신 데이터가 뜬다.

## 데이터 형식

```jsonc
{
  "generated_at": "ISO-8601",
  "generated_at_label": "화면 표시용 시각",
  "events": [
    { "date": "YYYY-MM-DD", "date_label": "", "time": "종일 | HH:MM–HH:MM",
      "title": "", "kind": "family | holiday | season | general", "note": "" }
  ],
  "checklist": [
    { "level": "urgent | soon | watch | deadline", "badge": "", "when": "",
      "title": "", "detail": "", "pinned": true,
      "link": { "label": "", "url": "" }, "links": [ { "label": "", "url": "" } ] }
  ],
  "experiences": [
    { "child": "딸 | 아들", "field": "생명과학 | AI", "title": "", "when": "", "detail": "",
      "alert": "",
      "links": [ { "label": "", "url": "" } ] }
  ]
}
```

## 암호화 형식

`data.enc.json` = `{ "salt", "iv", "ciphertext", "iterations" }` (base64, `iterations` 는 정수)

- salt 16B, GCM nonce 12B, key = PBKDF2-SHA256(PIN, salt, iterations, 32B)
- ciphertext = AES-256-GCM(key, nonce, UTF-8 JSON) — 인증 태그 포함
- PIN 을 잊으면 복구할 수 없다. `update_data.py` 로 새 PIN 으로 다시 만들면 된다.

## 보안 메모

- 저장소를 공개해도 `data.enc.json` 은 PIN 없이는 열리지 않는다.
- `robots.txt`·`noindex` 로 검색 노출을 막아 두었다.
- PIN 자체는 어디에도 저장되지 않으며, 복호화된 데이터는 메모리에만 있고 **잠금**을 누르면 사라진다.
