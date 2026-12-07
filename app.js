/* 아침 대시보드 — 잠금/복호화/렌더링
 * 모든 개인 데이터는 data.enc.json 안에만 존재하며,
 * 브라우저 Web Crypto(PBKDF2-SHA256 → AES-256-GCM)로만 복호화된다.
 */
(() => {
  'use strict';

  const DATA_URL = 'data.enc.json';
  const PIN_LENGTH = 4;
  const MIN_ITERATIONS = 100000;
  const USER_NAME = '사과열개';

  const el = {
    lock: document.getElementById('lock-screen'),
    dash: document.getElementById('dashboard'),
    dots: document.getElementById('dots'),
    dotItems: Array.from(document.querySelectorAll('#dots .dot')),
    keypad: document.getElementById('keypad'),
    sub: document.getElementById('lock-sub'),
    greeting: document.getElementById('greeting'),
    todayLabel: document.getElementById('today-label'),
    stamp: document.getElementById('stamp'),
    btnLock: document.getElementById('btn-lock'),
    btnRefresh: document.getElementById('btn-refresh'),
    toast: document.getElementById('toast'),
    footNote: document.getElementById('foot-note'),
    statEvents: document.getElementById('stat-events'),
    statEventsFoot: document.getElementById('stat-events-foot'),
    statTasks: document.getElementById('stat-tasks'),
    statTasksFoot: document.getElementById('stat-tasks-foot'),
    statWeather: document.getElementById('stat-weather'),
    statWeatherFoot: document.getElementById('stat-weather-foot'),
    statWeatherLabel: document.getElementById('stat-weather-label'),
    fb1: document.getElementById('fb1-value'),
    fb2: document.getElementById('fb2-value'),
    fb3: document.getElementById('fb3-value'),
    slotWeather: document.getElementById('slot-weather'),
    slotEvents: document.getElementById('slot-events'),
    slotTasks: document.getElementById('slot-tasks'),
    slotExp: document.getElementById('slot-exp'),
    chipWeather: document.getElementById('chip-weather'),
    chipEvents: document.getElementById('chip-events'),
    chipTasks: document.getElementById('chip-tasks'),
    chipExp: document.getElementById('chip-exp')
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
    setSubMessage(message || 'PIN 4자리를 입력해 주세요');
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
      resetPin('PIN 4자리를 입력해 주세요');
    }, 2400);
  }

  function pressKey(key) {
    if (state.busy) return;
    if (key === 'back') {
      state.pin = state.pin.slice(0, -1);
      paintDots();
      setSubMessage('PIN 4자리를 입력해 주세요');
      return;
    }
    if (key === 'clear') {
      state.pin = '';
      paintDots();
      setSubMessage('PIN 4자리를 입력해 주세요');
      return;
    }
    if (!/^[0-9]$/.test(key)) return;
    if (state.pin.length >= PIN_LENGTH) return;

    state.pin += key;
    paintDots();
    setSubMessage('PIN 4자리를 입력해 주세요');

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
        shakeError('PIN이 맞지 않아요. 다시 입력해 주세요');
      } else if (String(err && err.message) === 'unsupported') {
        shakeError('데이터 형식을 읽을 수 없어요');
      } else {
        shakeError('데이터를 불러오지 못했어요');
      }
    }
  }

  /* ── 화면 전환 ────────────────────────────────────────── */
  function todayText() {
    const now = new Date();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${days[now.getDay()]}요일`;
  }

  function showDashboard(iterations) {
    el.greeting.textContent = `${USER_NAME} 님의 다이어리 오피스`;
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
    setSubMessage('PIN 4자리를 입력해 주세요');
  }

  function lock() {
    state.key = null;
    state.data = null;
    state.pin = '';
    state.busy = false;
    state.locked = true;
    [el.slotWeather, el.slotEvents, el.slotTasks, el.slotExp].forEach((n) => { n.innerHTML = ''; });
    el.statEvents.textContent = '–';
    el.statTasks.textContent = '–';
    el.statWeather.textContent = '–';
    el.statEventsFoot.textContent = '';
    el.statTasksFoot.textContent = '';
    el.statWeatherFoot.textContent = '';
    el.dash.hidden = true;
    el.lock.hidden = false;
    paintDots();
    setSubMessage('PIN 4자리를 입력해 주세요');
    window.scrollTo(0, 0);
  }

  /* ── 렌더링 ───────────────────────────────────────────── */
  function gradeKey(grade) {
    const g = String(grade || '');
    if (g.indexOf('매우') === 0) return 'verybad';
    if (g.indexOf('좋음') === 0) return 'good';
    if (g.indexOf('보통') === 0) return 'normal';
    if (g.indexOf('나쁨') >= 0) return 'bad';
    return 'normal';
  }

  function gradeClass(grade) { return `grade-${gradeKey(grade)}`; }
  function gradeCardClass(grade) { return `grade-${gradeKey(grade)}-bg`; }

  function setChip(node, text) {
    if (!node) return;
    if (text) { node.textContent = text; node.classList.remove('is-empty'); }
    else { node.textContent = ''; node.classList.add('is-empty'); }
  }

  function renderStamp() {
    const d = state.data || {};
    el.stamp.textContent = d.generated_at_label ? `데이터 기준 ${d.generated_at_label}` : '';
  }

  /* 1. 날씨 */
  function renderWeather(w) {
    if (!w) {
      setChip(el.chipWeather, '');
      return '<p class="empty">날씨 정보가 없어요</p>';
    }
    const now = w.now || {};
    const air = w.air || {};
    const airCards = [];
    if (air.pm10 != null) {
      airCards.push(`
        <div class="air-card ${gradeCardClass(air.pm10_grade)}">
          <span class="a-label">미세먼지 PM10</span>
          <span class="a-value ${gradeClass(air.pm10_grade)}">${esc(air.pm10)}<i>㎍/㎥</i></span>
          <span class="a-grade ${gradeClass(air.pm10_grade)}">${esc(air.pm10_grade)}</span>
        </div>`);
    }
    if (air.pm25 != null) {
      airCards.push(`
        <div class="air-card ${gradeCardClass(air.pm25_grade)}">
          <span class="a-label">초미세먼지 PM2.5</span>
          <span class="a-value ${gradeClass(air.pm25_grade)}">${esc(air.pm25)}<i>㎍/㎥</i></span>
          <span class="a-grade ${gradeClass(air.pm25_grade)}">${esc(air.pm25_grade)}</span>
        </div>`);
    }

    const src = (Array.isArray(w.sources) && w.sources.length)
      ? w.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>`).join(' · ')
      : esc(w.source || '');

    setChip(el.chipWeather, w.place || '');

    return `
      <div class="weather-top">
        <div class="weather-temp">${esc(now.temp != null ? now.temp : '–')}<span>℃</span></div>
        <div class="weather-side">
          <b>${esc(now.sky || '')} · 체감 ${esc(now.feels != null ? now.feels : '–')}℃</b>
          <span>낮 최고 ${esc(w.high != null ? w.high : '–')}℃${w.low != null ? ` · 밤 최저 ${esc(w.low)}℃` : ''}</span>
          <span class="place">${air.district ? `${esc(air.district)} · ` : ''}${esc(w.place || '')}</span>
        </div>
      </div>
      ${w.note ? `<p class="weather-note">${esc(w.note)}</p>` : ''}
      ${airCards.length ? `<div class="air-grid">${airCards.join('')}</div>` : ''}
      ${src ? `<p class="source">출처 · ${src}</p>` : ''}`;
  }

  /* 2. 일정 */
  function renderEvents(events) {
    if (!Array.isArray(events) || !events.length) {
      setChip(el.chipEvents, '');
      return '<p class="empty">다가오는 일정이 없어요</p>';
    }
    const rows = events.map((ev) => {
      const kind = ['family', 'holiday', 'season'].indexOf(ev.kind) >= 0 ? ev.kind : 'general';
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

    setChip(el.chipEvents, `${events.length}건`);
    return `<div class="event-list">${rows}</div>`;
  }

  /* 3. 할 일 */
  function renderChecklist(items) {
    if (!Array.isArray(items) || !items.length) {
      setChip(el.chipTasks, '');
      return '<p class="empty">챙길 일이 없어요</p>';
    }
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

    const urgent = items.filter((t) => t.level === 'urgent').length;
    setChip(el.chipTasks, urgent ? `긴급 ${urgent}건` : `${items.length}건`);
    return rows;
  }

  /* 4. 체험 · 도서 */
  function renderExperiences(experiences, books) {
    const trips = Array.isArray(experiences) ? experiences : [];
    const reads = Array.isArray(books) ? books : [];
    const total = trips.length + reads.length;

    if (!total) {
      setChip(el.chipExp, '');
      return '<p class="empty">등록된 체험 일정이 없어요</p>';
    }
    setChip(el.chipExp, `체험 ${trips.length} · 도서 ${reads.length}`);

    const groups = [];
    const seen = {};
    trips.forEach((item) => {
      const key = `${item.child || ''}|${item.field || ''}`;
      if (!Object.prototype.hasOwnProperty.call(seen, key)) {
        seen[key] = groups.length;
        groups.push({ child: item.child, field: item.field, items: [] });
      }
      groups[seen[key]].items.push(item);
    });

    const groupHtml = groups.map((g) => {
      const tone = `${g.field || ''}${g.child || ''}`.match(/AI|인공지능|로봇/) ? 'teal' : 'mint';
      const rows = g.items.map((it) => {
        const links = Array.isArray(it.links) ? it.links : (it.link ? [it.link] : []);
        const linkHtml = links
          .filter((l) => l && l.url)
          .map((l) => {
            const url = String(l.url);
            const isTel = url.indexOf('tel:') === 0;
            return `<a class="exp-link" href="${esc(url)}"${isTel ? '' : ' target="_blank" rel="noopener noreferrer"'}>${esc(l.label || '열기')} ↗</a>`;
          })
          .join('');
        return `
          <article class="exp">
            <p class="exp-title">${esc(it.title || '')}</p>
            ${it.when ? `<p class="exp-when">${esc(it.when)}</p>` : ''}
            ${it.detail ? `<p class="exp-detail">${esc(it.detail)}</p>` : ''}
            ${it.alert ? `<p class="exp-alert">⏰ ${esc(it.alert)}</p>` : ''}
            ${linkHtml}
          </article>`;
      }).join('');
      return `
        <div class="exp-group exp-group--${tone}">
          <p class="exp-head"><span class="who">${esc(g.child || '아이')}</span><span class="field">${esc(g.field || '')}</span></p>
          ${rows}
        </div>`;
    }).join('');

    const bookHtml = reads.length ? `
      <div class="book-block">
        <p class="book-head">📚 아들 · 예비 초5 추천 도서 <span>${reads.length}권</span></p>
        <ul class="book-list">
          ${reads.map((b) => `
            <li class="book">
              <p class="book-title">${esc(b.title || '')}</p>
              ${b.meta ? `<p class="book-meta">${esc(b.meta)}</p>` : ''}
              ${b.why ? `<p class="book-why">${esc(b.why)}</p>` : ''}
            </li>`).join('')}
        </ul>
      </div>` : '';

    return `${groupHtml}${bookHtml}`;
  }

  /* 아지트 층별 배지 + 요약 3칸 */
  function renderSummary() {
    const d = state.data || {};
    const events = Array.isArray(d.events) ? d.events : [];
    const tasks = Array.isArray(d.checklist) ? d.checklist : [];
    const experiences = Array.isArray(d.experiences) ? d.experiences : [];
    const books = Array.isArray(d.books) ? d.books : [];

    el.fb1.textContent = String(events.length);
    el.fb2.textContent = String(tasks.length);
    el.fb3.textContent = String(experiences.length + books.length);

    const next = events[0];
    el.statEvents.textContent = String(events.length);
    el.statEventsFoot.textContent = next
      ? `${next.date_label || ''} ${next.title || ''}`.trim()
      : '예정된 일정이 없어요';

    const urgentCount = tasks.filter((t) => t.level === 'urgent').length;
    el.statTasks.textContent = String(tasks.length);
    el.statTasksFoot.textContent = urgentCount
      ? `긴급 ${urgentCount}건`
      : (tasks.length ? '마감 순서대로' : '챙길 일이 없어요');

    const w = d.weather || null;
    if (w && w.now && w.now.temp != null) {
      el.statWeather.innerHTML = `${esc(w.now.temp)}<small>℃</small>`;
      el.statWeatherLabel.textContent = `${w.place || '오늘'} 기온`;
      el.statWeatherFoot.textContent = [w.now.sky, w.now.feels != null ? `체감 ${w.now.feels}℃` : ''].filter(Boolean).join(' · ');
    } else {
      el.statWeather.textContent = '–';
      el.statWeatherLabel.textContent = '오늘 기온';
      el.statWeatherFoot.textContent = '';
    }
  }

  function render() {
    const d = state.data || {};
    renderStamp();
    el.slotWeather.innerHTML = renderWeather(d.weather);
    el.slotEvents.innerHTML = renderEvents(d.events);
    el.slotTasks.innerHTML = renderChecklist(d.checklist);
    el.slotExp.innerHTML = renderExperiences(d.experiences, d.books);
    renderSummary();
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

  // 히어로 뱃지 · 요약 줄 → 해당 섹션으로 부드럽게 이동
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-target]');
    if (!trigger) return;
    const target = document.getElementById(trigger.dataset.target);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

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

  setSubMessage('PIN 4자리를 입력해 주세요');
})();
