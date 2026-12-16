import './style.css';
import { BILLS, PHOTO_CREDIT_URL, emptyCounts, cleanCounts, totalOf, billCountOf, sumCounts, diffCounts, money, LOG_LABELS, KIND_LABEL } from './money.js';
import { firebaseConfig } from './config.js';
import { createLocalStore } from './store-local.js';
import { biometricsAvailable, biometricsEnrolled, enrollBiometrics, unlockWithBiometrics, forgetBiometrics } from './lock.js';

const VERSION = '1.3.1';
const AUTO_LOCK_HIDDEN_MS = 30 * 1000; // lock if the app was in the background for 30 s
const AUTO_LOCK_IDLE_MS = 5 * 60 * 1000; // lock after 5 min without a tap

// ---------------------------------------------------------------- helpers
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, w) => `${n.toLocaleString('en-CA')} ${w}${n === 1 ? '' : 's'}`;
const tsOf = (e) => e.serverTs || e.clientTs || 0;
const fmtTime = (t) => new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
const fmtFull = (t) =>
  new Date(t).toLocaleString('en-CA', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const dayKey = (t) => new Date(t).toDateString();
const dayLabel = (t) => {
  const d = new Date(t);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};
const billsSummary = (c) =>
  BILLS.filter((b) => c?.[b.key]).map((b) => `${c[b.key]}×${b.label}`).join('  ');

const ICON = {
  safe: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="17" rx="2.5"/><circle cx="12" cy="11.5" r="3.6"/><path d="M12 7.9v1.2M12 13.9v1.2M8.4 11.5h1.2M14.4 11.5h1.2M6 20v1.5M18 20v1.5"/></svg>',
  deposit: '<svg viewBox="0 0 24 24"><path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  withdraw: '<svg viewBox="0 0 24 24"><path d="M12 14V3M7.5 7.5 12 3l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  log: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  envelope: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>',
  band: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="1.5"/><rect x="10" y="6" width="4" height="12"/></svg>',
  fingerprint:
    '<svg viewBox="0 0 24 24"><path d="M7.5 4.6A8.5 8.5 0 0 1 20.5 12v1.5"/><path d="M3.5 15.5V12a8.5 8.5 0 0 1 2-5.5"/><path d="M7 18.5c.6-1.4 1-3 1-4.5v-2a4 4 0 0 1 8 0v1.5"/><path d="M12 12v2.5c0 2.6-.8 5-2.2 7"/><path d="M16 16.5c-.2 1.6-.6 3.1-1.3 4.5"/><path d="M19.8 16.8c-.1.7-.3 1.4-.5 2"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M4 8h13M13.5 4.5 17 8l-3.5 3.5"/><path d="M20 16H7M10.5 12.5 7 16l3.5 3.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6.5 13.5 12 19l5.5-5.5"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8"/></svg>',
  count: '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/><path d="m14 16.5 1.5 1.5 3-3"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
};

// ---------------------------------------------------------------- state
const blankForm = () => ({ envId: '', toId: '', counts: emptyCounts(), note: '' });
const state = {
  store: null,
  phase: 'boot', // boot | auth | bio-setup | locked | app
  tab: 'safe',
  envelopes: [],
  log: [],
  loaded: false,
  forms: { deposit: blankForm(), withdraw: blankForm(), move: blankForm(), check: blankForm() },
  stepSize: Number(localStorage.getItem('conans-safe.step')) || 1,
  logFilter: 'all',
  logEnv: '',
  authMode: 'signin',
  bioAvailable: false,
  unsub: null,
  connError: '',
};
const root = document.getElementById('root');

// ---------------------------------------------------------------- boot
async function boot() {
  state.bioAvailable = await biometricsAvailable();
  if (firebaseConfig) {
    const { createFirebaseStore } = await import('./store-firebase.js');
    state.store = createFirebaseStore(firebaseConfig);
    let first = true;
    state.store.onAuth((user) => {
      if (!user) {
        stopData();
        state.phase = 'auth';
      } else if (first) {
        // Already signed in from before: ask for the fingerprint.
        state.phase = 'locked';
      }
      first = false;
      render();
    });
  } else {
    state.store = createLocalStore();
    state.phase = 'locked';
    render();
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function startData() {
  stopData();
  state.loaded = false;
  state.unsub = state.store.subscribe(
    ({ envelopes, log }) => {
      state.envelopes = envelopes;
      state.log = log;
      state.loaded = true;
      if (state.phase === 'app') renderMain();
    },
    (err) => {
      state.connError = err.message;
      if (state.phase === 'app') renderMain();
    }
  );
  checkConnection();
}
async function checkConnection() {
  if (!state.store.check) return;
  try {
    await state.store.check();
    state.connError = '';
  } catch (e) {
    state.connError = e.message;
  }
  if (state.phase === 'app') renderMain();
}
function stopData() {
  state.unsub?.();
  state.unsub = null;
  state.envelopes = [];
  state.log = [];
  state.loaded = false;
}

function enterApp() {
  state.phase = 'app';
  render();
  startData();
  resetIdle();
}

function lock() {
  if (state.phase !== 'app') return;
  closeSheet();
  stopData();
  state.phase = 'locked';
  render();
}

// ---------------------------------------------------------------- auto-lock
let hiddenAt = 0;
let idleTimer = null;
function resetIdle() {
  clearTimeout(idleTimer);
  if (state.phase === 'app') idleTimer = setTimeout(lock, AUTO_LOCK_IDLE_MS);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    document.body.classList.add('privacy');
  } else {
    document.body.classList.remove('privacy');
    if (state.phase === 'app' && Date.now() - hiddenAt > AUTO_LOCK_HIDDEN_MS) lock();
  }
});
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, resetIdle, { passive: true }));

// ---------------------------------------------------------------- top-level render
function render() {
  closeSheet();
  if (state.phase === 'boot') return;
  if (state.phase === 'auth') return renderAuth();
  if (state.phase === 'bio-setup') return renderBioSetup();
  if (state.phase === 'locked') return renderLock();
  renderShell();
  renderMain();
}

const brand = (sub) => `
  <div class="brand">
    <img src="./icons/icon-192.png" alt="" class="brand-icon" />
    <h1>Conan's Safe</h1>
    ${sub ? `<p class="muted">${sub}</p>` : ''}
  </div>`;

function renderAuth() {
  const up = state.authMode === 'signup';
  root.innerHTML = `
  <div class="gate">
    ${brand(up ? 'Create the account that will own your safe.' : 'Sign in to open your safe.')}
    <form class="gate-form" data-form="auth" autocomplete="on">
      <label>Email<input name="email" type="email" required autocomplete="username" inputmode="email" /></label>
      <label>Password<input name="password" type="password" required minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}" /></label>
      <p class="form-error" role="alert"></p>
      <button class="btn gold block" type="submit">${up ? 'Create account' : 'Sign in'}</button>
      <button class="btn ghost block" type="button" data-action="auth-toggle">${up ? 'I already have an account' : 'Create account'}</button>
      ${up ? '' : '<button class="link" type="button" data-action="auth-reset">Forgot password?</button>'}
    </form>
  </div>`;
}

