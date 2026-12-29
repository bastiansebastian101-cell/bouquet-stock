'use strict';

/* ---------- Small helpers ---------- */

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('#app'), dialog = $('#dialog'), toastBox = $('#toast');

// Builds HTML. Every inserted value is escaped unless it was itself built with h``.
class Html { constructor(value) { this.value = value; } toString() { return this.value; } }
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const toHtml = (v) => (v instanceof Html ? v.value : Array.isArray(v) ? v.map(toHtml).join('') : v == null || v === false ? '' : escape(v));
const h = (parts, ...values) => new Html(parts.reduce((out, part, i) => out + toHtml(values[i - 1]) + part));

const ICONS = {
  overview: 'M4 20V10M10 20V4M16 20v-7M21 20H3', training: 'M3 8l9-4 9 4-9 4-9-4zM7 10v5c2 2 8 2 10 0v-5M21 8v6',
  places: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  records: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
};
const icon = (name) => h`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

const money = (n) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'cs-CZ').format(n) + '\u00a0Kč';
const showDate = (s) => (s ? `${+s.slice(8, 10)}. ${+s.slice(5, 7)}. ${s.slice(0, 4)}` : '');
const showDateTime = (s) => (s ? `${showDate(s)} ${s.slice(11, 16)}` : '');
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayFrom = (s) => addDays(s, (8 - new Date(s + 'T00:00:00Z').getUTCDay()) % 7);
const nowInPrague = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(' ', 'T');
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const digits = (s) => String(s ?? '').replace(/[^\d+]/g, '');
const tel = (phone) => phone && h`<a class="tel" href="tel:${digits(phone)}">${icon('records')}${phone}</a>`;
const tag = (status) => h`<span class="tag ${status}">${t('s_' + status)}</span>`;
const mapUrl = (address) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address);

let toastTimer;
function toast(message, bad = false) {
  const box = toastBox;
  // An open dialog covers the rest of the page, so the message has to be inside it.
  (dialog.open ? dialog : document.body).append(box);
  box.textContent = message;
  box.className = bad ? 'on bad' : 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; }, bad ? 6000 : 3000);
}
const errorText = (e) => t('e_' + (TEXTS['e_' + e.code] ? e.code : 'server'));

/* ---------- Server ---------- */

class ServerError extends Error { constructor(code, field) { super(code); this.code = code; this.field = field; } }

async function api(method, path, body) {
  const isFile = body instanceof Blob;
  let response;
  try {
    response = await fetch(path, {
      method, headers: { 'X-App': 'navazano', ...(body && !isFile ? { 'Content-Type': 'application/json' } : {}) },
      body: body && !isFile ? JSON.stringify(body) : body,
    });
  } catch { throw new ServerError('offline'); }
  const data = await response.json().catch(() => ({ error: 'server' }));
  if (response.ok) return data;
  if (data.error === 'login' && state) { state = null; dialog.close(); render(); toast(t('e_login'), true); }
  throw new ServerError(data.error, data.field);
}

/* ---------- State ---------- */

let state = null; // Everything the server lets this user see
const PAGE = 100;
const view = {
  tab: null, records: 'follow', orders: 'list', monday: null, selected: new Set(), limit: PAGE,
  places: { q: '', type: '', status: '', seller: '' }, recordFilter: { q: '', status: '', seller: '' }, orderFilter: { q: '', status: '', seller: '' },
};
const owner = () => state.user.role === 'owner';
const find = (list, id) => state[list].find((x) => x.id === Number(id));
const sellerName = (id) => (id === state.user.id ? state.user.name : state.sellers?.find((s) => s.id === id)?.name ?? '');
const flagged = () => (owner() ? state.orders.filter((o) => o.flag) : []);

async function load() {
  state = await api('GET', '/api/state');
  const known = new Set(state.places.map((p) => p.id));
  for (const id of view.selected) if (!known.has(id)) view.selected.delete(id);
  const tabs = tabList();
  if (!tabs.includes(view.tab)) view.tab = tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : tabs[0];
  render();
}

// Looks for news every 15 seconds, so new orders and newly assigned places appear by themselves.
async function checkNews() {
  if (!state || document.hidden || dialog.open) return;
  try {
    const { revision } = await api('GET', '/api/pulse');
    const typing = app.contains(document.activeElement) && document.activeElement.matches('input, select');
    const playing = [...app.querySelectorAll('video')].some((v) => !v.paused) || document.activeElement?.tagName === 'IFRAME';
    if (!state || revision === state.revision || dialog.open || typing || playing) return;
    const before = new Set(flagged().map((o) => o.id));
    await load();
    const added = flagged().find((o) => !before.has(o.id));
    if (added) toast(`${t('new_orders')}: ${added.place_name}`);
  } catch { /* Offline: try again next time */ }
}
setInterval(checkNews, 15000);
document.addEventListener('visibilitychange', checkNews);

/* ---------- Page frame ---------- */

const tabList = () => (owner() ? ['overview', 'orders', 'records', 'places', 'training'] : ['training', 'places', 'records', 'orders']);

function render() {
  document.documentElement.lang = lang;
  if (!state) { document.title = 'navazano.cz'; app.innerHTML = loginPage(); return; }
  const news = flagged().length;
  document.title = (news ? `(${news}) ` : '') + 'navazano.cz';
  const late = state.follow_ups.filter((id) => find('records', id).follow_up <= state.today).length;
  const counts = { orders: news && h`<span class="count">${news}</span>`, records: late && h`<span class="count late">${late}</span>` };
  const pages = { overview: overviewPage, training: trainingPage, places: placesPage, records: recordsPage, orders: ordersPage };
  app.innerHTML = h`
    <header class="top"><div class="top-in">
      <div class="brand"><img src="/logo.svg" alt="">navazano.cz</div>
      <button data-do="lang" lang="${lang === 'cs' ? 'en' : 'cs'}" aria-label="${lang === 'cs' ? 'English' : 'Česky'}"><span class="wide">${lang === 'cs' ? 'English' : 'Česky'}</span><span class="narrow">${lang === 'cs' ? 'EN' : 'CZ'}</span></button>
      <button class="user" data-do="account" aria-label="${t('account')}: ${state.user.name}"><span class="user-name">${state.user.name}</span></button>
    </div></header>
    <nav class="tabs">${tabList().map((tab) => h`<button data-do="tab" data-tab="${tab}" ${view.tab === tab ? new Html('aria-current="page"') : ''}>${icon(tab)}<span>${t('tab_' + tab)}</span>${counts[tab] || ''}</button>`)}</nav>
    <main>${view.tab === 'overview' || view.tab === 'orders' ? '' : newsLine()}${pages[view.tab]()}</main>`;
}

const loginPage = () => h`<div class="login">
  <div class="login-brand">
    <div class="login-top"><button class="lang" data-do="lang">${lang === 'cs' ? 'English' : 'Česky'}</button></div>
    <img src="/logo.svg" alt=""><strong>navazano.cz</strong><span>${t('seller_area')}</span>
  </div>
  <form id="login" novalidate>
    <h1>${t('login_title')}</h1>
    <div class="field"><label for="login-name">${t('login_name')}</label><input id="login-name" name="name" autocomplete="username" autocapitalize="words" autocorrect="off" spellcheck="false" required></div>
    <div class="field"><label for="login-password">${t('password')}</label>
      <div class="with-button"><input id="login-password" name="password" type="password" autocomplete="current-password" required><button type="button" data-do="peek">${t('show')}</button></div></div>
    <p class="error" role="alert"></p>
    <button class="primary">${t('login_button')}</button>
    <p class="hint">${t('login_help')}</p>
  </form></div>`;

const newsLine = () => flagged().length > 0 && h`<div class="new-orders"><div class="head"><strong>${t('new_orders_n', { n: flagged().length })}</strong><button class="primary small" data-do="tab" data-tab="orders">${t('view')}</button></div></div>`;

const newsBox = () => flagged().length > 0 && h`<section class="new-orders no-print">
  <div class="head"><h2>${t('new_orders')} <span class="count">${flagged().length}</span></h2>${flagged().length > 1 && h`<button class="small" data-do="seen-all">${t('mark_all_seen')}</button>`}</div>
  <ul class="stack">${flagged().map((o) => h`<li><div><span class="flag ${o.flag}">${t('flag_' + o.flag)}</span> <strong>${o.place_name}</strong><br>
    ${t(o.package)} × ${o.bouquets}, ${money(o.weekly)} ${t('weekly').toLowerCase()}, ${t('s_' + o.status).toLowerCase()}<br><span class="soft small">${sellerName(o.seller_id)}, ${showDateTime(o.updated_at)}</span></div>
    <div class="buttons"><button class="small" data-do="edit-order" data-id="${o.id}">${t('view')}</button><button class="small primary" data-do="seen" data-id="${o.id}">${t('mark_seen')}</button></div></li>`)}</ul></section>`;

/* ---------- Lists ---------- */

const filterSelect = (group, name, first, options) => h`<select data-filter="${group}.${name}" aria-label="${first}"><option value="">${first}</option>${options.map(([value, label]) => h`<option value="${value}" ${view[group][name] === String(value) ? new Html('selected') : ''}>${label}</option>`)}</select>`;
const searchBox = (group) => h`<input class="search" type="search" data-filter="${group}.q" value="${view[group].q}" placeholder="${t('search')}" aria-label="${t('search')}">`;
const statusOptions = (list) => list.map((s) => [s, t('s_' + s)]);
const sellerOptions = () => state.sellers.map((s) => [s.id, s.name]);
const RECORD_STATUSES = ['follow_up', 'callback', 'sample_booked', 'closed', 'not_interested', 'no_answer'];
const ORDER_STATUSES = ['sample', 'active', 'paused', 'cancelled'];
const PACKAGES = ['cafe', 'restaurant', 'hotel', 'premium'];

function filtered(rows, filter, fields) {
  const q = plain(filter.q).trim(), qDigits = /^[+\d\s]+$/.test(filter.q) && digits(filter.q);
  return rows.filter((r) => (!filter.type || r.type === filter.type) && (!filter.status || r.status === filter.status)
    && (!filter.seller || (filter.seller === 'none' ? !r.seller_id : r.seller_id === Number(filter.seller)))
    && (!q || fields.some((f) => plain(r[f]).includes(q)) || (qDigits && digits(r.phone).includes(qDigits))));
}
const cell = (label, content, cls = '') => h`<td class="${cls} ${content ? '' : 'blank'}" data-label="${label}"><div>${content}</div></td>`;
const more = (total) => total > view.limit && h`<button data-do="more">${t('more')} (${total - view.limit})</button>`;
const nothing = (all, text, button) => h`<div class="card empty"><p>${all ? t('no_match') : text}</p>${!all && button}</div>`;

/* Places */

function placesPage() {
  const f = view.places;
  return h`<div class="head"><h1>${t(owner() ? 'places_title_owner' : 'places_title')}</h1>
      ${owner() && h`<div class="buttons"><button data-do="import">${t('import')}</button><button class="primary" data-do="add-place">${t('add_place')}</button></div>`}</div>
    <div class="filters">${searchBox('places')}
      ${filterSelect('places', 'type', t('all_types'), ['hotel', 'restaurant', 'cafe', 'other'].map((x) => [x, t(x)]))}
      ${filterSelect('places', 'status', t('all_statuses'), statusOptions(['new', ...RECORD_STATUSES]))}
      ${owner() && filterSelect('places', 'seller', t('all_sellers'), [['none', t('unassigned')], ...sellerOptions()])}</div>
    <div id="list" class="stack">${placesList()}</div>`;
}
const shownPlaces = () => filtered(state.places, view.places, ['name', 'address', 'contact', 'note']);
function placesList() {
  const rows = shownPlaces(), own = owner();
  if (!rows.length) return nothing(state.places.length, t(own ? 'no_places' : 'no_places_seller'));
  return h`<div class="table"><table><thead><tr>${own && h`<th><input type="checkbox" data-do="select-all" aria-label="${t('select_all')}"></th>`}
    <th>${t('place')}</th><th>${t('type')}</th><th>${t('address')}</th><th>${t('phone')}</th><th>${t('contact_person')}</th><th>${t('status')}</th>${own && h`<th>${t('seller')}</th>`}<th><span hidden>${t('actions')}</span></th></tr></thead>
    <tbody>${rows.slice(0, view.limit).map((p) => h`<tr>
      ${own && h`<td><input type="checkbox" data-do="select" data-id="${p.id}" aria-label="${p.name}" ${view.selected.has(p.id) ? new Html('checked') : ''}></td>`}
      <td class="first"><div><span class="name">${p.name}</span>${p.note && h`<div class="soft small">${p.note}</div>`}</div></td>
      ${cell(t('type'), t(p.type))}${cell(t('address'), p.address && h`<a href="${mapUrl(p.address)}" target="_blank" rel="noopener">${p.address}</a>`)}${cell(t('phone'), tel(p.phone))}${cell(t('contact_person'), p.contact)}${cell(t('status'), tag(p.status))}
      ${own && cell(t('seller'), p.seller_id ? sellerName(p.seller_id) : h`<span class="soft">${t('unassigned')}</span>`)}
      <td><div class="buttons">${p.phone && h`<a class="button small only-phone" href="tel:${digits(p.phone)}">${t('call')}</a>`}<button class="small primary" data-do="add-record" data-place="${p.id}">${t('record_call')}</button>${own && h`<button class="small" data-do="edit-place" data-id="${p.id}">${t('edit')}</button>`}</div></td></tr>`)}</tbody></table></div>
    ${more(rows.length)}
    ${own && view.selected.size > 0 && h`<div class="bulk"><strong>${t('selected', { n: view.selected.size })}</strong>
      <select id="bulk-seller" aria-label="${t('assign_to')}"><option value="">${t('unassigned')}</option>${state.sellers.filter((s) => s.active).map((s) => h`<option value="${s.id}">${s.name}</option>`)}</select>
      <button class="primary" data-do="assign">${t('assign')}</button><button data-do="select-shown">${t('select_all')}</button><button data-do="select-none">${t('clear')}</button></div>`}`;
}

/* Call records */

function recordsPage() {
  const follow = view.records === 'follow';
  return h`<div class="head"><h1>${t('records_title')}</h1><button class="primary" data-do="add-record">${t('add_record')}</button></div>
    <div><div class="switch"><button data-do="records-view" data-view="follow" aria-pressed="${follow}">${t('follow_ups')} (${state.follow_ups.length})</button><button data-do="records-view" data-view="all" aria-pressed="${!follow}">${t('all_records')} (${state.records.length})</button></div></div>
    ${!follow && h`<div class="filters">${searchBox('recordFilter')}${filterSelect('recordFilter', 'status', t('all_statuses'), statusOptions(RECORD_STATUSES))}${owner() && filterSelect('recordFilter', 'seller', t('all_sellers'), [[state.user.id, state.user.name], ...sellerOptions()])}</div>`}
    <div id="list" class="stack">${follow ? followList() : recordsList()}</div>`;
}
function recordsList() {
  const rows = filtered(state.records, view.recordFilter, ['place_name', 'person', 'said', 'note']);
  if (!rows.length) return nothing(state.records.length, t('no_records'));
  return h`${recordTable(rows.slice(0, view.limit))}${more(rows.length)}`;
}
function followList() {
  const rows = state.follow_ups.map((id) => find('records', id)).sort((a, b) => (a.follow_up < b.follow_up ? -1 : 1));
  if (!rows.length) return h`<div class="card empty"><p>${t('no_follow_ups')}</p></div>`;
  const groups = [['overdue', rows.filter((r) => r.follow_up < state.today)], ['due_today', rows.filter((r) => r.follow_up === state.today)], ['upcoming', rows.filter((r) => r.follow_up > state.today)]];
  return groups.filter(([, list]) => list.length).map(([key, list]) => h`<h2>${t(key)} <span class="count ${key === 'upcoming' ? '' : 'late'}">${list.length}</span></h2>${recordTable(list, true)}`);
}
const recordTable = (rows, follow) => h`<div class="table"><table><thead><tr><th>${t(follow ? 'follow_up_date' : 'date')}</th><th>${t('place')}</th><th>${t('phone')}</th><th>${t('person')}</th><th>${t('said')}</th><th>${t('status')}</th>${owner() && h`<th>${t('seller')}</th>`}<th><span hidden>${t('actions')}</span></th></tr></thead>
  <tbody>${rows.map((r) => h`<tr>
    ${cell(t(follow ? 'follow_up_date' : 'date'), follow ? h`<strong>${showDate(r.follow_up)}</strong>` : h`${showDateTime(r.called_at)}${!r.called && h`<div class="soft small">${t('not_called')}</div>`}`)}
    <td class="first"><span class="name">${r.place_name}</span></td>${cell(t('phone'), tel(r.phone))}${cell(t('person'), r.person)}
    ${cell(t('said'), (r.said || r.note) && h`${r.said}${r.note && h`<div class="soft small">${r.note}</div>`}`)}
    ${cell(t('status'), h`${tag(r.status)}${r.sample_at && h`<div class="small">${showDateTime(r.sample_at)}</div>`}${r.package && h`<div class="small">${t(r.package)}</div>`}${!follow && r.follow_up && h`<div class="soft small">${t('follow_up_date')}: ${showDate(r.follow_up)}</div>`}`)}
    ${owner() && cell(t('seller'), sellerName(r.seller_id))}
    <td><div class="buttons">${follow && h`<button class="small primary" data-do="add-record" data-from="${r.id}">${t('record_call')}</button>`}<button class="small" data-do="edit-record" data-id="${r.id}">${t('edit')}</button></div></td></tr>`)}</tbody></table></div>`;

/* Orders */

function ordersPage() {
  const monday = owner() && view.orders === 'monday';
  return h`${newsBox()}<div class="head no-print"><h1>${t('orders_title')}</h1><button class="primary" data-do="add-order">${t('add_order')}</button></div>
    ${owner() ? h`<div class="no-print"><div class="switch"><button data-do="orders-view" data-view="list" aria-pressed="${!monday}">${t('order_list')} (${state.orders.length})</button><button data-do="orders-view" data-view="monday" aria-pressed="${monday}">${t('monday_list')}</button></div></div>`
      : h`<dl class="money"><div class="key"><dt>${t('my_commission')}<br><span class="small">${t('active_only')}</span></dt><dd class="num">${money(state.totals.commission)}</dd></div><div><dt>${t('active_customers')}</dt><dd class="num">${state.totals.customers}</dd></div><div><dt>${t('sales_closed')}</dt><dd class="num">${state.totals.closed}</dd></div></dl>`}
    ${monday ? mondayPage() : h`<div class="filters">${searchBox('orderFilter')}${filterSelect('orderFilter', 'status', t('all_statuses'), statusOptions(ORDER_STATUSES))}${owner() && filterSelect('orderFilter', 'seller', t('all_sellers'), [[state.user.id, state.user.name], ...sellerOptions()])}</div><div id="list" class="stack">${ordersList()}</div>`}`;
}
function ordersList() {
  const rows = filtered(state.orders, view.orderFilter, ['place_name', 'contact', 'address', 'email', 'note']), own = owner();
  if (!rows.length) return nothing(state.orders.length, t('no_orders'));
  return h`<div class="table"><table><thead><tr><th>${t('customer')}</th><th>${t('contact_person')}</th><th>${t('package')}</th><th class="r">${t('weekly')}</th><th class="r">${t('monthly')}</th><th class="r">${t('commission_month')}</th><th>${t('monday_list')}</th><th>${t('status')}</th>${own && h`<th>${t('seller')}</th>`}<th><span hidden>${t('actions')}</span></th></tr></thead>
    <tbody>${rows.slice(0, view.limit).map((o) => h`<tr class="${o.flag ? 'new' : ''}">
      <td class="first"><div>${o.flag && h`<span class="flag ${o.flag}">${t('flag_' + o.flag)}</span> `}<span class="name">${o.place_name}</span><div class="soft small">${o.address}</div></div></td>
      ${cell(t('contact_person'), h`${o.contact}<br>${tel(o.phone)}`)}${cell(t('package'), h`${t(o.package)}&nbsp;×&nbsp;${o.bouquets}`)}
      ${cell(t('weekly'), money(o.weekly), 'r num')}${cell(t('monthly'), money(o.monthly), 'r num')}${cell(t('commission_month'), h`<strong>${money(o.commission)}</strong>`, 'r num')}
      ${cell(t('monday_list'), h`${o.delivery_time}${o.delivery_place && ', ' + o.delivery_place}<div class="soft small">${t('start_date')}: ${showDate(o.start_date)}</div>`)}${cell(t('status'), tag(o.status))}${own && cell(t('seller'), sellerName(o.seller_id))}
      <td><div class="buttons"><button class="small" data-do="edit-order" data-id="${o.id}">${t('edit')}</button></div></td></tr>`)}</tbody></table></div>${more(rows.length)}`;
}

const samePlace = (a, b) => (a.place_id && a.place_id === b.place_id) || plain(a.place_name).trim() === plain(b.place_name).trim();
function mondayPage() {
  const day = (view.monday ??= mondayFrom(state.today));
  const active = state.orders.filter((o) => o.status === 'active' && o.start_date <= day);
  const samples = state.orders.filter((o) => o.status === 'sample' && mondayFrom(o.start_date) === day);
  // Samples agreed on a call count too, unless an order for that place already covers them or a later call changed the plan.
  const booked = state.records.filter((r, i) => r.status === 'sample_booked' && r.sample_at.slice(0, 10) === day
    && !state.orders.some((o) => samePlace(o, r) && (o.status === 'active' || o.status === 'sample'))
    && !state.records.slice(0, i).some((later) => samePlace(later, r) && ['sample_booked', 'not_interested'].includes(later.status)));
  const calls = booked.map((r) => ({ ...r, from_call: true, contact: r.person, bouquets: 1, delivery_time: r.sample_at.slice(11), delivery_place: '', address: find('places', r.place_id)?.address ?? '' }));
  const stops = [...active, ...samples.map((o) => ({ ...o, free: true })), ...calls.map((o) => ({ ...o, free: true }))];
  const times = Map.groupBy ? Map.groupBy(stops, (s) => s.delivery_time) : stops.reduce((m, s) => m.set(s.delivery_time, [...(m.get(s.delivery_time) ?? []), s]), new Map());
  return h`<div class="card stack"><div class="week"><button class="no-print" data-do="week" data-days="-7" aria-label="${t('previous')}">‹</button><strong>${t('monday')} ${showDate(day)}</strong><button class="no-print" data-do="week" data-days="7" aria-label="${t('next')}">›</button></div>
      <div class="head"><p class="soft">${t('stops', { n: stops.length })}, ${t('bouquets_n', { n: stops.reduce((n, s) => n + s.bouquets, 0) })}</p>${stops.length > 0 && h`<button class="small no-print" data-do="print">${t('print')}</button>`}</div></div>
    ${!stops.length && h`<div class="card empty"><p>${t('no_deliveries')}</p></div>`}
    ${[...times].sort(([a], [b]) => (a < b ? -1 : 1)).map(([time, list]) => h`<section class="stack"><h2 class="route-time num">${time}</h2>
      ${list.sort((a, b) => a.address.localeCompare(b.address, 'cs', { numeric: true })).map((s) => h`<article class="card stop">
        <div class="line"><strong class="name">${s.place_name}</strong>${s.free && h`<span class="flag">${t('free_samples')}</span>`}</div>
        <div class="line"><span class="what">${s.package ? t(s.package) + ' ' : ''}× ${s.bouquets}</span><span class="soft">${s.free ? t(s.from_call ? 'from_call' : 'first_delivery') : mondayFrom(s.start_date) === day ? t('first_delivery') : t('take_old')}</span></div>
        <div>${s.address ? h`<a href="${mapUrl(s.address)}" target="_blank" rel="noopener">${s.address}</a>` : ''}${s.delivery_place && h`${s.address && ', '}<strong>${s.delivery_place}</strong>`}</div>
        <div class="line">${s.contact && h`<span>${s.contact}</span>`}${tel(s.phone)}</div>${s.note && h`<p class="soft small">${s.note}</p>`}</article>`)}</section>`)}`;
}

/* Overview */

function overviewPage() {
  const x = state.totals;
  const tiles = [['sellers', state.sellers.filter((s) => s.active).length], ['calls_made', x.calls], ['need_follow', state.follow_ups.length], ['samples_booked', x.samples], ['sales_closed', x.closed], ['active_customers', x.customers]];
  return h`${newsBox()}<h1>${t('overview_title')}</h1>
    ${state.has_sample && h`<div class="notice"><p>${t('sample_banner')}</p><button data-do="delete-sample">${t('sample_delete')}</button></div>`}
    <dl class="money"><div><dt>${t('weekly_revenue')}</dt><dd class="num">${money(x.weekly)}</dd></div><div><dt>${t('monthly_revenue')}</dt><dd class="num">${money(x.monthly)}</dd></div><div class="key"><dt>${t('commission_total')}</dt><dd class="num">${money(x.commission)}</dd></div></dl>
    <dl class="totals">${tiles.map(([key, value]) => h`<div><dt>${t(key)}</dt><dd class="num">${value}</dd></div>`)}</dl>
    <div class="head"><h2>${t('sellers')}</h2><button class="primary" data-do="add-seller">${t('add_seller')}</button></div>
    ${!state.sellers.length ? h`<div class="card empty"><p>${t('no_sellers')}</p></div>` : h`<div class="table"><table><thead><tr><th>${t('seller')}</th>${['places', 'calls', 'records', 'samples', 'closed', 'orders'].map((c) => h`<th class="r">${t('c_' + c)}</th>`)}<th class="r">${t('commission_month')}</th><th>${t('last_activity')}</th><th><span hidden>${t('actions')}</span></th></tr></thead>
      <tbody>${state.sellers.map((s) => h`<tr><td class="first"><div><span class="name">${s.name}</span>${!s.active && h` <span class="soft small">(${t('removed')})</span>`}${s.phone && h`<br>${tel(s.phone)}`}</div></td>
        ${['places', 'calls', 'records', 'samples', 'closed', 'orders'].map((c) => cell(t('c_' + c), String(s[c]), 'r num'))}${cell(t('commission_month'), h`<strong>${money(s.commission)}</strong>`, 'r num')}${cell(t('last_activity'), s.last_activity ? showDateTime(s.last_activity) : t('never'))}
        <td><div class="buttons wrap">${s.active ? h`<button class="small" data-do="edit-seller" data-id="${s.id}">${t('edit')}</button><button class="small" data-do="reset-password" data-id="${s.id}">${t('reset_password')}</button><button class="small danger" data-do="remove-seller" data-id="${s.id}">${t('remove_seller')}</button>` : h`<button class="small" data-do="restore-seller" data-id="${s.id}">${t('restore')}</button>`}</div></td></tr>`)}</tbody></table></div>`}
    <section class="card stack"><h2>${t('export_title')}</h2><p class="soft">${t('export_text')}</p>
      ${[['orders', 'orders_title'], ['records', 'records_title'], ['places', 'places_title_owner'], ['sellers', 'sellers']].map(([what, title]) => h`<div class="head"><h3>${t(title)}</h3><div class="buttons"><a class="button small" href="/api/export/${what}.xlsx?lang=${lang}" download>Excel</a><a class="button small" href="/api/export/${what}.csv?lang=${lang}" download>CSV</a></div></div>`)}
      <div><a class="button" href="/api/backup" download>${t('backup')}</a></div></section>`;
}

/* Training */

function player(v) {
  if (v.file) return h`<video class="video" src="/media/${v.id}#t=0.1" controls playsinline preload="metadata"></video>`;
  const youtube = /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/.exec(v.url)?.[1];
  const vimeo = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+)|\?(?:.*&)?h=(\w+))?/.exec(v.url);
  if (youtube) return h`<iframe class="video" src="https://www.youtube-nocookie.com/embed/${youtube}" title="${v.title}" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>`;
  if (vimeo) return h`<iframe class="video" src="https://player.vimeo.com/video/${vimeo[1]}${vimeo[2] || vimeo[3] ? '?h=' + (vimeo[2] || vimeo[3]) : ''}" title="${v.title}" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(v.url)) return h`<video class="video" src="${v.url}" controls playsinline preload="metadata"></video>`;
  return h`<a class="button" href="${v.url}" target="_blank" rel="noopener">${t('open_video')}</a>`;
}
function sheetHtml(text) {
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const bullet = /^[-•–]\s*(.*)/.exec(line);
    if (!bullet) out.push(h`<h3>${line}</h3>`);
    else out.push(h`<ul><li>${bullet[1]}</li></ul>`);
  }
  return out;
}
const faqHtml = (text) => text.split(/\n\s*\n/).map((block) => block.trim().split('\n')).filter((b) => b[0]).map(([question, ...answer]) => h`<details><summary>${question}</summary><p>${answer.join('\n')}</p></details>`);
const roughly = (n) => money(Math.round(n / 100) * 100);

