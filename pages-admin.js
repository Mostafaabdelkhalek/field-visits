// =====================================================================
//  Manager dashboard, More, Admin (users, lists, import)
// =====================================================================
Pages.dashboard = async (view, args, query = {}, asHome = false) => {
  if (!isManager()) return go('/home');
  setTitle('Dashboard');
  const period = query.p || 'week';
  const from = period === 'month' ? monthStart() : period === 'd30' ? addDays(today(), -29) : weekStart();
  const t = today();
  const [visits, fus, comp] = await Promise.all([
    Data.list('visits', { gte: { visit_date: addDays(t, -120) }, order: 'visit_date', desc: true }),
    Data.list('follow_ups', { eq: { status: 'Open' }, order: 'due_date' }),
    Data.list('competitor_entries', { gte: { entry_date: from }, order: 'entry_date', desc: true }),
  ]);
  const pv = visits.filter((v) => v.visit_date >= from && v.visit_date <= t);
  const overdue = fus.filter((f) => f.due_date < t);
  const dueSoon = fus.filter((f) => f.due_date >= t && f.due_date <= addDays(t, CFG.REMIND_DAYS_BEFORE));
  const lastVisit = {};
  visits.forEach((v) => { if (!lastVisit[v.client_id]) lastVisit[v.client_id] = v.visit_date; });

  const reps = myReps().filter((p) => p.role === 'rep' || pv.some((v) => v.rep_id === p.id));
  const repStats = reps.map((p) => {
    const mine = pv.filter((v) => v.rep_id === p.id);
    const myFu = fus.filter((f) => f.rep_id === p.id);
    const lv = visits.find((v) => v.rep_id === p.id);
    return {
      p, visits: mine.length, clients: new Set(mine.map((v) => v.client_id)).size,
      today: mine.filter((v) => v.visit_date === t).length,
      planned: mine.length ? Math.round(100 * mine.filter((v) => v.visit_type === 'Planned').length / mine.length) : null,
      open: myFu.length, overdue: myFu.filter((f) => f.due_date < t).length, last: lv && lv.visit_date,
    };
  }).sort((a, b) => b.visits - a.visits);

  const potRank = { High: 0, Medium: 1, Low: 2 };
  const neglected = S.clients
    .filter((c) => c.rep_id && (!lastVisit[c.id] || daysBetween(lastVisit[c.id], t) > 30))
    .sort((a, b) => (potRank[a.potentiality] ?? 3) - (potRank[b.potentiality] ?? 3) || (lastVisit[a.id] || '').localeCompare(lastVisit[b.id] || ''));

  view.innerHTML = `
    <div class="row-between">
      <div class="hello"><div><div class="muted small">${fmtDate(t)}</div><h2>Hi, ${esc(S.me.full_name.split(' ')[0])}</h2></div></div>
      <select id="period" class="compact">${[['week', 'This week'], ['month', 'This month'], ['d30', 'Last 30 days']].map(([k, l]) => opt(k, l, k === period)).join('')}</select>
    </div>
    <div class="stats four">
      <a class="stat" href="#/visits?range=${period}"><b>${pv.length}</b><span>visits</span></a>
      <div class="stat"><b>${new Set(pv.map((v) => v.client_id)).size}</b><span>clients covered</span></div>
      <a class="stat" href="#/followups"><b>${fus.length}</b><span>open follow-ups</span></a>
      <a class="stat ${overdue.length ? 'bad' : ''}" href="#/followups"><b>${overdue.length}</b><span>overdue</span></a>
    </div>
    <section><h3>Team</h3>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Rep</th><th>Today</th><th>Visits</th><th>Clients</th><th>Planned</th><th>Open FU</th><th>Overdue</th><th>Last visit</th></tr></thead>
        <tbody>${repStats.map((r) => `<tr data-rep="${r.p.id}">
          <td><b>${esc(r.p.full_name)}</b></td><td>${r.today}</td><td>${r.visits}</td><td>${r.clients}</td>
          <td>${r.planned == null ? '—' : r.planned + '%'}</td><td>${r.open}</td>
          <td class="${r.overdue ? 'red' : ''}">${r.overdue}</td><td class="small">${r.last ? relDay(r.last) : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No reps assigned to you yet.</td></tr>'}
        </tbody></table></div>
      <p class="muted small">Tap a rep to see his visits.</p>
    </section>
    <section><h3 class="red">Overdue follow-ups <span class="count">${overdue.length}</span></h3>
      ${overdue.slice(0, 10).map((f) => fuCard(f)).join('') || '<div class="empty">None 👍</div>'}
      ${overdue.length > 10 ? '<a class="link" href="#/followups">See all</a>' : ''}</section>
    ${dueSoon.length ? `<section><h3 class="amber">Due in the next ${CFG.REMIND_DAYS_BEFORE} days <span class="count">${dueSoon.length}</span></h3>${dueSoon.map((f) => fuCard(f)).join('')}</section>` : ''}
    <section><h3>Latest visits</h3>${pv.slice(0, 8).map((v) => `<div class="date-h">${fmtDate(v.visit_date)}</div>${visitRow(v)}`).join('') || '<div class="empty">No visits in this period.</div>'}
      ${pv.length > 8 ? `<a class="link" href="#/visits?range=${period}">See all ${pv.length} visits</a>` : ''}</section>
    <section><h3>Clients not visited for 30+ days <span class="count">${neglected.length}</span></h3>
      ${neglected.slice(0, 12).map((c) => `<a class="item" href="#/client/${c.id}"><div class="item-main"><div class="row-between"><b>${esc(c.name)}</b>${c.potentiality ? `<span class="pot ${c.potentiality.toLowerCase()}">${c.potentiality}</span>` : ''}</div>
        <div class="muted small">${esc(repName(c.rep_id))} · ${esc(areaName(c.area_id))} · ${lastVisit[c.id] ? 'last ' + relDay(lastVisit[c.id]) : 'never visited'}</div></div></a>`).join('') || '<div class="empty">All clients visited recently 👍</div>'}
      ${neglected.length > 12 ? '<a class="link" href="#/clients?sort=last">See all</a>' : ''}</section>
    <section><h3>Competitor activity</h3>${comp.slice(0, 5).map(compRow).join('') || '<div class="empty">No competitor info in this period.</div>'}
      <a class="link" href="#/competitors">Open price board</a></section>
    <a class="fab" href="#/visit/new" aria-label="Log a visit">＋</a>`;
  $('#period').onchange = (e) => go((asHome ? '/home' : '/dashboard') + '?p=' + e.target.value);
  $$('[data-rep]', view).forEach((tr) => (tr.onclick = () => go(`/visits?range=${period}&rep=${tr.dataset.rep}`)));
  bindFuActions(view, fus, () => route());
};

// ---------- MORE ----------
Pages.more = async (view) => {
  setTitle('More');
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  view.innerHTML = `
    <div class="card"><b>${esc(S.me.full_name)}</b><div class="muted small">${esc(S.me.email || '')} · ${S.me.role}${S.me.manager_id ? ' · manager: ' + esc(repName(S.me.manager_id)) : ''}</div></div>
    <div class="menu">
      <button id="pushBtn">🔔 Reminders on this phone <span class="muted small">${perm === 'granted' ? 'On' : perm === 'denied' ? 'Blocked in browser settings' : perm === 'unsupported' ? 'Install the app first' : 'Off — tap to enable'}</span></button>
      ${isManager() ? '<a href="#/dashboard">📊 Dashboard</a>' : ''}
      ${isManager() ? '<a href="#/import">⬆ Import clients from Excel</a>' : ''}
      ${isManager() ? '<a href="#/lists">🗂 Lists: areas, products, competitors</a>' : ''}
      ${isSuper() ? '<a href="#/companies">🏢 Companies & emails</a>' : ''}
      ${isAdmin() ? '<a href="#/users">👥 Users & roles</a>' : ''}
      <button id="installBtn">📲 Install on phone</button>
      ${Data.LIVE ? '<button id="pwBtn">🔑 Change password</button>' : ''}
      <button id="outBtn" class="red">⎋ ${Data.LIVE ? 'Sign out' : 'Switch demo user'}</button>
    </div>
    <p class="muted small center">${esc(CFG.APP_NAME)} · ${Data.LIVE ? 'online' : 'demo mode — data stays in this browser'}</p>`;
  $('#pushBtn').onclick = enablePush;
  $('#installBtn').onclick = showInstallHelp;
  $('#outBtn').onclick = async () => { await Data.signOut(); S.me = null; location.hash = ''; renderLogin(); };
  if ($('#pwBtn')) $('#pwBtn').onclick = () => sheet('Change password', field('New password (min 6)', '<input name="pw" type="password" minlength="6" required>'),
    { onSubmit: async (fd) => { await Data.changePassword(fd.get('pw')); toast('Password changed'); } });
};

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
function showInstallHelp() {
  if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; return; }
  sheet('Install on your phone', `
    <p><b>Android (Chrome):</b> tap the ⋮ menu → <b>Add to Home screen</b> / <b>Install app</b>.</p>
    <p><b>iPhone (Safari):</b> tap the Share button ⬆ → <b>Add to Home Screen</b>. Then open the app from the home screen — reminders on iPhone only work this way (iOS 16.4 or newer).</p>`);
}

function b64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
async function enablePush() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return showInstallHelp();
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return toast('Notifications were not allowed. Enable them from the browser settings.', 'err');
  try {
    const reg = await navigator.serviceWorker.ready;
    if (CFG.VAPID_PUBLIC_KEY && Data.LIVE && reg.pushManager) {
      const sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(CFG.VAPID_PUBLIC_KEY) }));
      await Data.savePushSubscription(sub);
    }
    reg.showNotification('Reminders are on ✓', { body: `You'll be reminded ${CFG.REMIND_DAYS_BEFORE} days before each follow-up and on the day.`, icon: 'icon-192.png' });
    toast('Reminders enabled on this device');
    route();
  } catch (e) { toast('Could not enable: ' + errMsg(e), 'err'); }
}

