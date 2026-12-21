/* Baha Sameh Photography — bookings calendar, payments and receipts.
 * Plain JS, no build step. Data in Firebase (Firestore + Auth) when firebase-config.js is set,
 * otherwise a local demo on this device. */
(function () {
'use strict';

const CFG = window.FIREBASE_CONFIG || null;
const REMOTE = !!(CFG && CFG.apiKey);
const FB_VER = '10.12.2';
const VERSION = '1.1.1';
const $ = (s, r = document) => r.querySelector(s);

/* ---------- utils ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
const AR = '٠١٢٣٤٥٦٧٨٩';
const enDigits = s => String(s == null ? '' : s).replace(/[٠-٩]/g, d => AR.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function norm(s) {
  return enDigits(s).toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}
function parseNum(v) {
  if (v == null) return null;
  const s = enDigits(v).replace(/[٫,]/g, '.').replace(/[^\d.\-]/g, '').trim();
  if (s === '' || s === '.' || s === '-') return null;
  const n = Number(s); return isFinite(n) ? n : null;
}
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const fmtNum = n => (n == null || n === '' || isNaN(n)) ? '—' : round2(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = n => fmtNum(n) + ' ج';
const numVal = n => (n == null ? '' : String(n));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const nowIso = () => new Date().toISOString();
function parseYmd(s) { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parseYmd(s); if (!d) return null; d.setDate(d.getDate() + n); return ymd(d); }
function daysBetween(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
const AR_FMT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const AR_SHORT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
const AR_MONTH = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
const EN_MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const EN_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const EN_MON3 = new Intl.DateTimeFormat('en-US', { month: 'short' });
const arDate = s => s ? AR_FMT.format(parseYmd(s)) : '—';
const arShort = s => s ? AR_SHORT.format(parseYmd(s)) : '—';
const numDate = s => { const d = parseYmd(s); return d ? d.getDate() + ' / ' + (d.getMonth() + 1) + ' / ' + d.getFullYear() : ''; };
function fmtTime(t) { if (!t) return ''; const [h, m] = t.split(':').map(Number); const ap = h < 12 ? 'ص' : 'م'; return ((h % 12) || 12) + ':' + pad(m) + ' ' + ap; }
function relDay(s) {
  const n = daysBetween(today(), s);
  if (n === 0) return 'النهارده'; if (n === 1) return 'بكرة'; if (n === -1) return 'امبارح';
  if (n > 1) return 'بعد ' + n + ' يوم'; return 'من ' + (-n) + ' يوم';
}
const timers = {};
function debounce(k, fn, ms) { clearTimeout(timers[k]); timers[k] = setTimeout(fn, ms); }
function waPhone(p) { let d = enDigits(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '20' + d.slice(1); return d; }
const LS = {
  get(k, d) { try { const v = localStorage.getItem('bs_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bs_' + k, JSON.stringify(v)); } catch (e) {} }
};

/* ---------- domain ---------- */
const TYPES = ['فرح', 'خطوبة', 'كتب كتاب', 'سيشن', 'أخرى'];
const STATUSES = ['مؤكد', 'مبدئي', 'تم التصوير', 'ملغي'];
const DELIVERY = ['لسه', 'جاري التعديل', 'جاهز للتسليم', 'اتسلم'];
const METHODS = ['نقدي', 'كاش', 'instaPay'];
const DEFAULT_SETTINGS = {
  phones: '01286227414 | 01069208384',
  deliveryDays: 60,
  terms: ['الاستلام بعد ٦٠ يوم من تاريخ الفرح', 'يرجى الالتزام بالمواعيد لتصوير سيشن نهاري', 'يتم تسديد المبلغ المتبقي يوم الفرح نفسه', 'ولا يتم تبقية أي جزء من الحساب منعاً للإحراج', 'لا يتم استرداد العربون تحت أي ظرف', 'تحركات المصورين من أول اليوم لآخره مسئولية العريس'],
  packages: [],
  types: TYPES.slice()
};
const typesList = () => (Array.isArray(S.settings.types) && S.settings.types.length ? S.settings.types : TYPES);
const extrasTotal = b => (b.extras || []).reduce((a, x) => a + (Number(x.amount) || 0), 0);
const totalOf = b => round2((Number(b.package_price) || 0) + extrasTotal(b));
const paidOf = b => round2((b.payments || []).reduce((a, x) => a + (Number(x.amount) || 0), 0));
const remOf = b => round2(totalOf(b) - paidOf(b));
const active = b => b.status !== 'ملغي';
function payState(b) {
  if (b.status === 'ملغي') return 'cancel';
  if (b.status === 'مبدئي') return 'tent';
  if (totalOf(b) > 0 && remOf(b) <= 0) return 'paid';
  if (remOf(b) > 0) return 'owe';
  return 'done';
}
const dueOf = b => b.delivery_due || (b.event_date ? addDays(b.event_date, Number(S.settings.deliveryDays) || 60) : null);
const deliveryOverdue = b => active(b) && b.delivery_status !== 'اتسلم' && b.event_date && b.event_date < today() && dueOf(b) && dueOf(b) < today();
function stateTag(b) {
  const st = payState(b);
  if (st === 'cancel') return '<span class="tag grey">ملغي</span>';
  if (st === 'tent') return '<span class="tag tent">مبدئي</span>';
  if (st === 'paid') return '<span class="tag paid">خالص</span>';
  if (st === 'owe') return '<span class="tag owe">باقي ' + money(remOf(b)) + '</span>';
  return '';
}

/* ---------- state + store ---------- */
const S = {
  bookings: [], settings: Object.assign({}, DEFAULT_SETTINGS), user: null, loaded: false,
  tab: 'home', sub: null, month: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  selDay: null, listFilter: 'upcoming', listQuery: '', moneyMonth: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  online: navigator.onLine, pending: false, fromCache: false
};
const fb = {};
let unsubs = [];
const clean = o => JSON.parse(JSON.stringify(o));

const Store = {
  save(b) {
    b.updated_at = nowIso();
    const i = S.bookings.findIndex(x => x.id === b.id);
    if (i >= 0) S.bookings[i] = b; else S.bookings.push(b);
    if (REMOTE) {
      const { doc, setDoc } = fb.fs;
      const data = clean(b); delete data.id;
      setDoc(doc(fb.db, 'users', S.user.uid, 'bookings', b.id), data).catch(e => toast('مقدرناش نحفظ: ' + e.message, 'bad'));
    } else LS.set('bookings', S.bookings);
    refresh();
  },
  remove(id) {
    S.bookings = S.bookings.filter(x => x.id !== id);
    if (REMOTE) { const { doc, deleteDoc } = fb.fs; deleteDoc(doc(fb.db, 'users', S.user.uid, 'bookings', id)).catch(e => toast('مقدرناش نمسح: ' + e.message, 'bad')); }
    else LS.set('bookings', S.bookings);
    refresh();
  },
  saveSettings(patch) {
    S.settings = Object.assign({}, S.settings, patch);
    if (REMOTE) { const { doc, setDoc } = fb.fs; setDoc(doc(fb.db, 'users', S.user.uid, 'meta', 'settings'), clean(patch), { merge: true }).catch(e => toast('مقدرناش نحفظ: ' + e.message, 'bad')); }
    else LS.set('settings', S.settings);
    refresh();
  }
};

async function initFirebase() {
  const base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
  const [appM, authM, fsM] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  fb.app = appM.initializeApp(CFG); fb.authM = authM; fb.fs = fsM;
  fb.auth = authM.getAuth(fb.app);
  try { fb.db = fsM.initializeFirestore(fb.app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }) }); }
  catch (e) { console.warn('persistent cache unavailable', e); fb.db = fsM.getFirestore(fb.app); }
}
function subscribe() {
  unsubscribe();
  const { collection, doc, onSnapshot } = fb.fs, uid = S.user.uid;
  unsubs.push(onSnapshot(collection(fb.db, 'users', uid, 'bookings'), { includeMetadataChanges: true }, snap => {
    S.bookings = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    S.pending = snap.metadata.hasPendingWrites; S.fromCache = snap.metadata.fromCache;
    const first = !S.loaded; S.loaded = true; refresh(); renderStatus();
    if (first) setTimeout(reminders, 400);
  }, err => { console.error(err); toast('خطأ في تحميل البيانات: ' + err.message, 'bad'); }));
  unsubs.push(onSnapshot(doc(fb.db, 'users', uid, 'meta', 'settings'), d => {
    if (d.exists()) S.settings = Object.assign({}, DEFAULT_SETTINGS, d.data());
    refresh();
  }, err => console.warn(err)));
}
function unsubscribe() { unsubs.forEach(u => { try { u(); } catch (e) {} }); unsubs = []; }

/* ---------- modal / dialog / toast (Android back closes sheets) ---------- */
const modalStack = [];
let depth = 0, pendingBack = 0, wantPush = 0;
function pushEntry() { if (pendingBack) { wantPush++; return; } try { history.pushState({ bs: ++depth }, ''); } catch (e) {} }
function popEntry() { if (wantPush) { wantPush--; return; } if (depth <= 0) return; pendingBack++; depth--; try { history.back(); } catch (e) { pendingBack--; } }
window.addEventListener('popstate', () => {
  if (pendingBack) { pendingBack--; if (!pendingBack) while (wantPush) { wantPush--; try { history.pushState({ bs: ++depth }, ''); } catch (e) {} } return; }
  depth = Math.max(0, depth - 1);
  if (modalStack.length) closeModal(true);
  else if (S.sub) { S.sub = null; mountView(); }
});
function openModal(inner, opts) {
  opts = opts || {};
  const w = document.createElement('div');
  w.className = 'modal ' + (opts.cls || 'sheet');
  w.innerHTML = '<div class="backdrop"></div><div class="panel">' + inner + '</div>';
  $('#modal-root').appendChild(w);
  requestAnimationFrame(() => w.classList.add('open'));
  w.querySelector('.backdrop').addEventListener('click', () => closeModal());
  w.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
  modalStack.push({ el: w, onClose: opts.onClose });
  pushEntry();
  return w;
}
function closeModal(fromPop) {
  const m = modalStack.pop(); if (!m) return;
  m.el.classList.remove('open'); m.el.classList.add('closing');
  setTimeout(() => m.el.remove(), 200);
  if (m.onClose) m.onClose();
  if (!fromPop) popEntry();
}
function dialog(o) {
  return new Promise(res => {
    let done = false;
    const acts = o.actions || [{ label: 'تمام', value: true, cls: 'pri' }];
    const el = openModal('<div class="dlg"><h3>' + esc(o.title) + '</h3><div class="dlg-body">' + (o.body || '') + '</div><div class="dlg-actions">' +
      acts.map((a, i) => '<button class="btn ' + (a.cls || '') + '" data-i="' + i + '">' + esc(a.label) + '</button>').join('') + '</div></div>',
      { cls: 'center', onClose: () => { if (!done) { done = true; res(null); } } });
    el.querySelector('.dlg-actions').addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      const a = acts[+b.dataset.i]; let v = a.value;
      if (typeof v === 'function') { v = v(el); if (v === false) return; }
      done = true; res(v); closeModal();
    });
    if (o.onMount) o.onMount(el);
  });
}
const confirmDlg = (title, body, ok, danger) => dialog({ title, body: '<p>' + body + '</p>', actions: [{ label: ok || 'تمام', value: true, cls: danger ? 'bad' : 'pri' }, { label: 'لأ، رجوع', value: false }] });
function toast(msg, kind) {
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg;
  $('#toast-root').appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, kind === 'bad' ? 4500 : 2300);
}
function downloadBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const csv = rows => '\ufeff' + rows.map(r => r.map(v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');

/* ---------- icons ---------- */
const I = {
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  money: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.8 2z"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a.9.9 0 00-.7.3 2.8 2.8 0 00-.9 2.1 4.9 4.9 0 001 2.6 11.2 11.2 0 004.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 001.7-1.2 2.1 2.1 0 00.2-1.2c-.1-.1-.3-.2-.5-.3z"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>',
  receipt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 2-2.5 2-2.5 4M12 17h.01"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'
};

/* ---------- viewport: keep bars & buttons above browser toolbars and the keyboard ---------- */
(function () {
  const root = document.documentElement, vv = window.visualViewport;
  const isField = el => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|file|range|color|date|time|month|week|datetime-local)$/i.test(el.type)));
  let base = 0, raf = 0;
  function sync() {
    raf = 0;
    const h = vv ? vv.height : window.innerHeight, top = vv ? Math.max(0, vv.offsetTop) : 0;
    root.style.setProperty('--vvh', Math.round(h) + 'px');
    root.style.setProperty('--vvt', Math.round(top) + 'px');
    const typing = isField(document.activeElement);
    if (!typing || !base) base = Math.max(h, typing ? 0 : h);
    document.body && document.body.classList.toggle('kb', typing && h < base - 120);
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(sync); };
  // after the keyboard opens, make sure the field isn't hidden under the header or the save bar
  function reveal() {
    const el = document.activeElement; if (!isField(el)) return;
    const panel = el.closest('.panel');
    const h = vv ? vv.height : window.innerHeight, off = vv ? vv.offsetTop : 0;
    const head = panel ? panel.querySelector('.sheet-head') : $('header.top');
    const bar = panel ? panel.querySelector('.sticky-save') : null;
    const topPad = (head ? head.getBoundingClientRect().bottom - off : 0) + 8;
    const botPad = h - (bar ? bar.offsetHeight : 0) - 8;
    const r = el.getBoundingClientRect(), t = r.top - off, b = r.bottom - off;
    if (t < topPad || b > botPad) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (vv) { vv.addEventListener('resize', () => { queue(); setTimeout(reveal, 60); }); vv.addEventListener('scroll', queue); }
  window.addEventListener('resize', queue);
  window.addEventListener('load', queue); window.addEventListener('pageshow', queue);
  window.addEventListener('orientationchange', () => { base = 0; setTimeout(sync, 300); });
  document.addEventListener('focusin', () => { queue(); setTimeout(reveal, 350); });
  document.addEventListener('focusout', () => setTimeout(sync, 50));
  sync();
})();