function trainingPage() {
  const s = state.settings, c = s.contact, hotel = (s.prices.hotel * s.weeks_per_month * s.commission) / 100;
  const edit = (what) => owner() && h`<button class="small" data-do="${what}">${t('edit')}</button>`;
  return h`<div class="stack"><h1>${t('training_title')}</h1><p class="soft">${t('training_lead')}</p></div>
    <div class="two wide-left">
      <section class="card"><ol class="steps">${[1, 2, 3, 4, 5, 6].map((n) => h`<li><div><h3>${t('step' + n)}</h3><p class="soft">${t(`step${n}_text`)}</p></div></li>`)}</ol></section>
      <div class="stack">
        <section class="card"><div class="head"><h2>${t('prices')}</h2>${edit('edit-prices')}</div><dl class="price-list">${PACKAGES.map((p) => h`<div><dt>${t(p)}</dt><dd>${money(s.prices[p])}</dd></div>`)}<div><dt>${t('delivery_each')}</dt><dd>+ ${money(s.delivery_fee)}</dd></div></dl></section>
        <section class="card commission stack"><h2>${t('commission_title')}</h2><p class="big">${t('commission_big', { n: s.commission })}</p><p>${t('commission_text')}</p><p>${t('commission_example', { a: roughly(hotel) })}<br>${t('commission_example10', { a: roughly(hotel * 10) })}</p><p class="soft small">${t('commission_how', { n: s.weeks_per_month })}</p></section>
      </div></div>
    <section class="stack"><div class="head"><h2>${t('video')}</h2>${owner() && h`<button class="primary" data-do="add-video">${t('add_video')}</button>`}</div>
      ${!state.videos.length ? h`<div class="card empty"><p>${t('no_video')}</p></div>` : h`<div class="two">${state.videos.map((v) => h`<article class="card stack">${player(v)}<div class="head"><h3>${v.title}</h3>${owner() && h`<div class="buttons"><button class="small" data-do="edit-video" data-id="${v.id}">${t('replace_video')}</button></div>`}</div></article>`)}</div>`}</section>
    <div class="two"><section class="card"><div class="head"><h2>${t('rules')}</h2></div><br><ul class="rules">${[1, 2, 3, 4, 5].map((n) => h`<li>${t('rule' + n)}</li>`)}</ul></section>
      <section class="card stack"><div class="head"><h2>${t('faq')}</h2>${edit('edit-faq')}</div><div>${faqHtml(s.faq[lang])}</div></section></div>
    <section class="card stack"><div class="head"><h2>${t('sheet')}</h2>${edit('edit-sheet')}</div><div class="sheet">${sheetHtml(s.sheet[lang])}</div></section>
    <section class="card contact"><div><h2>${t('contact_title')}</h2><p>${c.name}, <span class="num">${c.phone}</span>, ${c.email}</p></div>
      <div class="buttons"><a class="button primary" href="https://wa.me/${digits(c.phone).replace('+', '')}" target="_blank" rel="noopener">WhatsApp</a><a class="button" href="tel:${digits(c.phone)}">${t('call')}</a><a class="button" href="mailto:${c.email}">${t('email')}</a></div></section>`;
}