// ---------- USERS (admin) ----------
Pages.users = async (view) => {
  if (!isAdmin()) return go('/more');
  setTitle('Users & roles', 'more');
  S.profiles = await Data.list('profiles', { order: 'full_name' });
  if (isSuper() && Data.LIVE) S.companies = await Data.list('companies');
  const managers = S.profiles.filter((p) => p.role !== 'rep');
  view.innerHTML = `
    <div class="card info small">${Data.LIVE
      ? 'To add a new person: Supabase dashboard → <b>Authentication → Users → Add user</b> (email + password, tick “Auto confirm”). He appears here as a rep — then set his name, role and manager.'
      : 'Demo mode: add users with the button below.'}</div>
    ${S.profiles.map((p) => `<div class="item user" data-uid="${p.id}"><div class="item-main">
      <div class="grid2">
        ${field('Name', `<input data-k="full_name" value="${esc(p.full_name)}">`)}
        ${field('Role', `<select data-k="role">${['rep', 'manager', 'admin'].map((r) => opt(r, r, r === p.role)).join('')}</select>`)}
      </div>
      <div class="grid2">
        ${field('Manager', `<select data-k="manager_id">${options(managers.filter((m) => m.id !== p.id), p.manager_id, { label: 'full_name', blank: '— none —' })}</select>`)}
        ${field('Phone', `<input data-k="phone" value="${esc(p.phone || '')}">`)}
      </div>
      <div class="row-between"><span class="muted small">${esc(p.email || '')}${isSuper() && p.company_id ? ' · ' + esc((S.companies || []).find((c) => c.id === p.company_id)?.name || '') : ''}</span>
        <label class="switch"><input type="checkbox" data-k="active" ${p.active !== false ? 'checked' : ''}> <span>Active</span></label></div>
    </div></div>`).join('')}
    ${Data.LIVE ? '' : '<button class="btn block" id="addUser">＋ Add demo user</button>'}`;
  $$('[data-uid] [data-k]', view).forEach((el) => (el.onchange = async () => {
    const id = el.closest('[data-uid]').dataset.uid;
    const k = el.dataset.k;
    const v = el.type === 'checkbox' ? el.checked : (el.value || null);
    if (k === 'full_name' && !v) return toast('Name is required', 'err');
    try {
      await Data.update('profiles', id, { [k]: v });
      if (k === 'role' && Data.LIVE) { const p0 = byId(S.profiles, id); const ae = (await Data.list('allowed_emails')).find((x) => (x.email || '').toLowerCase() === (p0.email || '').toLowerCase()); if (ae) await Data.update('allowed_emails', ae.id, { role: v }); }
      Object.assign(byId(S.profiles, id), { [k]: v });
      if (id === S.me.id) Object.assign(S.me, { [k]: v });
      toast('Saved');
      if (k === 'role') route();
    } catch (e) { toast(errMsg(e), 'err'); }
  }));
  if ($('#addUser')) $('#addUser').onclick = () => sheet('Add demo user', field('Name', '<input name="n" required>') + field('Email', '<input name="e" type="email" required>'),
    { onSubmit: async (fd) => { await Data.insert('profiles', { full_name: val(fd, 'n'), email: val(fd, 'e'), role: 'rep', manager_id: null, active: true }); route(); } });
};