/* ---------- jump to any month / year ---------- */
const EN_MON = new Intl.DateTimeFormat('en-US', { month: 'short' });
function pickMonth(cur) {
  return new Promise(res => {
    let y = cur.getFullYear(), done = false;
    const now = new Date(), years = S.bookings.map(b => +String(b.event_date || '').slice(0, 4)).filter(Boolean);
    let minY = Math.min(now.getFullYear() - 3, y, ...years), maxY = Math.max(now.getFullYear() + 5, y, ...years);
    const el = openModal('<div class="dlg"><h3>روح لشهر معيّن</h3>' +
      '<div class="mp-year" style="direction:ltr"><button type="button" data-y="-1" aria-label="السنة اللي فاتت">‹</button><select id="mpy" aria-label="السنة"></select><button type="button" data-y="1" aria-label="السنة الجاية">›</button></div>' +
      '<div class="mp-grid" id="mpg"></div><div class="dlg-actions"><button class="btn" type="button" id="mpnow"><span class="en">Today</span> — الشهر الحالي</button></div></div>',
      { cls: 'center', onClose: () => { if (!done) { done = true; res(null); } } });
    const pick = d => { if (done) return; done = true; res(d); closeModal(); };
    const draw = () => {
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      let o = ''; for (let i = maxY; i >= minY; i--) o += '<option value="' + i + '"' + (i === y ? ' selected' : '') + '>' + i + '</option>';
      el.querySelector('#mpy').innerHTML = o;
      const cnt = Array(12).fill(0); S.bookings.forEach(b => { if (active(b) && String(b.event_date || '').startsWith(y + '-')) cnt[+b.event_date.slice(5, 7) - 1]++; });
      el.querySelector('#mpg').innerHTML = cnt.map((c, m) => '<button type="button" data-m="' + m + '" class="' + (y === cur.getFullYear() && m === cur.getMonth() ? 'on ' : '') + (y === now.getFullYear() && m === now.getMonth() ? 'now' : '') + '">' + EN_MON.format(new Date(y, m, 1)) + (c ? '<i>' + c + '</i>' : '') + '</button>').join('');
    };
    el.querySelector('#mpy').onchange = e => { y = +e.target.value; draw(); };
    el.addEventListener('click', e => {
      const yb = e.target.closest('[data-y]'); if (yb) { y += +yb.dataset.y; draw(); return; }
      const mb = e.target.closest('[data-m]'); if (mb) pick(new Date(y, +mb.dataset.m, 1));
    });
    el.querySelector('#mpnow').onclick = () => pick(new Date(now.getFullYear(), now.getMonth(), 1));
    draw();
  });
}
const monthTitle = d => esc(EN_MONTH.format(d)) + '<span class="car" aria-hidden="true">▾</span>';

/* ---------- booking types ---------- */
function askTypeName(initial, exceptIdx) {
  return dialog({
    title: initial ? 'تعديل النوع' : 'نوع حجز جديد',
    body: '<label class="fld"><span>اسم النوع</span><input id="tyn" maxlength="30" value="' + esc(initial || '') + '" placeholder="مثلاً: عيد ميلاد، تخرج، معمودية"></label>',
    onMount: el => setTimeout(() => { const i = el.querySelector('#tyn'); i.focus(); i.select(); }, 220),
    actions: [{ label: 'حفظ', cls: 'pri', value: el => {
      const n = el.querySelector('#tyn').value.trim().replace(/\s+/g, ' ');
      if (!n) { toast('اكتب اسم النوع', 'bad'); return false; }
      if (typesList().some((t, i) => i !== exceptIdx && t === n)) { toast('النوع ده موجود بالفعل', 'bad'); return false; }
      return n;
    } }, { label: 'رجوع', value: null }]
  });
}

/* ---------- shell ---------- */
const TABS = [
  { id: 'home', label: 'التقويم', icon: I.cal },
  { id: 'list', label: 'الحجوزات', icon: I.list },
  { id: 'money', label: 'الحسابات', icon: I.money },
  { id: 'more', label: 'المزيد', icon: I.dots }
];
function renderShell() {
  $('#app').innerHTML = '<div class="shell"><header class="top"><img src="logo-light.png" alt="Baha Sameh Photography"><span class="sp"></span><button class="status" id="status"></button></header>' +
    (REMOTE ? '' : '<div style="background:#fdf0d2;color:#8a5a00;font-size:.8rem;text-align:center;padding:6px 12px">نسخة تجريبية — البيانات على الجهاز ده بس</div>') +
    '<main id="view"></main></div><nav class="tabs"><div class="in">' +
    TABS.map(t => '<button data-tab="' + t.id + '">' + t.icon + '<span>' + t.label + '</span><i class="badge" hidden></i></button>').join('') + '</div></nav>';
  $('nav.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });
  $('#status').addEventListener('click', () => dialog({ title: 'حالة الحفظ', body: REMOTE
    ? '<p>' + (S.online ? (S.pending ? 'فيه تعديلات بتتبعت دلوقتي…' : 'كل حاجة محفوظة على السيرفر ✓') : 'مفيش إنترنت. كمّل شغلك عادي، والتعديلات هتتحفظ على السيرفر أول ما النت يرجع.') + '</p><p class="muted sm">' + esc((S.user && S.user.email) || '') + '</p>'
    : '<p>نسخة تجريبية، البيانات على الجهاز ده بس.</p>' }));
  renderStatus();
}
function renderStatus() {
  const b = $('#status'); if (!b) return;
  let cls = '', txt = 'محفوظ';
  if (!REMOTE) { cls = 'demo'; txt = 'تجريبي'; }
  else if (!S.online) { cls = 'off'; txt = 'بدون نت'; }
  else if (S.pending) { cls = 'wait'; txt = 'بيحفظ…'; }
  b.innerHTML = '<span class="dot ' + cls + '"></span>' + txt;
}
function go(tab) { while (modalStack.length) closeModal(); if (S.sub) popEntry(); S.tab = tab; S.sub = null; mountView(); window.scrollTo(0, 0); }
function openSub(sub) { if (!S.sub) pushEntry(); S.tab = 'more'; S.sub = sub; mountView(); window.scrollTo(0, 0); }
function mountView() {
  const old = $('#view'); if (!old) return;
  const el = old.cloneNode(false); old.replaceWith(el);
  VIEWS[S.tab].mount(el); updateNav();
}
function refresh() {
  if (!$('#view')) return;
  const v = VIEWS[S.tab]; if (v && v.update) v.update();
  updateNav();
  modalStack.forEach(m => { if (m.el._refresh) m.el._refresh(); });
}
function updateNav() {
  document.querySelectorAll('nav.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const owe = S.bookings.filter(b => active(b) && b.event_date && b.event_date <= today() && remOf(b) > 0).length + S.bookings.filter(deliveryOverdue).length;
  const bd = $('nav.tabs [data-tab="list"] .badge'); if (bd) { bd.hidden = !owe; bd.textContent = owe; }
}

/* ---------- booking card ---------- */
function bookingCard(b, showDate) {
  const d = parseYmd(b.event_date);
  return '<button class="bk ' + (b.status === 'ملغي' ? 'cancelled' : '') + '" data-bk="' + esc(b.id) + '">' +
    (showDate !== false && d ? '<div class="date"><b>' + d.getDate() + '</b><span>' + EN_MON3.format(d) + '</span></div>' : '') +
    '<div class="main"><div class="name">' + esc(b.client_name || 'بدون اسم') + '</div><div class="sub"><span class="tag type">' + esc(b.type || '') + '</span> ' +
    esc([b.hall, b.ceremony_time ? 'إكليل ' + fmtTime(b.ceremony_time) : ''].filter(Boolean).join(' · ')) + (deliveryOverdue(b) ? ' <span class="tag bad">تسليم متأخر</span>' : '') + '</div></div>' +
    '<div class="money"><b>' + money(totalOf(b)) + '</b>' + stateTag(b) + '</div></button>';
}
function bindCards(el) { el.addEventListener('click', e => { const c = e.target.closest('[data-bk]'); if (c) openBooking(c.dataset.bk); }); }
const byDate = (a, b) => String(a.event_date || '').localeCompare(String(b.event_date || '')) || String(a.ceremony_time || '').localeCompare(String(b.ceremony_time || ''));
const onDay = day => S.bookings.filter(b => b.event_date === day).sort(byDate);

/* ---------- Home: calendar ---------- */
const HomeView = {
  mount(el) {
    this.el = el;
    el.innerHTML = '<div class="cal"><div class="cal-head"><button id="cprev" aria-label="Previous month">‹</button><h2><button type="button" id="ctitle" aria-label="اختار الشهر والسنة"></button></h2><button class="today-btn" id="ctoday">Today</button><button id="cnext" aria-label="Next month">›</button></div>' +
      '<div class="cal-grid" id="cgrid"></div><div class="legend"><span><i class="paid"></i>خالص</span><span><i class="owe"></i>عليه فلوس</span><span><i class="tent"></i>مبدئي</span><span><i class="cancel"></i>ملغي</span></div></div>' +
      '<div id="hstats"></div><div id="hup"></div><div id="hlate"></div>' +
      '<button class="fab" id="hadd">' + I.plus + '<span>حجز جديد</span></button>';
    $('#cprev').onclick = () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth() - 1, 1); this.update(); };
    $('#cnext').onclick = () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth() + 1, 1); this.update(); };
    $('#ctoday').onclick = () => { const d = new Date(); S.month = new Date(d.getFullYear(), d.getMonth(), 1); this.update(); };
    $('#ctitle').onclick = () => pickMonth(S.month).then(d => { if (d) { S.month = d; this.update(); } });
    $('#cgrid').addEventListener('click', e => { const d = e.target.closest('[data-day]'); if (d) openDay(d.dataset.day); });
    let sx = null;
    $('#cgrid').addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    $('#cgrid').addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) (dx < 0 ? $('#cnext') : $('#cprev')).click(); });
    $('#hadd').onclick = () => openForm(null);
    bindCards($('#hup')); bindCards($('#hlate'));
    this.update();
  },
  update() {
    const m = S.month, y = m.getFullYear(), mo = m.getMonth();
    $('#ctitle').innerHTML = monthTitle(m);
    const first = new Date(y, mo, 1), startOffset = (first.getDay() + 1) % 7; // week starts Saturday
    const start = new Date(y, mo, 1 - startOffset);
    const byDay = {}; S.bookings.forEach(b => { if (b.event_date) (byDay[b.event_date] = byDay[b.event_date] || []).push(b); });
    let h = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(w => '<div class="cal-wd ' + (w === 'Fri' ? 'fri' : '') + '">' + w + '</div>').join('');
    const td = today(), weeks = Math.ceil((startOffset + new Date(y, mo + 1, 0).getDate()) / 7);
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const k = ymd(d), list = (byDay[k] || []).sort(byDate);
      const live = list.filter(active);
      h += '<button class="day ' + (d.getMonth() !== mo ? 'out ' : '') + (k === td ? 'today ' : '') + (k === S.selDay ? 'sel' : '') + '" data-day="' + k + '" aria-label="' + esc(EN_DAY.format(d) + (list.length ? ' — ' + list.length + ' حجز' : '')) + '">' +
        '<span class="d">' + d.getDate() + '</span>' +
        (list.length ? '<span class="dots">' + list.slice(0, 4).map(b => '<i class="' + payState(b) + '"></i>').join('') + '</span>' : '') +
        (live.length ? '<span class="who">' + esc((live[0].client_name || '').split(' ')[0]) + (live.length > 1 ? ' +' + (live.length - 1) : '') + '</span>' : '') + '</button>';
    }
    $('#cgrid').innerHTML = h;
    // month stats
    const ym = y + '-' + pad(mo + 1), inMonth = S.bookings.filter(b => active(b) && (b.event_date || '').startsWith(ym));
    const tot = inMonth.reduce((a, b) => a + totalOf(b), 0), pd = inMonth.reduce((a, b) => a + paidOf(b), 0);
    $('#hstats').innerHTML = '<div class="stats"><div class="stat"><span>حجوزات ' + esc(AR_MONTH.format(m)) + '</span><b>' + inMonth.length + '</b></div>' +
      '<div class="stat"><span>إجمالي الشهر</span><b>' + money(tot) + '</b></div><div class="stat paid"><span>اتدفع</span><b>' + money(pd) + '</b></div>' +
      '<div class="stat owe"><span>متبقي</span><b>' + money(tot - pd) + '</b></div></div>';
    const up = S.bookings.filter(b => active(b) && b.event_date >= td && b.event_date <= addDays(td, 14)).sort(byDate);
    $('#hup').innerHTML = '<div class="sec-title">القادم (أسبوعين) <span class="n">' + up.length + '</span></div><div class="list">' +
      (up.length ? up.map(b => bookingCard(b)).join('') : '<div class="empty">مفيش حجوزات في الأسبوعين الجايين</div>') + '</div>';
    const late = S.bookings.filter(deliveryOverdue).sort(byDate);
    $('#hlate').innerHTML = late.length ? '<div class="sec-title" style="color:var(--bad)">تسليمات متأخرة <span class="n">' + late.length + '</span></div><div class="list">' + late.map(b => bookingCard(b)).join('') + '</div>' : '';
  }
};

