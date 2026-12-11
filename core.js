// =====================================================================
//  Core: state, helpers, router, layout
// =====================================================================
const CFG = window.APP_CONFIG;
const S = {          // app state / cache
  me: null,
  profiles: [], areas: [], products: [], competitors: [], competitor_products: [], clients: [],
};
const Pages = {};    // route name -> async render function

// ---------- small helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = (arr, id) => arr.find((x) => x.id === id);
const nameOf = (arr, id, field = 'name') => (byId(arr, id) || {})[field] || '';
const repName = (id) => nameOf(S.profiles, id, 'full_name') || '—';
const clientName = (id) => nameOf(S.clients, id) || '(client not visible)';
const areaName = (id) => nameOf(S.areas, id);
const productName = (id) => nameOf(S.products, id);
const cprodLabel = (id) => {
  const cp = byId(S.competitor_products, id);
  if (!cp) return '';
  const co = cp.company || nameOf(S.competitors, cp.competitor_id);
  return co ? `${co} — ${cp.name}` : cp.name;
};
const isManager = () => S.me && (S.me.role === 'manager' || S.me.role === 'admin');
const isSuper = () => S.me && S.me.is_super === true;
const isAdmin = () => S.me && S.me.role === 'admin';

// ---------- dates ----------
const fmtISO = (d) => d.toLocaleDateString('en-CA');            // YYYY-MM-DD local
const today = () => fmtISO(new Date());
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return fmtISO(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const weekStart = (iso = today()) => {
  const d = new Date(iso + 'T12:00:00');
  const diff = (d.getDay() - CFG.WEEK_START + 7) % 7;
  return addDays(iso, -diff);
};
const monthStart = (iso = today()) => iso.slice(0, 8) + '01';
const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso.slice(0, 10) + 'T12:00:00');
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
const relDay = (iso) => {
  const n = daysBetween(today(), iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
};

// ---------- UI feedback ----------
function toast(msg, kind = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}
function errMsg(e) { return (e && (e.message || e.error_description)) || String(e); }

// Bottom-sheet modal. Returns the sheet element. onSubmit(formData, sheet) may return false to keep open.
function sheet(title, bodyHtml, { submitLabel = 'Save', onSubmit, danger = false } = {}) {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <form class="sheet-body">${bodyHtml}
        ${onSubmit ? `<div class="sheet-actions"><button type="button" class="btn ghost" data-close>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${esc(submitLabel)}</button></div>` : ''}
      </form>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(); });
  const form = $('form', wrap);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return;
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    try {
      const keep = await onSubmit(new FormData(form), wrap);
      if (keep !== false) closeSheet();
    } catch (err) { toast(errMsg(err), 'err'); }
    btn.disabled = false;
  });
  setTimeout(() => wrap.classList.add('open'), 10);
  return wrap;
}
function closeSheet() { $$('.sheet-wrap').forEach((w) => w.remove()); }

// ---------- form helpers ----------
const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
const options = (arr, selected, { value = 'id', label = 'name', blank } = {}) =>
  (blank != null ? opt('', blank, !selected) : '') + arr.map((x) => opt(x[value], x[label], x[value] === selected)).join('');
const field = (label, inner, hint = '') => `<label class="field"><span>${esc(label)}</span>${inner}${hint ? `<small>${hint}</small>` : ''}</label>`;
const val = (fd, k) => { const v = fd.get(k); return v == null || v === '' ? null : String(v).trim(); };

// ---------- lookups ----------
async function loadLookups() {
  const [profiles, areas, products, competitors, competitor_products, clients] = await Promise.all([
    Data.list('profiles', { order: 'full_name' }),
    Data.list('areas', { order: 'name' }),
    Data.list('products', { order: 'name' }),
    Data.list('competitors', { order: 'name' }),
    Data.list('competitor_products', { order: 'name' }),
    Data.list('clients', { order: 'name' }),
  ]);
  Object.assign(S, { profiles, areas, products, competitors, competitor_products, clients });
}

