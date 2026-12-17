(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp;
  const CONFIG = window.DOMBUKH_CONFIG || {};
  // Бот відкриває додаток з ?api=<URL свого Apps Script>, тож одна копія додатка обслуговує будь-яку таблицю.
  // Приймаємо лише адреси Apps Script, щоб чуже посилання не відправило дані Telegram на сторонній сервер.
  const API_URL = (() => {
    const fromLink = new URLSearchParams(location.search).get('api') || '';
    return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(fromLink) ? fromLink : (CONFIG.apiUrl || '');
  })();
  const DEMO = !(tg && tg.initData);
  // Екран, на якому відкрити додаток: кнопки бота передають ?screen=add|day|month|history|cat (&d, &m, &name),
  // посилання t.me/...?startapp= — add, m2026-11, d2026-11-05 (там дозволені лише латиниця, цифри, _ і -).
  const LINK = (() => {
    const q = new URLSearchParams(location.search);
    const link = { screen: q.get('screen') || '', d: q.get('d') || '', m: q.get('m') || '', name: q.get('name') || '' };
    const sp = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || '';
    if (!link.screen && sp) {
      if (sp === 'add') link.screen = 'add';
      else if (/^m\d{4}-\d{2}$/.test(sp)) Object.assign(link, { screen: 'month', m: sp.slice(1) });
      else if (/^d\d{4}-\d{2}-\d{2}$/.test(sp)) Object.assign(link, { screen: 'day', d: sp.slice(1) });
    }
    return link;
  })();

  const EXPENSE = 'Витрата';
  const INCOME = 'Дохід';
  const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
  const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
  const MONTHS_LOC = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні'];
  const WEEKDAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];
  const USER_COLORS = ['var(--accent)', 'var(--muted)', '#A78BFA', '#F59E0B'];
  const FALLBACK = { [EXPENSE]: 'Інше', [INCOME]: 'Інші доходи' };
  const THEME_KEY = 'dombukh:theme';
  const START_ADD_KEY = 'dombukh:startAdd';
  const TOP_CATS = 8;

  const state = {
    me: null,
    users: [],
    currency: '₴',
    categories: [],
    ops: [],
    month: monthKey(new Date()),
    tab: 'overview',
    stack: [],             // екрани поверх вкладки: { name, ...параметри }
    sheet: null,
    histFilter: 'all',
    histMode: 'days',      // історія: days (календар) / weeks / months
    histDay: null,         // вибраний день у календарі; null — увесь місяць
    histYear: new Date().getFullYear(),
    openWeek: null,
    histQuery: '',
    histSearch: false,
    trendN: 6,
    version: '',           // версія даних на сервері, з якою збігається кеш
    syncedAt: 0,
  };

  const $ = sel => document.querySelector(sel);
  const view = $('#view');

  // ───────── Іконки ─────────

  const IC = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    left: '<path d="M15 18l-6-6 6-6"/>',
    right: '<path d="M9 18l6-6-6-6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  };
  function icon(name) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[name] + '</svg>'; }

  // ───────── Утиліти ─────────

  function pad(n) { return String(n).padStart(2, '0'); }
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function dateKey(d) { return monthKey(d) + '-' + pad(d.getDate()); }
  function shiftMonth(key, delta) {
    const [y, m] = key.split('-').map(Number);
    return monthKey(new Date(y, m - 1 + delta, 1));
  }
  function monthIdx(key) { return Number(key.slice(5)) - 1; }
  function monthName(key, withYear) {
    const [y, m] = key.split('-').map(Number);
    return MONTHS[m - 1] + (withYear || y !== new Date().getFullYear() ? ' ' + y : '');
  }
  function daysIn(key) { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  function isCurrentMonth(key) { return key === monthKey(new Date()); }
  /** Скільки днів місяця вже минуло: для поточного до сьогодні включно, для минулих усі. */
  function daysElapsed(key) { return isCurrentMonth(key) ? new Date().getDate() : daysIn(key); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
  function money(n) { return nf.format(Math.round(n * 100) / 100) + ' ' + state.currency; }
  function num(n) { return nf.format(Math.round(n)); }
  function moneyShort(n) {
    if (n >= 1e6) return nf.format(Math.round(n / 1e5) / 10) + 'м';
    if (n >= 1e4) return nf.format(Math.round(n / 1e2) / 10) + 'к';
    return nf.format(Math.round(n));
  }
  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  }
  function sum(list) { return list.reduce((s, o) => s + o.amount, 0); }

  function catMeta(name) {
    if (name === 'Секрет') return { emoji: '🎁', type: EXPENSE };
    const c = state.categories.find(x => x.name === name);
    return { emoji: (c && c.emoji) || '•', type: c ? c.type : EXPENSE, keywords: c ? c.keywords : [] };
  }
  function orderedUsers() {
    const me = state.me && state.me.name;
    return me && state.users.includes(me) ? [me, ...state.users.filter(u => u !== me)] : state.users.slice();
  }
  function userColor(name) {
    const i = orderedUsers().indexOf(name);
    return USER_COLORS[(i < 0 ? 0 : i) % USER_COLORS.length];
  }

  function opsOf(month) { return state.ops.filter(o => o.month === month); }
  function totals(ops) {
    let exp = 0, inc = 0;
    ops.forEach(o => { if (o.type === INCOME) inc += o.amount; else exp += o.amount; });
    return { exp, inc, bal: inc - exp };
  }
  function groupSum(ops, keyFn) {
    const m = new Map();
    ops.forEach(o => m.set(keyFn(o), (m.get(keyFn(o)) || 0) + o.amount));
    return [...m].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
  }
  function byCategory(ops, type) { return groupSum(ops.filter(o => o.type === (type || EXPENSE)), o => o.category); }

  function haptic(kind) {
    try {
      if (!tg || !tg.HapticFeedback) return;
      if (kind === 'light') tg.HapticFeedback.impactOccurred('light');
      else if (kind === 'select') tg.HapticFeedback.selectionChanged();
      else tg.HapticFeedback.notificationOccurred(kind);
    } catch (e) { /* старі клієнти */ }
  }

  let toastTimer;
  /** Коротке повідомлення внизу; з action ({ label, run }) — ще й кнопка, напр. «Скасувати», і довше на екрані. */
  function toast(text, action) {
    const el = $('#toast');
    el.innerHTML = '<span>' + esc(text) + '</span>' + (action ? '<button class="toast-act" type="button">' + esc(action.label) + '</button>' : '');
    el.onclick = action ? e => {
      if (!e.target.closest('.toast-act')) return;
      el.hidden = true;
      action.run();
    } : null;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 5000 : 2200);
  }

  function confirmBox(text) {
    return new Promise(resolve => {
      if (tg && tg.showConfirm && !DEMO) tg.showConfirm(text, resolve);
      else resolve(window.confirm(text));
    });
  }

  // ───────── Тема ─────────
  // За замовчуванням як у системі; вибір у налаштуваннях зберігається на телефоні.

  function themeMode() {
    try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : 'system'; } catch (e) { return 'system'; }
  }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function applyTheme() {
    const mode = themeMode();
    if (mode === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = mode;
    if (!tg) return;
    const bg = cssVar('--bg');
    try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); } catch (e) { /* старі клієнти */ }
    try { if (tg.setBottomBarColor) tg.setBottomBarColor(bg); } catch (e) { /* старі клієнти */ }
    if (state.sheet && state.sheet.kind !== 'month') showMainButton();
  }
  function setTheme(mode) {
    try {
      if (mode === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, mode);
    } catch (e) { /* без сховища тема діє до закриття */ }
    applyTheme();
  }

  // ───────── API ─────────

  async function api(action, payload) {
    if (DEMO) return Demo.call(action, payload || {});
    const res = await fetch(API_URL, {
      method: 'POST',
      body: JSON.stringify(Object.assign({ action, initData: tg.initData }, payload)),
    });
    const data = await res.json();
    if (!data.ok) {
      const err = new Error(data.error || 'error');
      err.data = data;
      throw err;
    }
    return data;
  }

  // ───────── Кеш на телефоні ─────────
  // Додаток одразу показує останні дані, а свіжі підтягує у фоні.

  const userId = DEMO ? 'demo' : ((tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id) || 'anon');
  // Адреса скрипта в ключі: людина в кількох бюджетах (різних ботах) не побачить чужий кеш.
  const CACHE_KEY = 'dombukh:v1:' + userId + ':' + API_URL.replace(/^.*\/s\/([\w-]{0,12}).*$/, '$1');

  function packOps(ops) { return ops.filter(o => !o.pending).map(o => [o.id, o.date, o.type, o.amount, o.category, o.comment, o.who]); }
  function unpackOps(rows) {
    return rows.map(([id, date, type, amount, category, comment, who]) => ({ id, date, month: date.slice(0, 7), type, amount, category, comment, who }));
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  /** Версію не оновлюємо після власних змін: інакше пропустили б зміни другої людини. */
  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        version: state.version, savedAt: Date.now(), me: state.me, users: state.users,
        currency: state.currency, categories: state.categories, ops: packOps(state.ops),
      }));
    } catch (e) { /* немає місця або сховище заборонене — працюємо без кешу */ }
  }

  function applyData(d) {
    state.me = d.me;
    state.users = d.users;
    state.currency = d.currency || '₴';
    state.categories = d.categories;
    state.ops = unpackOps(d.ops);
    state.version = d.version || '';
  }

  let syncTimer;
  /** Плашка стану під шапкою: busy — оновлюю, ok — оновлено (зникає), warn — помилка (натиснути, щоб повторити). */
  function setSync(kind, text) {
    const el = $('#sync');
    clearTimeout(syncTimer);
    el.className = 'sync ' + kind;
    el.innerHTML = (kind === 'busy' ? '<span class="spin"></span>' : '') + esc(text);
    el.hidden = false;
    if (kind === 'ok') syncTimer = setTimeout(() => { el.hidden = true; }, 2000);
  }

  function timeLabel(ts) {
    const d = new Date(ts);
    const today = dateKey(d) === dateKey(new Date());
    return (today ? '' : d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // ───────── Навігація ─────────
  // Вкладки внизу; календар, категорія, «хто» і список категорій відкриваються поверх і мають «назад».
  // Кожен крок углиб (екран або шторка) кладе запис в історію браузера, тож «назад» Telegram,
  // жест Android і кнопка ‹ у шапці працюють однаково: history.back() → popstate → знімаємо верхній шар.

  function depth() { return state.stack.length + (state.sheet ? 1 : 0); }
  function current() { return state.stack[state.stack.length - 1] || { name: state.tab }; }

  function push(screen) {
    state.stack.push(screen);
    history.pushState({ d: depth() }, '');
    haptic('light');
    render();
    window.scrollTo(0, 0);
  }

  function goBack() {
    if (depth() > 0) history.back();
  }

  let pendingTab = null;
  function goTab(tab, opts) {
    const apply = () => {
      state.tab = tab;
      if (opts && opts.histFilter) state.histFilter = opts.histFilter;
      if (opts && opts.histMode) state.histMode = opts.histMode;
      render();
      window.scrollTo(0, 0);
    };
    haptic('light');
    if (depth() > 0) {
      pendingTab = apply;
      history.go(-depth());
    } else {
      apply();
    }
  }

  window.addEventListener('popstate', e => {
    const d = (e.state && e.state.d) || 0;
    if (state.sheet && depth() > d) hideSheet();
    while (state.stack.length > d) state.stack.pop();
    if (pendingTab) {
      const f = pendingTab;
      pendingTab = null;
      f();
      return;
    }
    render();
  });

  function updateBackButton() {
    if (!tg || !tg.BackButton) return;
    if (depth() > 0) tg.BackButton.show(); else tg.BackButton.hide();
  }

  // ───────── Рендер ─────────

  const SCREENS = {
    overview: viewOverview, history: viewHistory, trends: viewTrends, settings: viewSettings,
    category: viewCategory, people: viewPeople, categories: viewCategories,
  };

  function render() {
    const scr = current();
    const v = SCREENS[scr.name](scr);
    document.body.classList.toggle('pushed', state.stack.length > 0);
    $('#top').innerHTML = headerHtml(v);
    view.innerHTML = v.body;
    renderTabbar();
    updateBackButton();
  }

  function headerHtml(v) {
    const back = state.stack.length ? '<button class="icon-btn" data-action="back" aria-label="Назад">' + icon('left') + '</button>' : '';
    const demo = DEMO ? '<span class="demo-badge">ДЕМО</span>' : '';
    const title = v.titleAction
      ? '<button class="ttl-btn" data-action="' + v.titleAction + '"><h1>' + esc(v.title) + demo + '</h1>' + icon('down') + '</button>'
      : '<h1>' + esc(v.title) + demo + '</h1>';
    const sub = v.subAction
      ? '<button class="sub-btn" data-action="' + v.subAction + '">' + esc(v.sub) + icon('down') + '</button>'
      : v.sub ? '<div class="sub">' + esc(v.sub) + '</div>' : '';
    return '<div class="top-in">' + back + '<div class="ttl">' + title + sub + '</div>' + (v.right || '') + '</div>';
  }

  function renderTabbar() {
    const tab = (id, ico, label) => '<button class="tab' + (state.tab === id ? ' active' : '') + '" data-tab="' + id + '"' +
      (state.tab === id ? ' aria-current="page"' : '') + '>' + icon(ico) + label + '</button>';
    $('#tabbar').innerHTML = tab('overview', 'grid', 'Огляд') + tab('history', 'list', 'Історія') +
      '<button class="fab" data-action="add" aria-label="Додати операцію">' + icon('plus') + '</button>' +
      tab('trends', 'trend', 'Тренди') + tab('settings', 'gear', 'Налаштування');
  }

  function opRow(o, opts) {
    const meta = catMeta(o.category);
    const sign = o.type === INCOME ? '+' : '−';
    // На екрані категорії її назва вже в шапці, тож заголовком рядка стає коментар.
    const byComment = opts && opts.byComment && o.comment;
    const sub = o.pending ? '⏳ зберігаю…' : [byComment ? '' : o.comment, opts && opts.showDate ? shortDate(o.date) : '', state.users.length > 1 ? o.who : '']
      .filter(Boolean).map(esc).join(' · ');
    return '<button class="row' + (o.pending ? ' pending' : '') + '" data-action="edit" data-id="' + esc(o.id) + '">' +
      '<span class="ico">' + esc(meta.emoji) + '</span>' +
      '<span class="row-main"><div class="row-title">' + esc(byComment ? o.comment : o.category) + '</div><div class="row-sub">' + (sub || '&nbsp;') + '</div></span>' +
      '<span class="row-end"><b class="' + (o.type === INCOME ? 'pos' : '') + '">' + sign + money(o.amount) + '</b></span>' +
      '</button>';
  }

  function shortDate(iso) {
    const today = dateKey(new Date());
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (iso === today) return 'сьогодні';
    if (iso === dateKey(y)) return 'вчора';
    const [, m, d] = iso.split('-').map(Number);
    return d + ' ' + MONTHS_GEN[m - 1];
  }

  function dayTitle(iso) {
    const today = dateKey(new Date());
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (iso === today) return 'Сьогодні';
    if (iso === dateKey(y)) return 'Вчора';
    const [yy, mm, dd] = iso.split('-').map(Number);
    return dd + ' ' + MONTHS_GEN[mm - 1] + ', ' + WEEKDAYS[new Date(yy, mm - 1, dd).getDay()];
  }

  function sortOps(list) {
    return list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  function emptyState(title, text) {
    return '<div class="card empty"><strong>' + title + '</strong>' + (text || '') + '</div>';
  }

  function dayGroups(ops) {
    const days = new Map();
    sortOps(ops).forEach(o => { if (!days.has(o.date)) days.set(o.date, []); days.get(o.date).push(o); });
    let html = '';
    days.forEach((list, day) => {
      const t = totals(list);
      const net = t.inc && !t.exp ? '+' + money(t.inc) : t.exp ? '−' + money(t.exp) : '';
      html += '<div class="sec">' + dayTitle(day) + '<span class="n">' + net + '</span></div>' +
        '<section class="card"><div class="rows">' + list.map(o => opRow(o)).join('') + '</div></section>';
    });
    return html;
  }

  // ── Огляд: плитки, кожна відкриває свій екран ──
  function viewOverview() {
    const m = state.month;
    const ops = opsOf(m);
    const t = totals(ops);
    const cur = isCurrentMonth(m);
    const today = new Date().getDate();
    const prevKey = shiftMonth(m, -1);
    // Для поточного місяця порівнюємо з тим самим періодом минулого (1-ше … сьогоднішнє число).
    const prev = totals(opsOf(prevKey).filter(o => !cur || Number(o.date.slice(8)) <= today));
    let cmp = cur ? 'від початку місяця' : 'за місяць';
    if (prev.exp > 0 && t.exp > 0) {
      const d = Math.round((t.exp - prev.exp) / prev.exp * 100);
      const when = cur ? 'ніж за ці ж дні ' + MONTHS_GEN[monthIdx(prevKey)] : 'ніж у ' + MONTHS_LOC[monthIdx(prevKey)];
      cmp = d === 0 ? 'стільки ж, ' + when : 'на ' + Math.abs(d) + '% ' + (d > 0 ? 'більше' : 'менше') + ', ' + when;
    }
    const perDay = t.exp / daysElapsed(m);
    const cats = byCategory(ops);
    const top = cats[0];

    let html = '<div class="bento">' +
      '<button class="tile wide hero" data-tab-go="trends"><div class="tile-label">Витрачено</div>' +
      '<div class="tile-val n">' + money(t.exp) + '</div><div class="tile-sub">' + esc(cmp) + '</div></button>' +

      '<button class="tile" data-action="open-days"><div class="tile-label">На день ' + icon('cal') + '</div>' +
      '<div class="tile-val n">' + money(Math.round(perDay)) + '</div><div class="tile-sub">у середньому</div></button>' +

      '<button class="tile" data-action="hist-filter" data-f="inc"><div class="tile-label">Залишок</div>' +
      '<div class="tile-val n' + (t.bal < 0 ? ' neg' : '') + '">' + money(t.bal) + '</div>' +
      (t.inc ? '<div class="meter"><i style="width:' + Math.max(0, Math.min(100, t.bal / t.inc * 100)) + '%"></i></div>'
        : '<div class="tile-sub">доходів ще немає</div>') + '</button>';

    if (top) {
      html += '<button class="tile" data-push="category" data-cat="' + esc(top.name) + '"><div class="tile-label">Найбільше</div>' +
        '<div class="tile-cat"><span class="ico" style="width:30px;height:30px;font-size:16px;border-radius:9px">' + esc(catMeta(top.name).emoji) + '</span><b>' + esc(top.name) + '</b></div>' +
        '<div class="tile-sub n">' + money(top.total) + ' · ' + Math.round(top.total / t.exp * 100) + '%</div></button>';
    } else {
      html += '<button class="tile" data-push="categories"><div class="tile-label">Категорії</div>' +
        '<div class="tile-val n">' + state.categories.length + '</div><div class="tile-sub">налаштувати</div></button>';
    }

    if (state.users.length > 1) {
      const exp = ops.filter(o => o.type === EXPENSE);
      const people = orderedUsers().map(name => ({ name, total: sum(exp.filter(o => o.who === name)) }));
      html += '<button class="tile" data-push="people"><div class="tile-label">Хто</div>' +
        '<div class="split">' + (t.exp ? people.map(p => '<i style="width:' + (p.total / t.exp * 100) + '%;background:' + userColor(p.name) + '"></i>').join('') : '') + '</div>' +
        '<div class="tile-sub">' + (t.exp ? people.map(p => esc(p.name) + ' ' + Math.round(p.total / t.exp * 100) + '%').join(' · ') : 'ще немає витрат') + '</div></button>';
    } else {
      html += '<button class="tile" data-tab-go="history"><div class="tile-label">Операцій</div>' +
        '<div class="tile-val n">' + ops.length + '</div><div class="tile-sub">за ' + esc(MONTHS[monthIdx(m)].toLowerCase()) + '</div></button>';
    }
    html += '</div>';

    const recent = sortOps(ops).slice(0, 3);
    if (recent.length) {
      html += '<section class="card" style="margin-top:10px"><div class="card-head">Останні<button class="link" data-tab-go="history">усі</button></div>' +
        '<div class="rows">' + recent.map(o => opRow(o, { showDate: true })).join('') + '</div></section>';
    } else {
      html += '<div style="margin-top:10px">' + emptyState('Почніть з першої витрати', 'Натисніть ＋ або напишіть боту «кава 85».') + '</div>';
    }

    return {
      title: monthName(m), titleAction: 'pick-month',
      right: '<button class="icon-btn" data-action="open-days" aria-label="Календар">' + icon('cal') + '</button>',
      body: html,
    };
  }

  // ── Історія: дні (календар), тижні, місяці ──
  // Фільтри-чипи й пошук діють в усіх режимах. Календар, тижні й місяці фарбуються за витратами.

  function filteredOps(list) {
    const q = state.histQuery.trim().toLowerCase();
    const me = state.me && state.me.name;
    return list.filter(o =>
      (state.histFilter === 'all' || (state.histFilter === 'exp' && o.type === EXPENSE) ||
        (state.histFilter === 'inc' && o.type === INCOME) || (state.histFilter === 'mine' && o.who === me)) &&
      (!q || (o.category + ' ' + o.comment).toLowerCase().includes(q)));
  }

  /** Відтінок клітинки: понад середнє суцільний акцент, нижче пропорційно (одна оренда не гасить решту). */
  function heat(v, avg) {
    if (!v) return '';
    const pct = v > avg ? 100 : Math.round(18 + 52 * v / Math.max(avg, 1));
    return ' style="background:color-mix(in srgb, var(--accent) ' + pct + '%, var(--surface-2))"';
  }

  function emptyFiltered() {
    return emptyState(state.histQuery ? 'Нічого не знайшли' : 'Тут поки порожньо', state.histQuery ? 'Спробуйте інше слово або інший період.' : '');
  }

  // Дні: календар місяця; тап по дню показує лише його, повторний тап знову весь місяць.
  function historyDays() {
    const m = state.month;
    const exp = opsOf(m).filter(o => o.type === EXPENSE);
    const perDay = sum(exp) / daysElapsed(m);
    const byDay = {};
    exp.forEach(o => { byDay[o.date] = (byDay[o.date] || 0) + o.amount; });
    const todayKey = dateKey(new Date());
    const [y, mm] = m.split('-').map(Number);
    const lead = (new Date(y, mm - 1, 1).getDay() + 6) % 7;
    if (state.histDay && state.histDay.slice(0, 7) !== m) state.histDay = null;

    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span></span>';
    for (let d = 1; d <= daysIn(m); d++) {
      const key = m + '-' + pad(d);
      const v = byDay[key] || 0;
      const cls = ['day'];
      if (key > todayKey) cls.push('fut');
      else if (v) { cls.push('has'); if (v > perDay) cls.push('hot'); }
      if (key === todayKey) cls.push('today');
      if (key === state.histDay) cls.push('sel');
      cells += '<button class="' + cls.join(' ') + '"' + (key > todayKey ? '' : heat(v, perDay)) + ' data-action="cal-day" data-day="' + key + '"' +
        (key > todayKey ? ' disabled' : '') + ' aria-label="' + d + ' ' + MONTHS_GEN[mm - 1] + (v ? ', ' + money(v) : '') + '"' +
        (key === state.histDay ? ' aria-pressed="true"' : '') + '>' + d + '</button>';
    }

    let html = '<section class="tile cal-card"><div class="cal-nav">' +
      '<button class="icon-btn" data-action="cal-month" data-d="-1" aria-label="Попередній місяць">' + icon('left') + '</button>' +
      '<b>' + esc(monthName(m, true)) + '</b>' +
      '<button class="icon-btn" data-action="cal-month" data-d="1" aria-label="Наступний місяць"' + (isCurrentMonth(m) ? ' disabled' : '') + '>' + icon('right') + '</button></div>' +
      '<div class="cal-wd"><span>пн</span><span>вт</span><span>ср</span><span>чт</span><span>пт</span><span>сб</span><span>нд</span></div>' +
      '<div class="cal">' + cells + '</div>' +
      '<div class="cal-legend"><span><i style="background:color-mix(in srgb, var(--accent) 35%, var(--surface-2))"></i>менше</span>' +
      '<span><i style="background:var(--accent)"></i>більше за ' + money(Math.round(perDay)) + ' на день</span></div></section>';

    const list = filteredOps(state.histDay ? opsOf(m).filter(o => o.date === state.histDay) : opsOf(m));
    if (state.histDay) {
      const t = totals(list);
      html += '<div class="sec">' + dayTitle(state.histDay) + '<span class="n">' + (t.exp ? '−' + money(t.exp) : '') + '</span></div>' +
        (list.length ? '<section class="card"><div class="rows">' + sortOps(list).map(o => opRow(o)).join('') + '</div></section>'
          : '<p class="hint" style="text-align:center">Цього дня без операцій</p>') +
        '<button class="btn ghost" data-action="cal-day" data-day="' + state.histDay + '">Показати весь місяць</button>';
    } else {
      html += list.length ? dayGroups(list) : emptyFiltered();
    }
    return html;
  }

  // Тижні: пн–нд, що перетинаються з місяцем; тап розгортає дні тижня.
  function historyWeeks() {
    const m = state.month;
    const [y, mm] = m.split('-').map(Number);
    const first = new Date(y, mm - 1, 1);
    const start = new Date(first);
    start.setDate(1 - (first.getDay() + 6) % 7);
    const todayKey = dateKey(new Date());
    const weeks = [];
    for (const d = new Date(start); monthKey(d) <= m && dateKey(d) <= todayKey; d.setDate(d.getDate() + 7)) {
      const from = dateKey(d);
      const e = new Date(d); e.setDate(e.getDate() + 6);
      const to = dateKey(e);
      const ops = filteredOps(state.ops.filter(o => o.date >= from && o.date <= to));
      weeks.push({ from, to, ops, t: totals(ops), cur: from <= todayKey && todayKey <= to });
    }
    weeks.reverse();
    // З чипом «Доходи» рахуємо доходи, інакше витрати. «Звичайний» тиждень – медіана завершених:
    // тиждень з орендою не роздуває норму, як це робило б середнє.
    const val = w => (state.histFilter === 'inc' ? w.t.inc : w.t.exp);
    // Норма з 12 завершених тижнів до кінця місяця (або до сьогодні), не лише з тижнів цього місяця.
    const end = new Date(Math.min(Date.now(), new Date(y, mm, 0).getTime()));
    const mon = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (end.getDay() + 6) % 7);
    const done = [];
    for (let i = 1; i <= 12; i++) {
      const a = new Date(mon); a.setDate(a.getDate() - 7 * i);
      const b = new Date(a); b.setDate(b.getDate() + 6);
      const v = val({ t: totals(filteredOps(state.ops.filter(o => o.date >= dateKey(a) && o.date <= dateKey(b)))) });
      if (v) done.push(v);
    }
    done.sort((p, q) => p - q);
    const avg = done.length ? (done[(done.length - 1) >> 1] + done[done.length >> 1]) / 2 : 0;
    const max = Math.max(1, ...weeks.map(val));
    const label = w => {
      const [, m1, d1] = w.from.split('-').map(Number);
      const [, m2, d2] = w.to.split('-').map(Number);
      return m1 === m2 ? d1 + '–' + d2 + ' ' + MONTHS_GEN[m2 - 1] : d1 + ' ' + MONTHS_GEN[m1 - 1] + ' – ' + d2 + ' ' + MONTHS_GEN[m2 - 1];
    };

    if (!weeks.some(w => w.ops.length)) return emptyFiltered();
    let html = avg ? '<p class="hint" style="margin-top:0">Звичайний тиждень: ' + money(Math.round(avg)) + (state.histFilter === 'inc' ? ' доходів' : '') + '</p>' : '';
    weeks.forEach(w => {
      const open = state.openWeek === w.from;
      const diff = avg && !w.cur ? Math.round((val(w) - avg) / avg * 100) : null;
      html += '<section class="card week' + (open ? ' open' : '') + '">' +
        '<button class="week-head" data-action="week-toggle" data-from="' + w.from + '" aria-expanded="' + open + '">' +
        '<span class="row-main"><div class="row-title">' + (w.cur ? 'Цей тиждень' : label(w)) + '</div>' +
        '<div class="row-sub">' + (w.cur ? label(w) + ' · ' : '') + w.ops.length + ' ' + plural(w.ops.length, 'операція', 'операції', 'операцій') +
        (diff !== null && diff !== 0 ? ' · ' + (diff > 0 ? '+' : '−') + Math.abs(diff) + '%' : '') + '</div>' +
        '<div class="meter"><i style="width:' + (val(w) / max * 100) + '%"></i></div></span>' +
        '<span class="row-end"><b>' + (w.t.exp ? '−' + money(w.t.exp) : '') + '</b>' + (w.t.inc ? '<span class="pos">+' + money(w.t.inc) + '</span>' : '') + '</span>' +
        icon(open ? 'down' : 'right') + '</button>' +
        (open ? '<div class="week-body">' + (w.ops.length ? dayGroups(w.ops) : '<p class="hint">Без операцій</p>') + '</div>' : '') +
        '</section>';
    });
    return html;
  }

  // Місяці: рік сіткою 3×4, тап відкриває дні місяця.
  function historyMonths() {
    const year = state.histYear;
    const nowKey = monthKey(new Date());
    const months = [];
    for (let i = 1; i <= 12; i++) months.push(year + '-' + pad(i));
    const inc = state.histFilter === 'inc';
    const data = months.map(m => { const t = totals(filteredOps(opsOf(m))); return Object.assign({ m, v: inc ? t.inc : t.exp }, t); });
    const past = data.filter(d => d.m <= nowKey && d.v);
    const avg = past.length ? sum(past.map(d => ({ amount: d.v }))) / past.length : 0;
    const yt = data.reduce((a, d) => ({ exp: a.exp + d.exp, inc: a.inc + d.inc }), { exp: 0, inc: 0 });

    let html = '<section class="tile cal-card"><div class="cal-nav">' +
      '<button class="icon-btn" data-action="year-shift" data-d="-1" aria-label="Попередній рік">' + icon('left') + '</button>' +
      '<b>' + year + '</b>' +
      '<button class="icon-btn" data-action="year-shift" data-d="1" aria-label="Наступний рік"' + (year >= new Date().getFullYear() ? ' disabled' : '') + '>' + icon('right') + '</button></div>' +
      '<div class="mgrid">' + data.map(d => {
        const fut = d.m > nowKey;
        const cls = ['mcell'];
        if (fut) cls.push('fut'); else if (d.v) { cls.push('has'); if (d.v > avg) cls.push('hot'); }
        if (d.m === nowKey) cls.push('today');
        return '<button class="' + cls.join(' ') + '"' + (fut ? ' disabled' : heat(d.v, avg)) + ' data-action="month-open" data-month="' + d.m + '">' +
          '<span>' + MONTHS_SHORT[monthIdx(d.m)] + '</span><b class="n">' + (d.v ? moneyShort(d.v) : '') + '</b></button>';
      }).join('') + '</div>' +
      '<div class="cal-legend"><span><i style="background:color-mix(in srgb, var(--accent) 35%, var(--surface-2))"></i>менше</span>' +
      '<span><i style="background:var(--accent)"></i>більше за ' + money(Math.round(avg)) + ' на місяць</span></div></section>' +
      '<div class="stats" style="margin-top:10px">' +
      '<div class="stat"><span>Витрати за ' + year + '</span><b>' + money(yt.exp) + '</b></div>' +
      '<div class="stat"><span>Доходи за ' + year + '</span><b class="pos">' + money(yt.inc) + '</b></div>' +
      '<div class="stat"><span>Відкладено</span><b class="' + (yt.inc - yt.exp < 0 ? 'neg' : 'pos') + '">' + money(yt.inc - yt.exp) + '</b></div>' +
      '<div class="stat"><span>Середнє / міс</span><b>' + money(Math.round(avg)) + '</b></div></div>';
    return html;
  }

  function historyList() {
    return state.histMode === 'weeks' ? historyWeeks() : state.histMode === 'months' ? historyMonths() : historyDays();
  }

  function viewHistory() {
    const chip = (id, label) => '<button class="chip' + (state.histFilter === id ? ' on' : '') + '" data-action="hist-chip" data-f="' + id + '">' + label + '</button>';
    const mode = (id, label) => '<button data-action="hist-mode" data-mode="' + id + '" class="' + (state.histMode === id ? 'on' : '') + '">' + label + '</button>';
    const body = '<div class="seg">' + mode('days', 'Дні') + mode('weeks', 'Тижні') + mode('months', 'Місяці') + '</div>' +
      '<div class="chips">' + chip('all', 'Усі') + chip('exp', 'Витрати') + chip('inc', 'Доходи') +
      (state.users.length > 1 ? chip('mine', 'Мої') : '') + '</div>' +
      (state.histSearch ? '<label class="search"><input id="h-q" type="search" placeholder="кава, сільпо" autocomplete="off" value="' + esc(state.histQuery) + '"></label>' : '') +
      '<div id="h-list">' + historyList() + '</div>';
    return {
      title: 'Історія',
      sub: state.histMode === 'months' ? String(state.histYear) : monthName(state.month),
      subAction: state.histMode === 'months' ? '' : 'pick-month',
      right: '<button class="icon-btn" data-action="toggle-search" aria-label="Пошук">' + icon(state.histSearch ? 'x' : 'search') + '</button>',
      body,
    };
  }

  // ── Категорія ──
  function viewCategory(scr) {
    const name = scr.cat;
    const meta = catMeta(name);
    const m = state.month;
    const ops = opsOf(m).filter(o => o.category === name);
    const total = sum(ops);
    const monthTotal = totals(opsOf(m))[meta.type === INCOME ? 'inc' : 'exp'];
    const prevTotal = sum(opsOf(shiftMonth(m, -1)).filter(o => o.category === name));
    let cmp = '';
    if (prevTotal) {
      const d = Math.round((total - prevTotal) / prevTotal * 100);
      cmp = d === 0 ? ' · як у ' + MONTHS_LOC[monthIdx(shiftMonth(m, -1))] : ' · ' + (d > 0 ? '+' : '−') + Math.abs(d) + '% до ' + MONTHS_GEN[monthIdx(shiftMonth(m, -1))];
    }
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(m, -i));
    const vals = months.map(k => sum(opsOf(k).filter(o => o.category === name)));
    const max = Math.max(1, ...vals);

    let html = '<section class="tile" style="margin-bottom:10px"><div class="tile-label">' + esc(MONTHS[monthIdx(m)]) + '</div>' +
      '<div class="tile-val n" style="font-size:26px">' + money(total) + '</div>' +
      '<div class="tile-sub">' + (monthTotal ? Math.round(total / monthTotal * 100) + '% ' + (meta.type === INCOME ? 'доходів' : 'витрат') : 'немає операцій') + esc(cmp) + '</div>' +
      '<div class="bars" style="height:110px">' + months.map((k, i) =>
        '<div class="bar-col' + (k === m ? ' active' : '') + '">' + (k === m && vals[i] ? '<span class="bar-val">' + moneyShort(vals[i]) + '</span>' : '') +
        '<div class="bar-pair"><i class="' + (meta.type === INCOME ? 'in' : 'e') + '" style="height:' + (vals[i] / max * 100) + '%;width:60%;max-width:28px"></i></div>' +
        '<span>' + MONTHS_SHORT[monthIdx(k)] + '</span></div>').join('') + '</div></section>';

    html += ops.length
      ? '<div class="label">Операції</div><section class="card"><div class="rows">' + sortOps(ops).map(o => opRow(o, { showDate: true, byComment: true })).join('') + '</div></section>'
      : emptyState('Цього місяця тут порожньо', '');
    if (name !== 'Секрет') {
      html += '<p class="hint">Ключові слова: ' + (meta.keywords && meta.keywords.length ? esc(meta.keywords.join(', ')) : 'немає') + '</p>';
    }
    return {
      title: meta.emoji + ' ' + name, sub: monthName(m),
      right: name !== 'Секрет' && state.categories.some(c => c.name === name)
        ? '<button class="icon-btn" data-action="edit-cat" data-cat="' + esc(name) + '" aria-label="Редагувати категорію">' + icon('pencil') + '</button>' : '',
      body: html,
    };
  }

  // ── Хто скільки ──
  function viewPeople() {
    const ops = opsOf(state.month).filter(o => o.type === EXPENSE);
    const total = sum(ops);
    const people = orderedUsers().map(name => {
      const mine = ops.filter(o => o.who === name);
      return { name, total: sum(mine), count: mine.length, top: byCategory(mine)[0] };
    });
    if (!total) return { title: 'Хто скільки', sub: monthName(state.month), body: emptyState('Цього місяця ще немає витрат', '') };

    let html = '<div class="split" style="height:12px;border-radius:6px;margin:0 0 12px">' +
      people.map(p => '<i style="width:' + (p.total / total * 100) + '%;background:' + userColor(p.name) + '"></i>').join('') + '</div>' +
      '<section class="card"><div class="rows">' + people.map(p =>
        '<div class="row"><span class="ico" style="background:' + userColor(p.name) + ';color:var(--on-accent);font-weight:700;font-size:16px">' + esc(p.name.slice(0, 1).toUpperCase()) + '</span>' +
        '<span class="row-main"><div class="row-title">' + esc(p.name) + (state.me && p.name === state.me.name ? ' (ви)' : '') + '</div>' +
        '<div class="row-sub">' + p.count + ' ' + plural(p.count, 'операція', 'операції', 'операцій') + (p.top ? ' · найбільше ' + esc(p.top.name) : '') + '</div></span>' +
        '<span class="row-end"><b>' + money(p.total) + '</b><span>' + Math.round(p.total / total * 100) + '%</span></span></div>'
      ).join('') + '</div></section>';

    html += '<div class="label">По категоріях</div><section class="card"><div class="rows">' + byCategory(ops).map(c => {
      const parts = people.map(p => {
        const v = sum(ops.filter(o => o.who === p.name && o.category === c.name));
        return v ? '<i style="width:' + (v / c.total * 100) + '%;background:' + userColor(p.name) + '"></i>' : '';
      }).join('');
      return '<button class="row" data-push="category" data-cat="' + esc(c.name) + '"><span class="ico">' + esc(catMeta(c.name).emoji) + '</span>' +
        '<span class="row-main"><div class="row-title">' + esc(c.name) + '</div><div class="split" style="height:6px;margin:6px 0 0">' + parts + '</div></span>' +
        '<span class="row-end"><b>' + money(c.total) + '</b></span></button>';
    }).join('') + '</div></section>';
    return { title: 'Хто скільки', sub: monthName(state.month), body: html };
  }

  // ── Тренди (колишнє «Порівняння») ──
  function viewTrends() {
    const N = state.trendN;
    const end = monthKey(new Date());
    const months = [];
    for (let i = N - 1; i >= 0; i--) months.push(shiftMonth(end, -i));
    const data = months.map(m => Object.assign({ m }, totals(opsOf(m))));
    const max = Math.max(1, ...data.map(d => Math.max(d.exp, d.inc)));
    const sel = months.includes(state.month) ? state.month : end;

    let html = '<div class="seg"><button data-action="trend-n" data-n="6" class="' + (N === 6 ? 'on' : '') + '">6 місяців</button>' +
      '<button data-action="trend-n" data-n="12" class="' + (N === 12 ? 'on' : '') + '">Рік</button></div>' +
      '<section class="tile" style="margin-bottom:10px"><div class="bars" style="gap:' + (N > 6 ? 4 : 8) + 'px">' + data.map(d =>
        '<button class="bar-col' + (d.m === sel ? ' active' : '') + '" data-action="set-month" data-month="' + d.m + '" aria-label="' + esc(monthName(d.m, true)) + ': ' + money(d.exp) + '">' +
        (d.m === sel && d.exp ? '<span class="bar-val">' + moneyShort(d.exp) + '</span>' : '') +
        '<div class="bar-pair"><i class="e" style="height:' + (d.exp / max * 100) + '%"></i><i class="in" style="height:' + (d.inc / max * 100) + '%"></i></div>' +
        '<span>' + MONTHS_SHORT[monthIdx(d.m)] + '</span></button>').join('') + '</div>' +
      '<div class="legend"><span><i style="background:var(--accent)"></i>Витрати</span><span><i style="background:var(--pos)"></i>Доходи</span><span>тап відкриває місяць</span></div></section>';

    const withData = data.filter(d => d.exp > 0);
    const avg = withData.length ? sum(withData.map(d => ({ amount: d.exp }))) / withData.length : 0;
    const cur = data.find(d => d.m === sel);
    const saved = sum(data.map(d => ({ amount: d.bal })));
    html += '<div class="stats">' +
      '<div class="stat"><span>Середнє / міс</span><b>' + money(Math.round(avg)) + '</b></div>' +
      '<div class="stat"><span>Відкладено за ' + (N === 12 ? 'рік' : N + ' міс') + '</span><b class="' + (saved < 0 ? 'neg' : 'pos') + '">' + (saved > 0 ? '+' : '') + money(saved) + '</b></div>' +
      '<div class="stat"><span>' + esc(MONTHS[monthIdx(sel)]) + ' до середнього</span><b class="' + (avg && cur.exp > avg ? 'neg' : 'pos') + '">' +
      (avg ? (cur.exp >= avg ? '+' : '−') + money(Math.round(Math.abs(cur.exp - avg))) : '—') + '</b></div>' +
      '<div class="stat"><span>Норма заощаджень</span><b>' + (cur.inc ? Math.round(cur.bal / cur.inc * 100) + '%' : '—') + '</b></div></div>';

    const prevKey = shiftMonth(sel, -1);
    const curCats = byCategory(opsOf(sel));
    const prevCats = byCategory(opsOf(prevKey));
    const rows = [...new Set([...curCats, ...prevCats].map(c => c.name))].map(name => {
      const a = (curCats.find(c => c.name === name) || { total: 0 }).total;
      const b = (prevCats.find(c => c.name === name) || { total: 0 }).total;
      return { name, a, b, d: a - b };
    }).filter(r => r.d).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 8);

    html += '<div class="label">Що змінилось: ' + esc(MONTHS[monthIdx(sel)].toLowerCase()) + ' до ' + esc(MONTHS_GEN[monthIdx(prevKey)]) + '</div>';
    html += rows.length ? '<section class="card"><div class="rows">' + rows.map(r =>
      '<button class="row" data-push="category" data-cat="' + esc(r.name) + '"><span class="ico">' + esc(catMeta(r.name).emoji) + '</span>' +
      '<span class="row-main"><div class="row-title">' + esc(r.name) + '</div><div class="row-sub n">' + money(r.b) + ' → ' + money(r.a) + '</div></span>' +
      '<span class="row-end"><b class="' + (r.d > 0 ? 'neg' : 'pos') + '">' + (r.d > 0 ? '+' : '−') + money(Math.abs(r.d)) + '</b></span></button>'
    ).join('') + '</div></section>' : emptyState('Без змін', '');
    return { title: 'Тренди', sub: N === 12 ? 'за рік' : 'за 6 місяців', body: html };
  }

  // ── Налаштування ──
  function viewSettings() {
    const mode = themeMode();
    const seg = (id, label) => '<button data-action="theme" data-mode="' + id + '" class="' + (mode === id ? 'on' : '') + '">' + label + '</button>';
    const html = '<div class="label" style="margin-top:4px">Тема</div>' +
      '<div class="seg">' + seg('system', 'Як у системі') + seg('light', 'Світла') + seg('dark', 'Темна') + '</div>' +
      '<div class="label">Бюджет</div><section class="card"><div class="rows">' +
      '<button class="row" data-push="categories"><span class="ico">🗂</span><span class="row-main"><div class="row-title">Категорії й ключові слова</div>' +
      '<div class="row-sub">Додати, перейменувати, навчити бота</div></span><span class="row-end mu">' + state.categories.length + ' ›</span></button>' +
      '<div class="row"><span class="ico">' + esc(state.currency) + '</span><span class="row-main"><div class="row-title">Валюта</div>' +
      '<div class="row-sub">Змінюється в таблиці</div></span><span class="row-end mu">' + esc(state.currency) + '</span></div>' +
      '<div class="row"><span class="ico">👥</span><span class="row-main"><div class="row-title">Учасники</div>' +
      '<div class="row-sub">' + esc(orderedUsers().join(', ')) + '</div></span><span class="row-end mu">' + state.users.length + '</span></div>' +
      '</div></section>' +
      quickAccessHtml() +
      '<div class="label">Дані</div><section class="card"><div class="rows">' +
      '<button class="row" data-action="sync-now"><span class="ico">' + icon('refresh') + '</span><span class="row-main"><div class="row-title">Оновити дані</div>' +
      '<div class="row-sub">' + (state.syncedAt ? 'оновлено ' + timeLabel(state.syncedAt) : 'з таблиці') + '</div></span></button>' +
      '</div></section>' +
      (DEMO ? '<p class="hint">Демо-режим: дані вигадані й живуть до перезавантаження.</p>' : '');
    return { title: 'Налаштування', body: html };
  }

  // ── Швидкий доступ: ярлик на домашньому екрані (Telegram 8.0+) і старт одразу з додавання ──
  const homeScreen = { status: '' }; // unsupported | unknown | added | missed
  function homeScreenSupported() {
    return !!(tg && tg.addToHomeScreen && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0'));
  }
  function checkHomeScreen() {
    if (!homeScreenSupported() || DEMO) return;
    try {
      tg.checkHomeScreenStatus(st => {
        homeScreen.status = st;
        if (current().name === 'settings') render();
      });
      tg.onEvent('homeScreenAdded', () => {
        homeScreen.status = 'added';
        toast('Ярлик додано 👌');
        if (current().name === 'settings') render();
      });
    } catch (e) { /* старі клієнти */ }
  }

  function quickAccessHtml() {
    const canAdd = homeScreenSupported() && homeScreen.status !== 'unsupported';
    const added = homeScreen.status === 'added';
    const on = startOnAdd();
    return '<div class="label">Швидкий доступ</div><section class="card"><div class="rows">' +
      (canAdd || DEMO
        ? '<button class="row" data-action="home-add"' + (added ? ' disabled' : '') + '><span class="ico">📲</span><span class="row-main"><div class="row-title">Ярлик на домашньому екрані</div>' +
          '<div class="row-sub">' + (added ? 'Уже додано' : 'Відкривати Дом.бух однією іконкою') + '</div></span>' +
          '<span class="row-end mu">' + (added ? '✓' : '›') + '</span></button>'
        : '') +
      '<button class="row" data-action="start-add" aria-pressed="' + on + '"><span class="ico">➕</span><span class="row-main"><div class="row-title">Відкривати з додавання</div>' +
      '<div class="row-sub">Одразу шторка нової витрати</div></span>' +
      '<span class="row-end" style="color:' + (on ? 'var(--accent-ink)' : 'var(--muted)') + '">' + (on ? 'Увімк.' : 'Вимк.') + '</span></button>' +
      '</div></section>';
  }

  // ── Категорії й ключові слова ──
  function isFallback(name) { return name === FALLBACK[EXPENSE] || name === FALLBACK[INCOME]; }

  function viewCategories() {
    const counts = {};
    state.ops.forEach(o => { counts[o.category] = (counts[o.category] || 0) + 1; });
    const group = (type, title) => {
      const list = state.categories.filter(c => c.type === type);
      return '<div class="sec">' + title + '<span class="n">' + list.length + '</span></div>' +
        '<section class="card"><div class="rows">' + list.map(c => {
          const kw = c.keywords.length ? c.keywords.slice(0, 5).join(', ') + (c.keywords.length > 5 ? ' +' + (c.keywords.length - 5) : '') : 'без ключових слів';
          return '<button class="row" data-action="edit-cat" data-cat="' + esc(c.name) + '">' +
            '<span class="ico">' + esc(c.emoji || '•') + '</span>' +
            '<span class="row-main"><div class="row-title">' + esc(c.name) + '</div><div class="row-sub">' + esc(kw) + '</div></span>' +
            '<span class="row-end"><span>' + (counts[c.name] || 0) + ' оп. ›</span></span></button>';
        }).join('') + '</div></section>';
    };
    return {
      title: 'Категорії',
      right: '<button class="icon-btn" data-action="new-cat" aria-label="Нова категорія">' + icon('plus') + '</button>',
      body: group(EXPENSE, 'Витрати') + group(INCOME, 'Доходи') +
        '<p class="hint">Ключові слова допомагають боту: якщо в повідомленні є слово «сільпо», запис потрапить у «Продукти». ' +
        'Бот також сам запамʼятовує слова, коли ви обираєте категорію кнопкою.</p>',
    };
  }

  // ───────── Шторки ─────────

  const useMainButton = !DEMO && !!(tg && tg.MainButton);

  function showSheetLayer() {
    const fresh = $('#sheet').hidden;
    $('#sheet').hidden = false;
    $('#sheet-backdrop').hidden = false;
    if (fresh) history.pushState({ d: depth() }, '');
    updateBackButton();
    if (state.sheet.kind !== 'month' && state.sheet.kind !== 'bulk') showMainButton();
  }

  /** Закрити шторку кнопкою, тапом по фону чи після збереження: через історію, щоб «назад» не розсинхронізувався. */
  function closeSheet() {
    if (state.sheet) history.back();
  }

  function hideSheet() {
    state.sheet = null;
    resetSheetDrag();
    $('#sheet').hidden = true;
    $('#sheet-backdrop').hidden = true;
    if (useMainButton) { try { tg.MainButton.hide(); } catch (e) { /* ок */ } }
    updateBackButton();
  }

  // Свайп униз за верхню частину шторки (смужка й заголовок) закриває її, як системні шторки.
  // Лише зверху: так не заважає прокрутці категорій і полям вводу.
  let drag = null;
  function resetSheetDrag() {
    drag = null;
    const sh = $('#sheet');
    sh.style.transition = '';
    sh.style.transform = '';
    $('#sheet-backdrop').style.opacity = '';
  }
  $('#sheet').addEventListener('pointerdown', e => {
    const sh = $('#sheet');
    if (e.button > 0 || sh.scrollTop > 0 || e.target.closest('button, input, textarea')) return;
    if (e.clientY - sh.getBoundingClientRect().top > 72) return;
    drag = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0 };
    try { sh.setPointerCapture(e.pointerId); } catch (err) { /* синтетичні події */ }
    sh.style.transition = 'none';
  });
  $('#sheet').addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    const sh = $('#sheet');
    sh.style.transform = 'translateY(' + drag.dy + 'px)';
    $('#sheet-backdrop').style.opacity = String(Math.max(0, 1 - drag.dy / sh.offsetHeight));
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const sh = $('#sheet');
    const speed = drag.dy / Math.max(1, e.timeStamp - drag.t);
    const close = drag.dy > Math.min(120, sh.offsetHeight / 3) || (drag.dy > 30 && speed > 0.6);
    drag = null;
    sh.style.transition = 'transform .2s ease';
    if (close) {
      sh.style.transform = 'translateY(100%)';
      haptic('light');
      setTimeout(closeSheet, 180);
    } else {
      sh.style.transform = '';
      $('#sheet-backdrop').style.opacity = '';
    }
  }
  $('#sheet').addEventListener('pointerup', endDrag);
  $('#sheet').addEventListener('pointercancel', endDrag);

  function showMainButton() {
    if (!useMainButton || !state.sheet) return;
    try {
      tg.MainButton.setParams({
        text: state.sheet.isEdit ? 'Зберегти' : 'Додати',
        color: cssVar('--accent'), text_color: '#000000', is_visible: true, is_active: true,
      });
    } catch (e) { /* старі клієнти */ }
  }

  function onMainButton() {
    if (!state.sheet) return;
    if (state.sheet.kind === 'cat') saveCat(); else if (state.sheet.kind !== 'month') saveSheet();
  }

  // Вибір місяця
  function openMonthSheet() {
    state.sheet = { kind: 'month' };
    renderSheet();
    showSheetLayer();
  }
  function renderMonthSheet() {
    const end = monthKey(new Date());
    const list = [];
    for (let i = 0; i < 12; i++) list.push(shiftMonth(end, -i));
    $('#sheet').innerHTML = '<div class="grabber"></div>' +
      '<div class="sheet-title"><h3>Місяць</h3><button data-action="close-sheet">Закрити</button></div>' +
      '<div class="rows">' + list.map(m => {
        const t = totals(opsOf(m));
        return '<button class="row" data-action="pick-month-go" data-month="' + m + '">' +
          '<span class="row-main"><div class="row-title"' + (m === state.month ? ' style="color:var(--accent-ink)"' : '') + '>' + esc(monthName(m, true)) + '</div>' +
          '<div class="row-sub">' + (t.exp || t.inc ? 'витрати ' + money(t.exp) : 'без операцій') + '</div></span>' +
          (m === state.month ? '<span class="row-end" style="color:var(--accent-ink)">✓</span>' : '') + '</button>';
      }).join('') + '</div>';
  }

  // Операція
  function openSheet(op) {
    const defDate = isCurrentMonth(state.month) ? dateKey(new Date()) : state.month + '-01';
    state.sheet = op
      ? { kind: 'op', id: op.id, isEdit: true, type: op.type, amount: String(op.amount).replace('.', ','), category: op.category, comment: op.comment, date: op.date }
      : { kind: 'op', type: EXPENSE, amount: '', category: null, comment: '', date: defDate };
    renderSheet();
    showSheetLayer();
    if (!op) { const i = $('#f-amount'); if (i) i.focus(); }
  }

  /** Категорії за частотою за останні 4 місяці; решта в порядку з таблиці. */
  function rankedCats(type) {
    const since = shiftMonth(monthKey(new Date()), -4);
    const freq = {};
    state.ops.forEach(o => { if (o.type === type && o.month >= since) freq[o.category] = (freq[o.category] || 0) + 1; });
    const list = state.categories.filter(c => c.type === type);
    return list.map((c, i) => ({ c, i, f: freq[c.name] || 0 })).sort((a, b) => b.f - a.f || a.i - b.i).map(x => x.c);
  }

  function renderOpSheet() {
    const s = state.sheet;
    const all = rankedCats(s.type);
    let shown = all;
    if (!s.showAll && all.length > TOP_CATS) {
      shown = all.slice(0, TOP_CATS - 1);
      const sel = all.find(c => c.name === s.category);
      if (sel && !shown.includes(sel)) shown[shown.length - 1] = sel;
    }
    const hidden = all.length - shown.length;
    $('#sheet').innerHTML =
      '<div class="grabber"></div>' +
      '<div class="sheet-title"><h3>' + (s.isEdit ? 'Редагування' : s.type === INCOME ? 'Новий дохід' : 'Нова витрата') + '</h3><button data-action="close-sheet">Закрити</button></div>' +
      '<div class="seg"><button data-action="set-type" data-type="' + EXPENSE + '" class="' + (s.type === EXPENSE ? 'on' : '') + '">Витрата</button>' +
      '<button data-action="set-type" data-type="' + INCOME + '" class="' + (s.type === INCOME ? 'on' : '') + '">Дохід</button></div>' +
      '<label class="amount-field" id="amount-wrap"><input id="f-amount" inputmode="decimal" placeholder="0" autocomplete="off" aria-label="Сума" value="' + esc(s.amount) + '"><span>' + esc(state.currency) + '</span></label>' +
      '<div class="cat-grid">' + shown.map(c =>
        '<button class="cat-chip' + (s.category === c.name ? ' on' : '') + '" data-action="pick-cat" data-cat="' + esc(c.name) + '"><span class="e">' + esc(c.emoji || '•') + '</span>' + esc(c.name) + '</button>'
      ).join('') + (hidden > 0 ? '<button class="cat-chip more" data-action="more-cats">Ще ' + hidden + '</button>' : '') + '</div>' +
      '<div class="field-row"><label class="field"><input id="f-comment" placeholder="Коментар" maxlength="200" aria-label="Коментар" value="' + esc(s.comment) + '"></label>' +
      '<label class="field"><input id="f-date" type="date" aria-label="Дата" value="' + esc(s.date) + '"></label></div>' +
      (useMainButton ? '' : '<button class="btn" data-action="save">' + (s.isEdit ? 'Зберегти' : 'Додати') + '</button>') +
      (s.isEdit ? '<button class="btn danger" data-action="delete">Видалити</button>' : '');
  }

  function openCatSheet(cat) {
    state.sheet = cat
      ? { kind: 'cat', isEdit: true, original: cat.name, type: cat.type, name: cat.name, emoji: cat.emoji, keywords: cat.keywords.join(', ') }
      : { kind: 'cat', type: EXPENSE, name: '', emoji: '', keywords: '' };
    renderSheet();
    showSheetLayer();
  }

  function renderCatSheet() {
    const s = state.sheet;
    const locked = s.isEdit && isFallback(s.original);
    $('#sheet').innerHTML =
      '<div class="grabber"></div>' +
      '<div class="sheet-title"><h3>' + (s.isEdit ? 'Категорія' : 'Нова категорія') + '</h3><button data-action="close-sheet">Закрити</button></div>' +
      (s.isEdit ? '' :
        '<div class="seg"><button data-action="set-type" data-type="' + EXPENSE + '" class="' + (s.type === EXPENSE ? 'on' : '') + '">Витрата</button>' +
        '<button data-action="set-type" data-type="' + INCOME + '" class="' + (s.type === INCOME ? 'on' : '') + '">Дохід</button></div>') +
      '<div class="field-row" style="grid-template-columns:72px minmax(0,1fr)">' +
      '<label class="field"><input id="c-emoji" placeholder="🙂" maxlength="8" aria-label="Емодзі" value="' + esc(s.emoji) + '" style="text-align:center;font-size:22px;padding:8px"></label>' +
      '<label class="field"><input id="c-name" placeholder="Назва" maxlength="30" aria-label="Назва" value="' + esc(s.name) + '"' + (locked ? ' disabled' : '') + '></label>' +
      '</div>' +
      '<label class="field"><span class="field-label">Ключові слова через кому</span>' +
      '<textarea id="c-keywords" rows="4" placeholder="сільпо, атб, магазин">' + esc(s.keywords) + '</textarea></label>' +
      (s.isEdit && !locked ? '<p class="hint" style="margin:0 0 8px">Якщо перейменувати, усі операції цієї категорії теж оновляться.</p>' : '') +
      (useMainButton ? '' : '<button class="btn" data-action="save-cat">' + (s.isEdit ? 'Зберегти' : 'Додати') + '</button>') +
      (s.isEdit && !locked ? '<button class="btn danger" data-action="delete-cat">Видалити</button>' : '');
  }

  function renderSheet() {
    const k = state.sheet.kind;
    if (k === 'cat') renderCatSheet();
    else if (k === 'month') renderMonthSheet();
    else if (k === 'bulk') renderBulkSheet();
    else renderOpSheet();
  }

  function readCatInputs() {
    const s = state.sheet;
    s.emoji = $('#c-emoji').value;
    s.name = $('#c-name').value;
    s.keywords = $('#c-keywords').value;
  }

  function readSheetInputs() {
    const s = state.sheet;
    if (!s || s.kind === 'month') return;
    if (s.kind === 'cat') return readCatInputs();
    s.amount = $('#f-amount').value;
    s.comment = $('#f-comment').value;
    s.date = $('#f-date').value || s.date;
  }

  function setSaving(on, label) {
    if (useMainButton) {
      try { if (on) tg.MainButton.showProgress(false); else tg.MainButton.hideProgress(); } catch (e) { /* ок */ }
      return;
    }
    const btn = $('[data-action="save-cat"]');
    if (btn) { btn.disabled = on; btn.textContent = label; }
  }

  async function saveCat() {
    readCatInputs();
    const s = state.sheet;
    if (!s.name.trim()) {
      $('#c-name').focus();
      haptic('error');
      return;
    }
    setSaving(true, 'Зберігаю…');
    try {
      const r = await api('saveCategory', { category: { original: s.original, type: s.type, name: s.name.trim(), emoji: s.emoji.trim(), keywords: s.keywords } });
      const renamed = s.isEdit && r.categories.some(c => c.name === s.name.trim()) && s.original !== s.name.trim();
      if (renamed) {
        state.ops.forEach(o => { if (o.category === s.original) o.category = s.name.trim(); });
        state.stack.forEach(x => { if (x.cat === s.original) x.cat = s.name.trim(); });
      }
      state.categories = r.categories;
      saveCache();
      setSaving(false, '');
      closeSheet();
      haptic('success');
      render();
      toast(s.isEdit ? 'Збережено' : 'Категорію додано');
    } catch (e) {
      setSaving(false, s.isEdit ? 'Зберегти' : 'Додати');
      toast('😕 ' + (e.message === 'error' ? 'Не вдалося зберегти' : e.message));
    }
  }

  async function deleteCat() {
    const s = state.sheet;
    const n = state.ops.filter(o => o.category === s.original).length;
    const fb = FALLBACK[s.type];
    if (!(await confirmBox('Видалити категорію «' + s.original + '»?' + (n ? ' ' + n + ' ' + plural(n, 'операція перейде', 'операції перейдуть', 'операцій перейдуть') + ' в «' + fb + '».' : '')))) return;
    try {
      const r = await api('deleteCategory', { name: s.original });
      state.ops.forEach(o => { if (o.category === s.original) o.category = fb; });
      state.categories = r.categories;
      saveCache();
      // Екран видаленої категорії більше не має сенсу: закриваємо шторку й цей екран.
      const onIt = current().name === 'category' && current().cat === s.original;
      if (onIt) history.go(-2); else closeSheet();
      haptic('warning');
      toast('Видалено');
    } catch (e) {
      toast('😕 ' + e.message);
    }
  }

  async function saveSheet() {
    readSheetInputs();
    const s = state.sheet;
    const amount = parseFloat(String(s.amount).replace(/\s/g, '').replace(',', '.'));
    if (!(amount > 0)) {
      const w = $('#amount-wrap');
      w.classList.remove('bad'); void w.offsetWidth; w.classList.add('bad');
      haptic('error');
      return;
    }
    const op = { id: s.id, type: s.type, amount, category: s.category || FALLBACK[s.type], comment: s.comment.trim(), date: s.date };
    closeSheet();
    haptic('success');
    state.month = op.date.slice(0, 7);

    if (s.isEdit) {
      const idx = state.ops.findIndex(o => o.id === op.id);
      const old = state.ops[idx];
      state.ops[idx] = Object.assign({}, old, op, { month: state.month, pending: true });
      render();
      try {
        const r = await api('update', { op });
        replaceOp(op.id, r.op);
        saveCache();
        if (old.category !== r.op.category) offerSimilar(r.op);
      } catch (e) {
        replaceOp(op.id, old);
        toast('Не вдалося зберегти 😕');
      }
    } else {
      const tmp = Object.assign({}, op, { id: 'tmp' + Date.now(), month: state.month, who: state.me.name, pending: true });
      state.ops.push(tmp);
      render();
      try {
        const r = await api('add', { op });
        replaceOp(tmp.id, r.op);
        saveCache();
        toast('Додано: ' + catMeta(r.op.category).emoji + ' ' + money(r.op.amount) + (s.category ? '' : ' в «' + r.op.category + '»'));
      } catch (e) {
        state.ops = state.ops.filter(o => o.id !== tmp.id);
        render();
        toast('Не вдалося додати 😕');
      }
    }
  }

  function replaceOp(id, op) {
    const idx = state.ops.findIndex(o => o.id === id);
    if (idx >= 0) state.ops[idx] = op;
    render();
  }

  // ───────── Масова зміна категорії ─────────
  // Після зміни категорії одного запису пропонуємо так само перенести схожі: ті, що мають те саме перше слово
  // в коментарі. Варіанти («Bolt», «Bolt Food») окремими рядками з галочками; увімкнений лише точно такий самий.

  /** Значущі слова коментаря: без хвоста «· картка», суми у валюті в дужках, цифр і коротких уривків на кшталт «eu», «o». */
  function commentSig(comment) {
    return String(comment || '').toLowerCase().split(' · ')[0]
      .replace(/\([^)]*\)/g, ' ')
      .split(/[^a-zа-яіїєґ'ʼ’]+/i).filter(w => w.length >= 3).join(' ');
  }

  function offerSimilar(op) {
    const sig = commentSig(op.comment);
    if (!sig || op.category === 'Секрет') return;
    const first = sig.split(' ')[0];
    const groups = new Map();
    sortOps(state.ops).forEach(o => {
      if (o.id === op.id || o.pending || o.type !== op.type || o.category === op.category || o.category === 'Секрет') return;
      const s = commentSig(o.comment);
      if (s.split(' ')[0] !== first) return;
      if (!groups.has(s)) groups.set(s, { sig: s, label: o.comment.split(' · ')[0], ops: [], on: s === sig });
      groups.get(s).ops.push(o);
    });
    if (!groups.size || state.sheet) return;
    const list = [...groups.values()].sort((a, b) => (b.on - a.on) || (b.ops.length - a.ops.length));
    state.sheet = { kind: 'bulk', category: op.category, comment: op.comment, groups: list };
    renderSheet();
    showSheetLayer();
  }

  function renderBulkSheet() {
    const s = state.sheet;
    const meta = catMeta(s.category);
    const n = s.groups.filter(g => g.on).reduce((k, g) => k + g.ops.length, 0);
    $('#sheet').innerHTML =
      '<div class="grabber"></div>' +
      '<div class="sheet-title"><h3>Схожі записи</h3><button data-action="close-sheet">Закрити</button></div>' +
      '<p class="hint" style="margin:0 0 6px">Перенести також у ' + esc((meta.emoji ? meta.emoji + ' ' : '') + s.category) + ':</p>' +
      '<div class="rows">' + s.groups.map((g, i) => {
        const from = [...new Set(g.ops.map(o => o.category))].join(', ');
        return '<button class="row bulk-row' + (g.on ? ' on' : '') + '" data-action="bulk-toggle" data-i="' + i + '" aria-pressed="' + g.on + '">' +
          '<span class="check">' + (g.on ? icon('check') : '') + '</span>' +
          '<span class="row-main"><div class="row-title">' + esc(g.label || g.sig) + '</div>' +
          '<div class="row-sub">' + g.ops.length + ' ' + plural(g.ops.length, 'запис', 'записи', 'записів') + ' · ' + money(sum(g.ops)) + ' · з ' + esc(from) + '</div></span></button>';
      }).join('') + '</div>' +
      '<p class="hint" style="margin:8px 0">Нові записи «' + esc(commentSig(s.comment).split(' ')[0]) + '» теж підуть сюди.</p>' +
      '<button class="btn" data-action="bulk-apply"' + (n ? '' : ' disabled') + '>' + (n ? 'Перенести ' + n : 'Нічого не вибрано') + '</button>' +
      '<button class="btn ghost" data-action="close-sheet">Не треба</button>';
  }

  async function applyBulk() {
    const s = state.sheet;
    const ops = s.groups.filter(g => g.on).flatMap(g => g.ops);
    if (!ops.length) return;
    const before = ops.map(o => ({ id: o.id, category: o.category }));
    const setLocal = pairs => {
      pairs.forEach(p => { const o = state.ops.find(x => x.id === p.id); if (o) o.category = p.category; });
      render();
    };
    closeSheet();
    haptic('success');
    setLocal(ops.map(o => ({ id: o.id, category: s.category })));
    try {
      await api('bulkCategory', { changes: ops.map(o => ({ id: o.id, category: s.category })), learn: { comment: s.comment, category: s.category } });
      saveCache();
      toast('Перенесено ' + ops.length + ' в «' + s.category + '»', {
        label: 'Скасувати',
        run: async () => {
          setLocal(before);
          try {
            await api('bulkCategory', { changes: before });
            saveCache();
            toast('Повернув як було');
          } catch (e) {
            toast('Не вдалося скасувати 😕');
            sync(loadCache(), true);
          }
        },
      });
    } catch (e) {
      setLocal(before);
      toast('Не вдалося перенести 😕');
    }
  }

  async function deleteFromSheet() {
    const id = state.sheet.id;
    if (!(await confirmBox('Видалити цю операцію?'))) return;
    const old = state.ops.find(o => o.id === id);
    closeSheet();
    state.ops = state.ops.filter(o => o.id !== id);
    render();
    haptic('warning');
    try {
      await api('delete', { id });
      saveCache();
      toast('Видалено');
    } catch (e) {
      state.ops.push(old);
      render();
      toast('Не вдалося видалити 😕');
    }
  }

  // ───────── Події ─────────

  document.addEventListener('click', e => {
    const tabBtn = e.target.closest('[data-tab], [data-tab-go]');
    if (tabBtn) {
      goTab(tabBtn.dataset.tab || tabBtn.dataset.tabGo);
      return;
    }
    const pushBtn = e.target.closest('[data-push]');
    if (pushBtn) {
      const name = pushBtn.dataset.push;
      push(name === 'category' ? { name, cat: pushBtn.dataset.cat } : { name });
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    if (a === 'back') {
      goBack();
    } else if (a === 'pick-month') {
      openMonthSheet();
    } else if (a === 'pick-month-go') {
      state.month = el.dataset.month;
      haptic('select');
      closeSheet();
    } else if (a === 'set-month') {
      state.month = el.dataset.month;
      goTab('overview');
    } else if (a === 'open-days') {
      state.histDay = null;
      goTab('history', { histMode: 'days' });
    } else if (a === 'cal-month') {
      const next = shiftMonth(state.month, Number(el.dataset.d));
      if (next > monthKey(new Date())) return;
      state.month = next;
      state.histDay = null;
      haptic('light');
      render();
    } else if (a === 'cal-day') {
      state.histDay = state.histDay === el.dataset.day ? null : el.dataset.day;
      haptic('select');
      render();
    } else if (a === 'hist-mode') {
      state.histMode = el.dataset.mode;
      if (state.histMode === 'months') state.histYear = Number(state.month.slice(0, 4));
      haptic('select');
      render();
    } else if (a === 'week-toggle') {
      state.openWeek = state.openWeek === el.dataset.from ? null : el.dataset.from;
      haptic('light');
      render();
    } else if (a === 'year-shift') {
      const y = state.histYear + Number(el.dataset.d);
      if (y > new Date().getFullYear()) return;
      state.histYear = y;
      haptic('light');
      render();
    } else if (a === 'month-open') {
      state.month = el.dataset.month;
      state.histMode = 'days';
      state.histDay = null;
      haptic('select');
      render();
      window.scrollTo(0, 0);
    } else if (a === 'hist-chip') {
      state.histFilter = el.dataset.f;
      haptic('select');
      render();
    } else if (a === 'hist-filter') {
      goTab('history', { histFilter: el.dataset.f });
    } else if (a === 'toggle-search') {
      state.histSearch = !state.histSearch;
      if (!state.histSearch) state.histQuery = '';
      render();
      if (state.histSearch) $('#h-q').focus();
    } else if (a === 'trend-n') {
      state.trendN = Number(el.dataset.n);
      haptic('select');
      render();
    } else if (a === 'theme') {
      setTheme(el.dataset.mode);
      haptic('select');
      render();
    } else if (a === 'home-add') {
      if (DEMO || !homeScreenSupported()) toast('Працює в Telegram 8.0 і новіших');
      else { try { tg.addToHomeScreen(); } catch (err) { toast('Не вдалося додати ярлик 😕'); } }
    } else if (a === 'start-add') {
      try { localStorage.setItem(START_ADD_KEY, startOnAdd() ? '0' : '1'); } catch (err) { /* ок */ }
      haptic('select');
      render();
    } else if (a === 'sync-now') {
      sync(loadCache(), true);
    } else if (a === 'add') {
      openSheet(null);
    } else if (a === 'edit') {
      const op = state.ops.find(o => o.id === el.dataset.id);
      if (op && op.category === 'Секрет') toast('🤫 Секретна покупка — ' + (op.comment.replace('🎁 ', '') || 'розкриється згодом'));
      else if (op && !op.pending) openSheet(op);
    } else if (a === 'close-sheet') {
      closeSheet();
    } else if (a === 'set-type') {
      readSheetInputs();
      if (state.sheet.type !== el.dataset.type) {
        state.sheet.type = el.dataset.type;
        if (state.sheet.kind !== 'cat') { state.sheet.category = null; state.sheet.showAll = false; }
        renderSheet();
      }
    } else if (a === 'pick-cat') {
      readSheetInputs();
      state.sheet.category = state.sheet.category === el.dataset.cat ? null : el.dataset.cat;
      haptic('select');
      renderSheet();
    } else if (a === 'more-cats') {
      readSheetInputs();
      state.sheet.showAll = true;
      renderSheet();
    } else if (a === 'save') {
      saveSheet();
    } else if (a === 'bulk-toggle') {
      const g = state.sheet && state.sheet.groups[Number(el.dataset.i)];
      if (g) { g.on = !g.on; haptic('select'); renderSheet(); }
    } else if (a === 'bulk-apply') {
      applyBulk();
    } else if (a === 'sync-retry') {
      if (state.me && el.classList.contains('warn')) sync(loadCache());
    } else if (a === 'reload') {
      location.reload();
    } else if (a === 'new-cat') {
      openCatSheet(null);
    } else if (a === 'edit-cat') {
      const c = state.categories.find(x => x.name === el.dataset.cat);
      if (c) openCatSheet(c);
    } else if (a === 'save-cat') {
      saveCat();
    } else if (a === 'delete-cat') {
      deleteCat();
    } else if (a === 'delete') {
      deleteFromSheet();
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'h-q') {
      state.histQuery = e.target.value;
      $('#h-list').innerHTML = historyList();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && state.sheet && e.target.tagName === 'INPUT') {
      e.preventDefault();
      if (state.sheet.kind === 'cat') saveCat(); else if (state.sheet.kind === 'op') saveSheet();
    } else if (e.key === 'Escape' && depth() > 0) {
      goBack();
    }
  });

  // ───────── Відкриття на потрібному екрані ─────────

  function startOnAdd() {
    try { return localStorage.getItem(START_ADD_KEY) === '1'; } catch (e) { return false; }
  }

  let linkApplied = false;
  /** Один раз, коли вже є дані: відкриває екран із посилання або, якщо так налаштовано, шторку додавання. */
  function applyLink() {
    if (linkApplied) return;
    linkApplied = true;
    const L = LINK;
    const okMonth = /^\d{4}-\d{2}$/.test(L.m);
    const okDay = /^\d{4}-\d{2}-\d{2}$/.test(L.d);
    if (L.screen === 'add') return openSheet();
    if (L.screen === 'day' && okDay) {
      Object.assign(state, { tab: 'history', histMode: 'days', histFilter: 'all', month: L.d.slice(0, 7), histDay: L.d });
      return render();
    }
    if (L.screen === 'month' && okMonth) {
      Object.assign(state, { tab: 'overview', month: L.m });
      return render();
    }
    if (L.screen === 'history') {
      Object.assign(state, { tab: 'history', histMode: 'days', histFilter: 'all', histDay: null });
      return render();
    }
    if (L.screen === 'cat') {
      if (okMonth) state.month = L.m;
      // Категорію могли перейменувати після того, як бот надіслав кнопку: тоді просто огляд.
      if (state.categories.some(c => c.name === L.name)) return push({ name: 'category', cat: L.name });
      return render();
    }
    if (startOnAdd()) openSheet();
  }

  // ───────── Старт ─────────

  function fatal(html) {
    $('#tabbar').hidden = true;
    $('#top').hidden = true;
    view.innerHTML = '<div class="fatal">' + html + '</div>';
  }

  async function start() {
    history.replaceState({ d: 0 }, '');
    applyTheme();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (themeMode() === 'system') applyTheme(); });
    if (tg) {
      tg.ready();
      tg.expand();
      try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (e) { /* ок */ }
      if (tg.BackButton) tg.BackButton.onClick(goBack);
      if (useMainButton) tg.MainButton.onClick(onMainButton);
      checkHomeScreen();
    }
    if (!DEMO && !API_URL) {
      return fatal('<div class="big">⚙️</div><p>Не знаю адреси вашої таблиці. Запустіть <code>connectBot</code> в Apps Script і відкрийте додаток знову.</p>');
    }

    const cached = loadCache();
    if (cached) {
      applyData(cached);
      state.syncedAt = cached.savedAt || 0;
      render();
      applyLink();
    }
    sync(cached);
  }

  /** Перше відкриття: екран із кроками. Далі: кеш одразу + оновлення у фоні з плашкою стану. */
  async function sync(cached, manual) {
    const stopLoader = cached ? null : showLoader();
    if (cached) setSync('busy', 'Оновлюю дані…');
    try {
      const data = await api('init', { version: cached && !manual ? cached.version : '' });
      if (stopLoader) stopLoader();
      state.syncedAt = Date.now();
      if (data.unchanged) {
        state.me = data.me;
        state.users = data.users;
        setSync('ok', '✓ Дані актуальні');
        if (current().name === 'settings') render();
      } else {
        applyData(data);
        saveCache();
        render();
        applyLink();
        if (cached) setSync('ok', '✓ Оновлено');
      }
    } catch (e) {
      if (stopLoader) stopLoader();
      if (e.data && e.data.error === 'forbidden') {
        try { localStorage.removeItem(CACHE_KEY); } catch (err) { /* ок */ }
        return fatal('<div class="big">⛔️</div><p>Немає доступу.</p><p>Ваш Telegram ID: <code>' + esc(e.data.userId) + '</code><br>Додайте його в ALLOWED_USERS.</p>');
      }
      if (e.data && e.data.error === 'unauthorized') {
        if (cached) return setSync('warn', '🔒 Сесія застаріла — закрийте й відкрийте додаток');
        return fatal('<div class="big">🔒</div><p>Сесія застаріла. Закрийте й відкрийте додаток знову.</p>');
      }
      if (cached) return setSync('warn', '⚠️ Немає звʼязку · дані від ' + timeLabel(cached.savedAt) + ' · повторити');
      fatal('<div class="big">😕</div><p>Не вдалося завантажити дані.</p><p class="mu">' + esc(e.message) + '</p>' +
        '<button class="btn" data-action="reload" style="max-width:240px;margin:16px auto 0">Спробувати ще раз</button>');
    }
  }

  function showLoader() {
    document.body.classList.add('loading');
    const steps = ['Підключаюсь до таблиці…', 'Завантажую операції…', 'Рахую статистику…', 'Ще трошки…'];
    view.innerHTML = '<div class="loader"><div class="loader-ico">🪙</div>' +
      '<div class="loader-text" id="loader-text">' + steps[0] + '</div>' +
      '<div class="progress"><i></i></div>' +
      '<div class="loader-hint">Перше відкриття займає кілька секунд,<br>далі дані відкриватимуться миттєво</div></div>';
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(i + 1, steps.length - 1);
      const el = $('#loader-text');
      if (el) el.textContent = steps[i];
    }, 1600);
    return () => {
      clearInterval(timer);
      document.body.classList.remove('loading');
    };
  }

  // ───────── Демо-режим (поза Telegram) ─────────

  const Demo = (() => {
    const users = ['Я', 'Партнер'];
    const categories = [
      [EXPENSE, 'Продукти', '🛒', 'сільпо, атб, novus, магазин'], [EXPENSE, 'Кафе', '☕', 'кава, обід, піца'],
      [EXPENSE, 'Транспорт', '🚕', 'таксі, bolt, метро'], [EXPENSE, 'Авто', '🚗', 'бензин, окко, мийка'],
      [EXPENSE, 'Житло', '🏠', 'оренда, комуналка'], [EXPENSE, 'Дача', '🏡', 'дача, розсада'],
      [EXPENSE, 'Зв’язок', '📱', 'інтернет, київстар'],
      [EXPENSE, 'Підписки', '🔁', 'netflix, spotify'], [EXPENSE, 'Здоров’я', '💊', 'аптека, лікар'],
      [EXPENSE, 'Краса і спорт', '💅', 'барбер, манікюр, спортзал'], [EXPENSE, 'Одяг', '👕', 'кросівки, zara'],
      [EXPENSE, 'Дім', '🧴', 'епіцентр, побутова хімія'], [EXPENSE, 'Діти', '🧸', 'садок, іграшки'],
      [EXPENSE, 'Освіта', '📚', 'курси, книги'], [EXPENSE, 'Розваги', '🎬', 'кіно, концерт'],
      [EXPENSE, 'Подорожі', '✈️', 'квитки, готель'], [EXPENSE, 'Подарунки', '🎁', 'квіти, подарунок'],
      [EXPENSE, 'Донати', '🇺🇦', 'донат, збір'], [EXPENSE, 'Кредити й комісії', '💳', 'кредит, комісія'],
      [EXPENSE, 'Податки', '🧾', 'єп, єсв'], [EXPENSE, 'Страхування', '🛡', 'страховка, поліс'], [EXPENSE, 'Інше', '📦', ''],
      [INCOME, 'Зарплата', '💼', 'зарплата, аванс'], [INCOME, 'Підробіток', '💻', 'фріланс'], [INCOME, 'Інші доходи', '💰', 'кешбек'],
    ].map(([type, name, emoji, kw]) => ({ type, name, emoji, keywords: kw ? kw.split(', ') : [] }));

    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const between = (a, b) => Math.round((a + rnd() * (b - a)) / 5) * 5;

    const plan = [
      ['Продукти', 12, 150, 1400, ['Сільпо', 'АТБ', 'Novus', 'ринок', '']],
      ['Кафе', 8, 70, 650, ['кава', 'обід', 'піца', 'суші', '']],
      ['Транспорт', 7, 90, 400, ['таксі', 'Bolt', 'бензин', 'метро']],
      ['Зв’язок', 2, 200, 350, ['інтернет', 'мобільний']],
      ['Здоров’я', 2, 150, 900, ['аптека', 'вітаміни']],
      ['Розваги', 3, 150, 700, ['кіно', 'концерт']],
      ['Підписки', 2, 99, 300, ['Netflix', 'Spotify']],
      ['Авто', 3, 600, 1800, ['бензин', 'мийка']],
      ['Донати', 2, 200, 1000, ['збір']],
      ['Одяг', 1, 600, 3200, ['кросівки', 'куртка', '']],
      ['Дім', 2, 200, 1500, ['побутова хімія', 'Епіцентр']],
      ['Подарунки', 1, 300, 1500, ['квіти', 'подарунок']],
    ];

    function generate() {
      const ops = [];
      const now = new Date();
      let n = 0;
      for (let back = 6; back >= 0; back--) {
        const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
        const lastDay = back === 0 ? now.getDate() : new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const mk = monthKey(first);
        const add = (type, category, amount, comment, day, who) => {
          if (day > lastDay) return;
          ops.push({ id: 'd' + (n++), type, category, amount, comment, date: mk + '-' + pad(day), month: mk, who });
        };
        add(INCOME, 'Зарплата', 52000, 'зарплата', 5, users[0]);
        add(INCOME, 'Зарплата', 41000, 'зарплата', 10, users[1]);
        if (rnd() > 0.5) add(INCOME, 'Підробіток', between(4000, 12000), 'фріланс', 1 + Math.floor(rnd() * 27), users[0]);
        add(EXPENSE, 'Житло', 18000, 'оренда', 1, users[0]);
        add(EXPENSE, 'Житло', between(1800, 3600), 'комуналка', 15, users[1]);
        plan.forEach(([cat, count, min, max, comments]) => {
          const k = Math.max(0, count + Math.round((rnd() - 0.5) * count * 0.6));
          for (let i = 0; i < k; i++) add(EXPENSE, cat, between(min, max), pick(comments), 1 + Math.floor(rnd() * 28), pick(users));
        });
      }
      return ops;
    }

    let ops = null;
    const failDemo = d => { const err = new Error(d.error); err.data = d; throw err; };
    const delay = (v, ms) => new Promise(r => setTimeout(() => r(v), ms || 250));

    return {
      call(action, p) {
        if (!ops) ops = generate();
        if (action === 'history') {
          const older = ops.filter(o => o.month < p.before).map(o => [o.id, o.date, o.type, o.amount, o.category, o.comment, o.who]);
          return delay({ ok: true, ops: older });
        }
        if (action === 'init') {
          const base = { ok: true, version: 'demo-1', me: { id: 0, name: users[0] }, users, currency: '₴' };
          if (p.version === 'demo-1') return delay(Object.assign(base, { unchanged: true }));
          return delay(Object.assign(base, { categories, ops: ops.map(o => [o.id, o.date, o.type, o.amount, o.category, o.comment, o.who]) }), 1500);
        }
        if (action === 'add') {
          const op = Object.assign({}, p.op, { id: 'd' + Date.now(), month: p.op.date.slice(0, 7), who: users[0] });
          ops.push(op);
          return delay({ ok: true, op });
        }
        if (action === 'update') {
          const i = ops.findIndex(o => o.id === p.op.id);
          ops[i] = Object.assign({}, ops[i], p.op, { month: p.op.date.slice(0, 7) });
          return delay({ ok: true, op: ops[i] });
        }
        if (action === 'saveCategory') {
          const c = p.category;
          const kws = String(c.keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
          if (categories.some(x => x.name === c.name && x.name !== c.original)) return delay({ ok: false, error: 'Категорія «' + c.name + '» вже існує' }).then(failDemo);
          if (c.original) {
            const x = categories.find(y => y.name === c.original);
            if (c.original !== c.name) ops.forEach(o => { if (o.category === c.original) o.category = c.name; });
            Object.assign(x, { name: c.name, emoji: c.emoji, keywords: kws });
          } else {
            const fb = categories.findIndex(y => y.name === FALLBACK[c.type]);
            categories.splice(fb, 0, { type: c.type, name: c.name, emoji: c.emoji, keywords: kws });
          }
          return delay({ ok: true, categories: categories.map(x => Object.assign({}, x)) });
        }
        if (action === 'deleteCategory') {
          const i = categories.findIndex(y => y.name === p.name);
          const fb = FALLBACK[categories[i].type];
          ops.forEach(o => { if (o.category === p.name) o.category = fb; });
          categories.splice(i, 1);
          return delay({ ok: true, categories: categories.map(x => Object.assign({}, x)) });
        }
        if (action === 'bulkCategory') {
          (p.changes || []).forEach(c => { const o = ops.find(x => x.id === c.id); if (o) o.category = c.category; });
          return delay({ ok: true, changed: (p.changes || []).length });
        }
        if (action === 'delete') {
          ops = ops.filter(o => o.id !== p.id);
          return delay({ ok: true });
        }
        return delay({ ok: false, error: 'unknown action' });
      },
    };
  })();

  start();
})();