function openDay(day) {
  S.selDay = day; if (S.tab === 'home') HomeView.update();
  const d = parseYmd(day);
  const el = openModal('<div class="sheet-head"><h3><span class="en" style="font-size:1.1rem">' + esc(EN_DAY.format(d)) + '</span><div class="muted sm" style="font-weight:600">' + esc(arDate(day)) + ' · ' + relDay(day) + '</div></h3><button class="icon-btn" data-close aria-label="قفل">✕</button></div>' +
    '<div id="dlist" class="list"></div><div class="pad"><button class="btn pri wide" id="dadd">' + I.plus + ' حجز جديد في اليوم ده</button></div>', { cls: 'sheet', onClose: () => { S.selDay = null; if (S.tab === 'home') HomeView.update(); } });
  const render = () => { const l = onDay(day); el.querySelector('#dlist').innerHTML = l.length ? l.map(b => bookingCard(b, false)).join('') : '<div class="empty"><b>اليوم فاضي</b>مفيش حجوزات في اليوم ده.</div>'; };
  el._refresh = render; render();
  bindCards(el.querySelector('#dlist'));
  el.querySelector('#dadd').onclick = () => { closeModal(); setTimeout(() => openForm(null, { event_date: day }), 220); };
}

/* ---------- List ---------- */
const FILTERS = [
  ['upcoming', 'القادم', b => active(b) && b.event_date >= today()],
  ['owe', 'عليهم فلوس', b => active(b) && remOf(b) > 0],
  ['late', 'تسليم متأخر', deliveryOverdue],
  ['delivery', 'لسه متسلمش', b => active(b) && b.event_date && b.event_date < today() && b.delivery_status !== 'اتسلم'],
  ['tent', 'مبدئي', b => b.status === 'مبدئي'],
  ['past', 'اللي فات', b => active(b) && b.event_date < today()],
  ['cancel', 'ملغي', b => b.status === 'ملغي'],
  ['all', 'الكل', () => true]
];
const ListView = {
  mount(el) {
    el.innerHTML = '<div class="search">' + I.search + '<input id="lq" type="search" placeholder="دوّر باسم العميل أو رقمه أو القاعة…" value="' + esc(S.listQuery) + '" autocomplete="off"></div><div class="chips" id="lchips"></div><div id="lsum" class="muted sm" style="padding:2px 18px 4px"></div><div class="list" id="llist"></div>' +
      '<button class="fab" id="ladd">' + I.plus + '<span>حجز جديد</span></button>';
    $('#lq').addEventListener('input', e => { S.listQuery = e.target.value; this.update(); });
    $('#lchips').addEventListener('click', e => { const c = e.target.closest('[data-f]'); if (c) { S.listFilter = c.dataset.f; this.update(); } });
    bindCards($('#llist')); $('#ladd').onclick = () => openForm(null);
    this.update();
  },
  update() {
    $('#lchips').innerHTML = FILTERS.map(f => '<button class="chip ' + (S.listFilter === f[0] ? 'on' : '') + '" data-f="' + f[0] + '">' + f[1] + '<b>' + S.bookings.filter(f[2]).length + '</b></button>').join('');
    const f = FILTERS.find(x => x[0] === S.listFilter) || FILTERS[0];
    let list = S.bookings.filter(f[2]);
    const toks = norm(S.listQuery).split(' ').filter(Boolean);
    if (toks.length) list = list.filter(b => { const h = norm([b.client_name, b.phone, b.phone2, b.hall, b.church, b.session_place, b.type, b.notes, b.receipt_no].join(' ')); return toks.every(t => h.includes(t)); });
    list.sort(byDate); if (['past', 'all', 'cancel', 'owe', 'delivery', 'late'].includes(f[0])) list.reverse();
    const rem = list.filter(active).reduce((a, b) => a + Math.max(0, remOf(b)), 0);
    $('#lsum').textContent = list.length + ' حجز' + (rem > 0 ? ' · المتبقي عليهم ' + money(rem) : '');
    $('#llist').innerHTML = list.length ? list.map(b => bookingCard(b)).join('') : '<div class="empty"><b>مفيش حجوزات هنا</b>' + (S.bookings.length ? 'جرّب فلتر تاني أو كلمة بحث تانية.' : 'دوس "حجز جديد" علشان تضيف أول حجز.') + '</div>';
  }
};