function renderBioSetup() {
  root.innerHTML = `
  <div class="gate">
    ${brand()}
    <div class="gate-card">
      <div class="fp-badge">${ICON.fingerprint}</div>
      <h2>Lock it with your fingerprint</h2>
      <p class="muted">Each time you open Conan's Safe, your phone will ask for your fingerprint (or face / screen lock). It also locks itself after 30 seconds in the background or 5 minutes without a tap.</p>
      ${state.bioAvailable ? '' : '<p class="warn">This browser can\'t reach your phone\'s fingerprint reader. Open the app in Chrome on your phone and make sure a fingerprint or screen lock is set up in Android settings.</p>'}
      <p class="form-error" role="alert"></p>
      <button class="btn gold block" data-action="bio-enroll" ${state.bioAvailable ? '' : 'disabled'}>${ICON.fingerprint}<span>Turn on fingerprint unlock</span></button>
      <button class="btn ghost block" data-action="bio-skip">Not now</button>
    </div>
  </div>`;
}

function renderLock() {
  const enrolled = biometricsEnrolled();
  const cloud = state.store.mode === 'cloud';
  let body;
  if (enrolled) {
    body = `
      <button class="fp-button" data-action="unlock" aria-label="Unlock with fingerprint">${ICON.fingerprint}</button>
      <p class="muted center">Touch to unlock</p>
      <p class="form-error center" role="alert"></p>
      ${cloud ? '<button class="link" data-action="show-pw-unlock">Use my password instead</button>' : ''}
      <form class="gate-form hidden" data-form="pw-unlock"><label>Password<input name="password" type="password" autocomplete="current-password" /></label><button class="btn ghost block" type="submit">Unlock</button></form>`;
  } else if (cloud) {
    body = `
      <form class="gate-form" data-form="pw-unlock">
        <p class="muted">Fingerprint unlock isn't set up on this phone. Enter your password to open the safe.</p>
        <label>Password<input name="password" type="password" autocomplete="current-password" /></label>
        <p class="form-error" role="alert"></p>
        <button class="btn gold block" type="submit">Unlock</button>
      </form>`;
  } else {
    body = `
      <p class="muted center">Demo mode — your counts stay on this phone only.</p>
      <button class="btn gold block" data-action="bio-setup">${ICON.fingerprint}<span>Set up fingerprint unlock</span></button>
      <button class="btn ghost block" data-action="open-unlocked">Open without fingerprint</button>`;
  }
  root.innerHTML = `<div class="gate">${brand()}<div class="gate-card lock-card">${body}</div></div>`;
  if (enrolled && !document.hidden) setTimeout(() => state.phase === 'locked' && doUnlock(true), 350);
}

let unlocking = false;
async function doUnlock(auto = false) {
  if (unlocking) return;
  unlocking = true;
  try {
    await unlockWithBiometrics();
    enterApp();
  } catch (e) {
    if (!auto) {
      const el = $('.form-error');
      if (el) el.textContent = e?.name === 'NotAllowedError' ? 'Not recognised or cancelled — tap to try again.' : e.message;
    }
  } finally {
    unlocking = false;
  }
}

// ---------------------------------------------------------------- app shell
const TABS = [
  ['safe', 'Safe'],
  ['deposit', 'Deposit'],
  ['withdraw', 'Withdraw'],
  ['move', 'Move'],
  ['log', 'Log'],
];
function renderShell() {
  root.innerHTML = `
  <div class="app">
    <header class="topbar">
      <img src="./icons/icon-192.png" alt="" class="top-icon" />
      <div class="top-title"><strong>Conan's Safe</strong>${state.store.mode === 'demo' ? '<span class="pill">Demo</span>' : ''}</div>
      <button class="icon-btn" data-action="lock" aria-label="Lock now">${ICON.lock}</button>
      <button class="icon-btn" data-action="settings" aria-label="Settings">${ICON.more}</button>
    </header>
    <main id="main" class="main"></main>
    <nav class="tabbar">
      ${TABS.map(([k, l]) => `<button class="tab" data-action="tab" data-tab="${k}">${ICON[k]}<span>${l}</span></button>`).join('')}
    </nav>
  </div>`;
}

function renderMain() {
  const main = $('#main');
  if (!main) return;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === state.tab));
  // keep focus / caret if a snapshot arrives while typing
  const a = document.activeElement;
  const keep = a && main.contains(a) && a.dataset.key ? { key: a.dataset.key, s: a.selectionStart, e: a.selectionEnd } : null;
  if (!state.loaded) {
    main.innerHTML = '<div class="loading"><div class="spinner"></div><p class="muted">Opening the safe…</p></div>';
    return;
  }
  const banner = state.connError
    ? `<div class="banner"><strong>Can't save to Firebase</strong><span>${esc(state.connError)}</span><button class="btn small ghost" data-action="retry-conn">Try again</button></div>`
    : '';
  main.innerHTML =
    banner + (state.tab === 'safe' ? viewSafe() : state.tab === 'log' ? viewLog() : viewMove(state.tab));
  if (keep) {
    const el = main.querySelector(`[data-key="${keep.key}"]`);
    if (el) {
      el.focus();
      try { el.setSelectionRange(keep.s, keep.e); } catch {}
    }
  }
  updateMoveTotals(); // does nothing on tabs without a bill form
}

// ---------------------------------------------------------------- Safe tab
function viewSafe() {
  const envs = state.envelopes;
  const all = sumCounts(envs.map((e) => e.counts));
  const total = totalOf(all);
  const bills = billCountOf(all);
  return `
  <section class="hero">
    <div class="hero-label">In the safe</div>
    <div class="hero-total">${money(total)}</div>
    <div class="hero-sub">${plural(bills, 'bill')} · ${plural(envs.length, 'envelope')}</div>
  </section>

  <section class="card">
    <h3 class="card-title">By bill</h3>
    <table class="bill-table">
      <thead><tr><th>Bill</th><th class="num">Count</th><th class="num">Total</th></tr></thead>
      <tbody>
        ${BILLS.map((b) => `<tr><td>${billPic(b)}</td><td class="num">${all[b.key].toLocaleString('en-CA')}</td><td class="num">${money(all[b.key] * b.value)}</td></tr>`).join('')}
      </tbody>
      <tfoot><tr><td>Total</td><td class="num">${bills.toLocaleString('en-CA')}</td><td class="num">${money(total)}</td></tr></tfoot>
    </table>
  </section>

  <div class="section-head">
    <h3>Envelopes &amp; bands</h3>
    <button class="btn small ghost" data-action="new-env">${ICON.plus}<span>New</span></button>
  </div>
  ${envs.length ? `<div class="env-list">${envs.map(envCard).join('')}</div>` : emptyEnvelopes()}
  <p class="credit">Bank note images: <a href="${PHOTO_CREDIT_URL}" target="_blank" rel="noopener">Bank of Canada</a></p>
  `;
}
const chip = (b, extra = '') => `<span class="bill" style="--c:${b.color}">${b.label}${extra}</span>`;
// Real bill photo (Bank of Canada) with the coloured chip as a fallback if the photo can't load.
const billPic = (b, size = '') => `
  <span class="bill-pic ${size}" style="--c:${b.color}">
    <img src="${b.photo}" alt="${b.label} bill" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('noimg')" />
    <span class="bill-pic-label">${b.label}</span>
  </span>`;
