// =====================================================================
//  Clients and Competitors
// =====================================================================
const POTS = ['High', 'Medium', 'Low'];
const UNITS = ['kg', 'ton', 'liter', 'bag', 'box', 'unit'];

// ---------- CLIENT create / edit sheet ----------
function clientSheet(c, onSaved) {
  c = c || { rep_id: S.me.id };
  const reps = myReps();
  const farmsNow = farmsOf(c);
  const opts = (arr) => arr.map((v) => `<option value="${esc(v)}"></option>`).join('');
  let warnedFor = '';
  const s = sheet(c.id ? 'Edit client' : 'New client', `
    ${field('Client / company name *', `<input name="name" required value="${esc(c.name || '')}" autocomplete="off">`)}
    ${field('Type *', `<select name="segment" required>${opt('', '— Select —', !segOf(c))}${SEGMENTS.map((t) => opt(t, t, t === segOf(c))).join('')}</select>`)}
    <div data-farm hidden><div class="field"><span>Farm type — tick all that apply</span>
      <div class="chips">${FARM_TYPES.map((t) => `<label class="chip"><input type="checkbox" name="farm_types" value="${t}" ${farmsNow.includes(t) ? 'checked' : ''}>${t}</label>`).join('')}</div></div></div>
    <div data-pots hidden><div class="grid2">${POT_FIELDS.map((f) => `<div data-pot="${f.key}" hidden>${field(`${f.label} potential (${f.unit})`, `<input name="${f.key}" type="number" min="0" step="any" inputmode="decimal" value="${c[f.key] == null ? '' : esc(c[f.key])}">`)}</div>`).join('')}</div></div>
    <div data-class hidden>${field('Classification', `<select name="classification">${opt('', '—', !c.classification)}${CLASSES.map((t) => opt(t, t, t === c.classification)).join('')}</select>`)}</div>
    <div class="grid2">
      ${field('Governorate', `<input name="governorate" list="dlGov" value="${esc(c.governorate || '')}" autocomplete="off">`)}
      ${field('Area', `<select name="area_id">${options(S.areas, c.area_id, { blank: '—' })}${isManager() ? opt('__new', '＋ New area…', false) : ''}</select>`)}
    </div>
    <div data-newarea hidden>${field('New area name', '<input name="new_area" autocomplete="off">', 'If a similar area already exists, it is used instead.')}</div>
    <datalist id="dlGov">${opts(pfValues('clients', 'governorate'))}</datalist>
    <div class="grid2">
      ${field('Key person', `<input name="contact_person" value="${esc(c.contact_person || '')}">`)}
      ${field('Title', `<input name="contact_title" value="${esc(c.contact_title || '')}" placeholder="Owner, Nutritionist…">`)}
    </div>
    ${field('Consultant (doctor)', `<input name="consultant" list="dlCons" value="${esc(c.consultant || '')}" autocomplete="off">`, 'Two doctors? Separate with /')}
    <datalist id="dlCons">${opts(consultantPool())}</datalist>
    <div class="grid2">
      ${field('Priority', `<select name="potentiality">${opt('', '—', !c.potentiality)}${POTS.map((t) => opt(t, t, t === c.potentiality)).join('')}</select>`)}
      ${isManager() ? field('Responsible rep', `<select name="rep_id">${options(reps, c.rep_id, { label: 'full_name', blank: '— none —' })}</select>`) : ''}
    </div>
    <div class="grid2">
      ${field('Phone', `<input name="phone" type="tel" value="${esc(c.phone || '')}">`)}
      ${field('Capacity', `<input name="capacity" value="${esc(c.capacity || '')}" placeholder="e.g. 1000 ton/month">`)}
    </div>
    ${field('Address', `<input name="address" value="${esc(c.address || '')}">`)}
    ${field('Notes', `<textarea name="notes" rows="2">${esc(c.notes || '')}</textarea>`)}
    <label class="switch"><input type="checkbox" name="use_gps"> <span>📍 I'm at the client now — save my location</span></label>`,
  { onSubmit: async (fd) => {
    const sg = val(fd, 'segment');
    if (!sg) { toast('Choose the type', 'err'); return false; }
    const farmSeg = sg === 'Full account' || sg === 'Farm';
    const farm = farmSeg ? FARM_TYPES.filter((t) => fd.getAll('farm_types').includes(t)) : sg === 'Distributor' ? farmsNow : [];
    if (farmSeg && !farm.length) { toast('Tick at least one farm type (Broiler / Layer / Breeder)', 'err'); return false; }
    const name = cleanTxt(fd.get('name'));
    const dup = S.clients.find((x) => x.id !== c.id && plainKey(x.name) === plainKey(name));
    if (dup) { toast(`"${dup.name}" already exists — open it from Clients`, 'err'); return false; }
    const like = S.clients.find((x) => x.id !== c.id && nameKey(x.name) === nameKey(name));
    if (like && warnedFor !== plainKey(name)) {
      warnedFor = plainKey(name);
      toast(`A similar client already exists: “${like.name}”. If this is a different client, press Save again.`, 'err');
      return false;
    }
    let areaId = val(fd, 'area_id');
    if (areaId === '__new') {
      const typed = cleanTxt(fd.get('new_area'));
      if (!typed) { toast('Write the new area name', 'err'); return false; }
      const hit = similarName(S.areas, typed, (x) => x.name);
      if (hit) { areaId = hit.id; if (hit.name !== typed) toast(`Matched to the existing area “${hit.name}”`); }
      else { const ar = await Data.insert('areas', { name: typed }); S.areas.push(ar); S.areas.sort((x, y) => x.name.localeCompare(y.name)); areaId = ar.id; }
    }
    const row = {
      name, segment: sg, client_type: sg, farm_types: farm, potentiality: val(fd, 'potentiality'), area_id: areaId,
      governorate: canonFrom(pfValues('clients', 'governorate'), fd.get('governorate')) || null,
      consultant: canonMulti(consultantPool(), fd.get('consultant')) || null,
      classification: sg === 'Distributor' || sg === 'Consultant' ? val(fd, 'classification') : null,
      contact_person: val(fd, 'contact_person'), contact_title: val(fd, 'contact_title'), phone: val(fd, 'phone'),
      capacity: val(fd, 'capacity'), address: val(fd, 'address'), notes: val(fd, 'notes'),
      rep_id: isManager() ? val(fd, 'rep_id') : (c.rep_id || S.me.id),
    };
    POT_FIELDS.forEach((pf) => {
      if (potRelevant(pf, sg, farm)) {
        const v = val(fd, pf.key);
        if (v != null && !(Number(v) >= 0)) throw new Error(`${pf.label} potential must be a number`);
        row[pf.key] = v == null ? null : Number(v);
      } else row[pf.key] = c[pf.key] == null ? null : c[pf.key];
    });
    if (fd.get('use_gps')) {
      try {
        const p = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10000 }));
        row.lat = p.coords.latitude; row.lng = p.coords.longitude;
      } catch (e) { toast('Could not get location — saved without it', 'err'); }
    }
    const saved = c.id ? await Data.update('clients', c.id, row) : await Data.insert('clients', row);
    const i = S.clients.findIndex((x) => x.id === saved.id);
    if (i >= 0) S.clients[i] = saved; else S.clients.push(saved);
    S.clients.sort((x, y) => x.name.localeCompare(y.name));
    toast(c.id ? 'Client updated' : 'Client added');
    onSaved && onSaved(saved);
  } });
  // show only the boxes that make sense for the chosen type
  const f = $('form', s);
  const refresh = () => {
    const sg = f.elements.segment.value;
    const farms = $$('input[name=farm_types]:checked', f).map((i) => i.value);
    $('[data-farm]', f).hidden = !(sg === 'Full account' || sg === 'Farm');
    $('[data-class]', f).hidden = !(sg === 'Distributor' || sg === 'Consultant');
    let any = false;
    POT_FIELDS.forEach((pf) => { const show = potRelevant(pf, sg, farms) || (c[pf.key] != null && c[pf.key] !== ''); $(`[data-pot="${pf.key}"]`, f).hidden = !show; any = any || show; });
    $('[data-pots]', f).hidden = !any;
    $('[data-newarea]', f).hidden = f.elements.area_id.value !== '__new';
  };
  f.addEventListener('change', refresh);
  refresh();
  return s;
}