/* ---------- Booking details ---------- */
function openBooking(id) {
  const el = openModal('<div class="sheet-head dark"><button class="icon-btn" data-close aria-label="رجوع">' + I.back + '</button><h3>تفاصيل الحجز</h3><button class="icon-btn" data-a="edit" aria-label="تعديل">' + I.edit + '</button></div><div id="bd"></div>', { cls: 'sheet full' });
  el.querySelector('.panel').style.background = 'var(--bg)';
  const render = () => {
    const b = S.bookings.find(x => x.id === id);
    if (!b) { el.querySelector('#bd').innerHTML = '<div class="empty">الحجز ده اتمسح</div>'; return; }
    const tot = totalOf(b), pd = paidOf(b), rem = remOf(b), pct = tot > 0 ? Math.min(100, pd / tot * 100) : 0;
    const others = b.phone ? S.bookings.filter(x => x.id !== b.id && waPhone(x.phone) === waPhone(b.phone)) : [];
    const due = dueOf(b);
    el.querySelector('#bd').innerHTML =
      '<div class="hero"><h3>' + esc(b.client_name || 'بدون اسم') + '</h3><div class="meta">' + esc(arDate(b.event_date)) + (b.event_date ? ' · ' + relDay(b.event_date) : '') + '</div>' +
      '<div class="tags"><span class="tag type">' + esc(b.type || '') + '</span><span class="tag ' + ({ 'مؤكد': 'paid', 'مبدئي': 'tent', 'تم التصوير': 'type', 'ملغي': 'grey' }[b.status] || 'type') + '">' + esc(b.status || '') + '</span>' + (b.receipt_no ? '<span class="tag type num">#' + esc(String(b.receipt_no).padStart(4, '0')) + '</span>' : '') + '</div>' +
      '<div class="money-box"><div><span>الإجمالي</span><b>' + money(tot) + '</b></div><div><span>اتدفع</span><b>' + money(pd) + '</b></div><div><span>المتبقي</span><b style="color:' + (rem > 0 ? '#ffc28a' : '#9fe0b4') + '">' + money(rem) + '</b></div></div>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="act-row">' +
      (b.phone ? '<a class="act" href="tel:' + esc(enDigits(b.phone)) + '">' + I.phone + 'اتصال</a><a class="act" href="https://wa.me/' + waPhone(b.phone) + '" target="_blank" rel="noopener" style="color:#1f9e55">' + I.wa + 'واتساب</a>' : '<button class="act" data-a="edit">' + I.phone + 'ضيف رقم</button><span></span>') +
      '<button class="act" data-a="pay">' + I.cash + 'دفعة</button><button class="act" data-a="receipt">' + I.receipt + 'الإيصال</button></div>' +
      (b.phone ? '<div class="muted sm center" style="padding:6px 16px 0" dir="ltr">' + esc(b.phone) + (b.phone2 ? ' · ' + esc(b.phone2) : '') + '</div>' : '') +
      '<div class="sec-title">المناسبة</div><div class="pad" style="padding-top:0"><div class="card">' +
      kv('تاريخ المناسبة', arDate(b.event_date)) + kv('تاريخ الحجز', arDate(b.booking_date)) +
      kv('عنوان السيشن', [b.session_place, b.session_time ? fmtTime(b.session_time) : ''].filter(Boolean).join(' · ')) + kv('عنوان القاعة', b.hall) +
      kv('عنوان الكنيسة', b.church) + kv('ميعاد الإكليل', fmtTime(b.ceremony_time)) + kv('تفاصيل الباكيدج', b.package_details) + kv('ملاحظات', b.notes) + '</div></div>' +
      '<div class="sec-title">الحساب</div><div class="pad" style="padding-top:0"><div class="card">' + kv('قيمة الباكيدج', money(b.package_price || 0)) +
      (b.extras || []).map(x => kv('+ ' + (x.desc || 'إضافة'), money(x.amount))).join('') + kv('الإجمالي', money(tot)) + '</div></div>' +
      '<div class="sec-title">الدفعات <span class="n">' + (b.payments || []).length + '</span><button class="more" data-a="pay">+ دفعة جديدة</button></div><div class="pad" style="padding-top:0"><div class="card">' +
      ((b.payments || []).length ? b.payments.slice().sort((x, y) => String(x.date).localeCompare(String(y.date))).map(p => '<div class="pay-row"><div class="main"><b>' + money(p.amount) + '</b> <span class="tag type">' + esc(p.method || '') + '</span><div class="muted xs">' + esc(arDate(p.date)) + (p.note ? ' · ' + esc(p.note) : '') + '</div></div><button class="x-btn" data-delpay="' + esc(p.id) + '" aria-label="مسح الدفعة">✕</button></div>').join('') : '<p class="muted sm" style="margin:0">لسه مفيش دفعات.</p>') +
      (rem > 0 && b.phone ? '<button class="btn sm wide" data-a="remind" style="margin-top:10px">' + I.wa + ' فكّره بالمتبقي على واتساب</button>' : '') + '</div></div>' +
      '<div class="sec-title">التسليم</div><div class="pad" style="padding-top:0"><div class="card">' + kv('موعد التسليم', due ? arDate(due) + (b.delivery_status !== 'اتسلم' && due < today() && b.event_date < today() ? ' — متأخر' : '') : '—') + kv('حالة التسليم', b.delivery_status || 'لسه') +
      (b.delivered_at ? kv('اتسلم يوم', arDate(b.delivered_at)) : '') +
      '<div class="seg" style="margin-top:10px">' + DELIVERY.map(s => '<button data-dl="' + s + '" class="' + ((b.delivery_status || 'لسه') === s ? 'on' : '') + '">' + s + '</button>').join('') + '</div></div></div>' +
      (others.length ? '<div class="sec-title">حجوزات تانية لنفس العميل</div><div class="list">' + others.sort(byDate).map(x => bookingCard(x)).join('') + '</div>' : '') +
      '<div class="pad" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="dup" style="flex:1">نسخ كحجز جديد</button><button class="btn bad-o" data-a="del" style="flex:1">حذف الحجز</button></div>' +
      '<p class="muted xs center">آخر تعديل: ' + (b.updated_at ? esc(new Date(b.updated_at).toLocaleString('ar-EG-u-nu-latn')) : '—') + '</p>';
  };
  el._refresh = render; render();
  el.addEventListener('click', async e => {
    const b = S.bookings.find(x => x.id === id); if (!b) return;
    const c = e.target.closest('[data-bk]'); if (c && c.dataset.bk !== id) { openBooking(c.dataset.bk); return; }
    const dp = e.target.closest('[data-delpay]');
    if (dp) { if (await confirmDlg('مسح الدفعة؟', 'الدفعة دي هتتشال من الحساب.', 'امسح', true)) { b.payments = (b.payments || []).filter(p => p.id !== dp.dataset.delpay); Store.save(b); } return; }
    const dl = e.target.closest('[data-dl]');
    if (dl) { b.delivery_status = dl.dataset.dl; b.delivered_at = dl.dataset.dl === 'اتسلم' ? (b.delivered_at || today()) : null; Store.save(b); toast('اتحفظ ✓'); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'edit') openForm(id);
    else if (act === 'pay') payDialog(b);
    else if (act === 'receipt') openReceipt(b);
    else if (act === 'remind') window.open('https://wa.me/' + waPhone(b.phone) + '?text=' + encodeURIComponent('أهلاً ' + (b.client_name || '') + ' 🌸\nبنفكرك إن المتبقي من حساب ' + (b.type || 'الحجز') + ' يوم ' + arDate(b.event_date) + ' هو ' + money(remOf(b)) + '.\nشكراً لاختيارك Baha Sameh Photography 📸'), '_blank');
    else if (act === 'dup') { const copy = clean(b); ['id', 'receipt_no', 'payments', 'delivery_status', 'delivered_at', 'delivery_due', 'created_at', 'updated_at', 'event_date'].forEach(k => delete copy[k]); copy.status = 'مؤكد'; closeModal(); setTimeout(() => openForm(null, copy), 220); }
    else if (act === 'del') { if (await confirmDlg('حذف الحجز؟', 'حجز "' + esc(b.client_name) + '" هيتمسح نهائي بكل دفعاته.', 'احذف', true)) { Store.remove(id); closeModal(); toast('اتمسح'); } }
  });
}
function kv(k, v) { return v ? '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>' : ''; }

function payDialog(b) {
  const rem = remOf(b);
  dialog({
    title: 'دفعة جديدة — ' + (b.client_name || ''),
    body: '<p class="muted sm">المتبقي: <b>' + money(rem) + '</b></p><label class="fld big"><span>المبلغ (جنيه)</span><input id="pa" inputmode="decimal" placeholder="0"></label>' +
      (rem > 0 ? '<button type="button" class="btn sm" id="pall" style="margin:-4px 0 10px">دفع المتبقي كله (' + money(rem) + ')</button>' : '') +
      '<div class="fld"><span>طريقة الدفع</span><div class="seg" id="pm">' + METHODS.map((m, i) => '<button type="button" data-m="' + m + '" class="' + (i === 0 ? 'on' : '') + '">' + m + '</button>').join('') + '</div></div>' +
      '<div class="row2"><label class="fld"><span>التاريخ</span><input id="pd" type="date" value="' + today() + '"></label><label class="fld"><span>ملاحظة</span><input id="pn" placeholder="اختياري"></label></div>',
    onMount(el) {
      el.querySelector('#pm').addEventListener('click', e => { const x = e.target.closest('[data-m]'); if (!x) return; el.querySelectorAll('#pm button').forEach(y => y.classList.toggle('on', y === x)); });
      const all = el.querySelector('#pall'); if (all) all.onclick = () => { el.querySelector('#pa').value = rem; };
      setTimeout(() => el.querySelector('#pa').focus(), 250);
    },
    actions: [{ label: 'حفظ الدفعة', cls: 'pri', value: el => {
      const a = parseNum(el.querySelector('#pa').value); if (!a) { toast('اكتب المبلغ', 'bad'); return false; }
      return { id: uuid(), amount: a, method: el.querySelector('#pm .on').dataset.m, date: el.querySelector('#pd').value || today(), note: el.querySelector('#pn').value.trim() };
    } }, { label: 'رجوع', value: null }]
  }).then(p => { if (!p) return; const cur = S.bookings.find(x => x.id === b.id) || b; cur.payments = (cur.payments || []).concat([p]); Store.save(cur); toast('اتسجلت الدفعة ✓ المتبقي ' + money(remOf(cur))); });
}