// ---------- COMPANIES & EMAILS (super admin only) ----------
Pages.companies = async (view) => {
  if (!isSuper()) return go('/more');
  setTitle('Companies & emails', 'more');
  const [companies, emails, profiles] = await Promise.all([Data.list('companies', { order: 'name' }), Data.list('allowed_emails', { order: 'email' }), Data.list('profiles')]);
  const hasAccount = (e) => profiles.some((p) => (p.email || '').toLowerCase() === e.toLowerCase());
  view.innerHTML = `
    <div class="card info small">Only you can add companies and emails. Steps for a new person: <b>1)</b> add his email here with his role, <b>2)</b> create his account in Supabase → Authentication → Users → Add user (same email + password + “Auto confirm”). An email that is not in a list below cannot create an account.</div>
    ${companies.map((c) => {
      const list = emails.filter((e) => e.company_id === c.id);
      return `<div class="card"><div class="row-between"><b>${esc(c.name)}</b><span class="muted small">${list.length} email${list.length === 1 ? '' : 's'}</span></div>
        ${list.map((e) => `<div class="row-between" data-eid="${e.id}" style="gap:8px;padding:6px 0;border-top:1px solid var(--line)">
          <div><div>${esc(e.email)}</div><div class="muted small">${hasAccount(e.email) ? '✓ account created' : '⏳ no account yet'}</div></div>
          <div class="row gap"><select data-k="role">${['manager', 'rep', 'admin'].map((r) => opt(r, r, r === e.role)).join('')}</select>
          <button class="btn sm ghost" data-del="${e.id}" aria-label="Remove">✕</button></div></div>`).join('') || '<div class="muted small">No emails yet.</div>'}
        <button class="btn sm block" data-add="${c.id}">＋ Add email to ${esc(c.name)}</button></div>`;
    }).join('')}
    <button class="btn block" id="addCompany">＋ New company</button>`;
  $$('[data-eid] [data-k]', view).forEach((el) => (el.onchange = async () => {
    const id = el.closest('[data-eid]').dataset.eid; const e = byId(emails, id);
    try {
      await Data.update('allowed_emails', id, { role: el.value });
      const p = profiles.find((x) => (x.email || '').toLowerCase() === e.email.toLowerCase());
      if (p) await Data.update('profiles', p.id, { role: el.value });
      toast('Saved');
    } catch (err) { toast(errMsg(err), 'err'); }
  }));
  $$('[data-del]', view).forEach((b) => (b.onclick = async () => {
    const e = byId(emails, b.dataset.del);
    if (!confirm(`Remove ${e.email} from the list?\nIf he already has an account, he stays — set him inactive from Users & roles to block him.`)) return;
    try { await Data.remove('allowed_emails', e.id); toast('Removed'); route(); } catch (err) { toast(errMsg(err), 'err'); }
  }));
  $$('[data-add]', view).forEach((b) => (b.onclick = () => sheet('Add email', `
    ${field('Email *', '<input name="email" type="email" required autocomplete="off">')}
    ${field('Role', `<select name="role">${['rep', 'manager', 'admin'].map((r) => opt(r, r, r === 'rep')).join('')}</select>`)}`,
  { onSubmit: async (fd) => {
    const email = String(fd.get('email')).trim().toLowerCase();
    const dup = emails.find((e) => e.email.toLowerCase() === email);
    if (dup) { toast(`Already in ${byId(companies, dup.company_id).name}'s list`, 'err'); return false; }
    await Data.insert('allowed_emails', { email, company_id: b.dataset.add, role: val(fd, 'role') });
    toast('Added'); route();
  } })));
  $('#addCompany').onclick = () => sheet('New company', field('Company name *', '<input name="name" required autocomplete="off">'),
    { onSubmit: async (fd) => {
      const name = cleanTxt(fd.get('name'));
      if (companies.some((c) => plainKey(c.name) === plainKey(name))) { toast('This company already exists', 'err'); return false; }
      await Data.insert('companies', { name }); toast('Company added'); route();
    } });
};