const emptyEnvelopes = () => `
  <div class="empty">
    <div class="empty-icon">${ICON.envelope}</div>
    <p>No envelopes or bands yet.</p>
    <p class="muted">Make one for each way you keep cash — e.g. "Rent", "Emergency", or a "$1,000 band".</p>
    <button class="btn gold" data-action="new-env">${ICON.plus}<span>Create your first one</span></button>
  </div>`;

function goalBar(e, big = false) {
  if (!e.goal) return '';
  const t = totalOf(e.counts);
  const pct = Math.min(100, Math.round((t / e.goal) * 100));
  const left = e.goal - t;
  return `<span class="goal ${big ? 'big' : ''} ${pct >= 100 ? 'done' : ''}">
    <span class="goal-bar"><span style="width:${pct}%"></span></span>
    <span class="goal-text">${pct >= 100 ? `Goal reached · ${money(e.goal)}` : `${pct}% of ${money(e.goal)} · ${money(left)} to go`}</span>
  </span>`;
}

function envCard(e) {
  const t = totalOf(e.counts);
  return `
  <button class="env-card" data-action="open-env" data-id="${e.id}">
    <span class="env-icon ${e.kind}">${ICON[e.kind] || ICON.envelope}</span>
    <span class="env-main">
      <span class="env-name">${esc(e.name)}</span>
      <span class="env-bills">${t ? esc(billsSummary(e.counts)) : '<span class="muted">Empty</span>'}</span>
      ${goalBar(e)}
    </span>
    <span class="env-total">${money(t)}</span>
  </button>`;
}

// ---------------------------------------------------------------- Deposit / Withdraw / Move tabs
const MOVE_TEXT = {
  deposit: { title: 'Deposit', sub: 'How many of each bill are going in?', pick: 'Into', doing: 'Depositing', note: 'e.g. Paycheque, garage sale' },
  withdraw: { title: 'Withdraw', sub: 'How many of each bill are coming out?', pick: 'From', doing: 'Withdrawing', note: 'e.g. Rent, groceries' },
  move: { title: 'Move', sub: 'Shift bills from one envelope or band to another. The safe total stays the same.', pick: 'From', doing: 'Moving', note: 'e.g. Banding up twenties' },
};
const limited = (type) => type === 'withdraw' || type === 'move';

function envChips(type, selectedId, { role = 'from', exclude = '', allowEmpty = true } = {}) {
  return state.envelopes
    .filter((e) => e.id !== exclude)
    .map((e) => {
      const t = totalOf(e.counts);
      const disabled = !allowEmpty && t === 0;
      return `<button class="env-chip ${e.id === selectedId ? 'selected' : ''}" data-action="pick-env" data-type="${type}" data-role="${role}" data-id="${e.id}" ${disabled ? 'disabled' : ''}>
        <span class="env-chip-icon">${ICON[e.kind] || ICON.envelope}</span>
        <span><span class="env-chip-name">${esc(e.name)}</span><span class="env-chip-amt">${money(t)}</span></span>
      </button>`;
    })
    .join('');
}

function viewMove(type) {
  const f = state.forms[type];
  const T = MOVE_TEXT[type];
  const envs = state.envelopes;
  if (!envs.length) return `<h2 class="page-title">${T.title}</h2>${emptyEnvelopes()}`;
  if (f.envId && !envs.find((e) => e.id === f.envId)) f.envId = '';
  if (type === 'move' && f.toId && (f.toId === f.envId || !envs.find((e) => e.id === f.toId))) f.toId = '';
  if (!f.envId && envs.length === 1 && type !== 'move') f.envId = envs[0].id;
  const env = envs.find((e) => e.id === f.envId);
  const lim = limited(type);

  const rows = BILLS.map((b) => {
    const have = env?.counts?.[b.key] || 0;
    const v = f.counts[b.key] || '';
    return `
    <div class="bill-row" data-bill="${b.key}">
      <div class="bill-left">${billPic(b, 'big')}${lim && env ? `<span class="have">${have} available</span>` : ''}</div>
      <div class="stepper">
        <button class="step" data-action="step" data-type="${type}" data-bill="${b.key}" data-d="-1" aria-label="One less ${b.label}">${ICON.minus}</button>
        <input class="count" data-key="${type}-${b.key}" data-type="${type}" data-bill="${b.key}" inputmode="numeric" pattern="[0-9]*" placeholder="0" value="${v}" aria-label="Number of ${b.label} bills" />
        <button class="step" data-action="step" data-type="${type}" data-bill="${b.key}" data-d="1" aria-label="One more ${b.label}">${ICON.plus}</button>
      </div>
      <div class="row-sub" data-sub="${b.key}">${money((f.counts[b.key] || 0) * b.value)}</div>
    </div>`;
  }).join('');

  const newChip = (role) =>
    `<button class="env-chip new" data-action="new-env" data-type="${type}" data-role="${role}">${ICON.plus}<span>New envelope / band</span></button>`;

  const toPicker =
    type === 'move'
      ? `<div class="field-label move-to-label">${ICON.down}To</div>
         <div class="env-picker">${envChips(type, f.toId, { role: 'to', exclude: f.envId })}${newChip('to')}</div>`
      : '';

  return `
  <h2 class="page-title">${T.title}</h2>
  <p class="muted page-sub">${T.sub}</p>
  <div class="field-label">${T.pick}</div>
  <div class="env-picker">
    ${envChips(type, f.envId, { allowEmpty: !lim })}
    ${type === 'deposit' ? newChip('from') : ''}
  </div>
  ${toPicker}
  ${stepSizePicker()}
  <div class="bills-card ${env ? '' : 'dim'}">${rows}</div>
  <label class="field-label" for="note-${type}">Note <span class="muted">(optional)</span></label>
  <input id="note-${type}" class="text" data-key="note-${type}" data-note="${type}" maxlength="80" placeholder="${T.note}" value="${esc(f.note)}" />
  <p class="hint" id="mv-hint"></p>
  <div class="move-bar">
    <div class="move-sum">
      <div class="move-label">${T.doing}</div>
      <div class="move-total" id="mv-total">$0</div>
      <div class="move-count" id="mv-count">0 bills</div>
    </div>
    <div class="move-actions">
      <button class="btn ghost small" data-action="clear-form" data-type="${type}">Clear</button>
      <button class="btn gold" id="mv-review" data-action="review" data-type="${type}">Review</button>
    </div>
  </div>`;
}

