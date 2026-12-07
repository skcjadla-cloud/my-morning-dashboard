# 곰돌이 다이어리 오피스 (My Morning Dashboard)

폰에서 여는 개인용 PWA 대시보드. 모든 개인 데이터는 **암호화된 `data.enc.json` 한 파일**에만 담기고,
브라우저에서 PIN 을 입력해야 그 자리에서 복호화된다. 저장소에는 평문 개인정보가 없다.

- 잠금 화면: 숫자 키패드 + 입력 점 4개
- 복호화: Web Crypto — PBKDF2-SHA256(200,000회) → AES-256-GCM
- 화면: 세이지 민트 톤 배경 + 곰돌이 아바타 헤더, 요약 3칸, 3층 아지트 일러스트(층별 배지 → 해당 섹션 이동)
- 섹션(위에서부터): 3F 체험 일정·추천 도서 / 오늘의 날씨·대기질 / 1F 다가오는 일정 / 2F 남은 할 일
- 상단 버튼: 새로고침(`data.enc.json` 을 `cache: 'no-store'` 로 재조회), 잠금

## 구조

```
index.html               잠금 화면 + 대시보드 껍데기
styles.css               크림·라벤더 모바일 테마
app.js                   PBKDF2 유도 · AES-GCM 복호화 · 렌더링
sw.js                    서비스 워커 (am-shell-v6 · HTML/CSS/JS 네트워크 우선, data.enc.json 은 항상 네트워크)
manifest.webmanifest     PWA 매니페스트
house-illustration.png   3층 아지트 일러스트 (글자 없는 순수 그림)
icon-*.png               앱 아이콘 (리본 곰돌이 · 192/512/maskable/180)
data.enc.json            암호화된 대시보드 데이터
update_data.py           평문 JSON → data.enc.json 생성 스크립트
```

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
  "weather": {
    "place": "", "now": { "temp": 0, "feels": 0, "sky": "" },
    "high": 0, "note": "",
    "air": { "district": "", "pm10": 0, "pm10_grade": "", "pm25": 0, "pm25_grade": "" },
    "source": ""
  },
  "events": [
    { "date": "YYYY-MM-DD", "date_label": "", "time": "종일 | HH:MM–HH:MM",
      "title": "", "kind": "family | holiday | season | general", "note": "" }
  ],
  "checklist": [
    { "level": "urgent | soon | watch | deadline", "badge": "", "when": "",
      "title": "", "detail": "", "link": { "label": "", "url": "" } }
  ],
  "experiences": [
    { "child": "딸 | 아들", "field": "생명과학 | AI", "title": "", "when": "", "detail": "",
      "alert": "",
      "links": [ { "label": "", "url": "" } ] }
  ],
  "books": [
    { "title": "", "meta": "지은이·출판사·연도", "why": "한 줄 소개" }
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
