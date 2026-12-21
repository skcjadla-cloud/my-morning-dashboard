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
    fb1: document.getElementById('fb1-value'),
    fb2: document.getElementById('fb2-value'),
    fb3: document.getElementById('fb3-value'),
    secPinned: document.getElementById('sec-pinned'),
    slotPinned: document.getElementById('slot-pinned'),
    slotEvents: document.getElementById('slot-events'),
    slotTasks: document.getElementById('slot-tasks'),
    slotExp: document.getElementById('slot-exp'),
    chipPinned: document.getElementById('chip-pinned'),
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

  // **강조** 문법을 붉은 굵은 글씨로 (esc 뒤에 적용하므로 안전)
  function rich(value) {
    return esc(value).replace(/\*\*([^*]+)\*\*/g, '<strong class="hl">$1</strong>');
  }

  // 그림(이모지) 없이 글자만 남긴다 — 예전 데이터에 들어간 이모지 배지도 화면에는 보이지 않게.
  function plain(value) {
    return String(value == null ? '' : value)
      .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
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
    [el.slotPinned, el.slotEvents, el.slotTasks, el.slotExp].forEach((n) => { n.innerHTML = ''; });
    el.secPinned.hidden = true;
    setChip(el.chipPinned, '');
    el.statEvents.textContent = '–';
    el.statTasks.textContent = '–';
    el.statEventsFoot.textContent = '';
    el.statTasksFoot.textContent = '';
    el.dash.hidden = true;
    el.lock.hidden = false;
    paintDots();
    setSubMessage('PIN 4자리를 입력해 주세요');
    window.scrollTo(0, 0);
  }

  /* ── 렌더링 ───────────────────────────────────────────── */
  function setChip(node, text) {
    if (!node) return;
    if (text) { node.textContent = text; node.classList.remove('is-empty'); }
    else { node.textContent = ''; node.classList.add('is-empty'); }
  }

  function renderStamp() {
    const d = state.data || {};
    el.stamp.textContent = d.generated_at_label ? `데이터 기준 ${d.generated_at_label}` : '';
  }

  /* 1. 일정 */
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

  /* 2. 매일 고정 (pinned === true 항목만 최상단에) */
  function isPinned(item) {
    return !!(item && item.pinned === true);
  }

  function renderPinned(items) {
    const pinned = Array.isArray(items) ? items.filter(isPinned) : [];
    if (!el.secPinned) return;
    if (!pinned.length) {
      el.secPinned.hidden = true;
      el.slotPinned.innerHTML = '';
      setChip(el.chipPinned, '');
      return;
    }
    el.secPinned.hidden = false;
    const rows = pinned.map((t) => {
      const linkArr = Array.isArray(t.links)
        ? t.links.filter((l) => l && l.url)
        : (t.link && t.link.url ? [t.link] : []);
      const linkHtml = linkArr.length
        ? `<div class="pin-links">${linkArr.map((l) => `<a class="pin-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label || '열기')}</a>`).join('')}</div>`
        : '';
      return `
        <article class="pin">
          <div class="pin-top">
            <span class="pin-badge">${esc(plain(t.badge) || '고정')}</span>
            ${t.when ? `<span class="pin-when">${esc(t.when)}</span>` : ''}
          </div>
          <h3 class="pin-title">${rich(t.title || '')}</h3>
          ${t.detail ? `<p class="pin-detail">${rich(t.detail)}</p>` : ''}
          ${linkHtml}
        </article>`;
    }).join('');
    el.slotPinned.innerHTML = rows;
    setChip(el.chipPinned, `${pinned.length}건`);
  }

  /* 3. 할 일 (고정 항목 제외) */
  function renderChecklist(items) {
    if (!Array.isArray(items) || !items.length) {
      setChip(el.chipTasks, '');
      return '<p class="empty">챙길 일이 없어요</p>';
    }
    const rows = items.map((t) => {
      const level = ['urgent', 'soon', 'watch', 'deadline'].indexOf(t.level) >= 0 ? t.level : 'soon';
      const linkArr = Array.isArray(t.links)
        ? t.links.filter((l) => l && l.url)
        : (t.link && t.link.url ? [t.link] : []);
      const linkAnchor = (l, cls) => `<a class="${cls}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label || '열기')} →</a>`;
      const link = linkArr.length > 1
        ? `<div class="task-links">${linkArr.map((l) => linkAnchor(l, 'task-link task-link--mini')).join('')}</div>`
        : (linkArr.length ? linkAnchor(linkArr[0], 'task-link') : '');
      return `
        <article class="task task--${level}">
          <div class="task-top">
            <span class="badge badge--${level}">${esc(t.badge || '')}</span>
            ${t.when ? `<span class="task-when">${esc(t.when)}</span>` : ''}
          </div>
          <p class="task-title">${rich(t.title || '')}</p>
          ${t.detail ? `<p class="task-detail">${rich(t.detail)}</p>` : ''}
          ${link}
        </article>`;
    }).join('');

    const urgent = items.filter((t) => t.level === 'urgent').length;
    setChip(el.chipTasks, urgent ? `긴급 ${urgent}건` : `${items.length}건`);
    return rows;
  }

  /* 4. 체험 일정 */
  function renderExperiences(experiences) {
    const trips = Array.isArray(experiences) ? experiences : [];

    if (!trips.length) {
      setChip(el.chipExp, '');
      return '<p class="empty">등록된 체험 일정이 없어요</p>';
    }
    setChip(el.chipExp, `${trips.length}건`);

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
            ${it.alert ? `<p class="exp-alert">${esc(plain(it.alert))}</p>` : ''}
            ${linkHtml}
          </article>`;
      }).join('');
      return `
        <div class="exp-group exp-group--${tone}">
          <p class="exp-head"><span class="who">${esc(g.child || '아이')}</span><span class="field">${esc(g.field || '')}</span></p>
          ${rows}
        </div>`;
    }).join('');

    return groupHtml;
  }

  /* 층별 바로가기 + 요약 카드 */
  function renderSummary() {
    const d = state.data || {};
    const events = Array.isArray(d.events) ? d.events : [];
    const tasks = Array.isArray(d.checklist) ? d.checklist : [];
    const activeTasks = tasks.filter((t) => !isPinned(t));
    const experiences = Array.isArray(d.experiences) ? d.experiences : [];

    el.fb1.textContent = String(events.length);
    el.fb2.textContent = String(activeTasks.length);
    el.fb3.textContent = String(experiences.length);

    const next = events[0];
    el.statEvents.textContent = String(events.length);
    el.statEventsFoot.textContent = next
      ? `${next.date_label || ''} ${next.title || ''}`.trim()
      : '예정된 일정이 없어요';

    const urgentCount = activeTasks.filter((t) => t.level === 'urgent').length;
    el.statTasks.textContent = String(activeTasks.length);
    el.statTasksFoot.textContent = urgentCount
      ? `긴급 ${urgentCount}건`
      : (activeTasks.length ? '마감 순서대로' : '챙길 일이 없어요');
  }

  function render() {
    const d = state.data || {};
    const tasks = Array.isArray(d.checklist) ? d.checklist : [];
    renderStamp();
    renderPinned(tasks);
    el.slotEvents.innerHTML = renderEvents(d.events);
    el.slotTasks.innerHTML = renderChecklist(tasks.filter((t) => !isPinned(t)));
    el.slotExp.innerHTML = renderExperiences(d.experiences);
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
    // 새 서비스 워커가 교체되어 제어권을 가져오면 한 번 새로고침해 새 화면을 바로 보여 준다.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    });
  }

  setSubMessage('PIN 4자리를 입력해 주세요');
})();