const STEP_SIZES = [1, 10, 25, 50, 100];
function stepSizePicker() {
  return `<div class="step-size"><span class="muted">Tap +/− by</span>
    <span class="segs">${STEP_SIZES.map((n) => `<button class="seg ${state.stepSize === n ? 'on' : ''}" data-action="step-size" data-n="${n}">${n === 100 ? '100 <small>strap</small>' : n}</button>`).join('')}</span>
  </div>`;
}

function updateMoveTotals() {
  const type = state.tab;
  const f = state.forms[type];
  if (!f) return;
  const t = totalOf(f.counts);
  const n = billCountOf(f.counts);
  const env = state.envelopes.find((e) => e.id === f.envId);
  const totalEl = $('#mv-total');
  if (!totalEl) return;
  totalEl.textContent = money(t);
  $('#mv-count').textContent = plural(n, 'bill');
  BILLS.forEach((b) => {
    const s = document.querySelector(`[data-sub="${b.key}"]`);
    if (s) s.textContent = money((f.counts[b.key] || 0) * b.value);
  });
  let hint = '';
  if (!env) hint = type === 'deposit' ? 'Pick an envelope or band to put the money into.' : 'Pick an envelope or band to take the money from.';
  else if (type === 'move' && !f.toId) hint = 'Pick where the money is going.';
  else if (!t) hint = 'Enter how many of each bill.';
  $('#mv-review').disabled = !!hint;
  $('#mv-hint').textContent = hint;
}

function setCount(type, key, value) {
  const f = state.forms[type];
  let n = Math.max(0, Math.floor(Number(String(value).replace(/\D/g, '')) || 0));
  if (n > 99999) n = 99999;
  if (limited(type)) {
    const env = state.envelopes.find((e) => e.id === f.envId);
    const have = env?.counts?.[key] || 0;
    if (n > have) {
      n = have;
      const b = BILLS.find((x) => x.key === key);
      toast(`Only ${have} × ${b.label} in "${env?.name ?? 'that envelope'}".`, 'warn');
    }
  }
  f.counts[key] = n;
  return n;
}

function openReview(type) {
  const f = state.forms[type];
  const env = state.envelopes.find((e) => e.id === f.envId);
  if (!env) return;
  const to = type === 'move' ? state.envelopes.find((e) => e.id === f.toId) : null;
  if (type === 'move' && !to) return;
  const c = cleanCounts(f.counts);
  const t = totalOf(c);
  if (!t) return;
  const isDep = type === 'deposit';
  const before = totalOf(env.counts);
  const after = before + (isDep ? t : -t);
  const lines = BILLS.filter((b) => c[b.key])
    .map((b) => `<tr><td>${billPic(b)}</td><td class="num">× ${c[b.key]}</td><td class="num">${money(c[b.key] * b.value)}</td></tr>`)
    .join('');
  const title = { deposit: 'Confirm deposit', withdraw: 'Confirm withdrawal', move: 'Confirm move' }[type];
  const where =
    type === 'move'
      ? `<strong>${esc(env.name)}</strong> → <strong>${esc(to.name)}</strong>`
      : `${isDep ? 'Into' : 'From'} <strong>${esc(env.name)}</strong>`;
  const balances =
    `<div class="balance-line"><span>${esc(env.name)}</span><span>${money(before)} → <strong>${money(after)}</strong></span></div>` +
    (to ? `<div class="balance-line"><span>${esc(to.name)}</span><span>${money(totalOf(to.counts))} → <strong>${money(totalOf(to.counts) + t)}</strong></span></div>` : '');
  const btnClass = { deposit: 'gold', withdraw: 'danger', move: 'gold' }[type];
  const verb = { deposit: 'Deposit', withdraw: 'Withdraw', move: 'Move' }[type];
  openSheet(`
    <h2>${title}</h2>
    <p class="muted">${where} · ${esc(fmtFull(Date.now()))}</p>
    <table class="bill-table review"><tbody>${lines}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${plural(billCountOf(c), 'bill')}</td><td class="num">${money(t)}</td></tr></tfoot></table>
    <div class="stack-tight">${balances}</div>
    ${f.note ? `<p class="note-quote">“${esc(f.note)}”</p>` : ''}
    <p class="form-error" role="alert"></p>
    <div class="sheet-actions">
      <button class="btn ghost" data-action="close-sheet">Back</button>
      <button class="btn ${btnClass}" data-action="confirm-move" data-type="${type}">${ICON.check}<span>${verb} ${money(t)}</span></button>
    </div>`);
}

async function confirmMove(type, btn) {
  const f = state.forms[type];
  btn.disabled = true;
  try {
    const entry =
      type === 'move'
        ? await state.store.transfer(f.envId, f.toId, f.counts, f.note.trim())
        : await state.store.move(type, f.envId, f.counts, f.note.trim());
    closeSheet();
    const keep = { envId: f.envId, toId: f.toId };
    state.forms[type] = { ...blankForm(), ...keep };
    renderMain();
    const msg =
      type === 'move'
        ? `Moved ${money(entry.amount)} from "${entry.envelopeName}" to "${entry.toEnvelopeName}".`
        : `${type === 'deposit' ? 'Deposited' : 'Withdrew'} ${money(entry.amount)} ${type === 'deposit' ? 'into' : 'from'} "${entry.envelopeName}".`;
    toast(msg, 'ok');
  } catch (e) {
    btn.disabled = false;
    const el = $('.sheet .form-error');
    if (el) el.textContent = e.message;
  }
}

// ---------------------------------------------------------------- Log tab
function viewLog() {
  const f = state.logFilter;
  let items = state.log;
  if (f === 'in') items = items.filter((l) => l.direction === 'in');
  if (f === 'out') items = items.filter((l) => l.direction === 'out');
  if (f === 'move') items = items.filter((l) => l.direction === 'move');
  if (f === 'fix') items = items.filter((l) => l.type === 'reversal' || l.reversedBy || l.type === 'count_check');
  if (state.logEnv) items = items.filter((l) => l.envelopeId === state.logEnv || l.toEnvelopeId === state.logEnv);

  const envOptions = [...new Map(state.log.map((l) => [l.envelopeId, l.envelopeName])).entries()]
    .map(([id, name]) => {
      const live = state.envelopes.find((e) => e.id === id);
      return `<option value="${esc(id)}" ${state.logEnv === id ? 'selected' : ''}>${esc(live?.name || name)}</option>`;
    })
    .join('');

  let html = '';
  let lastDay = '';
  for (const l of items) {
    const t = tsOf(l);
    if (dayKey(t) !== lastDay) {
      lastDay = dayKey(t);
      html += `<div class="day-head">${esc(dayLabel(t))}</div>`;
    }
    html += logItem(l);
  }

  const inSum = items.filter((l) => l.direction === 'in').reduce((s, l) => s + l.amount, 0);
  const outSum = items.filter((l) => l.direction === 'out').reduce((s, l) => s + l.amount, 0);

  return `
  <h2 class="page-title">History</h2>
  <div class="filters">
    ${[['all', 'All'], ['in', 'In'], ['out', 'Out'], ['move', 'Moves'], ['fix', 'Checks & fixes']]
      .map(([k, l]) => `<button class="filter ${f === k ? 'on' : ''}" data-action="log-filter" data-f="${k}">${l}</button>`)
      .join('')}
  </div>
  ${envOptions ? `<select class="text select" data-log-env><option value="">All envelopes &amp; bands</option>${envOptions}</select>` : ''}
  ${items.length ? `<div class="log-sums"><span class="in">In ${money(inSum)}</span><span class="out">Out ${money(outSum)}</span></div>` : ''}
  <div class="log-list">${html || '<div class="empty"><p class="muted">Nothing here yet. Every deposit, withdrawal and change will be listed here with its date and time.</p></div>'}</div>`;
}