/* ---------- Booking form ---------- */
function nextReceiptNo() { return S.bookings.reduce((m, b) => Math.max(m, Number(b.receipt_no) || 0), 0) + 1; }
function openForm(id, preset) {
  const prev = id ? S.bookings.find(x => x.id === id) : null;
  const f = prev ? clean(prev) : Object.assign({ id: uuid(), booking_date: today(), type: typesList()[0], status: 'مؤكد', extras: [], payments: [], delivery_status: 'لسه' }, clean(preset || {}));
  f.extras = f.extras || []; f.payments = f.payments || [];
  const pk = S.settings.packages || [];
  const el = openModal(
    '<div class="sheet-head"><button class="icon-btn" data-close aria-label="قفل">✕</button><h3>' + (prev ? 'تعديل الحجز' : 'حجز جديد') + '</h3></div>' +
    '<form class="form" id="bf" autocomplete="off" novalidate>' +
    '<div class="fs"><h4>' + I.camera + ' بيانات العميل</h4>' +
    '<label class="fld"><span>اسم العميل *</span><input name="client_name" value="' + esc(f.client_name || '') + '" placeholder="مثلاً: أحمد وسارة"></label>' +
    '<div class="row2"><label class="fld"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="tel" dir="ltr" value="' + esc(f.phone || '') + '" placeholder="01xxxxxxxxx"></label>' +
    '<label class="fld"><span>رقم تاني</span><input name="phone2" type="tel" inputmode="tel" dir="ltr" value="' + esc(f.phone2 || '') + '" placeholder="اختياري"></label></div></div>' +
    '<div class="fs"><h4>' + I.cal + ' الحجز</h4>' +
    '<div class="fld"><span>نوع الحجز</span><div class="seg" data-seg="type">' + typesList().concat(f.type && !typesList().includes(f.type) ? [f.type] : []).map(t => '<button type="button" data-v="' + esc(t) + '" class="' + (f.type === t ? 'on' : '') + '">' + esc(t) + '</button>').join('') + '<button type="button" class="add" data-addtype>+ نوع جديد</button></div></div>' +
    '<div class="row2"><label class="fld"><span>تاريخ المناسبة *</span><input name="event_date" type="date" value="' + esc(f.event_date || '') + '"></label>' +
    '<label class="fld"><span>تاريخ الحجز</span><input name="booking_date" type="date" value="' + esc(f.booking_date || '') + '"></label></div>' +
    '<div class="hint warn" id="conflict"></div>' +
    '<div class="fld"><span>الحالة</span><div class="seg" data-seg="status">' + STATUSES.map(t => '<button type="button" data-v="' + t + '" class="' + (f.status === t ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div></div>' +
    '<div class="fs"><h4>📍 الأماكن والمواعيد</h4>' +
    '<div class="row2"><label class="fld"><span>عنوان السيشن</span><input name="session_place" value="' + esc(f.session_place || '') + '"></label><label class="fld"><span>ميعاد السيشن</span><input name="session_time" type="time" value="' + esc(f.session_time || '') + '"></label></div>' +
    '<label class="fld"><span>عنوان القاعة</span><input name="hall" value="' + esc(f.hall || '') + '"></label>' +
    '<div class="row2"><label class="fld"><span>عنوان الكنيسة</span><input name="church" value="' + esc(f.church || '') + '"></label><label class="fld"><span>ميعاد الإكليل</span><input name="ceremony_time" type="time" value="' + esc(f.ceremony_time || '') + '"></label></div></div>' +
    '<div class="fs"><h4>' + I.box + ' الباكيدج</h4>' +
    (pk.length ? '<label class="fld"><span>اختار باكيدج محفوظة</span><select id="pkpick"><option value="">—</option>' + pk.map((p, i) => '<option value="' + i + '">' + esc(p.name) + ' — ' + money(p.price) + '</option>').join('') + '</select></label>' : '') +
    '<label class="fld"><span>تفاصيل الباكيدج</span><textarea name="package_details" rows="3" placeholder="مثلاً: سيشن خارجي + تصوير القاعة + ألبوم ٣٠×٤٠ + فيديو">' + esc(f.package_details || '') + '</textarea></label>' +
    '<label class="fld big"><span>قيمة الباكيدج (جنيه)</span><input name="package_price" inputmode="decimal" value="' + esc(numVal(f.package_price)) + '" placeholder="0"></label>' +
    '<div class="fld"><span>الإضافات</span><div id="extras" style="display:flex;flex-direction:column;gap:6px"></div><button type="button" class="add-line" id="addx">+ إضافة (ألبوم زيادة، فيديو، ساعات…)</button></div></div>' +
    '<div class="fs"><h4>' + I.cash + ' الدفع</h4><div id="pays" style="display:flex;flex-direction:column;gap:6px"></div><button type="button" class="add-line" id="addp">+ ' + (f.payments.length ? 'دفعة جديدة' : 'العربون / دفعة') + '</button>' +
    '<div class="totals" id="totals"></div></div>' +
    '<div class="fs"><h4>📦 التسليم</h4><div class="row2"><label class="fld"><span>موعد التسليم</span><input name="delivery_due" type="date" value="' + esc(f.delivery_due || '') + '"></label>' +
    '<label class="fld"><span>حالة التسليم</span><select name="delivery_status">' + DELIVERY.map(s => '<option ' + ((f.delivery_status || 'لسه') === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select></label></div><div class="hint" id="duehint"></div></div>' +
    '<div class="fs"><label class="fld"><span>ملاحظات</span><textarea name="notes" rows="3">' + esc(f.notes || '') + '</textarea></label></div>' +
    '<div class="sticky-save"><button class="btn pri wide" type="submit">' + I.check + ' حفظ الحجز</button></div></form>', { cls: 'sheet full' });
  const form = el.querySelector('#bf');
  const read = () => {
    ['client_name', 'phone', 'phone2', 'event_date', 'booking_date', 'session_place', 'session_time', 'hall', 'church', 'ceremony_time', 'package_details', 'notes', 'delivery_due', 'delivery_status'].forEach(k => { f[k] = form[k].value.trim(); });
    f.package_price = parseNum(form.package_price.value);
    f.extras = [...el.querySelectorAll('#extras .line-row')].map(r => ({ desc: r.querySelector('[data-k=desc]').value.trim(), amount: parseNum(r.querySelector('[data-k=amount]').value) })).filter(x => x.desc || x.amount);
    f.payments = [...el.querySelectorAll('#pays .pay-item')].map(r => ({ id: r.dataset.id, date: r.querySelector('[data-k=date]').value || today(), amount: parseNum(r.querySelector('[data-k=amount]').value), method: r.querySelector('[data-k=method]').value, note: r.dataset.note || '' })).filter(p => p.amount);
  };
  const extraRow = x => '<div class="line-row"><input data-k="desc" placeholder="الإضافة" value="' + esc(x.desc || '') + '"><input data-k="amount" inputmode="decimal" placeholder="القيمة" value="' + esc(numVal(x.amount)) + '"><button type="button" class="x-btn" data-rm aria-label="شيل">✕</button></div>';
  const payRow = p => '<div class="pay-item" data-id="' + esc(p.id) + '" data-note="' + esc(p.note || '') + '" style="display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--line);border-radius:12px">' +
    '<div class="line-row pay"><input data-k="amount" inputmode="decimal" placeholder="المبلغ" value="' + esc(numVal(p.amount)) + '" style="font-weight:800"><select data-k="method">' + METHODS.map(m => '<option ' + (p.method === m ? 'selected' : '') + '>' + m + '</option>').join('') + '</select><button type="button" class="x-btn" data-rm aria-label="شيل">✕</button></div>' +
    '<input data-k="date" type="date" value="' + esc(p.date || today()) + '" style="border:2px solid var(--line);border-radius:10px;padding:6px 10px;background:#fff"></div>';
  el.querySelector('#extras').innerHTML = f.extras.map(extraRow).join('');
  el.querySelector('#pays').innerHTML = f.payments.map(payRow).join('');
  const upd = () => {
    read();
    const tot = totalOf(f), pd = paidOf(f), rem = round2(tot - pd);
    el.querySelector('#totals').innerHTML = '<div class="kv"><span>الباكيدج</span><b>' + money(f.package_price || 0) + '</b></div>' + (f.extras.length ? '<div class="kv"><span>الإضافات</span><b>' + money(extrasTotal(f)) + '</b></div>' : '') +
      '<div class="kv"><span>الإجمالي</span><b>' + money(tot) + '</b></div><div class="kv"><span>المدفوع</span><b style="color:var(--paid)">' + money(pd) + '</b></div><div class="kv"><span>المتبقي</span><b style="color:' + (rem > 0 ? 'var(--owe)' : 'var(--paid)') + ';font-size:1.15rem">' + money(rem) + '</b></div>';
    const clash = f.event_date ? S.bookings.filter(b => b.id !== f.id && active(b) && b.event_date === f.event_date) : [];
    el.querySelector('#conflict').textContent = clash.length ? '⚠ فيه حجز تاني في نفس اليوم: ' + clash.map(b => b.client_name + (b.ceremony_time ? ' (' + fmtTime(b.ceremony_time) + ')' : '')).join('، ') : '';
    const autoDue = f.event_date ? addDays(f.event_date, Number(S.settings.deliveryDays) || 60) : null;
    el.querySelector('#duehint').textContent = !f.delivery_due && autoDue ? 'لو سبته فاضي: ' + arDate(autoDue) + ' (بعد ' + (S.settings.deliveryDays || 60) + ' يوم من المناسبة)' : '';
  };
  form.addEventListener('input', upd); form.addEventListener('change', upd); upd();
  el.addEventListener('click', e => {
    const at = e.target.closest('[data-addtype]');
    if (at) { askTypeName('').then(n => { if (!n) return; Store.saveSettings({ types: typesList().concat([n]) }); at.insertAdjacentHTML('beforebegin', '<button type="button" data-v="' + esc(n) + '">' + esc(n) + '</button>'); at.previousElementSibling.click(); toast('اتضاف النوع ✓'); }); return; }
    const sg = e.target.closest('.seg[data-seg] button');
    if (sg) { const seg = sg.parentElement; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sg)); f[seg.dataset.seg] = sg.dataset.v; return; }
    const rm = e.target.closest('[data-rm]'); if (rm) { (rm.closest('.pay-item') || rm.closest('.line-row')).remove(); upd(); return; }
  });
  el.querySelector('#addx').onclick = () => { el.querySelector('#extras').insertAdjacentHTML('beforeend', extraRow({})); el.querySelector('#extras .line-row:last-child input').focus(); };
  el.querySelector('#addp').onclick = () => { el.querySelector('#pays').insertAdjacentHTML('beforeend', payRow({ id: uuid(), date: today(), method: METHODS[0] })); el.querySelector('#pays .pay-item:last-child input').focus(); upd(); };
  const pp = el.querySelector('#pkpick');
  if (pp) pp.onchange = () => { const p = pk[pp.value]; if (!p) return; form.package_details.value = p.details || ''; form.package_price.value = p.price; upd(); };
  if (!prev) setTimeout(() => form.client_name.focus(), 260);
  form.addEventListener('submit', async e => {
    e.preventDefault(); read();
    if (!f.client_name) { toast('اكتب اسم العميل', 'bad'); form.client_name.focus(); return; }
    if (!f.event_date) { toast('اختار تاريخ المناسبة', 'bad'); form.event_date.focus(); return; }
    if (f.status !== 'ملغي') {
      const clash = S.bookings.filter(b => b.id !== f.id && active(b) && b.event_date === f.event_date);
      if (clash.length && !(await confirmDlg('فيه حجز في نفس اليوم', 'يوم ' + esc(arDate(f.event_date)) + ' فيه: ' + clash.map(b => '<b>' + esc(b.client_name) + '</b>').join('، ') + '. تحفظ برضه؟', 'احفظ برضه'))) return;
    }
    if (!f.delivery_due) delete f.delivery_due;
    if (!prev) { f.created_at = nowIso(); f.receipt_no = nextReceiptNo(); }
    if (f.delivery_status === 'اتسلم' && !f.delivered_at) f.delivered_at = today();
    Store.save(f);
    closeModal();
    toast(prev ? 'اتحفظ ✓' : 'اتضاف الحجز ✓');
    if (!prev) setTimeout(() => openBooking(f.id), 250);
  });
}

/* ---------- Receipt (image + print) ---------- */
let logoImg = null;
function loadLogo() {
  if (logoImg) return Promise.resolve(logoImg);
  return new Promise(res => { const im = new Image(); im.onload = () => { logoImg = im; res(im); }; im.onerror = () => res(null); im.src = 'logo-dark.png'; });
}
async function drawReceipt(b) {
  try { await Promise.all(['400 30px Cairo', '700 30px Cairo', '800 30px Cairo', '700 30px "Playfair Display"', '40px "Great Vibes"'].map(f => document.fonts.load(f))); } catch (e) {}
  const logo = await loadLogo();
  const W = 1240, H = 2300, M = 64, R = W - M, BR = '#4e3428', INK = '#2b1d17', MUTED = '#8b7b70';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
  const ar = (t, X, Y, font, color, align) => { x.direction = 'rtl'; x.font = font; x.fillStyle = color || INK; x.textAlign = align || 'right'; x.fillText(t, X, Y); return x.measureText(t).width; };
  const en = (t, X, Y, font, color, align) => { x.direction = 'ltr'; x.font = font; x.fillStyle = color || INK; x.textAlign = align || 'left'; x.fillText(t, X, Y); return x.measureText(t).width; };
  const dotted = (x1, x2, Y) => { x.save(); x.strokeStyle = '#b9aca2'; x.lineWidth = 2; x.setLineDash([3, 6]); x.beginPath(); x.moveTo(x1, Y); x.lineTo(x2, Y); x.stroke(); x.restore(); };
  const box = (X, Y, on) => { x.save(); x.strokeStyle = '#555'; x.lineWidth = 2.5; x.strokeRect(X, Y, 30, 30); if (on) { x.strokeStyle = BR; x.lineWidth = 5; x.beginPath(); x.moveTo(X + 6, Y + 16); x.lineTo(X + 13, Y + 24); x.lineTo(X + 25, Y + 7); x.stroke(); } x.restore(); };
  const wrap = (t, maxW, font) => { x.font = font; const words = String(t || '').split(/\s+/); const lines = []; let cur = ''; words.forEach(w => { const test = cur ? cur + ' ' + w : w; if (x.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test; }); if (cur) lines.push(cur); return lines; };
  // header: logo box
  x.strokeStyle = BR; x.lineWidth = 3; rr(M, 60, 560, 210, 18); x.stroke(); x.lineWidth = 1.2; rr(M + 8, 68, 544, 194, 13); x.stroke();
  if (logo) { const lw = 470, lh = logo.height * lw / logo.width; x.drawImage(logo, M + 45, 82, lw, lh); }
  x.fillStyle = INK; x.beginPath(); x.arc(M + 70, 232, 14, 0, Math.PI * 2); x.fill();
  en('☎', M + 70, 241, '700 18px sans-serif', '#fff', 'center');
  en(S.settings.phones || '', M + 96, 243, '700 26px Cairo', INK);
  // header: title badge
  x.fillStyle = BR; rr(700, 66, R - 700, 200, 60); x.fill();
  x.strokeStyle = '#e9dccb'; x.lineWidth = 2; rr(712, 78, R - 724, 176, 50); x.stroke();
  ar('إيصال حجز', (700 + R) / 2, 160, '800 76px Cairo', '#fff', 'center');
  en('BOOKING RECEIPT', (700 + R) / 2, 225, '700 40px Cairo', '#fff', 'center');
  // receipt number
  if (b.receipt_no) en('No. ' + String(b.receipt_no).padStart(4, '0'), M, 320, '700 26px "Playfair Display"', MUTED);
  // fields
  let y = 330;
  const field = (label, value, right, left, size) => {
    const lw = ar(label + ':', right, y, '700 36px Cairo', INK);
    const vx = right - lw - 16;
    if (value) ar(value, vx, y - 2, '600 ' + (size || 32) + 'px Cairo', BR);
    dotted(left, vx, y + 10);
  };
  field('تاريخ الحجز', numDate(b.booking_date), R, M); y += 62;
  field('اسم العميل', b.client_name, R, M); y += 62;
  field('رقم الهاتف', [b.phone, b.phone2].filter(Boolean).join('  -  '), R, M); y += 66;
  // type checkboxes
  let tx = R - ar('نوع الحجز:', R, y, '700 36px Cairo') - 40;
  const types = [['فرح', b.type === 'فرح'], ['خطوبة', b.type === 'خطوبة']];
  if (b.type && b.type !== 'فرح' && b.type !== 'خطوبة') types.push([b.type, true]);
  types.forEach(([t, on]) => { box(tx - 30, y - 28, on); tx -= 46; tx -= ar(t, tx, y, '700 34px Cairo') + 50; });
  y += 66;
  field('تاريخ المناسبة', numDate(b.event_date), R, M); y += 62;
  const mid = W / 2 + 40;
  field('عنوان السيشن', [b.session_place, b.session_time ? fmtTime(b.session_time) : ''].filter(Boolean).join(' - '), R, mid + 10, 28);
  field('عنوان القاعة', b.hall, mid - 20, M, 28); y += 62;
  field('عنوان الكنيسة', b.church, R, mid + 10, 28);
  field('ميعاد الإكليل', fmtTime(b.ceremony_time), mid - 20, M, 28); y += 62;
  const lw = ar('تفاصيل الباكيدج:', R, y, '700 36px Cairo');
  const det = wrap(b.package_details, R - lw - 16 - M, '600 30px Cairo').slice(0, 3);
  for (let i = 0; i < Math.max(2, det.length); i++) { const rx = i === 0 ? R - lw - 16 : R; if (det[i]) ar(det[i], rx, y - 2, '600 30px Cairo', BR); dotted(M, rx, y + 10); y += 48; }
  // section pill
  y += 22;
  x.strokeStyle = BR; x.lineWidth = 2; x.beginPath(); x.moveTo(M + 120, y); x.lineTo(W / 2 - 230, y); x.moveTo(W / 2 + 230, y); x.lineTo(R - 120, y); x.stroke();
  x.fillStyle = BR; rr(W / 2 - 210, y - 40, 420, 80, 40); x.fill();
  ar('تفاصيل الحجز', W / 2, y + 16, '800 46px Cairo', '#fff', 'center');
  y += 70;
  // table
  const tTop = y, tW = R - M, colA = R - tW * 0.37, colB = colA - tW * 0.25; // البيان | القيمة | إضافات
  const hasEx = (b.extras || []).length > 0;
  const rows = hasEx ? [['قيمة الباكيدج', money(b.package_price || 0)], ['الإضافات', money(extrasTotal(b))], ['الإجمالي', money(totalOf(b))], ['المبلغ المدفوع', money(paidOf(b))], ['المبلغ المتبقي', money(remOf(b))]]
    : [['قيمة الباكيدج', money(b.package_price || 0)], ['المبلغ المدفوع', money(paidOf(b))], ['المبلغ المتبقي', money(remOf(b))]];
  const remIdx = rows.length - 1, strongFrom = hasEx ? 2 : 1;
  const rowH = 58, tH = 66 + Math.max(rows.length, Math.min(5, (b.extras || []).length)) * rowH + 20, payH = 130;
  x.strokeStyle = BR; x.lineWidth = 3; rr(M, tTop, tW, tH + payH, 24); x.stroke();
  x.save(); rr(M, tTop, tW, tH + payH, 24); x.clip(); x.fillStyle = BR; x.fillRect(M, tTop, tW, 66); x.restore();
  ar('البيـان', (R + colA) / 2, tTop + 46, '800 36px Cairo', '#fff', 'center');
  ar('القيمة', (colA + colB) / 2, tTop + 46, '800 36px Cairo', '#fff', 'center');
  ar('إضافات', (colB + M) / 2, tTop + 46, '800 36px Cairo', '#fff', 'center');
  x.lineWidth = 2; x.beginPath(); x.moveTo(colA, tTop); x.lineTo(colA, tTop + tH); x.moveTo(colB, tTop); x.lineTo(colB, tTop + tH); x.moveTo(M, tTop + tH); x.lineTo(R, tTop + tH); x.stroke();
  rows.forEach((r, i) => {
    const ry = tTop + 66 + 46 + i * rowH, strong = i >= strongFrom;
    ar(r[0] + ':', R - 22, ry, (strong ? '800 ' : '700 ') + '36px Cairo', INK);
    en(r[1].replace(' ج', ''), (colA + colB) / 2 + 30, ry, '800 36px Cairo', i === remIdx && remOf(b) > 0 ? '#b0480b' : BR, 'center');
    ar('ج', (colA + colB) / 2 - 58, ry, '700 30px Cairo', MUTED, 'center');
  });
  (b.extras || []).slice(0, 5).forEach((e, i) => {
    const ry = tTop + 66 + 46 + i * rowH;
    const t = (e.desc || 'إضافة') + ': ' + fmtNum(e.amount) + ' ج';
    const lines = wrap(t, colB - M - 30, '600 26px Cairo'); ar(lines[0] + (lines.length > 1 ? '…' : ''), colB - 16, ry, '600 26px Cairo', BR);
  });
  // payment method
  const py = tTop + tH + 58, used = new Set((b.payments || []).map(p => p.method));
  let px = R - 22 - ar('طريقة الدفع', R - 22, py, '800 38px Cairo') - 60;
  METHODS.forEach(m => { box(px - 30, py - 30, used.has(m)); px -= 46; px -= (m === 'instaPay' ? en(m, px, py, '700 32px Cairo', INK, 'right') : ar(m, px, py, '700 34px Cairo')) + 56; });
  ar('تم استلام مبلغ الحجز لتأكيد الموعد المذكور أعلاه', W / 2, tTop + tH + 108, '600 26px Cairo', MUTED, 'center');
  y = tTop + tH + payH;
  // notes + signatures
  y += 70;
  x.fillStyle = BR; rr(R - 300, y - 40, 300, 72, 36); x.fill();
  ar('ملاحظات', R - 150, y + 10, '800 38px Cairo', '#fff', 'center');
  let ny = y + 78;
  (S.settings.terms || []).slice(0, 8).forEach(t => { wrap('•  ' + t, R - 20 - (W / 2 - 30), '600 25px Cairo').forEach(l => { ar(l, R - 20, ny, '600 25px Cairo', INK); ny += 40; }); });
  const blockEnd = Math.max(ny, y + 270);
  x.strokeStyle = BR; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - 60, y - 30); x.lineTo(W / 2 - 60, blockEnd - 10); x.stroke();
  ar('توقيع العميل:', W / 2 - 100, y + 30, '800 34px Cairo'); dotted(M, W / 2 - 100, y + 100);
  ar('توقيع المصور:', W / 2 - 100, y + 170, '800 34px Cairo'); dotted(M, W / 2 - 100, y + 240);
  // footer
  const fy = blockEnd + 50;
  x.strokeStyle = BR; x.lineWidth = 2; x.beginPath(); x.moveTo(M + 40, fy); x.lineTo(W / 2 - 260, fy); x.moveTo(W / 2 + 260, fy); x.lineTo(R - 40, fy); x.stroke();
  en('Capture Your Special Moments', W / 2, fy + 16, '54px "Great Vibes"', BR, 'center');
  // crop to content height (A4-ish)
  const outH = Math.max(1754, Math.ceil(fy + 70));
  const out = document.createElement('canvas'); out.width = W; out.height = outH;
  const ox = out.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, W, outH); ox.drawImage(c, 0, 0);
  return out;
}
async function openReceipt(b) {
  const el = openModal('<div class="sheet-head"><button class="icon-btn" data-close aria-label="قفل">✕</button><h3>إيصال الحجز</h3></div><div class="pad" id="rbody"><div class="empty">بيتعمل الإيصال…</div></div>', { cls: 'sheet full' });
  const canvas = await drawReceipt(b);
  const url = canvas.toDataURL('image/png');
  const name = 'receipt-' + String(b.receipt_no || '').padStart(4, '0') + '-' + (b.client_name || '').replace(/\s+/g, '-') + '.png';
  const body = el.querySelector('#rbody'); if (!body) return;
  body.innerHTML = '<img class="receipt-img" src="' + url + '" alt="إيصال الحجز">' +
    '<div style="display:flex;gap:8px;margin-top:12px"><button class="btn green" id="rshare" style="flex:1">' + I.share + ' مشاركة (واتساب…)</button><button class="btn" id="rprint" style="flex:1">' + I.print + ' طباعة / PDF</button></div>' +
    '<button class="btn wide" id="rsave" style="margin-top:8px">' + I.save + ' حفظ الصورة</button>';
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  body.querySelector('#rshare').onclick = async () => {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'إيصال حجز' }); } catch (e) {} }
    else { downloadBlob(name, blob); toast('الجهاز ده مش بيدعم المشاركة — اتحفظت الصورة'); }
  };
  body.querySelector('#rsave').onclick = () => downloadBlob(name, blob);
  body.querySelector('#rprint').onclick = () => { const pa = $('#print-area'); pa.innerHTML = '<img src="' + url + '">'; pa.hidden = false; setTimeout(() => { window.print(); setTimeout(() => { pa.hidden = true; pa.innerHTML = ''; }, 500); }, 200); };
}