// ---------- CLIENTS LIST ----------
Pages.clients = async (view, args, query) => {
  setTitle('Clients');
  const since = addDays(today(), -365);
  const visits = await Data.list('visits', { gte: { visit_date: since } });
  const last = {};
  visits.forEach((v) => { if (!last[v.client_id] || v.visit_date > last[v.client_id]) last[v.client_id] = v.visit_date; });
  let base = S.clients.slice();
  if (!isManager()) base = base.filter((c) => c.rep_id === S.me.id);
  if (query.rep) base = base.filter((c) => c.rep_id === query.rep);
  if (query.area) base = base.filter((c) => c.area_id === query.area);
  if (query.pot) base = base.filter((c) => c.potentiality === query.pot);
  if (query.farm) base = base.filter((c) => farmsOf(c).includes(query.farm));
  if (query.s) { const s = query.s.toLowerCase(); base = base.filter((c) => `${c.name} ${c.contact_person || ''} ${c.phone || ''} ${c.consultant || ''} ${c.governorate || ''} ${areaName(c.area_id)}`.toLowerCase().includes(s)); }
  const segCount = {};
  base.forEach((c) => { const g = segOf(c) || 'No type'; segCount[g] = (segCount[g] || 0) + 1; });
  let rows = query.seg ? base.filter((c) => (segOf(c) || 'No type') === query.seg) : base;
  if (query.sort === 'last') rows = rows.slice().sort((a, b) => (last[a.id] || '').localeCompare(last[b.id] || '')); // never visited first, then oldest
  const href = (o) => '#/clients?' + new URLSearchParams(Object.entries({ ...query, ...o }).filter(([, v]) => v));
  const segChips = [['', 'All', base.length], ...SEGMENTS.map((x) => [x, x, segCount[x] || 0])];
  if (segCount['No type']) segChips.push(['No type', 'No type', segCount['No type']]);
  view.innerHTML = `
    <div class="chips scroll">${segChips.map(([k, l, n]) => `<a class="chip ${(query.seg || '') === k ? 'on' : ''}" href="${href({ seg: k })}">${esc(l)} <span class="n">${n}</span></a>`).join('')}</div>
    <form class="filters" id="cfilt">
      <input type="search" name="s" value="${esc(query.s || '')}" placeholder="Search name / contact / consultant / phone">
      <select name="area">${options(S.areas, query.area, { blank: 'All areas' })}</select>
      <select name="farm">${opt('', 'All farm types', !query.farm)}${FARM_TYPES.map((p) => opt(p, p, p === query.farm)).join('')}</select>
      <select name="pot">${opt('', 'All priority', !query.pot)}${POTS.map((p) => opt(p, p, p === query.pot)).join('')}</select>
      ${isManager() ? `<select name="rep">${options(myReps(), query.rep, { label: 'full_name', blank: 'All reps' })}</select>` : ''}
      <select name="sort">${opt('', 'Sort: A–Z', !query.sort)}${opt('last', 'Sort: longest not visited', query.sort === 'last')}</select>
      <input type="hidden" name="seg" value="${esc(query.seg || '')}">
    </form>
    <div class="row-between list-head"><span class="muted">${rows.length} client${rows.length === 1 ? '' : 's'}</span>
      <button class="btn sm ghost" id="expClients" ${rows.length ? '' : 'disabled'}>⬇ Export Excel (CSV)</button></div>
    ${rows.map((c) => {
      const lv = last[c.id];
      const gap = lv ? daysBetween(lv, today()) : null;
      return `<a class="item" href="#/client/${c.id}"><div class="item-main">
        <div class="row-between"><b>${esc(c.name)}</b>${c.potentiality ? `<span class="pot ${c.potentiality.toLowerCase()}">${c.potentiality}</span>` : ''}</div>
        <div class="tags">${segTags(c)}</div>
        <div class="muted small">${esc([areaName(c.area_id), c.contact_person].filter(Boolean).join(' · '))}${isManager() ? ' · ' + esc(repName(c.rep_id)) : ''}</div>
        <div class="small ${gap == null || gap > 30 ? 'warn-text' : 'muted'}">${lv ? `Last visit: ${fmtDate(lv)} (${relDay(lv)})` : 'Not visited yet'}</div>
      </div></a>`;
    }).join('') || '<div class="empty">No clients found.</div>'}
    <button class="fab" id="addClient" aria-label="New client">＋</button>`;
  const f = $('#cfilt');
  const apply = () => go('/clients?' + new URLSearchParams([...new FormData(f)].filter(([, v]) => v)));
  $$('select', f).forEach((el) => (el.onchange = apply));
  f.onsubmit = (e) => { e.preventDefault(); apply(); };
  $('[name=s]', f).addEventListener('search', apply);
  $('#addClient').onclick = () => clientSheet(null, (c) => go('/client/' + c.id));
  $('#expClients').onclick = () => downloadCSV(`clients_${today()}.csv`, CLIENT_EXPORT_HEAD, rows.map((c) => clientExportRow(c, last[c.id])));
};
const CLIENT_EXPORT_HEAD = ['Name', 'Type', 'Farm types', 'Governorate', 'Area', 'Key person', 'Title', 'Phone', 'Consultant', 'Classification',
  'Feed mill /month', 'Broiler /cycle', 'Layer /year', 'Breeder /year', 'Priority', 'Rep', 'Last visit', 'Address', 'Notes'];