/* ---------- Forms ---------- */

function fieldHtml(f) {
  if (f.html) return f.html;
  const id = 'f-' + f.name, value = f.value ?? '';
  const label = h`${f.label}${f.optional && h` <span class="hint">(${t('optional')})</span>`}`;
  const end = h`${f.hint && h`<span class="hint">${f.hint}</span>`}<span class="error" id="${id}-error"></span>`;
  const common = new Html(`id="${id}" name="${f.name}" aria-describedby="${id}-error"`);
  if (f.type === 'choices') {
    return h`<fieldset class="field" data-field="${f.name}"><legend>${label}</legend><div class="choices">${f.options.map(([v, text]) => h`<label><input type="radio" name="${f.name}" value="${v}" ${String(v) === String(value) ? new Html('checked') : ''}><span>${text}</span></label>`)}</div>${end}</fieldset>`;
  }
  let input;
  if (f.type === 'select') input = h`<select ${common}>${f.options.map(([v, text]) => h`<option value="${v}" ${String(v) === String(value) ? new Html('selected') : ''}>${text}</option>`)}</select>`;
  else if (f.type === 'textarea') input = h`<textarea ${common} class="${f.tall ? 'tall' : ''}">\n${value}</textarea>`;
  else input = h`<input ${common} type="${f.type ?? 'text'}" value="${value}" ${new Html(f.attributes ?? '')}>`;
  if (f.button) input = h`<div class="with-button">${input}${f.button}</div>`;
  return h`<div class="field ${f.half ? 'half' : ''}" data-field="${f.name}"><label for="${id}">${label}</label>${input}${end}</div>`;
}