/* ---------- Money ---------- */
const MoneyView = {
  mount(el) {
    el.innerHTML = '<div class="month-nav"><button id="mprev">›</button><h3><button type="button" id="mtitle" aria-label="اختار الشهر والسنة"></button></h3><button id="mnext">‹</button></div><div id="mbody"></div>';
    $('#mprev').onclick = () => { S.moneyMonth = new Date(S.moneyMonth.getFullYear(), S.moneyMonth.getMonth() - 1, 1); this.update(); };
    $('#mnext').onclick = () => { S.moneyMonth = new Date(S.moneyMonth.getFullYear(), S.moneyMonth.getMonth() + 1, 1); this.update(); };
    $('#mtitle').onclick = () => pickMonth(S.moneyMonth).then(d => { if (d) { S.moneyMonth = d; this.update(); } });
    bindCards($('#mbody'));
    this.update();
  },
  update() {
    const m = S.moneyMonth, ym = m.getFullYear() + '-' + pad(m.getMonth() + 1);
    $('#mtitle').innerHTML = monthTitle(m);
    const evs = S.bookings.filter(b => active(b) && (b.event_date || '').startsWith(ym));
    const tot = evs.reduce((a, b) => a + totalOf(b), 0);
    const pays = []; S.bookings.forEach(b => (b.payments || []).forEach(p => { if ((p.date || '').startsWith(ym)) pays.push(Object.assign({ b }, p)); }));
    pays.sort((a, c) => String(c.date).localeCompare(String(a.date)));
    const collected = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
    const byM = {}; METHODS.forEach(k => { byM[k] = 0; }); pays.forEach(p => { byM[p.method] = (byM[p.method] || 0) + (Number(p.amount) || 0); });
    const owing = S.bookings.filter(b => active(b) && remOf(b) > 0).sort(byDate);
    const owingTotal = owing.reduce((a, b) => a + remOf(b), 0);
    const pastOwing = owing.filter(b => b.event_date <= today());
    // last 6 months collected
    const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(m.getFullYear(), m.getMonth() - i, 1); const k = d.getFullYear() + '-' + pad(d.getMonth() + 1); let s = 0; S.bookings.forEach(b => (b.payments || []).forEach(p => { if ((p.date || '').startsWith(k)) s += Number(p.amount) || 0; })); months.push([d, s]); }
    const maxM = Math.max(1, ...months.map(x => x[1]));
    $('#mbody').innerHTML =
      '<div class="pad"><div class="card"><div class="muted sm">اتحصّل في ' + esc(AR_MONTH.format(m)) + '</div><div class="big-num">' + money(collected) + '</div>' +
      '<div class="bar" style="margin:8px 0 4px">' + METHODS.map((k, i) => '<i style="width:' + (collected ? byM[k] / collected * 100 : 0) + '%;background:' + ['#4e3428', '#b8863b', '#2e7d4f'][i] + '"></i>').join('') + '</div>' +
      '<div class="muted xs">' + METHODS.map((k, i) => '<span style="color:' + ['#4e3428', '#b8863b', '#2e7d4f'][i] + '">●</span> ' + k + ': ' + money(byM[k])).join(' &nbsp; ') + '</div></div></div>' +
      '<div class="stats" style="padding-top:0"><div class="stat"><span>حجوزات الشهر</span><b>' + evs.length + '</b></div><div class="stat"><span>قيمة حجوزات الشهر</span><b>' + money(tot) + '</b></div>' +
      '<div class="stat owe"><span>إجمالي الفلوس اللي برّه</span><b>' + money(owingTotal) + '</b></div><div class="stat owe"><span>مناسبات عدّت ولسه عليها</span><b>' + pastOwing.length + '</b></div></div>' +
      '<div class="sec-title">آخر ٦ شهور (المحصّل)</div><div class="pad" style="padding-top:0"><div class="card">' + months.map(([d, s]) => '<div class="bar-row"><span class="en" style="font-size:.85rem">' + EN_MONTH.format(d) + '</span><b>' + money(s) + '</b><div class="bar"><i style="width:' + (s / maxM * 100) + '%;background:var(--brown)"></i></div></div>').join('') + '</div></div>' +
      '<div class="sec-title">عليهم فلوس <span class="n">' + owing.length + '</span></div><div class="list">' + (owing.length ? owing.map(b => bookingCard(b)).join('') : '<div class="empty">مفيش حد عليه فلوس ✓</div>') + '</div>' +
      '<div class="sec-title">دفعات الشهر <span class="n">' + pays.length + '</span></div><div class="pad" style="padding-top:0"><div class="card">' +
      (pays.length ? pays.map(p => '<div class="pay-row" data-bk="' + esc(p.b.id) + '" style="cursor:pointer"><div class="main"><b>' + esc(p.b.client_name || '') + '</b><div class="muted xs">' + esc(arShort(p.date)) + ' · ' + esc(p.method || '') + '</div></div><b>' + money(p.amount) + '</b></div>').join('') : '<p class="muted sm" style="margin:0">مفيش دفعات في الشهر ده.</p>') + '</div></div>';
  }
};