const clientExportRow = (c, lv) => [c.name, segOf(c), farmsOf(c).join(', '), c.governorate, areaName(c.area_id), c.contact_person, c.contact_title, c.phone,
  c.consultant, c.classification, c.pot_feed_mill, c.pot_broiler, c.pot_layer, c.pot_breeder, c.potentiality, repName(c.rep_id), lv || '', c.address, c.notes];

// potential per activity, with the client's share of the total (managers only: reps only see their own clients)
function potCards(c) {
  const cards = POT_FIELDS.filter((f) => c[f.key] != null && c[f.key] !== '').map((f) => {
    const total = S.clients.reduce((t, x) => t + (+x[f.key] || 0), 0);
    const share = isManager() && total ? ` · ${(100 * c[f.key] / total).toFixed(1)}% of total` : '';
    return `<div class="pot-card"><span class="muted small">${f.label} ${f.unit}</span><b>${fmtNum(c[f.key])}</b><span class="muted small">${share.replace(/^ · /, '') || '&nbsp;'}</span></div>`;
  });
  return cards.length ? `<div class="pot-cards">${cards.join('')}</div>` : '';
}

// ---------- CLIENT DETAILS ----------
Pages.client = async (view, args) => {
  const c = byId(S.clients, args[0]);
  if (!c) { view.innerHTML = '<div class="empty">Client not found.</div>'; return; }
  setTitle(c.name, 'clients');
  const [visits, fus, comp] = await Promise.all([
    Data.list('visits', { eq: { client_id: c.id }, order: 'visit_date', desc: true }),
    Data.list('follow_ups', { eq: { client_id: c.id, status: 'Open' }, order: 'due_date' }),
    Data.list('competitor_entries', { eq: { client_id: c.id }, order: 'entry_date', desc: true }),
  ]);
  const canEdit = c.rep_id === S.me.id || isManager();
  view.innerHTML = `
    <div class="card">
      <div class="row-between"><h2>${esc(c.name)}</h2>${c.potentiality ? `<span class="pot ${c.potentiality.toLowerCase()}">${c.potentiality}</span>` : ''}</div>
      <div class="tags">${segTags(c)}</div>
      <div class="muted">${esc([c.governorate, areaName(c.area_id)].filter(Boolean).join(' · '))}</div>
      ${potCards(c)}
      <dl class="dl">
        <dt>Key person</dt><dd>${esc(c.contact_person || '—')}${c.contact_title ? ` <span class="muted">(${esc(c.contact_title)})</span>` : ''}</dd>
        ${c.consultant ? `<dt>Consultant</dt><dd>${esc(c.consultant)}</dd>` : ''}
        ${c.classification ? `<dt>Class</dt><dd>${esc(c.classification)}</dd>` : ''}
        <dt>Phone</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : '—'}</dd>
        <dt>Rep</dt><dd>${esc(repName(c.rep_id))}</dd>
        ${c.capacity ? `<dt>Capacity</dt><dd>${esc(c.capacity)}</dd>` : ''}
        ${c.address ? `<dt>Address</dt><dd>${esc(c.address)}</dd>` : ''}
        ${c.lat ? `<dt>Location</dt><dd><a target="_blank" rel="noopener" href="https://maps.google.com/?q=${c.lat},${c.lng}">Open in Google Maps ↗</a></dd>` : ''}
        ${c.notes ? `<dt>Notes</dt><dd class="pre">${esc(c.notes)}</dd>` : ''}
      </dl>
      <div class="row gap">
        <a class="btn primary block" href="#/visit/new?client=${c.id}">＋ Visit</a>
        <a class="btn block" href="#/competitor/new?client=${c.id}">⚑ Competitor</a>
        ${canEdit ? '<button class="btn block ghost" id="editC">Edit</button>' : ''}
      </div>
    </div>
    <section><h3>Open follow-ups</h3>${fus.map((f) => fuCard(f)).join('') || '<div class="empty">None.</div>'}</section>
    <section><h3>Visit history <span class="count">${visits.length}</span></h3>${visits.map((v) => `<div class="date-h">${fmtDate(v.visit_date)}</div>${visitRow(v)}`).join('') || '<div class="empty">No visits yet.</div>'}</section>
    ${comp.length ? `<section><h3>Competitor info</h3>${comp.map(compRow).join('')}</section>` : ''}`;
  bindFuActions(view, fus, () => route());
  if (canEdit) $('#editC').onclick = () => clientSheet(c, () => route());
  bindCompRows(view, comp);
};