let currentForm = null;
// save(values, form) sends the data; its result goes to done(). onDelete adds a delete button.
function openForm({ title, fields, save, done, changed, submit = t('save'), onDelete }) {
  dialog.innerHTML = h`<form novalidate><div class="d-head"><h2>${title}</h2><button type="button" class="small" data-do="close">${t('close')}</button></div>
    <div class="d-body">${fields.filter(Boolean).map(fieldHtml)}</div>
    <div class="d-foot"><p class="error" role="alert"></p><button class="primary">${submit}</button>${onDelete && h`<button type="button" class="danger" data-do="form-delete">${t('delete')}</button>`}</div></form>`;
  currentForm = { save, done, changed, onDelete, dirty: false };
  if (!dialog.open) dialog.showModal();
  $('.d-body').scrollTop = 0;
  changed?.($('form', dialog), null);
}
const showField = (form, name, visible) => { const el = $(`[data-field="${name}"]`, form); if (el) el.hidden = !visible; };
const formValues = (form) => Object.fromEntries(new FormData(form));

function showError(form, e) {
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  form.querySelectorAll('.error').forEach((el) => { el.textContent = ''; });
  if (!e) return;
  const wrap = e.field && $(`[data-field="${e.field}"]`, form);
  if (!wrap || wrap.hidden) { $('.error[role=alert]', form).textContent = errorText(e); return; }
  const input = $('input, select, textarea', wrap);
  input.setAttribute('aria-invalid', 'true');
  $('.error', wrap).textContent = errorText(e);
  input.focus();
  wrap.scrollIntoView({ block: 'center' });
}