/* ---------- More ---------- */
const MENU = [
  { id: 'types', icon: I.cal, t: 'أنواع الحجز', s: 'فرح، خطوبة، سيشن… وزوّد أنواع جديدة' },
  { id: 'packages', icon: I.box, t: 'الباكيدجات المحفوظة', s: 'اختارها بسرعة وانت بتعمل حجز' },
  { id: 'receipt', icon: I.receipt, t: 'بيانات الإيصال', s: 'أرقام التليفون والملاحظات اللي بتظهر على الإيصال' },
  { id: 'data', icon: I.save, t: 'تصدير ونسخة احتياطية', s: 'Excel، نسخة كاملة، استرجاع' },
  { id: 'help', icon: I.help, t: 'طريقة الاستخدام', s: 'شرح سريع' }
];
const MoreView = {
  mount(el) {
    if (!S.sub) {
      el.innerHTML = '<div class="pad center" style="padding-top:20px"><img src="logo-dark.png" alt="Baha Sameh Photography" style="width:240px;max-width:70%"><div class="tagline">Capture Your Special Moments</div></div>' +
        '<div class="menu">' + MENU.map(m => '<button data-sub="' + m.id + '"><span class="mi">' + m.icon + '</span><span><b>' + m.t + '</b><span>' + m.s + '</span></span></button>').join('') + '</div>' +
        (REMOTE ? '<div class="pad"><div class="card"><div class="kv"><span>الحساب</span><b dir="ltr">' + esc((S.user && S.user.email) || '') + '</b></div></div><button class="btn bad-o wide" id="logout" style="margin-top:10px">تسجيل الخروج</button></div>' : '') +
        '<p class="muted xs center">الإصدار ' + VERSION + ' · ' + S.bookings.length + ' حجز</p>';
      el.addEventListener('click', e => { const b = e.target.closest('[data-sub]'); if (b) openSub(b.dataset.sub); });
      const lo = $('#logout'); if (lo) lo.onclick = async () => { if (await confirmDlg('تسجيل الخروج؟', 'هتحتاج الإيميل والباسورد علشان تدخل تاني.', 'اخرج', true)) fb.authM.signOut(fb.auth); };
      return;
    }
    const m = MENU.find(x => x.id === S.sub);
    el.innerHTML = '<div class="subhead"><button class="back" id="sback" aria-label="رجوع">' + I.back + '</button><h2>' + (m ? m.t : '') + '</h2></div><div id="subbody"></div>';
    $('#sback').onclick = () => { S.sub = null; popEntry(); mountView(); };
    SUBS[S.sub].mount($('#subbody'));
  },
  update() { if (S.sub && SUBS[S.sub].update) SUBS[S.sub].update(); }
};
const SUBS = {};
SUBS.packages = {
  mount(el) {
    this.el = el;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-pk]'); if (b) return this.edit(+b.dataset.pk);
      if (e.target.closest('#pkadd')) this.edit(-1);
    });
    this.update();
  },
  update() {
    const pk = S.settings.packages || [];
    this.el.innerHTML = '<p class="muted sm" style="margin:6px 16px 10px">احفظ الباكيدجات اللي بتتكرر، وهتلاقيها في الحجز الجديد تختارها بضغطة.</p><div class="list">' +
      (pk.length ? pk.map((p, i) => '<button class="bk" data-pk="' + i + '"><div class="main"><div class="name">' + esc(p.name) + '</div><div class="sub">' + esc(p.details || '') + '</div></div><div class="money"><b>' + money(p.price) + '</b></div></button>').join('') : '<div class="empty">لسه مفيش باكيدجات محفوظة</div>') +
      '</div><div class="pad"><button class="btn pri wide" id="pkadd">' + I.plus + ' باكيدج جديدة</button></div>';
  },
  edit(i) {
    const pk = (S.settings.packages || []).slice(), p = i >= 0 ? pk[i] : { name: '', details: '', price: null };
    dialog({
      title: i >= 0 ? 'تعديل باكيدج' : 'باكيدج جديدة',
      body: '<label class="fld"><span>الاسم</span><input id="kn" value="' + esc(p.name) + '" placeholder="مثلاً: باكيدج الفرح الكاملة"></label><label class="fld"><span>التفاصيل</span><textarea id="kd" rows="3">' + esc(p.details || '') + '</textarea></label><label class="fld"><span>السعر (جنيه)</span><input id="kp" inputmode="decimal" value="' + esc(numVal(p.price)) + '"></label>',
      actions: [{ label: 'حفظ', cls: 'pri', value: el => { const n = el.querySelector('#kn').value.trim(); if (!n) { toast('اكتب اسم الباكيدج', 'bad'); return false; } return { name: n, details: el.querySelector('#kd').value.trim(), price: parseNum(el.querySelector('#kp').value) || 0 }; } }]
        .concat(i >= 0 ? [{ label: 'حذف', cls: 'bad-o', value: 'del' }] : []).concat([{ label: 'رجوع', value: null }])
    }).then(v => { if (!v) return; if (v === 'del') pk.splice(i, 1); else if (i >= 0) pk[i] = v; else pk.push(v); Store.saveSettings({ packages: pk }); toast('اتحفظ ✓'); });
  }
};
SUBS.types = {
  mount(el) {
    this.el = el;
    el.addEventListener('click', async e => {
      if (e.target.closest('#tyadd')) { const n = await askTypeName(''); if (n) { Store.saveSettings({ types: typesList().concat([n]) }); toast('اتضاف ✓'); } return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const i = +b.dataset.i, list = typesList().slice(), t = list[i];
      if (b.dataset.act === 'up' && i > 0) { list.splice(i - 1, 0, list.splice(i, 1)[0]); Store.saveSettings({ types: list }); }
      else if (b.dataset.act === 'edit') {
        const n = await askTypeName(t, i); if (!n || n === t) return;
        list[i] = n; Store.saveSettings({ types: list });
        S.bookings.filter(x => x.type === t).forEach(x => Store.save(Object.assign(clean(x), { type: n })));
        toast('اتغيّر ✓');
      } else if (b.dataset.act === 'del') {
        if (list.length <= 1) { toast('لازم يفضل نوع واحد على الأقل', 'bad'); return; }
        const used = S.bookings.filter(x => x.type === t).length;
        if (!(await confirmDlg('حذف "' + t + '"؟', used ? 'مش هيظهر تاني في الحجز الجديد. الـ ' + used + ' حجز القدام هيفضل مكتوب عليهم "' + esc(t) + '" عادي.' : 'مش هيظهر تاني في الحجز الجديد.', 'احذف', true))) return;
        list.splice(i, 1); Store.saveSettings({ types: list }); toast('اتحذف');
      }
    });
    this.update();
  },
  update() {
    const list = typesList();
    this.el.innerHTML = '<p class="muted sm" style="margin:6px 16px 10px">الأنواع دي بتظهر في الحجز الجديد. أول نوع في القايمة هو اللي بيتختار لوحده.</p>' +
      list.map((t, i) => '<div class="type-row"><b>' + esc(t) + ' <span class="n">· ' + S.bookings.filter(x => x.type === t).length + ' حجز</span></b>' +
        (i > 0 ? '<button class="icon-btn" data-act="up" data-i="' + i + '" aria-label="طلّعه لفوق">↑</button>' : '') +
        '<button class="icon-btn" data-act="edit" data-i="' + i + '" aria-label="تعديل">' + I.edit + '</button>' +
        '<button class="icon-btn" data-act="del" data-i="' + i + '" aria-label="حذف" style="color:var(--bad)">✕</button></div>').join('') +
      '<div class="pad"><button class="btn pri wide" id="tyadd">' + I.plus + ' نوع جديد</button></div>';
  }
};
SUBS.receipt = {
  mount(el) {
    el.innerHTML = '<form class="form" id="rf"><div class="fs"><label class="fld"><span>أرقام التليفون على الإيصال</span><input name="phones" dir="ltr" value="' + esc(S.settings.phones || '') + '"></label>' +
      '<label class="fld"><span>الملاحظات (كل سطر ملاحظة)</span><textarea name="terms" rows="8">' + esc((S.settings.terms || []).join('\n')) + '</textarea></label>' +
      '<label class="fld"><span>التسليم بعد كام يوم من المناسبة</span><input name="deliveryDays" inputmode="numeric" value="' + esc(S.settings.deliveryDays || 60) + '"></label></div>' +
      '<button class="btn pri wide" type="submit">حفظ</button><button class="btn wide" type="button" id="rprev">معاينة إيصال تجريبي</button></form>';
    $('#rf').addEventListener('submit', e => { e.preventDefault(); const f = e.target; Store.saveSettings({ phones: f.phones.value.trim(), terms: f.terms.value.split('\n').map(s => s.trim()).filter(Boolean), deliveryDays: Math.max(1, Math.round(parseNum(f.deliveryDays.value) || 60)) }); toast('اتحفظ ✓'); });
    $('#rprev').onclick = () => openReceipt({ receipt_no: 1, booking_date: today(), client_name: 'أحمد وسارة', phone: '01000000000', type: 'فرح', event_date: addDays(today(), 30), session_place: 'حديقة الأزهر', session_time: '14:00', hall: 'قاعة الماسة', church: 'كنيسة مار جرجس', ceremony_time: '18:00', package_details: 'سيشن خارجي + تصوير القاعة + ألبوم ٣٠×٤٠ + فيديو هايلايت', package_price: 15000, extras: [{ desc: 'ألبوم زيادة', amount: 2000 }], payments: [{ amount: 5000, method: 'instaPay', date: today() }] });
  }
};
SUBS.data = {
  mount(el) {
    el.innerHTML = '<div class="menu"><button data-d="csv"><span class="mi">' + I.save + '</span><span><b>تصدير الحجوزات (Excel)</b><span>كل الحجوزات بالحسابات في ملف</span></span></button>' +
      '<button data-d="pays"><span class="mi">' + I.cash + '</span><span><b>تصدير الدفعات (Excel)</b><span>كل دفعة بتاريخها وطريقتها</span></span></button>' +
      '<button data-d="json"><span class="mi">' + I.save + '</span><span><b>نسخة احتياطية كاملة</b><span>احفظها كل شهر في مكان آمن</span></span></button>' +
      '<button data-d="restore"><span class="mi">' + I.box + '</span><span><b>استرجاع من نسخة احتياطية</b><span>بيضيف الحجوزات اللي في الملف</span></span></button></div><input type="file" id="rfile" accept=".json,application/json" hidden>';
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-d]'); if (!b) return; const d = b.dataset.d;
      const all = S.bookings.slice().sort(byDate);
      if (d === 'csv') downloadBlob('bookings-' + today() + '.csv', new Blob([csv([['رقم', 'العميل', 'الهاتف', 'النوع', 'تاريخ المناسبة', 'تاريخ الحجز', 'الحالة', 'القاعة', 'الكنيسة', 'ميعاد الإكليل', 'عنوان السيشن', 'الباكيدج', 'قيمة الباكيدج', 'الإضافات', 'الإجمالي', 'المدفوع', 'المتبقي', 'التسليم', 'ملاحظات']].concat(all.map(b => [b.receipt_no, b.client_name, b.phone, b.type, b.event_date, b.booking_date, b.status, b.hall, b.church, b.ceremony_time, b.session_place, b.package_details, b.package_price, extrasTotal(b), totalOf(b), paidOf(b), remOf(b), b.delivery_status, b.notes])))], { type: 'text/csv;charset=utf-8' }));
      else if (d === 'pays') { const rows = [['التاريخ', 'العميل', 'المبلغ', 'الطريقة', 'ملاحظة', 'تاريخ المناسبة']]; all.forEach(b => (b.payments || []).forEach(p => rows.push([p.date, b.client_name, p.amount, p.method, p.note, b.event_date]))); downloadBlob('payments-' + today() + '.csv', new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' })); }
      else if (d === 'json') downloadBlob('baha-backup-' + today() + '.json', new Blob([JSON.stringify({ app: 'baha-sameh', version: VERSION, exported_at: nowIso(), settings: S.settings, bookings: S.bookings }, null, 1)], { type: 'application/json' }));
      else if (d === 'restore') $('#rfile').click();
    });
    el.addEventListener('change', async e => {
      if (e.target.id !== 'rfile' || !e.target.files[0]) return;
      try {
        const data = JSON.parse(await e.target.files[0].text()); const list = (data.bookings || []).filter(b => b && b.id && b.client_name);
        if (!list.length) throw new Error('الملف مفيهوش حجوزات');
        if (await confirmDlg('استرجاع الحجوزات؟', 'هيتم استرجاع ' + list.length + ' حجز. الحجوزات اللي بنفس الرقم هتتستبدل.', 'استرجع')) { list.forEach(b => Store.save(b)); toast('اتسترجع ' + list.length + ' حجز ✓'); }
      } catch (err) { toast('الملف مش سليم: ' + err.message, 'bad'); }
      e.target.value = '';
    });
  }
};
SUBS.help = {
  mount(el) {
    el.innerHTML = '<div class="pad"><div class="card" style="line-height:1.8">' +
      '<b>📅 التقويم</b><p style="margin:2px 0 12px">كل يوم فيه حجز عليه نقطة: الأخضر خالص، البرتقالي عليه فلوس، الأصفر مبدئي، الرمادي ملغي. دوس على أي يوم تشوف حجوزاته أو تضيف حجز فيه. اسحب يمين وشمال تغيّر الشهر.</p>' +
      '<b>➕ حجز جديد</b><p style="margin:2px 0 12px">من الزرار اللي تحت في أي وقت. اكتب نفس بيانات الإيصال الورق، والإجمالي والمتبقي بيتحسبوا لوحدهم. لو اليوم فيه حجز تاني هينبهك.</p>' +
      '<b>💵 الدفعات</b><p style="margin:2px 0 12px">افتح الحجز ودوس "دفعة" كل ما العميل يدفع جزء. تقدر تبعتله تذكير بالمتبقي على واتساب.</p>' +
      '<b>🧾 الإيصال</b><p style="margin:2px 0 12px">من صفحة الحجز دوس "الإيصال" — بيطلع إيصال بنفس شكل الورق، تبعته صورة على واتساب أو تطبعه PDF.</p>' +
      '<b>📦 التسليم</b><p style="margin:2px 0 12px">موعد التسليم بيتحط لوحده بعد ٦٠ يوم من المناسبة. لو عدّى ولسه متسلمش هيظهر في "تسليمات متأخرة".</p>' +
      '<b>📶 بدون نت</b><p style="margin:2px 0 0">كمّل شغلك عادي، كل حاجة بتتحفظ وبتتبعت للسيرفر أول ما النت يرجع.</p></div></div>';
  }
};
const VIEWS = { home: HomeView, list: ListView, money: MoneyView, more: MoreView };