function logTitle(l) {
  if (l.type === 'reversal') return `Correction — undid ${{ deposit: 'a deposit', withdraw: 'a withdrawal', transfer: 'a move' }[l.originalType] || 'an entry'}`;
  if (l.type === 'transfer') return 'Moved';
  if (l.type === 'count_check') return l.matched ? 'Count check — matched' : 'Count check — adjusted';
  if (l.type === 'goal_set') return l.goal ? `Goal set to ${money(l.goal)}` : 'Goal removed';
  if (l.type === 'envelope_created') return `New ${(KIND_LABEL[l.kind] || 'envelope').toLowerCase()} created`;
  if (l.type === 'envelope_renamed') return `Renamed from "${l.from}"`;
  if (l.type === 'envelope_removed') return 'Removed';
  return LOG_LABELS[l.type] || l.type;
}

function logItem(l) {
  const dir = l.direction || 'none';
  const sign = dir === 'in' ? '+' : dir === 'out' ? '−' : '';
  const icon = dir === 'in' ? ICON.deposit : dir === 'out' ? ICON.withdraw : dir === 'move' ? ICON.move : ICON[l.kind] || ICON.envelope;
  const where = l.toEnvelopeId ? `${l.envelopeName} → ${l.toEnvelopeName}` : l.envelopeName;
  const isCount = l.type === 'count_check';
  const countBills = isCount && !l.matched
    ? BILLS.filter((b) => l.plus?.[b.key] || l.minus?.[b.key])
        .map((b) => (l.plus?.[b.key] ? `+${l.plus[b.key]}×${b.label}` : `−${l.minus[b.key]}×${b.label}`))
        .join('  ')
    : '';
  return `
  <button class="log-item ${l.reversedBy ? 'reversed' : ''}" data-action="open-log" data-id="${l.id}">
    <span class="log-icon ${dir} ${isCount ? 'count' : ''}">${l.type === 'reversal' ? ICON.undo : isCount ? ICON.count : l.type === 'goal_set' ? ICON.target : icon}</span>
    <span class="log-main">
      <span class="log-title">${esc(logTitle(l))}</span>
      <span class="log-meta">${esc(fmtTime(tsOf(l)))} · ${esc(where)}${l.reversedBy ? ' · <span class="badge">Corrected</span>' : ''}</span>
      ${countBills ? `<span class="log-bills">${esc(countBills)}</span>` : l.amount && !isCount ? `<span class="log-bills">${esc(billsSummary(l.counts))}</span>` : ''}
      ${l.note ? `<span class="log-note">“${esc(l.note)}”</span>` : ''}
    </span>
    ${l.amount ? `<span class="log-amt ${dir}">${sign}${money(l.amount)}</span>` : ''}
  </button>`;
}

function openLogEntry(id) {
  const l = state.log.find((x) => x.id === id);
  if (!l) return;
  const canFix = ['deposit', 'withdraw', 'transfer'].includes(l.type) && !l.reversedBy;
  const isMove = l.direction === 'move';
  const isCount = l.type === 'count_check';
  const lines = BILLS.filter((b) => l.counts?.[b.key])
    .map((b) => `<tr><td>${billPic(b)}</td><td class="num">× ${l.counts[b.key]}</td><td class="num">${money(l.counts[b.key] * b.value)}</td></tr>`)
    .join('');
  const fixedBy = l.reversedBy && state.log.find((x) => x.id === l.reversedBy);
  const orig = l.reverses && state.log.find((x) => x.id === l.reverses);
  openSheet(`
    <h2>${esc(logTitle(l))}</h2>
    <p class="muted">${esc(fmtFull(tsOf(l)))}</p>
    <dl class="details">
      ${
        isMove
          ? `<dt>From</dt><dd>${esc(l.envelopeName)}</dd><dt>To</dt><dd>${esc(l.toEnvelopeName)}</dd>
             ${l.amount ? `<dt>Amount moved</dt><dd class="move">${money(l.amount)}</dd>` : ''}
             ${l.envelopeBalanceAfter != null ? `<dt>${esc(l.envelopeName)} after</dt><dd>${money(l.envelopeBalanceAfter)}</dd>` : ''}
             ${l.toBalanceAfter != null ? `<dt>${esc(l.toEnvelopeName)} after</dt><dd>${money(l.toBalanceAfter)}</dd>` : ''}`
          : `<dt>Envelope / band</dt><dd>${esc(l.envelopeName)}</dd>
             ${isCount ? `<dt>Result</dt><dd>${l.matched ? 'Matched' : 'Adjusted to the real count'}</dd>` : ''}
             ${l.amount ? `<dt>${isCount ? 'Difference' : 'Amount'}</dt><dd class="${l.direction}">${l.direction === 'in' ? '+' : '−'}${money(l.amount)}</dd>` : ''}
             ${l.envelopeBalanceAfter != null ? `<dt>Envelope after</dt><dd>${money(l.envelopeBalanceAfter)}</dd>` : ''}`
      }
      ${l.safeBalanceAfter != null ? `<dt>Safe after</dt><dd>${money(l.safeBalanceAfter)}</dd>` : ''}
      ${l.note ? `<dt>Note</dt><dd>${esc(l.note)}</dd>` : ''}
      ${fixedBy ? `<dt>Corrected</dt><dd>${esc(fmtFull(tsOf(fixedBy)))}</dd>` : ''}
      ${orig ? `<dt>Undid</dt><dd>${esc(LOG_LABELS[orig.type])} of ${money(orig.amount)} on ${esc(fmtFull(tsOf(orig)))}</dd>` : ''}
    </dl>
    ${lines ? `<table class="bill-table review"><tbody>${lines}</tbody></table>` : ''}
    ${
      isCount
        ? `<table class="bill-table review"><thead><tr><th>Bill</th><th class="num">App</th><th class="num">Counted</th><th class="num">Diff</th></tr></thead><tbody>
            ${BILLS.map((b) => {
              const ex = l.expected?.[b.key] || 0;
              const ac = l.actual?.[b.key] || 0;
              const d = ac - ex;
              return `<tr><td>${billPic(b)}</td><td class="num">${ex}</td><td class="num">${ac}</td><td class="num ${d > 0 ? 'in' : d < 0 ? 'out' : ''}">${d ? (d > 0 ? '+' : '−') + Math.abs(d) : '—'}</td></tr>`;
            }).join('')}
          </tbody></table>`
        : ''
    }
    ${
      canFix
        ? `<div class="fix-box">
            <p class="muted">Made a mistake? A correction puts the bills back the way they were and adds a new log line — the original stays in the history, marked "Corrected".</p>
            <input class="text" data-fix-note maxlength="80" placeholder="Reason (optional), e.g. counted wrong" />
            <p class="form-error" role="alert"></p>
            <button class="btn danger block" data-action="reverse" data-id="${l.id}">${ICON.undo}<span>Correct this entry</span></button>
          </div>`
        : ''
    }
    <div class="sheet-actions"><button class="btn ghost block" data-action="close-sheet">Close</button></div>`);
}