// ---------- COMPETITORS ----------
function compRow(e) {
  return `<div class="item comp" data-ce="${e.id}"><div class="item-main">
    <div class="row-between"><b>${esc(cprodLabel(e.competitor_product_id))}</b>${e.price != null ? `<span class="price">${Number(e.price).toLocaleString()} <small>/${esc(e.unit || '')}</small></span>` : ''}</div>
    <div class="muted small">${fmtDate(e.entry_date)}${e.client_id ? ' · ' + esc(clientName(e.client_id)) : ''}${e.area_id ? ' · ' + esc(areaName(e.area_id)) : ''}${isManager() ? ' · ' + esc(repName(e.rep_id)) : ''}</div>
    ${e.notes ? `<div class="note">${esc(e.notes)}</div>` : ''}
  </div></div>`;
}
function bindCompRows(root, rows) {
  $$('[data-ce]', root).forEach((el) => (el.onclick = () => {
    const e = rows.find((x) => x.id === el.dataset.ce);
    if (!(e.rep_id === S.me.id || isAdmin())) return;
    sheet('Competitor entry', compRow(e), { submitLabel: 'Delete entry', danger: true,
      onSubmit: async () => { await Data.remove('competitor_entries', e.id); toast('Deleted'); route(); } });
  }));
}