// ---------- product classification (our products + competitor products) ----------
// 8 fields: category > family > sub-family > active ingredient > product name > company > dose > price
const PRODUCT_CATEGORIES = ['Vaccine', 'Therapeutic', 'Feed additive'];
const cleanTxt = (s) => String(s || '').trim().replace(/\s+/g, ' ');
const normKey = (s) => cleanTxt(s).toLowerCase();
const sameKey = (a, b) => normKey(a) === normKey(b);
// unique values (case-insensitive) of a column of S[table], optionally limited by a filter
function pfValues(table, col, filter = () => true) {
  const seen = new Map();
  S[table].filter(filter).forEach((p) => { const v = cleanTxt(p[col]); if (v && !seen.has(normKey(v))) seen.set(normKey(v), v); });
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
const pfCategories = (table) => [...PRODUCT_CATEGORIES,
  ...pfValues(table, 'category').filter((c) => !PRODUCT_CATEGORIES.some((b) => sameKey(b, c)))];
const pfPath = (p) => [p.family, p.sub_family, p.active_ingredient].filter(Boolean).join(' › ');
const pfDetail = (p) => [p.category, pfPath(p), p.company, p.dose ? 'Dose: ' + p.dose : '',
  p.price != null && p.price !== '' ? 'Price: ' + Number(p.price).toLocaleString() : ''].filter(Boolean).join(' · ');
function pfGroup(list, table) {
  const g = pfCategories(table).map((c) => [c, list.filter((p) => sameKey(p.category, c))]);
  const none = list.filter((p) => !cleanTxt(p.category));
  if (none.length) g.push(['Other', none]);
  return g.filter(([, rs]) => rs.length);
}

// The 8 fields, in order. Family / sub-family / ingredient / company are suggested from what already exists
// under the chosen category, or typed fresh. Field names start with pf_ so they never clash with another form.
// No "required" attributes on purpose (it can sit in a hidden block) — pfRead() validates.
function pfFields(table, p = {}, defaultCompany = '') {
  return `
    ${field('Category *', `<select name="pf_category">${opt('', '— Select —', !p.category)}${pfCategories(table).map((c) => opt(c, c, sameKey(c, p.category))).join('')}${isManager() ? opt('__new', '＋ New category…', false) : ''}</select>`)}
    <div data-newcat hidden>${field('New category', '<input name="pf_new_category" autocomplete="off">')}</div>
    ${field('Family', `<input name="pf_family" list="dlFamily" value="${esc(p.family || '')}" placeholder="e.g. Antibiotic, Enzymes, Live" autocomplete="off">`)}
    ${field('Sub-family', `<input name="pf_sub_family" list="dlSub" value="${esc(p.sub_family || '')}" placeholder="e.g. Macrolides, NSP, Phytase" autocomplete="off">`)}
    ${field('Active ingredient', `<input name="pf_active_ingredient" list="dlIng" value="${esc(p.active_ingredient || '')}" autocomplete="off">`)}
    ${field('Product name *', `<input name="pf_pname" value="${esc(p.name || '')}" placeholder="e.g. Axtra XP" autocomplete="off">`)}
    ${field('Company', `<input name="pf_company" list="dlCompany" value="${esc(p.company != null ? p.company : defaultCompany)}" autocomplete="off">`)}
    ${field('Dose', `<input name="pf_dose" value="${esc(p.dose || '')}" placeholder="e.g. 500 g/ton feed" autocomplete="off">`)}
    ${field('Price', `<input name="pf_price" type="number" step="any" min="0" inputmode="decimal" value="${p.price == null ? '' : esc(p.price)}" placeholder="optional">`)}
    <datalist id="dlFamily"></datalist><datalist id="dlSub"></datalist><datalist id="dlIng"></datalist><datalist id="dlCompany"></datalist>`;
}
// make the suggestions follow the chosen category / family
function pfBind(root, table) {
  const q = (n) => root.querySelector(`[name="${n}"]`);
  const fill = () => {
    const c = q('pf_category').value === '__new' ? '' : q('pf_category').value;
    const fam = cleanTxt(q('pf_family').value);
    const inCat = (x) => !c || sameKey(x.category, c);
    const set = (id, arr) => { root.querySelector('#' + id).innerHTML = arr.map((v) => `<option value="${esc(v)}"></option>`).join(''); };
    set('dlFamily', pfValues(table, 'family', inCat));
    set('dlSub', pfValues(table, 'sub_family', (x) => inCat(x) && (!fam || sameKey(x.family, fam))));
    set('dlIng', pfValues(table, 'active_ingredient', (x) => inCat(x) && (!fam || sameKey(x.family, fam))));
    set('dlCompany', pfValues(table, 'company'));
  };
  q('pf_category').addEventListener('change', () => { root.querySelector('[data-newcat]').hidden = q('pf_category').value !== '__new'; fill(); });
  q('pf_family').addEventListener('input', fill);
  fill();
}
// read + clean the 8 fields; spelling is matched to what already exists (ignoring case). Throws Error on bad input.
function pfRead(root, { table, selfId = null, defaultCompany = '', dupCheck = true }) {
  const q = (n) => root.querySelector(`[name="${n}"]`);
  const rawCat = q('pf_category').value === '__new' ? cleanTxt(q('pf_new_category').value) : q('pf_category').value;
  if (!rawCat) throw new Error('Choose the category');
  const name = cleanTxt(q('pf_pname').value);
  if (!name) throw new Error('Write the product name');
  const category = pfCategories(table).find((c) => sameKey(c, rawCat)) || rawCat;
  const inCat = (x) => sameKey(x.category, category);
  const canon = (col, v, filter) => { v = cleanTxt(v); return v ? (pfValues(table, col, filter).find((x) => sameKey(x, v)) || v) : null; };
  const family = canon('family', q('pf_family').value, inCat);
  const priceRaw = q('pf_price').value;
  if (priceRaw !== '' && !(Number(priceRaw) >= 0)) throw new Error('Price must be a number');
  const data = {
    name, category, family,
    sub_family: canon('sub_family', q('pf_sub_family').value, (x) => inCat(x) && sameKey(x.family, family)),
    active_ingredient: canon('active_ingredient', q('pf_active_ingredient').value, inCat),
    company: canon('company', q('pf_company').value || defaultCompany),
    dose: cleanTxt(q('pf_dose').value) || null,
    price: priceRaw === '' ? null : Number(priceRaw),
  };
  if (dupCheck && S[table].some((x) => x.id !== selfId && sameKey(x.name, name) && sameKey(x.company, data.company))) {
    throw new Error('This product already exists');
  }
  return data;
}
// Add / edit a product from a sheet. table: 'products' (ours) or 'competitor_products'.
function pfSheet(table, row, onSaved) {
  const p = row || {};
  const ours = table === 'products';
  const defaultCompany = ours ? (typeof CFG !== 'undefined' && CFG.COMPANY_NAME) || '' : '';
  const title = (p.id ? 'Edit ' : 'Add ') + (ours ? 'product' : 'competitor product');
  const s = sheet(title, pfFields(table, p, defaultCompany), { onSubmit: async () => {
    let data;
    try { data = pfRead($('form', s), { table, selfId: p.id, defaultCompany }); }
    catch (e) { toast(errMsg(e), 'err'); return false; }
    try {
      let saved;
      if (p.id) { saved = await Data.update(table, p.id, data); Object.assign(byId(S[table], p.id), saved); }
      else { saved = await Data.insert(table, ours ? { ...data, active: true } : data); S[table].push(saved); }
      toast(p.id ? 'Saved' : 'Product added');
      if (onSaved) onSaved(saved);
    } catch (e) { toast(errMsg(e), 'err'); return false; }
  } });
  pfBind($('form', s), table);
  return s;
}

// ---------- clients: type (segment) / farm types / potentials ----------
const SEGMENTS = ['Feed mill', 'Full account', 'Farm', 'Distributor', 'Consultant'];
const FARM_TYPES = ['Broiler', 'Layer', 'Breeder'];
const CLASSES = ['A', 'A-', 'B+', 'B', 'C'];
const POT_FIELDS = [
  { key: 'pot_feed_mill', label: 'Feed mill', unit: 'per month' },
  { key: 'pot_broiler', label: 'Broiler', unit: 'per cycle', farm: 'Broiler' },
  { key: 'pot_layer', label: 'Layer', unit: 'per year', farm: 'Layer' },
  { key: 'pot_breeder', label: 'Breeder', unit: 'per year', farm: 'Breeder' },
];
const segOf = (c) => c.segment || c.client_type || '';
const farmsOf = (c) => (Array.isArray(c.farm_types) ? c.farm_types : []);
// which potential boxes make sense for a type + farm types
const potRelevant = (f, seg, farms) => (f.farm ? (seg === 'Full account' || seg === 'Farm') && farms.includes(f.farm) : seg === 'Feed mill' || seg === 'Full account');
const fmtNum = (n) => Number(n).toLocaleString();
const segTags = (c) => `<span class="tag seg ${segOf(c) === 'Full account' ? 'full' : ''}">${esc(segOf(c) || 'No type')}</span>${farmsOf(c).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}`;

// ---- one spelling per name: "Tal Arak" / "Talrak" / "talrak" are the same place ----
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const nameKey = (s) => {
  let k = String(s || '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');
  k = k.replace(/abu/g, 'abo').replace(/q/g, 'k').replace(/(.)\1+/g, '$1');
  if (/^(el|al)/.test(k) && k.length > 5) k = k.slice(2);
  return k;
};
// the existing item whose name is the same or very close, else null
function similarName(list, value, get = (x) => x) {
  const k = nameKey(value); if (!k) return null;
  let best = null, bd = 99;
  for (const it of list) {
    const nk = nameKey(get(it)); if (!nk) continue;
    if (nk === k) return it;
    const len = Math.min(nk.length, k.length);
    const lim = len >= 9 ? 2 : len >= 5 ? 1 : 0;
    const d = lev(k, nk);
    if (d <= lim && d < bd) { best = it; bd = d; }
  }
  return best;
}
// pool = array of existing spellings. Returns the existing spelling if there is one, else the cleaned value.
function canonFrom(pool, value) {
  const v = cleanTxt(value); if (!v) return '';
  return similarName(pool, v) || v;
}
// several names in one box, separated by "/"
function canonMulti(pool, value) {
  const out = [], p = pool.slice();
  String(value || '').split('/').map(cleanTxt).filter(Boolean).forEach((t) => {
    const c = canonFrom(p, t);
    if (!out.some((x) => nameKey(x) === nameKey(c))) { out.push(c); p.push(c); }
  });
  return out.join(' / ');
}
// exact-same name (ignoring case, spaces and punctuation) — used to block real duplicates
const plainKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
const consultantPool = () => {
  const seen = new Map();
  S.clients.forEach((x) => String(x.consultant || '').split('/').map(cleanTxt).filter(Boolean).forEach((t) => { if (!seen.has(normKey(t))) seen.set(normKey(t), t); }));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

const myReps = () => S.profiles.filter((p) => p.active !== false && (isAdmin() ? true : p.id === S.me.id || p.manager_id === S.me.id));

// ---------- router ----------
function go(path) { if (location.hash !== '#' + path) location.hash = path; else route(); }
function parseRoute() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0].split('/');
  const query = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  return { name: parts[0], args: parts.slice(1), query };
}
const NAV = [
  { r: 'home', icon: '⌂', label: 'Home' },
  { r: 'visits', icon: '✎', label: 'Visits' },
  { r: 'clients', icon: '☷', label: 'Clients' },
  { r: 'followups', icon: '⏰', label: 'Follow-ups' },
  { r: 'competitors', icon: '⚑', label: 'Competitors' },
  { r: 'more', icon: '☰', label: 'More' },
];
async function route() {
  closeSheet();
  if (!S.me) return renderLogin();
  const { name, args, query } = parseRoute();
  const page = Pages[name] || Pages.home;
  const view = $('#view');
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.r === name || (name === 'visit' && a.dataset.r === 'visits') || (name === 'client' && a.dataset.r === 'clients')));
  view.innerHTML = '<div class="loading">Loading…</div>';
  window.scrollTo(0, 0);
  try { await page(view, args, query); }
  catch (e) { console.error(e); view.innerHTML = `<div class="card err">Something went wrong: ${esc(errMsg(e))}</div>`; }
}
function setTitle(t, back) {
  $('#title').textContent = t;
  const b = $('#back');
  b.hidden = !back;
  b.onclick = () => (history.length > 1 ? history.back() : go(back));
}