async function reverseEntry(id, btn) {
  btn.disabled = true;
  const note = ($('[data-fix-note]')?.value || '').trim();
  try {
    await state.store.reverse(id, note);
    closeSheet();
    toast('Entry corrected — the bills are back where they were.', 'ok');
  } catch (e) {
    btn.disabled = false;
    const el = $('.sheet .form-error');
    if (el) el.textContent = e.message;
  }
}

// ---------------------------------------------------------------- envelopes
function openNewEnvelope(fromType, role) {
  openSheet(`
    <h2>New envelope or band</h2>
    <form data-form="new-env" data-from="${fromType || ''}" data-role="${role || ''}">
      <div class="kind-toggle">
        <label><input type="radio" name="kind" value="envelope" checked /><span>${ICON.envelope}Envelope</span></label>
        <label><input type="radio" name="kind" value="band" /><span>${ICON.band}Band</span></label>
      </div>
      <label class="field-label">Name<input class="text" name="name" maxlength="40" required placeholder="e.g. Rent, Emergency, $1,000 band" autocomplete="off" /></label>
      <p class="form-error" role="alert"></p>
      <div class="sheet-actions">
        <button class="btn ghost" type="button" data-action="close-sheet">Cancel</button>
        <button class="btn gold" type="submit">Create</button>
      </div>
    </form>`);
  setTimeout(() => $('.sheet input[name=name]')?.focus(), 250);
}

function openEnvelope(id) {
  const e = state.envelopes.find((x) => x.id === id);
  if (!e) return;
  const t = totalOf(e.counts);
  const recent = state.log.filter((l) => l.envelopeId === id || l.toEnvelopeId === id).slice(0, 5);
  openSheet(`
    <div class="sheet-env-head">
      <span class="env-icon ${e.kind}">${ICON[e.kind] || ICON.envelope}</span>
      <div><h2>${esc(e.name)}</h2><div class="env-total big">${money(t)}</div><p class="muted">${KIND_LABEL[e.kind] || 'Envelope'} · ${plural(billCountOf(e.counts), 'bill')}</p></div>
    </div>
    ${goalBar(e, true)}
    <table class="bill-table"><tbody>
      ${BILLS.map((b) => `<tr><td>${billPic(b)}</td><td class="num">${e.counts[b.key]}</td><td class="num">${money(e.counts[b.key] * b.value)}</td></tr>`).join('')}
    </tbody></table>
    <div class="sheet-actions two three">
      <button class="btn gold" data-action="goto-move" data-type="deposit" data-id="${e.id}">${ICON.deposit}<span>Deposit</span></button>
      <button class="btn ghost" data-action="goto-move" data-type="withdraw" data-id="${e.id}" ${t ? '' : 'disabled'}>${ICON.withdraw}<span>Withdraw</span></button>
      <button class="btn ghost" data-action="goto-move" data-type="move" data-id="${e.id}" ${t && state.envelopes.length > 1 ? '' : 'disabled'}>${ICON.move}<span>Move</span></button>
    </div>
    <button class="btn ghost block count-btn" data-action="count-check" data-id="${e.id}">${ICON.count}<span>Count check</span></button>
    ${recent.length ? `<h3 class="card-title">Recent</h3><div class="log-list compact">${recent.map(logItem).join('')}</div>` : ''}
    <form class="rename" data-form="set-goal" data-id="${e.id}">
      <span class="goal-label">${ICON.target}Goal</span>
      <input class="text" name="goal" inputmode="numeric" pattern="[0-9]*" placeholder="e.g. 1500" value="${e.goal || ''}" aria-label="Goal in dollars" />
      <button class="btn ghost small" type="submit">${e.goal ? 'Update' : 'Set'}</button>
    </form>
    <form class="rename" data-form="rename-env" data-id="${e.id}">
      <input class="text" name="name" maxlength="40" value="${esc(e.name)}" aria-label="Name" />
      <button class="btn ghost small" type="submit">Rename</button>
    </form>
    <p class="form-error" role="alert"></p>
    <button class="link danger-text" data-action="remove-env" data-id="${e.id}" ${t ? 'disabled' : ''}>${t ? 'Empty it to remove it' : `Remove this ${(KIND_LABEL[e.kind] || 'envelope').toLowerCase()}`}</button>`);
}

// ---------------------------------------------------------------- count check
function openCountCheck(id) {
  const e = state.envelopes.find((x) => x.id === id);
  if (!e) return;
  state.forms.check = { ...blankForm(), envId: id, counts: cleanCounts(e.counts) };
  const rows = BILLS.map(
    (b) => `
    <div class="bill-row check-row">
      <div class="bill-left">${billPic(b)}<span class="have">App: ${e.counts[b.key]}</span></div>
      <div class="stepper">
        <button class="step" data-action="step" data-type="check" data-bill="${b.key}" data-d="-1" aria-label="One less ${b.label}">${ICON.minus}</button>
        <input class="count" data-key="check-${b.key}" data-type="check" data-bill="${b.key}" inputmode="numeric" pattern="[0-9]*" value="${e.counts[b.key]}" aria-label="Counted ${b.label} bills" />
        <button class="step" data-action="step" data-type="check" data-bill="${b.key}" data-d="1" aria-label="One more ${b.label}">${ICON.plus}</button>
      </div>
      <div class="row-sub diff" data-diff="${b.key}"></div>
    </div>`
  ).join('');
  openSheet(`
    <h2>Count check</h2>
    <p class="muted">Count the bills in <strong>${esc(e.name)}</strong> and fix any number that doesn't match. The app's counts are filled in to start.</p>
    <div class="bills-card">${rows}</div>
    <div class="check-sum" id="check-sum"></div>
    <input class="text" data-check-note maxlength="80" placeholder="Note (optional), e.g. Monthly count" />
    <p class="form-error" role="alert"></p>
    <div class="sheet-actions">
      <button class="btn ghost" data-action="close-sheet">Cancel</button>
      <button class="btn gold" id="check-save" data-action="save-count">Save count</button>
    </div>`);
  updateCheck();
}