// ---------- LISTS (areas / our products) ----------
Pages.lists = async (view) => {
  if (!isManager()) return go('/more');
  setTitle('Lists', 'more');
  await loadLookups();
  const block = (table, title, rows, extra = () => '') => `
    <section data-table="${table}"><h3>${title} <span class="count">${rows.length}</span></h3>
      ${rows.map((r) => `<div class="item slim" data-id="${r.id}"><div class="item-main row-between">
        <span>${esc(r.name)}${extra(r)}</span>
        <span class="row gap-s">
          ${table === 'products' ? `<button class="btn sm ghost" data-a="toggle">${r.active === false ? 'Activate' : 'Hide'}</button>` : ''}
          <button class="btn sm ghost" data-a="rename">Rename</button>
          <button class="btn sm ghost red" data-a="del">✕</button></span></div></div>`).join('')}
      <form class="row gap add-row"><input name="name" placeholder="Add ${title.toLowerCase().replace(/s$/, '')}…" required><button class="btn">Add</button></form>
    </section>`;
  const prodBlock = () => `
    <section data-table="products"><h3>Our products <span class="count">${S.products.length}</span></h3>
      ${pfGroup(S.products, 'products').map(([cat, rs]) => `<h4 class="date-h">${esc(cat)} <span class="count">${rs.length}</span></h4>
      ${rs.map((r) => `<div class="item slim" data-id="${r.id}"><div class="item-main row-between">
        <span>${esc(r.name)}${r.active === false ? ' <span class="muted small">(hidden)</span>' : ''}<div class="muted small">${esc(pfDetail(r))}</div></span>
        <span class="row gap-s">
          <button class="btn sm ghost" data-a="toggle">${r.active === false ? 'Activate' : 'Hide'}</button>
          <button class="btn sm ghost" data-a="rename">Edit</button>
          <button class="btn sm ghost red" data-a="del">✕</button></span></div></div>`).join('')}`).join('') || '<div class="empty">No products yet.</div>'}
      <button class="btn block" id="addProd">＋ Add product</button>
    </section>`;
  view.innerHTML =
    block('areas', 'Areas', S.areas) +
    prodBlock() +
    '<p class="muted small">Competitor products are added from the <a href="#/competitors">Competitors</a> tab.</p>';
  $$('section[data-table]', view).forEach((sec) => {
    const table = sec.dataset.table;
    if (table === 'products') $('#addProd', sec).onclick = () => pfSheet('products', null, () => route());
    else $('form', sec).onsubmit = async (e) => {
      e.preventDefault();
      try { await Data.insert(table, { name: e.target.name.value.trim() }); toast('Added'); route(); } catch (err) { toast(errMsg(err), 'err'); }
    };
    $$('[data-a]', sec).forEach((b) => (b.onclick = async () => {
      const id = b.closest('[data-id]').dataset.id;
      const row = byId(S[table], id);
      try {
        if (b.dataset.a === 'toggle') { await Data.update(table, id, { active: row.active === false }); route(); }
        if (b.dataset.a === 'rename' && table === 'products') return pfSheet('products', row, () => route());
        if (b.dataset.a === 'rename') {
          sheet('Rename', field('Name', `<input name="n" value="${esc(row.name)}" required>`),
            { onSubmit: async (fd) => { await Data.update(table, id, { name: val(fd, 'n') }); route(); } });
        }
        if (b.dataset.a === 'del') {
          sheet(`Delete “${row.name}”?`, `<p>${table === 'competitors' ? 'All its products and price entries will be deleted too.' : 'Records that use it will keep working but lose this link.'}</p>`,
            { submitLabel: 'Delete', danger: true, onSubmit: async () => { await Data.remove(table, id); toast('Deleted'); route(); } });
        }
      } catch (err) { toast(errMsg(err), 'err'); }
    }));
  });
};