async function submitDialog(form) {
  const button = $('.d-foot .primary', form), current = currentForm;
  button.disabled = true;
  showError(form, null);
  try {
    const values = formValues(form), result = await current.save(values, form);
    dialog.close();
    await load();
    if (current.done) current.done(result, values); else toast(t('saved'));
  } catch (e) {
    if (!(e instanceof ServerError)) console.error(e);
    if (state && form.isConnected) showError(form, e);
  } finally { button.disabled = false; }
}
function closeDialog() {
  if (currentForm?.dirty && !confirm(lang === 'cs' ? 'Zavřít bez uložení?' : 'Close without saving?')) return;
  dialog.close();
}
dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
dialog.addEventListener('close', () => {
  if (dialog.open) return; // The browser reports closing late; the next form may already be open
  document.body.append(toastBox);
  currentForm = null;
  dialog.innerHTML = '';
});

function deleter(question, path) {
  return async () => {
    if (!confirm(question)) return;
    try { await api('DELETE', path); dialog.close(); await load(); toast(t('deleted')); } catch (e) { toast(errorText(e), true); }
  };
}

const packageOptions = () => PACKAGES.map((p) => [p, `${t(p)} ${money(state.settings.prices[p])}`]);
const activeSellers = (keep) => state.sellers.filter((s) => s.active || s.id === keep).map((s) => [s.id, s.name]);
const sellerField = (value) => owner() && { name: 'seller_id', label: t('seller'), type: 'select', value, options: [[state.user.id, state.user.name], ...activeSellers(value)] };
const placeFields = (row) => {
  const places = [...state.places].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  const options = places.map((p) => [p.id, p.name]);
  // The place may have moved to another seller since.
  if (row.place_id && !options.some(([id]) => id === row.place_id)) options.unshift([row.place_id, row.place_name]);
  return [
    { name: 'place_id', label: t('place'), type: 'select', value: row.place_id ?? '', options: [['', t('other_place')], ...options] },
    { name: 'place_name', label: t('place_name'), value: row.place_id ? '' : row.place_name },
  ];
};
// Choosing a place fills in what is already known about it.
function fillFromPlace(form, map) {
  const place = find('places', form.elements.place_id.value);
  if (!place) return;
  for (const [field, key] of Object.entries(map)) if (form.elements[field]) form.elements[field].value = place[key] ?? '';
  if (owner() && place.seller_id && form.elements.seller_id) form.elements.seller_id.value = place.seller_id;
}