/* ---------- reminders on open (once a day) ---------- */
function reminders() {
  if (LS.get('lastRemind') === today()) return;
  const t = today(), tm = addDays(t, 1);
  const tdy = S.bookings.filter(b => active(b) && b.event_date === t), tmr = S.bookings.filter(b => active(b) && b.event_date === tm);
  const late = S.bookings.filter(deliveryOverdue);
  if (!tdy.length && !tmr.length && !late.length) return;
  LS.set('lastRemind', t);
  const line = b => '<div class="kv"><span>' + esc(b.client_name) + '</span><b>' + esc([b.type, b.ceremony_time ? fmtTime(b.ceremony_time) : ''].filter(Boolean).join(' · ')) + (remOf(b) > 0 ? ' · باقي ' + money(remOf(b)) : '') + '</b></div>';
  dialog({
    title: '📸 تنبيهات النهارده',
    body: (tdy.length ? '<p><b>النهارده:</b></p>' + tdy.map(line).join('') : '') + (tmr.length ? '<p style="margin-top:10px"><b>بكرة:</b></p>' + tmr.map(line).join('') : '') +
      (late.length ? '<p style="margin-top:10px;color:var(--bad)"><b>' + late.length + ' تسليم متأخر</b></p>' : ''),
    actions: [{ label: 'تمام', cls: 'pri', value: true }]
  });
}

/* ---------- auth screen ---------- */
function renderLogin(msg) {
  $('#app').innerHTML = '<div class="auth"><img class="logo" src="logo-dark.png" alt="Baha Sameh Photography"><div class="tagline">Capture Your Special Moments</div><p>سجّل دخول علشان تفتح الحجوزات</p>' +
    '<form class="form" id="lf"><label class="fld"><span>الإيميل</span><input name="email" type="email" inputmode="email" autocomplete="username" dir="ltr" required></label>' +
    '<label class="fld"><span>الباسورد</span><input name="password" type="password" autocomplete="current-password" dir="ltr" required></label>' +
    '<div class="hint warn" id="lerr">' + esc(msg || '') + '</div><button class="btn pri wide" type="submit">دخول</button><button type="button" class="link-btn" id="forgot">نسيت الباسورد؟</button></form></div>';
  const errMsg = e => { const c = (e && e.code) || ''; if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'الإيميل أو الباسورد غلط'; if (/network/.test(c)) return 'مفيش إنترنت'; if (/too-many/.test(c)) return 'محاولات كتير — استنى شوية وجرّب تاني'; return (e && e.message) || 'حصل خطأ'; };
  $('#lf').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'جاري الدخول…';
    try { await fb.authM.signInWithEmailAndPassword(fb.auth, f.email.value.trim(), f.password.value); }
    catch (err) { btn.disabled = false; btn.textContent = 'دخول'; $('#lerr').textContent = errMsg(err); }
  });
  $('#forgot').onclick = async () => {
    const em = $('#lf').email.value.trim(); if (!em) { $('#lerr').textContent = 'اكتب الإيميل الأول'; return; }
    try { await fb.authM.sendPasswordResetEmail(fb.auth, em); toast('بعتنالك إيميل تغيّر منه الباسورد ✓'); } catch (err) { $('#lerr').textContent = errMsg(err); }
  };
}

/* ---------- demo data (local mode only) ---------- */
function demoData() {
  const d = n => addDays(today(), n);
  const mk = (n, name, type, days, price, paid, extra) => Object.assign({ id: uuid(), receipt_no: n, booking_date: d(days - 40), client_name: name, phone: '0100000000' + n, type, status: 'مؤكد', event_date: d(days), hall: 'قاعة الماسة', church: type === 'فرح' ? 'كنيسة مار جرجس' : '', ceremony_time: type === 'فرح' ? '18:00' : '', package_details: 'سيشن + تصوير القاعة + ألبوم', package_price: price, extras: [], payments: paid ? [{ id: uuid(), amount: paid, method: 'نقدي', date: d(days - 40) }] : [], delivery_status: 'لسه', created_at: nowIso() }, extra || {});
  return [mk(1, 'مينا وماريان', 'فرح', 3, 15000, 5000), mk(2, 'بيتر ومريم', 'خطوبة', 10, 6000, 6000), mk(3, 'كيرلس وكاترين', 'فرح', -70, 14000, 14000, { status: 'تم التصوير' }), mk(4, 'أندرو وسلفيا', 'فرح', 0, 18000, 8000, { extras: [{ desc: 'ألبوم زيادة', amount: 2500 }] }), mk(5, 'جورج', 'سيشن', 18, 3000, 0, { status: 'مبدئي' })];
}

/* ---------- boot ---------- */
let started = false;
function startApp() {
  renderShell(); mountView();
  if (!started) {
    started = true;
    window.addEventListener('online', () => { S.online = true; renderStatus(); });
    window.addEventListener('offline', () => { S.online = false; renderStatus(); });
  }
}
async function boot() {
  if (!REMOTE) {
    S.bookings = LS.get('bookings', null);
    if (!S.bookings) { S.bookings = demoData(); LS.set('bookings', S.bookings); }
    S.settings = Object.assign({}, DEFAULT_SETTINGS, LS.get('settings', {}));
    S.loaded = true; startApp(); setTimeout(reminders, 400); return;
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  try { await initFirebase(); }
  catch (e) {
    console.error(e);
    $('#app').innerHTML = '<div class="boot"><div><b>مفيش إنترنت</b><p>أول مرة التطبيق محتاج إنترنت علشان يتحمل.</p><button class="btn pri" onclick="location.reload()">حاول تاني</button></div></div>';
    return;
  }
  fb.authM.onAuthStateChanged(fb.auth, user => {
    S.user = user;
    if (user) { S.loaded = false; startApp(); subscribe(); }
    else { unsubscribe(); S.bookings = []; renderLogin(); }
  });
}
boot();
})();