// ---------- IMPORT CLIENTS ----------
const IMPORT_FIELDS = [
  ['name', 'Name'], ['segment', 'Type'], ['farm_types', 'Farm types'], ['governorate', 'Governorate'], ['area', 'Area'],
  ['contact_person', 'Key person'], ['contact_title', 'Title'], ['phone', 'Phone'], ['consultant', 'Consultant'], ['classification', 'Classification'],
  ['pot_feed_mill', 'Feed mill /month'], ['pot_broiler', 'Broiler /cycle'], ['pot_layer', 'Layer /year'], ['pot_breeder', 'Breeder /year'],
  ['potentiality', 'Priority'], ['rep_email', 'Rep email'], ['capacity', 'Capacity'], ['address', 'Address'], ['notes', 'Notes'],
];
const IMPORT_ALIASES = { customers: 'name', customer: 'name', client: 'name', clientname: 'name', segment: 'segment', type: 'segment',
  farmtype: 'farm_types', farms: 'farm_types', contactperson: 'contact_person', contact: 'contact_person', keyperson: 'contact_person', consultants: 'consultant',
  class: 'classification', feedmill: 'pot_feed_mill', broiler: 'pot_broiler', layer: 'pot_layer', breeder: 'pot_breeder', repemail: 'rep_email' };
