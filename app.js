/* 아침 대시보드 — 잠금/복호화/렌더링
 * 모든 개인 데이터는 data.enc.json 안에만 존재하며,
 * 브라우저 Web Crypto(PBKDF2-SHA256 → AES-256-GCM)로만 복호화된다.
 */
(() => {
  'use strict';

  const DATA_URL = 'data.enc.json';
  const PIN_LENGTH = 4;
  const MIN_ITERATIONS = 100000;

  const el = {
    lock: document.getElementById('lock-screen'),
    dash: document.getElementById('dashboard'),
    dots: document.getElementById('dots'),
    dotItems: Array.from(document.querySelectorAll('#dots .dot')),
    keypad: document.getElementById('keypad'),
    sub: document.getElementById('lock-sub'),
    body: document.getElementById('dash-body'),
    greeting: document.getElementById('greeting'),
    todayLabel: document.getElementById('today-label'),
    stamp: document.getElementById('stamp'),
    btnLock: document.getElementById('btn-lock'),
    btnRefresh: document.getElementById('btn-refresh'),
    toast: document.getElementById('toast'),
    footNote: document.getElementById('foot-note')
  };

  const state = {
    pin: '',
    busy: false,
    key: null,
    data: null,
    locked: true
  };

  /* ── 유틸 ─────────────────────────────────────────────── */
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function b64ToBytes(b64) {
    const bin = atob(String(b64));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function toast(message, isError = false) {
    el.toast.textContent = message;
    el.toast.classList.toggle('is-error', !!isError);
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 2600);
  }

  /* ── 암호 ─────────────────────────────────────────────── */
  async function fetchEncrypted() {
    const res = await fetch(`${DATA_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (!payload || !payload.salt || !payload.iv || !payload.ciphertext) {
      throw new Error('데이터 형식이 올바르지 않습니다');
    }
    return payload;
  }

  async function deriveKey(pin, salt, iterations) {
    const baseKey = await crypto.subtle.importKey(
      'raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  async function decryptWithKey(key, payload) {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(payload.iv) },
      key,
      b64ToBytes(payload.ciphertext)
    );
    return JSON.parse(dec.decode(plain));
  }

  async function unlock(pin) {
    const payload = await fetchEncrypted();
    const iterations = Number(payload.iterations) || 0;
    if (iterations < MIN_ITERATIONS) {
      throw new Error('unsupported');
    }
    const salt = b64ToBytes(payload.salt);
    const key = await deriveKey(pin, salt, iterations);
    const data = await decryptWithKey(key, payload);
    return { key, data, iterations };
  }

  /* ── 잠금 화면 조작 ───────────────────────────────────── */
  function paintDots() {
    el.dotItems.forEach((dot, i) => dot.classList.toggle('is-filled', i < state.pin.length));
  }

  function setSubMessage(text, kind) {
    el.sub.textContent = text;
    el.sub.classList.toggle('is-error', kind === 'error');
    el.sub.classList.toggle('is-busy', kind === 'busy');
  }

  function resetPin(message) {
    state.pin = '';
    state.busy = false;
    paintDots();
    setSubMessage(message || 'PIN 4자리를 입력하세요');
    el.keypad.classList.remove('is-disabled');
  }

  function shakeError(message) {
    state.pin = '';
    paintDots();
    el.dots.classList.remove('is-error');
    void el.dots.offsetWidth;
    el.dots.classList.add('is-error');
    setSubMessage(message, 'error');
    if (navigator.vibrate) { try { navigator.vibrate([18, 60, 18]); } catch (_) {} }
    setTimeout(() => {
      el.dots.classList.remove('is-error');
      resetPin();
    }, 900);
  }

  function pressKey(key) {
    if (state.busy) return;
    if (key === 'back') {
      state.pin = state.pin.slice(0, -1);
      paintDots();
      setSubMessage('PIN 4자리를 입력하세요');
      return;
    }
    if (key === 'clear') {
      state.pin = '';
      paintDots();
      setSubMessage('PIN 4자리를 입력하세요');
      return;
    }
    if (!/^[0-9]$/.test(key)) return;
    if (state.pin.length >= PIN_LENGTH) return;

    state.pin += key;
    paintDots();
    setSubMessage('PIN 4자리를 입력하세요');

    if (state.pin.length === PIN_LENGTH) submitPin();
  }

  async function submitPin() {
    state.busy = true;
    setSubMessage('잠금 해제 중…', 'busy');
    const entered = state.pin;

    try {
      const { key, data, iterations } = await unlock(entered);
      state.key = key;
      state.data = data;
      state.busy = false;
      state.pin = '';
      showDashboard(iterations);
    } catch (err) {
      const isWrongPin = err && (err.name === 'OperationError' || err.name === 'DataError');
      if (isWrongPin) {
        shakeError('PIN이 맞지 않습니다. 다시 입력해 주세요');
      } else if (String(err && err.message) === 'unsupported') {
        shakeError('데이터 형식을 읽을 수 없습니다');
      } else {
        shakeError('데이터를 불러오지 못했습니다. 다시 시도해 주세요');
      }
    }
  }

  /* ── 화면 전환 ────────────────────────────────────────── */
  function todayText() {
    const now = new Date();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${now.getMonth() + 1}월 ${now.getDate()}일 ${days[now.getDay()]}요일`;
  }

  function greetingText() {
    const h = new Date().getHours();
    if (h < 5) return '고요한 새벽이에요';
    if (h < 11) return '좋은 아침이에요';
    if (h < 17) return '좋은 오후예요';
    if (h < 22) return '좋은 저녁이에요';
    return '늦은 시간이네요';
  }

  function showDashboard(iterations) {
    el.greeting.textContent = greetingText();
    el.todayLabel.textContent = todayText();
    if (Number.isFinite(iterations)) {
      el.footNote.textContent = `PBKDF2-SHA256 ${Number(iterations).toLocaleString('ko-KR')}회 · AES-256-GCM`;
    }
    render();
    el.lock.hidden = true;
    el.dash.hidden = false;
    state.locked = false;
    window.scrollTo(0, 0);
    paintDots();
    setSubMessage('PIN 4자리를 입력하세요');
  }

  function lock() {
    state.key = null;
    state.data = null;
    state.pin = '';
    state.busy = false;
    state.locked = true;
    el.body.innerHTML = '';
    el.dash.hidden = true;
    el.lock.hidden = false;
    paintDots();
    setSubMessage('PIN 4자리를 입력하세요');
    window.scrollTo(0, 0);
  }

  /* ── 렌더링 ───────────────────────────────────────────── */
  function gradeClass(grade) {
    const g = String(grade || '');
    if (g.indexOf('매우') === 0) return 'grade-verybad';
    if (g.indexOf('좋음') === 0) return 'grade-good';
    if (g.indexOf('보통') === 0) return 'grade-normal';
    if (g.indexOf('나쁨') >= 0) return 'grade-bad';
    return 'grade-normal';
  }

  function renderStamp() {
    const d = state.data || {};
    const parts = [];
    if (d.generated_at_label) parts.push(`데이터 기준 ${d.generated_at_label}`);
    el.stamp.textContent = parts.join(' · ');
  }

  function renderWeather(w) {
    if (!w) return '';
    const now = w.now || {};
    const air = w.air || {};
    const airItems = [];
    if (air.pm10 != null) {
      airItems.push(`
        <div class="air-item">
          <span class="label">미세먼지</span>
          <span class="value ${gradeClass(air.pm10_grade)}">${esc(air.pm10)} ㎍/㎥</span>
          <span class="grade ${gradeClass(air.pm10_grade)}">${esc(air.pm10_grade)}</span>
        </div>`);
    }
    if (air.pm25 != null) {
      airItems.push(`
        <div class="air-item">
          <span class="label">초미세먼지</span>
          <span class="value ${gradeClass(air.pm25_grade)}">${esc(air.pm25)} ㎍/㎥</span>
          <span class="grade ${gradeClass(air.pm25_grade)}">${esc(air.pm25_grade)}</span>
        </div>`);
    }

    const src = (Array.isArray(w.sources) && w.sources.length)
      ? w.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>`).join(' · ')
      : esc(w.source || '');

    return `
      <section class="card">
        <div class="card-head">
          <h2>오늘의 날씨</h2>
          <span class="chip">${esc(w.place || '')}</span>
        </div>
        <div class="weather-now">
          <div class="weather-temp">${esc(now.temp || '–')}<span>℃</span></div>
          <div class="weather-meta">
            <strong>체감 ${esc(now.feels || '–')}℃ · ${esc(now.sky || '')}</strong>
            <span>낮 최고 ${esc(w.high || '–')}℃${w.low ? ` · 밤 최저 ${esc(w.low)}℃` : ''}</span>
          </div>
        </div>
        ${w.note ? `<p class="weather-rain">${esc(w.note)}</p>` : ''}
        ${airItems.length ? `<div class="air">${airItems.join('')}</div>` : ''}
        ${src ? `<p class="source">출처 · ${src}</p>` : ''}
      </section>`;
  }

  function renderEvents(events) {
    if (!Array.isArray(events) || !events.length) return '';
    const rows = events.map((ev) => {
      const kind = ev.kind === 'family' ? 'family' : (ev.kind === 'holiday' ? 'holiday' : (ev.kind === 'season' ? 'season' : 'general'));
      const when = ev.time && ev.time !== '종일' ? ev.time : '종일';
      const tag = kind === 'family' ? '가족' : (ev.note || '');
      return `
        <div class="event event--${kind}">
          <div class="event-date">${esc(ev.date_label || '')}</div>
          <div class="event-main">
            <p class="event-title">${esc(ev.title || '')}</p>
            <p class="event-sub">${esc(when)}</p>
          </div>
          ${tag ? `<span class="event-tag">${esc(tag)}</span>` : ''}
        </div>`;
    }).join('');

    return `
      <section class="card">
        <div class="card-head">
          <h2>다가오는 일정</h2>
          <span class="chip">${events.length}개</span>
        </div>
        <div class="event-list">${rows}</div>
      </section>`;
  }

  function renderChecklist(items) {
    if (!Array.isArray(items) || !items.length) return '';
    const rows = items.map((t) => {
      const level = ['urgent', 'soon', 'watch', 'deadline'].indexOf(t.level) >= 0 ? t.level : 'soon';
      const link = t.link && t.link.url
        ? `<a class="task-link" href="${esc(t.link.url)}" target="_blank" rel="noopener noreferrer">${esc(t.link.label || '열기')} →</a>`
        : '';
      return `
        <article class="task task--${level}">
          <div class="task-top">
            <span class="badge badge--${level}">${esc(t.badge || '')}</span>
            ${t.when ? `<span class="task-when">${esc(t.when)}</span>` : ''}
          </div>
          <p class="task-title">${esc(t.title || '')}</p>
          ${t.detail ? `<p class="task-detail">${esc(t.detail)}</p>` : ''}
          ${link}
        </article>`;
    }).join('');

    return `
      <section class="card">
        <div class="card-head">
          <h2>챙겨야 할 일</h2>
          <span class="chip">체험 · 예약</span>
        </div>
        ${rows}
      </section>`;
  }

  function renderNews(news) {
    if (!news || !news.latest) return '';
    const latest = news.latest;
    const past = Array.isArray(news.previous) ? news.previous : [];
    const pastRows = past.map((p) => `
      <li>
        <a href="${esc(p.link || '#')}" target="_blank" rel="noopener noreferrer">
          <span class="past-date">${esc(p.date_label || '')}</span>
          <span class="past-text">${esc(p.title || '')}</span>
        </a>
      </li>`).join('');

    return `
      <section class="card">
        <div class="card-head">
          <h2>5시 뉴스 · 질문</h2>
          <span class="chip">대화 주제</span>
        </div>
        <div class="news-latest">
          <div class="news-date">${esc(latest.date_label || '')}<span class="new">최신</span></div>
          <p class="news-title">${esc(latest.title || '')}</p>
          ${latest.summary ? `<p class="news-summary">${esc(latest.summary)}</p>` : ''}
          ${latest.link ? `<a class="news-src" href="${esc(latest.link)}" target="_blank" rel="noopener noreferrer">기사 보기 ↗</a>` : ''}
          ${latest.question ? `
            <div class="question">
              <span class="question-label">오늘의 질문</span>
              <p>${esc(latest.question)}</p>
            </div>` : ''}
        </div>
        ${pastRows ? `<p class="past-title">지난 기록</p><ul class="past-list">${pastRows}</ul>` : ''}
      </section>`;
  }

  function render() {
    const d = state.data || {};
    renderStamp();
    el.body.innerHTML = [
      renderWeather(d.weather),
      renderEvents(d.events),
      renderChecklist(d.checklist),
      renderNews(d.news)
    ].join('');
  }

  /* ── 새로고침 ─────────────────────────────────────────── */
  async function refresh() {
    if (state.locked || !state.key) return;
    el.btnRefresh.classList.add('is-spinning');
    el.btnRefresh.disabled = true;
    try {
      const payload = await fetchEncrypted();
      const data = await decryptWithKey(state.key, payload);
      state.data = data;
      render();
      toast('최신 데이터로 새로고침했어요');
    } catch (err) {
      toast('새로고침하지 못했어요. 잠시 후 다시 시도해 주세요', true);
    } finally {
      el.btnRefresh.classList.remove('is-spinning');
      el.btnRefresh.disabled = false;
    }
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  el.keypad.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (!btn) return;
    pressKey(btn.dataset.key);
  });

  document.addEventListener('keydown', (e) => {
    if (!state.locked) {
      if (e.key === 'r' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); refresh(); }
      return;
    }
    if (/^[0-9]$/.test(e.key)) { pressKey(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); pressKey('back'); }
    else if (e.key === 'Escape') { pressKey('clear'); }
  });

  el.btnLock.addEventListener('click', lock);
  el.btnRefresh.addEventListener('click', refresh);

  // 앱이 오래 백그라운드에 있다가 돌아오면 잠금 유지 확인용 (데이터는 메모리에만 존재)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !state.locked) {
      state.hiddenAt = Date.now();
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  setSubMessage('PIN 4자리를 입력하세요');
})();