function placeForm(p = {}) {
  openForm({
    title: t(p.id ? 'edit_place' : 'add_place'),
    fields: [
      { name: 'name', label: t('place_name'), value: p.name }, { name: 'type', label: t('type'), type: 'choices', value: p.type ?? 'hotel', options: ['hotel', 'restaurant', 'cafe', 'other'].map((x) => [x, t(x)]) },
      { name: 'address', label: t('address'), value: p.address }, { name: 'phone', label: t('phone'), type: 'tel', value: p.phone, half: true }, { name: 'contact', label: t('contact_person'), value: p.contact, half: true },
      { name: 'seller_id', label: t('seller'), type: 'select', value: p.seller_id ?? '', options: [['', t('unassigned')], ...activeSellers()], half: true },
      { name: 'status', label: t('status'), type: 'select', value: p.status ?? 'new', options: statusOptions(['new', ...RECORD_STATUSES]), half: true }, { name: 'note', label: t('note'), type: 'textarea', value: p.note, optional: true },
    ],
    save: (values) => api(p.id ? 'PUT' : 'POST', '/api/places' + (p.id ? '/' + p.id : ''), values),
    onDelete: p.id && deleter(t('del_place', { n: p.name }), '/api/places/' + p.id),
  });
}

function recordForm(r = {}) {
  openForm({
    title: t(r.id ? 'edit_record' : 'add_record'),
    fields: [
      ...placeFields(r), { name: 'phone', label: t('phone'), type: 'tel', value: r.phone, half: true }, { name: 'person', label: t('person'), value: r.person, half: true },
      { name: 'called_at', label: t('called_at'), type: 'datetime-local', value: r.called_at ?? nowInPrague() },
      { name: 'called', label: t('called'), type: 'choices', value: r.called ?? 1, options: [[1, t('yes')], [0, t('no')]] },
      { name: 'status', label: t('result'), type: 'choices', value: r.status, options: statusOptions(RECORD_STATUSES) },
      { name: 'sample_at', label: t('sample_at'), type: 'datetime-local', value: r.sample_at ?? mondayFrom(addDays(state.today, 1)) + 'T09:00', hint: t('sample_hint') },
      { name: 'follow_up', label: t('follow_up_date'), type: 'date', value: r.follow_up },
      { name: 'said', label: t('said'), type: 'textarea', value: r.said }, { name: 'package', label: t('package_interest'), type: 'select', value: r.package ?? '', options: [['', '–'], ...packageOptions()], optional: true },
      { name: 'note', label: t('note'), type: 'textarea', value: r.note, optional: true }, sellerField(r.seller_id ?? state.user.id),
    ],
    changed(form, name) {
      if (name === 'place_id') fillFromPlace(form, { phone: 'phone', person: 'contact' });
      showField(form, 'place_name', !form.elements.place_id.value);
      showField(form, 'sample_at', form.elements.status.value === 'sample_booked');
    },
    save: (values) => api(r.id ? 'PUT' : 'POST', '/api/records' + (r.id ? '/' + r.id : ''), { ...values, called: values.called === '1' }),
    done(result, values) {
      const record = find('records', result.id);
      const hasOrder = state.orders.some((o) => samePlace(o, record) && o.status !== 'cancelled');
      if (values.status !== 'closed' || r.status === 'closed' || hasOrder) return toast(t('saved'));
      orderForm(orderFrom(record));
      toast(t('now_order'));
    },
    onDelete: r.id && owner() && deleter(t('del_record'), '/api/records/' + r.id),
  });
}
function orderFrom(record) {
  const place = find('places', record.place_id);
  return { place_id: record.place_id, place_name: record.place_name, contact: record.person || place?.contact, phone: record.phone || place?.phone, address: place?.address, package: record.package ?? packageFor(place), seller_id: record.seller_id };
}
const packageFor = (place) => (place && PACKAGES.includes(place.type) ? place.type : undefined);