function updateCheck() {
  const f = state.forms.check;
  const e = state.envelopes.find((x) => x.id === f.envId);
  if (!e) return;
  const d = diffCounts(e.counts, f.counts);
  BILLS.forEach((b) => {
    const el = document.querySelector(`[data-diff="${b.key}"]`);
    if (!el) return;
    const v = (d.plus[b.key] || 0) - (d.minus[b.key] || 0);
    el.innerHTML = v ? `<span class="${v > 0 ? 'in' : 'out'}">${v > 0 ? '+' : '−'}${Math.abs(v)}</span>` : `<span class="ok">${ICON.check}</span>`;
  });
  const sum = $('#check-sum');
  const btn = $('#check-save');
  if (!sum || !btn) return;
  if (!d.changed) {
    sum.innerHTML = `<span class="ok">${ICON.check}</span><span>Everything matches: <strong>${money(totalOf(e.counts))}</strong></span>`;
    btn.innerHTML = `${ICON.check}<span>Save — it matches</span>`;
  } else {
    sum.innerHTML = `<span>App ${money(totalOf(e.counts))} → counted <strong>${money(totalOf(f.counts))}</strong></span>
      <span class="${d.net > 0 ? 'in' : d.net < 0 ? 'out' : ''}">${d.net === 0 ? 'Same total, different bills' : `${d.net > 0 ? '+' : '−'}${money(Math.abs(d.net))}`}</span>`;
    btn.innerHTML = `${ICON.check}<span>Update to ${money(totalOf(f.counts))}</span>`;
  }
}

async function saveCount(btn) {
  const f = state.forms.check;
  btn.disabled = true;
  try {
    const entry = await state.store.countCheck(f.envId, f.counts, ($('[data-check-note]')?.value || '').trim());
    closeSheet();
    toast(entry.matched ? `"${entry.envelopeName}" matches — count saved.` : `"${entry.envelopeName}" updated to ${money(entry.envelopeBalanceAfter)}.`, 'ok');
  } catch (e) {
    btn.disabled = false;
    const el = $('.sheet .form-error');
    if (el) el.textContent = e.message;
  }
}