function renderShell() {
  document.body.innerHTML = `
    <header class="topbar">
      <button id="back" class="icon-btn" hidden aria-label="Back">‹</button>
      <h1 id="title">${esc(CFG.APP_NAME)}</h1>
      ${Data.LIVE ? '' : '<span class="demo-tag" title="Demo mode — data is saved only in this browser">DEMO</span>'}
    </header>
    <main id="view"></main>
    <nav class="nav">${NAV.map((n) => `<a href="#/${n.r}" data-r="${n.r}"><i>${n.icon}</i><span>${n.label}</span></a>`).join('')}</nav>`;
}

// ---------- login ----------
function renderLogin() {
  document.body.innerHTML = `
  <div class="login">
    <div class="login-card">
      <div class="logo">FV</div>
      <h1>${esc(CFG.APP_NAME)}</h1>
      <p class="muted">${esc(CFG.COMPANY_NAME)} — sales visits</p>
      ${Data.LIVE ? `
      <form id="loginForm">
        ${field('Email', '<input name="email" type="email" autocomplete="username" required>')}
        ${field('Password', '<input name="password" type="password" autocomplete="current-password" required>')}
        <button class="btn primary block" type="submit">Sign in</button>
        <p class="muted small center">Accounts are created by the admin.</p>
      </form>` : `
      <p class="demo-note">Demo mode: pick a user to see the app from their side. Data is stored only in this browser.</p>
      <div class="demo-users">${Data.demoUsers().map((p) => `<button class="btn block ${p.role === 'rep' ? '' : 'ghost'}" data-u="${p.id}">${esc(p.full_name)} <small>${p.role}</small></button>`).join('')}</div>
      <button class="link small" id="resetDemo">Reset demo data</button>`}
    </div>
  </div>`;
  if (Data.LIVE) {
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = $('button', e.target); btn.disabled = true; btn.textContent = 'Signing in…';
      try { await Data.signIn(fd.get('email').trim(), fd.get('password')); await boot(); }
      catch (err) { toast(errMsg(err), 'err'); btn.disabled = false; btn.textContent = 'Sign in'; }
    };
  } else {
    $$('[data-u]').forEach((b) => (b.onclick = async () => { await Data.signIn(b.dataset.u); await boot(); }));
    $('#resetDemo').onclick = () => { Data.reset(); location.reload(); };
  }
}

async function boot() {
  try {
    await Data.init();
    const id = await Data.currentUserId();
    if (!id) { S.me = null; return renderLogin(); }
    await loadLookups();
    S.me = byId(S.profiles, id);
    if (!S.me || S.me.active === false) {
      await Data.signOut(); S.me = null; renderLogin();
      return toast('Your account is not active. Contact the admin.', 'err');
    }
    renderShell();
    if (!location.hash || location.hash === '#/') location.hash = '#/home';
    route();
  } catch (e) {
    console.error(e);
    document.body.innerHTML = `<div class="login"><div class="login-card"><h1>Cannot start</h1><p>${esc(errMsg(e))}</p><button class="btn primary" onclick="location.reload()">Retry</button></div></div>`;
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', boot);
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