function orderForm(o = {}) {
  const s = state.settings;
  openForm({
    title: t(o.id ? 'edit_order' : 'add_order'),
    fields: [
      ...placeFields(o), { name: 'contact', label: t('contact_person'), value: o.contact, half: true }, { name: 'phone', label: t('phone'), type: 'tel', value: o.phone, half: true },
      { name: 'email', label: t('email'), type: 'email', value: o.email, optional: true, half: true }, { name: 'address', label: t('address'), value: o.address, half: true },
      { name: 'package', label: t('package'), type: 'choices', value: o.package, options: packageOptions() },
      { name: 'bouquets', label: t('bouquets'), type: 'number', value: o.bouquets ?? 1, attributes: 'min="1" max="100" inputmode="numeric"', half: true },
      { name: 'status', label: t('status'), type: 'select', value: o.status ?? 'active', options: statusOptions(ORDER_STATUSES), half: true },
      owner() && { name: 'price', label: t('bouquet_price') + ' (Kč)', type: 'number', value: o.price ?? s.prices[o.package], attributes: 'min="0" inputmode="numeric"', half: true },
      owner() && { name: 'delivery_fee', label: t('delivery_fee') + ' (Kč)', type: 'number', value: o.delivery_fee ?? s.delivery_fee, attributes: 'min="0" inputmode="numeric"', half: true },
      { html: h`<dl class="sum" id="sum"></dl>` },
      { name: 'delivery_time', label: t('delivery_time'), type: 'time', value: o.delivery_time ?? '09:00', half: true }, { name: 'start_date', label: t('start_date'), type: 'date', value: o.start_date ?? mondayFrom(addDays(state.today, 1)), half: true },
      { name: 'delivery_place', label: t('delivery_place'), value: o.delivery_place, hint: t('delivery_place_hint') }, { name: 'note', label: t('note'), type: 'textarea', value: o.note, optional: true }, sellerField(o.seller_id ?? state.user.id),
    ],
    changed(form, name) {
      const f = form.elements;
      if (name === 'place_id') {
        fillFromPlace(form, { phone: 'phone', contact: 'contact', address: 'address' });
        const suggested = packageFor(find('places', f.place_id.value));
        if (suggested && !f.package.value) f.package.value = suggested;
      }
      showField(form, 'place_name', !f.place_id.value);
      const list = o.id && o.package === f.package.value ? o.price : s.prices[f.package.value];
      if (f.price && (name === 'package' || name === 'place_id')) f.price.value = list ?? '';
      const price = f.price ? Number(f.price.value) : list ?? 0, fee = f.delivery_fee ? Number(f.delivery_fee.value) : o.delivery_fee ?? s.delivery_fee;
      const sellerId = f.seller_id ? Number(f.seller_id.value) : state.user.id;
      const rate = owner() && sellerId === state.user.id ? 0 : o.id && o.seller_id === sellerId ? o.commission_rate : s.commission;
      const bouquets = price * (Number(f.bouquets.value) || 0), week = price ? bouquets + fee : 0;
      $('#sum').innerHTML = h`<div><dt>${t('delivery_fee')}</dt><dd class="num">${money(fee)}</dd></div><div><dt>${t('weekly')}</dt><dd class="num">${money(week)}</dd></div><div><dt>${t('monthly')}</dt><dd class="num">${money(week * s.weeks_per_month)}</dd></div><div><dt>${t('commission_month')} (${rate} %)</dt><dd class="num">${money(Math.round((bouquets * s.weeks_per_month * rate) / 100))}</dd></div>${f.status.value === 'sample' && h`<p>${t('sample_free')}</p>`}`;
    },
    save: async (values) => {
      const result = await api(o.id ? 'PUT' : 'POST', '/api/orders' + (o.id ? '/' + o.id : ''), values);
      if (o.flag) await api('POST', '/api/orders/seen', { ids: [o.id] });
      return result;
    },
    onDelete: o.id && owner() && deleter(t('del_order', { n: o.place_name }), '/api/orders/' + o.id),
  });
}

function importForm() {
  openForm({
    title: t('import'), submit: t('add'),
    fields: [{ name: 'file', label: t('import_file'), type: 'file', attributes: 'accept=".xlsx,.csv,.txt"', hint: t('import_hint') }, { name: 'seller_id', label: t('assign_to'), type: 'select', options: [['', t('unassigned')], ...activeSellers()] }],
    save: ({ file, seller_id }) => {
      if (!file?.size) throw new ServerError('required', 'file');
      return api('POST', '/api/places/import?seller=' + seller_id, file).catch((e) => { throw new ServerError(e.code, e.field ?? 'file'); });
    },
    done: (r) => infoDialog(t('import'), h`<p>${t('import_done', { a: r.added, d: r.duplicates, n: r.no_name })}</p>${r.unknown_sellers.length > 0 && h`<p>${t('import_unknown', { s: r.unknown_sellers.join(', ') })}</p>`}`),
  });
}
function infoDialog(title, body, foot) {
  dialog.innerHTML = h`<div class="form"><div class="d-head"><h2>${title}</h2></div><div class="d-body">${body}</div><div class="d-foot">${foot}<button data-do="close">${t('close')}</button></div></div>`;
  currentForm = null;
  if (!dialog.open) dialog.showModal();
}

function newPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789', random = crypto.getRandomValues(new Uint32Array(12));
  return [...random].map((n, i) => (i && i % 4 === 0 ? '-' : '') + chars[n % chars.length]).join('');
}
const passwordField = () => ({ name: 'password', label: t('password'), value: newPassword(), hint: t('password_hint'), attributes: 'autocomplete="off" autocapitalize="off" spellcheck="false"', button: h`<button type="button" data-do="generate">${t('generate')}</button>` });
const showInvite = (name, password) => infoDialog(t('seller_ready'), h`<p>${t('seller_ready_text')}</p><pre id="invite">${t('invite', { u: location.origin, n: name, p: password })}</pre>`, h`<button class="primary" data-do="copy">${t('copy')}</button>`);
function sellerForm(s = {}) {
  openForm({
    title: t(s.id ? 'edit_seller' : 'add_seller'),
    fields: [{ name: 'name', label: t('seller_name'), value: s.name, attributes: 'autocomplete="off"' }, { name: 'phone', label: t('phone'), type: 'tel', value: s.phone, optional: true }, !s.id && passwordField()],
    save: (values) => api(s.id ? 'PUT' : 'POST', '/api/sellers' + (s.id ? '/' + s.id : ''), values),
    done: (_, values) => (s.id ? toast(t('saved')) : showInvite(values.name.trim(), values.password)),
  });
}
const resetForm = (s) => openForm({ title: `${t('reset_password')}: ${s.name}`, fields: [passwordField()], save: (values) => api('POST', `/api/sellers/${s.id}/password`, values), done: (_, values) => showInvite(s.name, values.password) });

const settingsForm = (title, fields) => openForm({ title, fields, save: (values) => api('PUT', '/api/settings', values) });
const textForm = (key) => settingsForm(t(key), ['cs', 'en'].map((l) => ({ name: `${key}_${l}`, label: t(l === 'cs' ? 'czech' : 'english'), type: 'textarea', tall: true, value: state.settings[key][l], hint: t(key + '_hint') })));
function pricesForm() {
  const s = state.settings, number = 'min="0" inputmode="numeric"';
  settingsForm(t('edit_prices'), [{ html: h`<p class="soft">${t('prices_hint')}</p>` }, ...PACKAGES.map((p) => ({ name: 'price_' + p, label: `${t(p)} (Kč)`, type: 'number', value: s.prices[p], attributes: number, half: true })),
    { name: 'delivery_fee', label: `${t('delivery_fee')} (Kč)`, type: 'number', value: s.delivery_fee, attributes: number, half: true }, { name: 'commission', label: t('commission_percent'), type: 'number', value: s.commission, attributes: number, half: true },
    { name: 'contact_name', label: t('contact_name'), value: s.contact.name }, { name: 'contact_phone', label: 'WhatsApp / ' + t('phone'), type: 'tel', value: s.contact.phone, half: true }, { name: 'contact_email', label: t('email'), type: 'email', value: s.contact.email, half: true }]);
}