const hdrKey = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function importColumn(h) {
  const k = hdrKey(h);
  const hit = IMPORT_FIELDS.find(([key, label]) => hdrKey(label) === k || hdrKey(key) === k);
  return hit ? hit[0] : IMPORT_ALIASES[k] || null;
}
// CSV / pasted-from-Excel text -> rows of cells (handles quotes, commas, tabs, semicolons)
function parseTable(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x));
}
const segFromText = (t) => {
  const k = hdrKey(t); if (!k) return '';
  const m = { feedmill: 'Feed mill', mill: 'Feed mill', fullaccount: 'Full account', full: 'Full account', farm: 'Farm', grower: 'Farm', farmer: 'Farm',
    distributor: 'Distributor', office: 'Distributor', consultant: 'Consultant', doctor: 'Consultant', prescriber: 'Consultant' };
  return m[k] || '';
};
Pages.import = async (view) => {
  if (!isManager()) return go('/more');
  setTitle('Import clients', 'more');
  view.innerHTML = `
    <div class="card small">
      <p>Copy the rows from Excel <b>with the title row</b> and paste them below (or choose a CSV file). Column titles:</p>
      <p><code>${IMPORT_FIELDS.map(([, l]) => l).join(' | ')}</code></p>
      <p class="muted"><b>Name</b> is required. <b>Type</b> = ${SEGMENTS.join(' / ')}. <b>Farm types</b> = Broiler, Layer, Breeder (separated by commas). Columns can be in any order and the ones you don't have can be left out.
      Names of areas, governorates and consultants are matched to the spelling already in the app, so “Talrak” and “Tal Arak” become one. Clients whose name already exists are skipped.</p>
      <button class="btn sm ghost" id="tpl">⬇ Download template</button>
    </div>
    <textarea id="paste" rows="8" placeholder="Paste rows here…"></textarea>
    <div class="row gap"><input type="file" id="file" accept=".csv,.txt"><button class="btn" id="preview">Preview</button></div>
    <div id="out"></div>`;
  $('#tpl').onclick = () => downloadCSV('clients_template.csv', IMPORT_FIELDS.map(([, l]) => l),
    [['Example farm', 'Farm', 'Broiler, Layer', 'Sharkia', 'Zagazig', 'Ahmed Ali', '', '01000000000', 'Dr. Mohamed', '', '', 50000, 100000, '', 'High', '', '', '', '']]);
  $('#file').onchange = async (e) => { const f = e.target.files[0]; if (f) $('#paste').value = await f.text(); };
  $('#preview').onclick = () => {
    const text = $('#paste').value.trim();
    if (!text) return toast('Paste rows first', 'err');
    const table = parseTable(text);
    const cols = table[0].map(importColumn);
    if (!cols.includes('name')) { $('#out').innerHTML = '<div class="card info small">The first row must be the column titles, including <b>Name</b>. Download the template to see the format.</div>'; return; }
    const unknown = table[0].filter((h, i) => h && !cols[i]);
    const existing = new Set(S.clients.map((c) => plainKey(c.name)));
    const looseExisting = new Map(S.clients.map((c) => [nameKey(c.name), c.name]));
    const seenNames = new Set();
    // first spelling wins: start from what the app already has
    const areaPool = S.areas.map((a) => a.name), govPool = pfValues('clients', 'governorate'), consPool = consultantPool();
    const items = table.slice(1).map((cells) => {
      const g = {}; cols.forEach((k, i) => { if (k) g[k] = cells[i] || ''; });
      const warn = [];
      const name = cleanTxt(g.name);
      let seg = ''; if (g.segment) { seg = segFromText(g.segment); if (!seg) warn.push('type?'); }
      const farms = FARM_TYPES.filter((t) => new RegExp('\\b' + t + '\\b', 'i').test(g.farm_types || ''));
      const area = canonFrom(areaPool, g.area); if (area && !areaPool.includes(area)) areaPool.push(area);
      const gov = canonFrom(govPool, g.governorate); if (gov && !govPool.includes(gov)) govPool.push(gov);
      const cons = canonMulti(consPool, g.consultant); cons.split(' / ').filter(Boolean).forEach((t) => { if (!consPool.includes(t)) consPool.push(t); });
      const pots = {};
      POT_FIELDS.forEach((pf) => { const raw = String(g[pf.key] || '').replace(/[,\s]/g, ''); if (raw) { if (Number(raw) >= 0) pots[pf.key] = Number(raw); else warn.push(pf.label + '?'); } });
      const rep = g.rep_email ? S.profiles.find((p) => (p.email || '').toLowerCase() === g.rep_email.toLowerCase()) : null;
      if (g.rep_email && !rep) warn.push('rep not found');
      const pot = POTS.find((p) => p.toLowerCase() === (g.potentiality || '').toLowerCase().trim()) || (/med/i.test(g.potentiality || '') ? 'Medium' : null);
      const key = plainKey(name);
      const dup = !name ? 'no name' : existing.has(key) ? 'exists – skip' : seenNames.has(key) ? 'twice in file – skip' : '';
      if (name) seenNames.add(key);
      if (!dup && looseExisting.has(nameKey(name))) warn.push('similar to ' + looseExisting.get(nameKey(name)));
      return { g, name, seg, farms, area, gov, cons, pots, rep, pot, warn, dup };
    });
    const ok = items.filter((i) => !i.dup);
    $('#out').innerHTML = `
      ${unknown.length ? `<p class="muted small">Ignored columns: ${esc(unknown.join(', '))}</p>` : ''}
      <div class="table-wrap"><table class="table small"><thead><tr><th>Name</th><th>Type</th><th>Farm types</th><th>Area</th><th>Key person</th><th>Consultant</th><th></th></tr></thead>
      <tbody>${items.map((i) => `<tr class="${i.dup ? 'muted' : ''}"><td>${esc(i.name)}</td><td>${esc(i.seg)}</td><td>${esc(i.farms.join(', '))}</td><td>${esc(i.area)}</td><td>${esc(i.g.contact_person || '')}</td><td>${esc(i.cons)}</td>
      <td>${i.dup ? esc(i.dup) : i.warn.length ? `<span class="red">${esc(i.warn.join(', '))}</span>` : '✓'}</td></tr>`).join('')}</tbody></table></div>
      <button class="btn primary block" id="doImport" ${ok.length ? '' : 'disabled'}>Import ${ok.length} client${ok.length === 1 ? '' : 's'}</button>`;
    $('#doImport').onclick = async (e) => {
      e.target.disabled = true;
      let n = 0;
      try {
        for (const i of ok) {
          let areaId = null;
          if (i.area) {
            let a = S.areas.find((x) => sameKey(x.name, i.area));
            if (!a) { a = await Data.insert('areas', { name: i.area }); S.areas.push(a); }
            areaId = a.id;
          }
          const g = i.g;
          const row = {
            name: i.name, segment: i.seg || null, client_type: i.seg || null, farm_types: i.farms, area_id: areaId,
            governorate: i.gov || null, consultant: i.cons || null, classification: g.classification || null,
            contact_person: g.contact_person || null, contact_title: g.contact_title || null, phone: g.phone || null,
            capacity: g.capacity || null, address: g.address || null, notes: g.notes || null, potentiality: i.pot,
            rep_id: i.rep ? i.rep.id : (isAdmin() ? null : S.me.id),
          };
          POT_FIELDS.forEach((pf) => { row[pf.key] = i.pots[pf.key] == null ? null : i.pots[pf.key]; });
          const c = await Data.insert('clients', row);
          S.clients.push(c); n++;
          e.target.textContent = `Importing… ${n}/${ok.length}`;
        }
        toast(`${n} clients imported`); go('/clients');
      } catch (err) { toast(`Stopped after ${n}: ${errMsg(err)}`, 'err'); e.target.disabled = false; }
    };
  };
};