async function doExport(btn) {
  btn.disabled = true;
  const label = btn.innerHTML;
  btn.innerHTML = '<span>Preparing backup…</span>';
  try {
    const [{ exportBackup }, log] = await Promise.all([import('./export.js'), state.store.fetchAllLog()]);
    const name = await exportBackup({ envelopes: state.envelopes, log, account: state.store.user?.()?.email, mode: state.store.mode });
    toast(`Saved ${name} to your Downloads.`, 'ok');
  } catch (e) {
    toast(`Backup failed: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

// ---------------------------------------------------------------- settings
function openSettings() {
  const cloud = state.store.mode === 'cloud';
  const enrolled = biometricsEnrolled();
  openSheet(`
    <h2>Settings</h2>
    <dl class="details">
      <dt>Storage</dt><dd>${cloud ? 'Firebase cloud — backed up and synced' : 'Demo — saved on this phone only'}</dd>
      ${cloud ? `<dt>Account</dt><dd>${esc(state.store.user()?.email)}</dd>` : ''}
      <dt>Fingerprint unlock</dt><dd>${enrolled ? 'On for this phone' : 'Off'}</dd>
      <dt>Auto-lock</dt><dd>30 s in background · 5 min idle</dd>
      <dt>Bill photos</dt><dd><a href="${PHOTO_CREDIT_URL}" target="_blank" rel="noopener">Bank of Canada</a></dd>
      <dt>Version</dt><dd>${VERSION}</dd>
    </dl>
    <div class="stack">
      <button class="btn gold block" data-action="export">${ICON.download}<span>Download backup (Excel)</span></button>
      <button class="btn ghost block" data-action="lock">${ICON.lock}<span>Lock now</span></button>
      ${
        enrolled
          ? '<button class="btn ghost block" data-action="bio-off">Turn off fingerprint unlock</button>'
          : `<button class="btn gold block" data-action="bio-enroll-settings" ${state.bioAvailable ? '' : 'disabled'}>${ICON.fingerprint}<span>Turn on fingerprint unlock</span></button>`
      }
      ${cloud ? '<button class="btn ghost block" data-action="sign-out">Sign out</button>' : '<button class="btn ghost block danger-text" data-action="reset-demo">Erase demo data</button>'}
    </div>
    <p class="form-error" role="alert"></p>`);
}

// ---------------------------------------------------------------- sheet + toast
function openSheet(html) {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop" data-action="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div><button class="icon-btn sheet-x" data-action="close-sheet" aria-label="Close">${ICON.x}</button>${html}</div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
}
function closeSheet() {
  document.querySelectorAll('.sheet-wrap').forEach((w) => w.remove());
}
let toastTimer;
function toast(msg, kind = '') {
  let t = $('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------------------------------------------------------------- events
document.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const a = btn.dataset.action;
  const type = btn.dataset.type;
  const id = btn.dataset.id;
  const err = (m) => {
    const el = btn.closest('.sheet, .gate-card, .gate-form, .gate')?.querySelector('.form-error');
    if (el) el.textContent = m;
    else toast(m, 'error');
  };

  switch (a) {
    case 'tab':
      state.tab = btn.dataset.tab;
      renderMain();
      $('#main')?.scrollTo(0, 0);
      break;
    case 'close-sheet':
      closeSheet();
      break;
    case 'retry-conn':
      btn.disabled = true;
      await checkConnection();
      if (!state.connError) toast('Connected to Firebase.', 'ok');
      break;
    case 'lock':
      lock();
      break;
    case 'settings':
      openSettings();
      break;
    case 'unlock':
      doUnlock(false);
      break;
    case 'show-pw-unlock':
      $('[data-form=pw-unlock]')?.classList.remove('hidden');
      btn.remove();
      $('[data-form=pw-unlock] input')?.focus();
      break;
    case 'open-unlocked':
      enterApp();
      break;
    case 'bio-setup':
      state.phase = 'bio-setup';
      render();
      break;
    case 'bio-enroll':
    case 'bio-enroll-settings':
      try {
        btn.disabled = true;
        await enrollBiometrics(state.store.user?.()?.email || 'Conan');
        if (a === 'bio-enroll') enterApp();
        else {
          openSettings();
          toast('Fingerprint unlock is on.', 'ok');
        }
      } catch (e) {
        btn.disabled = false;
        err(e?.name === 'NotAllowedError' ? 'Setup was cancelled. Tap to try again.' : e.message);
      }
      break;
    case 'bio-skip':
      enterApp();
      break;
    case 'bio-off':
      forgetBiometrics();
      openSettings();
      toast('Fingerprint unlock turned off for this phone.');
      break;
    case 'sign-out':
      closeSheet();
      stopData();
      await state.store.signOut();
      break;
    case 'reset-demo':
      if (confirm('Erase all demo envelopes and history on this phone?')) {
        await state.store.resetDemo();
        closeSheet();
        toast('Demo data erased.');
      }
      break;
    case 'auth-toggle':
      state.authMode = state.authMode === 'signin' ? 'signup' : 'signin';
      renderAuth();
      break;
    case 'auth-reset': {
      const email = $('[name=email]')?.value.trim();
      if (!email) return err('Type your email above first.');
      try {
        await state.store.resetPassword(email);
        err('Password reset email sent — check your inbox.');
      } catch (e) {
        err(e.message);
      }
      break;
    }
    case 'new-env':
      openNewEnvelope(type, btn.dataset.role);
      break;
    case 'open-env':
      openEnvelope(id);
      break;
    case 'goto-move':
      closeSheet();
      state.forms[type].envId = id;
      if (state.forms[type].toId === id) state.forms[type].toId = '';
      state.tab = type;
      renderMain();
      break;
    case 'remove-env':
      try {
        await state.store.removeEnvelope(id);
        closeSheet();
        toast('Removed.');
      } catch (e) {
        err(e.message);
      }
      break;
    case 'pick-env': {
      const f = state.forms[type];
      if (btn.dataset.role === 'to') f.toId = id;
      else {
        f.envId = id;
        if (f.toId === id) f.toId = '';
        if (limited(type)) {
          // trim anything above what the newly picked envelope holds
          const env = state.envelopes.find((e) => e.id === id);
          BILLS.forEach((b) => (f.counts[b.key] = Math.min(f.counts[b.key], env?.counts?.[b.key] || 0)));
        }
      }
      renderMain();
      break;
    }
    case 'step': {
      const f = state.forms[type];
      const key = btn.dataset.bill;
      const n = setCount(type, key, (f.counts[key] || 0) + Number(btn.dataset.d) * (type === 'check' ? 1 : state.stepSize));
      const input = document.querySelector(`input[data-key="${type}-${key}"]`);
      if (input) input.value = type === 'check' ? String(n) : n || '';
      if (type === 'check') updateCheck();
      else updateMoveTotals();
      break;
    }
    case 'step-size':
      state.stepSize = Number(btn.dataset.n);
      localStorage.setItem('conans-safe.step', String(state.stepSize));
      document.querySelectorAll('.step-size .seg').forEach((x) => x.classList.toggle('on', x === btn));
      break;
    case 'count-check':
      closeSheet();
      openCountCheck(id);
      break;
    case 'save-count':
      saveCount(btn);
      break;
    case 'export':
      doExport(btn);
      break;
    case 'clear-form': {
      const envId = state.forms[type].envId;
      state.forms[type] = blankForm();
      state.forms[type].envId = envId;
      renderMain();
      break;
    }
    case 'review':
      openReview(type);
      break;
    case 'confirm-move':
      confirmMove(type, btn);
      break;
    case 'log-filter':
      state.logFilter = btn.dataset.f;
      renderMain();
      break;
    case 'open-log':
      openLogEntry(id);
      break;
    case 'reverse':
      reverseEntry(id, btn);
      break;
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.matches('input.count')) {
    const isCheck = el.dataset.type === 'check';
    const n = setCount(el.dataset.type, el.dataset.bill, el.value);
    const shown = isCheck ? (el.value === '' ? '' : String(n)) : n ? String(n) : '';
    if (el.value !== shown && !(el.value === '0' && !n)) el.value = shown;
    if (isCheck) updateCheck();
    else updateMoveTotals();
  } else if (el.dataset.note) {
    state.forms[el.dataset.note].note = el.value;
  }
});
document.addEventListener('focusin', (ev) => {
  if (ev.target.matches('input.count')) setTimeout(() => ev.target.select(), 0);
});
document.addEventListener('change', (ev) => {
  if (ev.target.matches('[data-log-env]')) {
    state.logEnv = ev.target.value;
    renderMain();
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  ev.preventDefault();
  const errEl = form.querySelector('.form-error') || form.closest('.sheet')?.querySelector('.form-error');
  const setErr = (m) => errEl && (errEl.textContent = m);
  const submit = form.querySelector('[type=submit]');
  const fd = new FormData(form);
  if (submit) submit.disabled = true;
  try {
    switch (form.dataset.form) {
      case 'auth': {
        const email = String(fd.get('email')).trim();
        const pw = String(fd.get('password'));
        if (state.authMode === 'signup') await state.store.signUp(email, pw);
        else await state.store.signIn(email, pw);
        // just typed the password, so go straight in (offer fingerprint first if not set up)
        if (biometricsEnrolled()) enterApp();
        else {
          state.phase = 'bio-setup';
          render();
        }
        break;
      }
      case 'pw-unlock':
        await state.store.verifyPassword(String(fd.get('password')));
        enterApp();
        break;
      case 'new-env': {
        const name = String(fd.get('name')).trim();
        if (!name) throw new Error('Give it a name.');
        if (state.envelopes.some((e) => e.name.toLowerCase() === name.toLowerCase())) throw new Error('You already have one with that name.');
        const newId = await state.store.createEnvelope(name, String(fd.get('kind')));
        closeSheet();
        const from = form.dataset.from;
        if (from && form.dataset.role === 'to') state.forms[from].toId = newId;
        else if (from) state.forms[from].envId = newId;
        else state.forms.deposit.envId = newId;
        toast(`"${name}" created.`, 'ok');
        renderMain();
        break;
      }
      case 'set-goal': {
        const raw = String(fd.get('goal')).replace(/[^\d]/g, '');
        const goal = raw ? Math.min(Number(raw), 100000000) : 0;
        await state.store.setGoal(form.dataset.id, goal);
        closeSheet();
        toast(goal ? `Goal set to ${money(goal)}.` : 'Goal removed.', 'ok');
        break;
      }
      case 'rename-env': {
        const name = String(fd.get('name')).trim();
        const id = form.dataset.id;
        if (!name) throw new Error('Give it a name.');
        if (state.envelopes.some((e) => e.id !== id && e.name.toLowerCase() === name.toLowerCase())) throw new Error('You already have one with that name.');
        await state.store.renameEnvelope(id, name);
        closeSheet();
        toast('Renamed.', 'ok');
        break;
      }
    }
  } catch (e) {
    setErr(e.message);
  } finally {
    if (submit && document.body.contains(submit)) submit.disabled = false;
  }
});

boot().catch((e) => {
  root.innerHTML = `<div class="gate">${brand()}<p class="form-error center">Couldn't start: ${esc(e.message)}</p></div>`;
});