function uploadVideo(file, title, id, form) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest(), button = $('.d-foot .primary', form), label = button.textContent;
    request.open('PUT', `/api/videos/upload?file=${encodeURIComponent(file.name)}&title=${encodeURIComponent(title)}${id ? '&id=' + id : ''}`);
    request.setRequestHeader('X-App', 'navazano');
    request.upload.onprogress = (e) => { button.textContent = t('uploading', { n: Math.round((e.loaded / e.total) * 100) }); };
    const fail = (code, field) => { button.textContent = label; reject(new ServerError(code, field)); };
    request.onload = () => { let data = {}; try { data = JSON.parse(request.responseText); } catch { /* not JSON */ } request.status === 200 ? resolve(data) : fail(data.error ?? 'server', data.field); };
    request.onerror = () => fail('offline');
    request.send(file);
  });
}
function videoForm(v = {}) {
  openForm({
    title: t(v.id ? 'replace_video' : 'add_video'),
    fields: [{ name: 'title', label: t('video_title'), value: v.title }, { name: 'url', label: t('video_url'), type: 'url', value: v.url, hint: t('video_url_hint') }, { name: 'file', label: t('video_file'), type: 'file', attributes: 'accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v"', hint: t('video_file_hint') }],
    save: ({ file, ...values }, form) => {
      if (!values.title.trim()) throw new ServerError('required', 'title');
      return file?.size ? uploadVideo(file, values.title, v.id, form) : api(v.id ? 'PUT' : 'POST', '/api/videos' + (v.id ? '/' + v.id : ''), values);
    },
    onDelete: v.id && deleter(t('delete') + ': ' + v.title + '?', '/api/videos/' + v.id),
  });
}

/* ---------- Actions ---------- */

function goTo(tab) {
  view.tab = tab;
  view.limit = PAGE;
  history.replaceState(null, '', '#' + tab);
  render();
  scrollTo(0, 0);
}
async function act(promise, message = t('saved')) {
  try { await promise; await load(); toast(message); } catch (e) { toast(errorText(e), true); }
}
const LISTS = { places: placesList, recordFilter: recordsList, orderFilter: ordersList };
const refreshPlaces = () => { $('#list').innerHTML = placesList(); };

const ACTIONS = {
  lang() { lang = lang === 'cs' ? 'en' : 'cs'; localStorage.setItem('lang', lang); render(); },
  peek(button) { const input = $('#login-password'); const hidden = input.type === 'password'; input.type = hidden ? 'text' : 'password'; button.textContent = t(hidden ? 'hide' : 'show'); },
  tab: (b) => goTo(b.dataset.tab),
  account: () => infoDialog(state.user.name, '', h`<button data-do="change-password">${t('change_password')}</button><button data-do="logout">${t('logout')}</button>`),
  async logout() { try { await api('POST', '/api/logout'); state = null; view.tab = null; view.selected.clear(); dialog.close(); history.replaceState(null, '', '/'); render(); } catch (e) { toast(errorText(e), true); } },
  'change-password': () => openForm({ title: t('change_password'), fields: [{ name: 'old_password', label: t('old_password'), type: 'password', attributes: 'autocomplete="current-password"' }, { name: 'password', label: t('new_password'), type: 'password', hint: t('password_hint'), attributes: 'autocomplete="new-password"' }], save: (values) => api('POST', '/api/password', values) }),
  close: closeDialog,
  'form-delete': () => currentForm.onDelete(),
  more() { view.limit += PAGE; const y = scrollY; render(); scrollTo(0, y); },
  'add-place': () => placeForm(), 'edit-place': (b) => placeForm(find('places', b.dataset.id)), import: importForm,
  select(b) { const id = Number(b.dataset.id); b.checked ? view.selected.add(id) : view.selected.delete(id); refreshPlaces(); },
  'select-all'(b) { for (const p of shownPlaces()) b.checked ? view.selected.add(p.id) : view.selected.delete(p.id); refreshPlaces(); if (view.selected.size) $('[data-do=select-all]').checked = true; },
  'select-shown'() { for (const p of shownPlaces()) view.selected.add(p.id); refreshPlaces(); },
  'select-none'() { view.selected.clear(); refreshPlaces(); },
  assign() { const ids = [...view.selected]; view.selected.clear(); act(api('POST', '/api/places/assign', { ids, seller_id: $('#bulk-seller').value })); },
  'records-view'(b) { view.records = b.dataset.view; view.limit = PAGE; render(); },
  'add-record'(b) {
    const place = find('places', b.dataset.place), last = find('records', b.dataset.from);
    if (place) recordForm({ place_id: place.id, place_name: place.name, phone: place.phone, person: place.contact, seller_id: place.seller_id });
    else if (last) recordForm({ place_id: last.place_id, place_name: last.place_name, phone: last.phone, person: last.person, package: last.package, seller_id: last.seller_id });
    else recordForm();
  },
  'edit-record': (b) => recordForm(find('records', b.dataset.id)),
  'orders-view'(b) { view.orders = b.dataset.view; view.limit = PAGE; render(); },
  'add-order': () => orderForm(), 'edit-order': (b) => orderForm(find('orders', b.dataset.id)),
  seen: (b) => act(api('POST', '/api/orders/seen', { ids: [Number(b.dataset.id)] })),
  'seen-all': () => act(api('POST', '/api/orders/seen', { ids: flagged().map((o) => o.id) })),
  week(b) { view.monday = addDays(view.monday, Number(b.dataset.days)); render(); },
  print: () => print(),
  'add-seller': () => sellerForm(), 'edit-seller': (b) => sellerForm(find('sellers', b.dataset.id)), 'reset-password': (b) => resetForm(find('sellers', b.dataset.id)),
  'remove-seller'(b) { const s = find('sellers', b.dataset.id); if (confirm(t('del_seller', { n: s.name }))) act(api('DELETE', '/api/sellers/' + s.id), t('deleted')); },
  'restore-seller': (b) => act(api('PUT', '/api/sellers/' + b.dataset.id, { restore: true })),
  generate() { $('#f-password').value = newPassword(); },
  async copy() {
    const text = $('#invite').textContent;
    try { await navigator.clipboard.writeText(text); } catch { getSelection().selectAllChildren($('#invite')); document.execCommand('copy'); }
    toast(t('copied'));
  },
  'delete-sample'() { if (confirm(t('sample_confirm'))) act(api('DELETE', '/api/sample-data'), t('deleted')); },
  'edit-sheet': () => textForm('sheet'), 'edit-faq': () => textForm('faq'), 'edit-prices': pricesForm,
  'add-video': () => videoForm(), 'edit-video': (b) => videoForm(find('videos', b.dataset.id)),
};

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-do]');
  if (target) ACTIONS[target.dataset.do](target);
});
document.addEventListener('input', (e) => {
  const filter = e.target.dataset.filter;
  if (filter) {
    const [group, name] = filter.split('.');
    view[group][name] = e.target.value;
    view.limit = PAGE;
    $('#list').innerHTML = LISTS[group]();
  } else if (currentForm && dialog.contains(e.target)) {
    currentForm.dirty = true;
    currentForm.changed?.(e.target.form, e.target.name);
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id !== 'login') return submitDialog(e.target);
  const form = e.target, button = $('.primary', form), message = $('.error', form);
  button.disabled = true;
  message.textContent = '';
  try {
    const values = formValues(form);
    if (!values.name.trim() || !values.password) throw new ServerError('bad_login');
    await api('POST', '/api/login', values);
    await load();
  } catch (error) { message.textContent = errorText(error); } finally { button.disabled = false; }
});

app.innerHTML = h`<main><p class="soft">${t('loading')}</p></main>`;
load().catch((e) => { render(); if (e.code !== 'login') toast(errorText(e), true); });