// ---------- compare: search the whole market (competitors + ours) in one table ----------
const cmpPrice = (x) => (x.p.price != null && x.p.price !== '' ? +x.p.price : null);
function cmpItems(query, board) {
  const words = normKey(query.q || '').split(' ').filter(Boolean);
  let items = [];
  if (query.who !== 'ours') items = items.concat(S.competitor_products.map((p) => ({ p, ours: false, latest: (board[p.id] || {}).latest || null })));
  if (query.who !== 'comp') items = items.concat(S.products.filter((p) => p.active !== false).map((p) => ({ p, ours: true, latest: null })));
  items = items.filter(({ p }) => (!query.cat || sameKey(p.category, query.cat))
    && words.every((w) => normKey([p.name, p.category, p.family, p.sub_family, p.active_ingredient, p.company].join(' ')).includes(w)));
  const sort = query.sort || 'price';
  items.sort((a, b) => {
    if (sort === 'name') return a.p.name.localeCompare(b.p.name);
    if (sort === 'company') return (a.p.company || '').localeCompare(b.p.company || '') || a.p.name.localeCompare(b.p.name);
    const pa = cmpPrice(a), pb = cmpPrice(b);
    if (pa == null && pb == null) return a.p.name.localeCompare(b.p.name);
    if (pa == null) return 1;
    if (pb == null) return -1;
    return sort === 'price_desc' ? pb - pa : pa - pb;
  });
  return items;
}
function cpCompareHtml(query, board) {
  const items = cmpItems(query, board);
  const priced = items.map(cmpPrice).filter((x) => x != null);
  const lo = priced.length > 1 ? Math.min(...priced) : null, hi = priced.length > 1 ? Math.max(...priced) : null;
  const avg = priced.length ? priced.reduce((a, b) => a + b, 0) / priced.length : null;
  const fmt = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const sel = (name, cur, list) => `<select name="${name}">${list.map(([v, l]) => opt(v, l, (cur || '') === v)).join('')}</select>`;
  return `
    <form class="filters" id="cmpf">
      <input type="search" name="q" value="${esc(query.q || '')}" placeholder="Search: Newcastle, NSP, Feed additive, company… (Enter)" autocomplete="off">
      ${sel('cat', query.cat, [['', 'All categories'], ...pfCategories('competitor_products').map((c) => [c, c])])}
      ${sel('who', query.who, [['', 'Ours + competitors'], ['comp', 'Competitors only'], ['ours', 'Ours only']])}
      ${sel('sort', query.sort, [['', 'Price: low → high'], ['price_desc', 'Price: high → low'], ['name', 'Product name'], ['company', 'Company']])}
      <input type="hidden" name="tab" value="compare">
    </form>
    <div class="row-between list-head"><span class="muted">${items.length} product${items.length === 1 ? '' : 's'}${priced.length ? ` · avg price ${fmt(avg)}` : ''}${lo != null ? ` · ${fmt(lo)} – ${fmt(hi)}` : ''}</span>
      <button class="btn sm ghost" id="cmpCsv" ${items.length ? '' : 'disabled'}>⬇ Export Excel (CSV)</button></div>
    ${items.length ? `<div class="table-wrap"><table class="table cmp">
      <thead><tr><th>Product</th><th>Company</th><th>Category / family</th><th>Active ingredient</th><th>Dose</th><th>Price</th><th>Latest field price</th></tr></thead>
      <tbody>${items.map((x) => { const pr = cmpPrice(x); const cls = pr != null && pr === lo ? 'cmp-low' : pr != null && pr === hi ? 'cmp-high' : '';
        return `<tr class="${x.ours ? 'cmp-ours' : ''}"><td><b>${esc(x.p.name)}</b>${x.ours ? ' <span class="tag">Ours</span>' : ''}</td>
          <td>${esc(x.p.company || '—')}</td>
          <td>${esc(x.p.category || '—')}<div class="muted small">${esc([x.p.family, x.p.sub_family].filter(Boolean).join(' › '))}</div></td>
          <td>${esc(x.p.active_ingredient || '—')}</td><td>${esc(x.p.dose || '—')}</td>
          <td class="${cls}">${pr != null ? fmt(pr) : '—'}</td>
          <td>${x.latest ? `${fmt(x.latest.price)} /${esc(x.latest.unit || '')}<div class="muted small">${fmtDate(x.latest.entry_date)}</div>` : '—'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted small">Green = lowest price, red = highest, among the products listed. “Latest field price” is the last price a rep recorded in the field (last 90 days).</p>`
      : '<div class="empty">No products match. Try another word, or add products from the Products tab.</div>'}`;
}
function bindCompare(view, query, board) {
  const f = $('#cmpf', view);
  const apply = () => go('/competitors?' + new URLSearchParams([...new FormData(f)].filter(([, v]) => v)));
  $$('select', f).forEach((el) => (el.onchange = apply));
  f.onsubmit = (e) => { e.preventDefault(); apply(); };
  $('[name=q]', f).addEventListener('search', apply);
  $('#cmpCsv', view).onclick = () => downloadCSV('comparison.csv',
    ['Type', 'Product', 'Company', 'Category', 'Family', 'Sub-family', 'Active ingredient', 'Dose', 'Price', 'Latest field price', 'Latest field date'],
    cmpItems(query, board).map((x) => [x.ours ? 'Ours' : 'Competitor', x.p.name, x.p.company, x.p.category, x.p.family, x.p.sub_family, x.p.active_ingredient, x.p.dose, x.p.price, x.latest ? x.latest.price : '', x.latest ? x.latest.entry_date : '']));
}

// competitor products: grouped by category, searchable
const cpFilter = (query) => {
  const q = normKey(query.s || '');
  return S.competitor_products.filter((p) => !q || normKey([p.name, p.category, p.family, p.sub_family, p.active_ingredient, p.company, p.dose].join(' ')).includes(q));
};
// what the Export button downloads on each tab
function cpExportData(tab, query, rows, boardRows) {
  const prod = (id) => byId(S.competitor_products, id) || {};
  if (tab === 'products') return { file: 'competitor_products', what: 'products', head: ['Category', 'Family', 'Sub-family', 'Active ingredient', 'Product', 'Company', 'Dose', 'Price'],
    data: pfGroup(cpFilter(query), 'competitor_products').flatMap(([, rs]) => rs).map((p) => [p.category, p.family, p.sub_family, p.active_ingredient, p.name, p.company, p.dose, p.price]) };
  if (tab === 'board') return { file: 'price_board', what: 'products', head: ['Product', 'Company', 'Category', 'Latest price', 'Unit', 'Latest date', 'Min price', 'Max price', 'Mentions'],
    data: boardRows.map((b) => { const p = prod(b.id); return [p.name, p.company, p.category, b.latest ? b.latest.price : '', b.latest ? b.latest.unit : '', b.latest ? b.latest.entry_date : '',
      b.prices.length ? Math.min(...b.prices) : '', b.prices.length ? Math.max(...b.prices) : '', b.n]; }) };
  const list = query.prod ? rows.filter((e) => e.competitor_product_id === query.prod) : rows;
  return { file: 'competitor_entries', what: 'entries', head: ['Date', 'Product', 'Company', 'Category', 'Family', 'Price', 'Unit', 'Client', 'Area', 'Rep', 'Notes'],
    data: list.map((e) => { const p = prod(e.competitor_product_id); return [e.entry_date, p.name, p.company, p.category, p.family, e.price, e.unit, e.client_id ? clientName(e.client_id) : '', areaName(e.area_id), repName(e.rep_id), e.notes]; }) };
}
function cpProductsHtml(query) {
  const list = cpFilter(query);
  return `
    <button class="btn primary block" id="addCp">＋ Add competitor product</button>
    <input type="search" id="cpSearch" value="${esc(query.s || '')}" placeholder="Search product, family, company… (Enter)" autocomplete="off">
    ${pfGroup(list, 'competitor_products').map(([cat, rs]) => `<h4 class="date-h">${esc(cat)} <span class="count">${rs.length}</span></h4>
      ${rs.map((p) => `<div class="item slim" data-cp="${p.id}"><div class="item-main row-between"><span><b>${esc(p.name)}</b><div class="muted small">${esc(pfDetail(p))}</div></span>
        ${isManager() ? '<button class="btn sm ghost" data-a="editcp">Edit</button>' : ''}</div></div>`).join('')}`).join('') || '<div class="empty">No competitor products yet. Add the first one above.</div>'}`;
}

Pages.competitors = async (view, args, query) => {
  setTitle('Competitors');
  const tab = query.tab || 'products';
  if (tab === 'products' || tab === 'compare') await loadLookups();
  const days = +(query.days || 90);
  const q = { gte: { entry_date: addDays(today(), -days + 1) }, order: 'entry_date', desc: true };
  let rows = await Data.list('competitor_entries', q);
  if (query.cat) rows = rows.filter((e) => sameKey((byId(S.competitor_products, e.competitor_product_id) || {}).category, query.cat));
  if (query.prod) rows = rows.filter((e) => e.competitor_product_id === query.prod);
  if (query.area) rows = rows.filter((e) => e.area_id === query.area);

  // price board: one line per competitor product
  const board = {};
  rows.forEach((e) => {
    const b = (board[e.competitor_product_id] = board[e.competitor_product_id] || { id: e.competitor_product_id, n: 0, prices: [], latest: null });
    b.n++;
    if (e.price != null) { b.prices.push(+e.price); if (!b.latest) b.latest = e; }
  });
  const boardRows = Object.values(board).sort((a, b) => cprodLabel(a.id).localeCompare(cprodLabel(b.id)));

  view.innerHTML = `
    <div class="tabs">${[['products', 'Products'], ['compare', 'Compare'], ['board', 'Price board'], ['entries', 'All entries']].map(([k, l]) => `<a class="${k === tab ? 'on' : ''}" href="#/competitors?${new URLSearchParams({ ...query, tab: k })}">${l}</a>`).join('')}</div>
    <form class="filters" id="cpf" ${tab === 'products' || tab === 'compare' ? 'hidden' : ''}>
      <select name="days">${[[30, 'Last 30 days'], [90, 'Last 90 days'], [180, 'Last 6 months'], [365, 'Last year']].map(([d, l]) => opt(d, l, d === days)).join('')}</select>
      <select name="cat">${opt('', 'All categories', !query.cat)}${pfCategories('competitor_products').map((c) => opt(c, c, sameKey(c, query.cat))).join('')}</select>
      <select name="area">${options(S.areas, query.area, { blank: 'All areas' })}</select>
      <input type="hidden" name="tab" value="${tab}">
    </form>
    ${tab === 'compare' ? '' : '<div class="row-between list-head"><span class="muted" id="cpCount"></span><button class="btn sm ghost" id="cpExport">⬇ Export Excel (CSV)</button></div>'}
    ${tab === 'products' ? cpProductsHtml(query) : tab === 'compare' ? cpCompareHtml(query, board) : tab === 'board' ? (boardRows.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Competitor product</th><th>Latest price</th><th>Min–Max</th><th>Mentions</th></tr></thead>
        <tbody>${boardRows.map((b) => `<tr data-prod="${b.id}">
          <td><b>${esc(cprodLabel(b.id))}</b></td>
          <td>${b.latest ? `${Number(b.latest.price).toLocaleString()} /${esc(b.latest.unit || '')}<div class="muted small">${fmtDate(b.latest.entry_date)}</div>` : '—'}</td>
          <td>${b.prices.length ? `${Math.min(...b.prices).toLocaleString()} – ${Math.max(...b.prices).toLocaleString()}` : '—'}</td>
          <td>${b.n}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">Tap a product to see all its entries.</p>` : '<div class="empty">No competitor info in this period.</div>')
      : (query.prod ? `<div class="chip on">${esc(cprodLabel(query.prod))} <a href="#/competitors?${new URLSearchParams({ ...query, prod: '' })}">✕</a></div>` : '') +
        (rows.map(compRow).join('') || '<div class="empty">No entries.</div>')}
    ${tab === 'products' || tab === 'compare' ? '' : '<a class="fab" href="#/competitor/new" aria-label="Add competitor info">＋</a>'}`;
  const f = $('#cpf');
  $$('select', f).forEach((el) => (el.onchange = () => go('/competitors?' + new URLSearchParams([...new FormData(f)].filter(([, v]) => v)))));
  $$('[data-prod]', view).forEach((tr) => (tr.onclick = () => go('/competitors?' + new URLSearchParams({ ...query, tab: 'entries', prod: tr.dataset.prod }))));
  bindCompRows(view, rows);
  if (tab === 'compare') bindCompare(view, query, board);
  else {
    const ex = cpExportData(tab, query, rows, boardRows);
    $('#cpCount', view).textContent = `${ex.data.length} ${ex.what}`;
    $('#cpExport', view).disabled = !ex.data.length;
    $('#cpExport', view).onclick = () => downloadCSV(`${ex.file}_${today()}.csv`, ex.head, ex.data);
  }
  if (tab === 'products') {
    $('#addCp', view).onclick = () => pfSheet('competitor_products', null, () => route());
    $$('[data-a="editcp"]', view).forEach((b) => (b.onclick = () => pfSheet('competitor_products', byId(S.competitor_products, b.closest('[data-cp]').dataset.cp), () => route())));
    $('#cpSearch', view).addEventListener('search', (e) => go('/competitors?' + new URLSearchParams({ tab: 'products', s: e.target.value.trim() })));
  }
};

Pages.competitor = async (view, args, query) => {
  setTitle('Competitor info', 'competitors');
  const myClients = S.clients.filter((c) => isManager() || c.rep_id === S.me.id);
  const pre = byId(S.clients, query.client);
  view.innerHTML = `
  <form id="cf" class="form">
    <p class="muted small">Record what competitors are selling in the field — product, price, who is buying.</p>
    ${field('Competitor product *', `<select name="cprod_id" required>${opt('', '— Select —', true)}${pfGroup(S.competitor_products, 'competitor_products').map(([cat, rs]) => `<optgroup label="${esc(cat)}">${rs.map((p) => opt(p.id, p.name + (p.company ? ' — ' + p.company : ''), false)).join('')}</optgroup>`).join('')}${opt('__new', '＋ New product…', false)}</select>`)}
    <div id="newProd" hidden>${pfFields('competitor_products')}</div>
    <div class="grid2">
      ${field('Price', '<input name="price" type="number" step="any" inputmode="decimal" placeholder="optional">')}
      ${field('Unit', `<select name="unit">${UNITS.map((u) => opt(u, 'per ' + u, u === 'kg')).join('')}</select>`)}
    </div>
    ${field('Client (where you heard it)', `<select name="client_id">${opt('', '— none —', !pre)}${myClients.map((c) => opt(c.id, c.name, pre && c.id === pre.id)).join('')}</select>`)}
    ${field('Area', `<select name="area_id">${options(S.areas, pre ? pre.area_id : null, { blank: '—' })}</select>`)}
    ${field('Date', `<input type="date" name="entry_date" value="${today()}" max="${today()}">`)}
    ${field('Notes', '<textarea name="notes" rows="3" placeholder="Payment terms, quality complaints, volumes…"></textarea>')}
    <button class="btn primary block big" type="submit">Save</button>
    <label class="switch"><input type="checkbox" name="another"> <span>Add another after saving</span></label>
  </form>`;
  const form = $('#cf');
  const prodSel = form.cprod_id;
  pfBind($('#newProd'), 'competitor_products');
  prodSel.onchange = () => { $('#newProd').hidden = prodSel.value !== '__new'; };
  form.client_id.onchange = () => { const c = byId(S.clients, form.client_id.value); if (c && c.area_id) form.area_id.value = c.area_id; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      let prodId = val(fd, 'cprod_id');
      if (prodId === '__new') {
        const pdata = pfRead($('#newProd'), { table: 'competitor_products', dupCheck: false });
        const ex = S.competitor_products.find((p) => sameKey(p.name, pdata.name) && sameKey(p.company, pdata.company));
        if (ex) prodId = ex.id;
        else { const saved = await Data.insert('competitor_products', pdata); S.competitor_products.push(saved); prodId = saved.id; }
      }
      const price = val(fd, 'price');
      await Data.insert('competitor_entries', {
        rep_id: S.me.id, competitor_product_id: prodId, client_id: val(fd, 'client_id'), area_id: val(fd, 'area_id'),
        entry_date: val(fd, 'entry_date') || today(), price: price == null ? null : +price, unit: val(fd, 'unit'), notes: val(fd, 'notes'),
      });
      toast('Competitor info saved ✓');
      if (fd.get('another')) route(); else go('/competitors?tab=entries');
    } catch (err) { toast(errMsg(err), 'err'); btn.disabled = false; }
  };
};
