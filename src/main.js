import './styles.css';
import { connect } from '@here-io/studio';
import { breadth, sortBy, rangePosition } from './analytics.js';
import { COLUMNS, COLUMN_BY_KEY, DEFAULT_COLUMNS } from './columns.js';
import { fetchQuotes, resolveQuoteConnector } from './data.js';
import { dirClass, fmtPct, fmtPrice, fmtSigned, fmtTime, fmtVolume } from './format.js';
import { broadcastInstrument, broadcastList, initFdc3, raiseViewChart } from './fdc3.js';
import { DEFAULT_SYMBOLS, MAX_SYMBOLS, loadSettings, normalizeSymbol, saveSettings } from './store.js';
import { watchTheme } from './theme.js';

/** @typedef {import('./data.js').Quote} Quote */

const STALE_MS = 2 * 60 * 1000;
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const panels = {
    loading: $('stLoading'),
    empty: $('stEmpty'),
    error: $('stError'),
    connect: $('stConnect'),
    data: $('stData'),
};

function showState(state) {
    for (const [key, el] of Object.entries(panels)) el.classList.toggle('is-visible', key === state);
}

// ---------- State ----------
let settings = loadSettings();
/** @type {Map<string, Quote>} */
let quotes = new Map();
let selected = null;
let filterText = '';
let loadedAt = null;
let reqId = 0;
let connectors = null;
let connector = null; // { id, name }
let suggestion = null; // { ticker, name }
let hasLoadedOnce = false;

showState('loading');

// ---------- Helpers ----------
function announce(msg) {
    $('live').textContent = msg;
}

function save() {
    saveSettings(settings);
}

function showError(msg) {
    $('errorText').textContent = msg;
    showState('error');
}

function setNotice(msg) {
    const el = $('notice');
    el.textContent = msg || '';
    el.classList.toggle('is-visible', Boolean(msg));
}

async function connectToHere() {
    if (connectors) return connectors;
    try {
        connectors = await connect();
        return connectors;
    } catch {
        showError('Open this app in HERE Enterprise Browser to load market data.');
        return undefined;
    }
}

function describeFailure(err) {
    const code = err && err.code;
    switch (code) {
        case 'ERROR_STUDIO_CONNECTOR_USER_NOT_AUTHORIZED':
            return { state: 'connect', message: `Connect ${connector ? connector.name : 'your market data connector'} in Manage Connectors, then check again.` };
        case 'ERROR_STUDIO_CONNECTORS_NOT_ENABLED':
            return { state: 'error', message: 'This app is not set up to use connectors.' };
        case 'ERROR_STUDIO_CONNECTOR_NOT_ASSIGNED':
            return { state: 'error', message: `You don't have access to ${connector ? connector.name : 'this connector'}.` };
        case 'ERROR_STUDIO_CONNECTOR_NOT_FOUND':
            return { state: 'error', message: 'The market data connector is no longer available.' };
        case 'ERROR_STUDIO_CONNECTOR_RESPONSE_TOO_LARGE':
            return { state: 'error', message: 'The response was too large. Try a shorter watchlist.' };
        case 'ERROR_STUDIO_CONNECTORS_INVALID_REQUEST':
        case 'ERROR_STUDIO_CONNECTORS_CALLER_UNKNOWN':
            return { state: 'error', message: 'The quote request was refused by the platform.' };
        default:
            return { state: 'error', message: (err && typeof err.message === 'string' && err.message) || 'Something went wrong while loading quotes.' };
    }
}

// ---------- Loading ----------
async function load() {
    const id = ++reqId;
    if (!settings.symbols.length) {
        quotes = new Map();
        loadedAt = null;
        renderAll();
        return;
    }
    const firstPaint = quotes.size === 0;
    if (firstPaint) showState('loading');
    setBusy(true);
    try {
        const c = await connectToHere();
        if (!c) return;
        if (!connector) {
            connector = await resolveQuoteConnector(c);
            if (!connector) {
                if (id === reqId) showError('No market data connector is available to this app. Ask your administrator to grant one.');
                return;
            }
        }
        const rows = await fetchQuotes(c, connector.id, settings.symbols);
        if (id !== reqId) return;
        quotes = new Map(rows.map((q) => [q.symbol, q]));
        loadedAt = Date.now();
        hasLoadedOnce = true;
        setNotice('');
        renderAll();
    } catch (err) {
        if (id !== reqId) return;
        const f = describeFailure(err);
        if (quotes.size && f.state === 'error') {
            setNotice('Refresh failed \u2013 showing earlier data. ' + f.message);
            renderAll();
        } else if (f.state === 'connect') {
            $('connectText').textContent = f.message;
            showState('connect');
        } else {
            showError(f.message);
        }
    } finally {
        if (id === reqId) setBusy(false);
    }
}

function setBusy(busy) {
    const b = $('btnRefresh');
    b.classList.toggle('is-busy', busy);
    b.setAttribute('aria-busy', String(busy));
}

// ---------- Rendering ----------
function renderAll() {
    renderHeader();
    if (!settings.symbols.length) {
        setEmpty('nosymbols');
        return;
    }
    if (hasLoadedOnce && quotes.size === 0) {
        setEmpty('noquotes');
        return;
    }
    showState('data');
    renderTable();
}

function setEmpty(mode) {
    const none = mode === 'nosymbols';
    $('emptyTitle').textContent = none ? 'Your watchlist is empty' : 'No quotes came back';
    $('emptyText').textContent = none
        ? 'Add a ticker to start tracking prices, or begin with a starter list.'
        : 'None of your symbols returned a valid price. Check the tickers or try refreshing.';
    $('emptyStarter').hidden = !none;
    $('emptyRefresh').hidden = none;
    showState('empty');
}

function renderHeader() {
    const n = settings.symbols.length;
    $('metaCount').textContent = n === 1 ? '1 symbol' : `${n} symbols`;
    const pcts = settings.symbols.map((s) => (quotes.get(s) ? quotes.get(s).changePct : null));
    const b = breadth(pcts);
    const wrap = $('metaBreadth');
    wrap.replaceChildren();
    if (quotes.size) {
        const up = document.createElement('span');
        up.className = 'up';
        up.textContent = `\u25B2 ${b.up}`;
        const dn = document.createElement('span');
        dn.className = 'down';
        dn.textContent = `\u25BC ${b.down}`;
        wrap.append(up, dn);
        if (b.avg !== null) {
            const avg = document.createElement('span');
            avg.className = b.avg > 0 ? 'up' : b.avg < 0 ? 'down' : '';
            avg.textContent = `Avg ${fmtPct(b.avg)}`;
            wrap.append(avg);
        }
    }
    renderUpdated();
}

function renderUpdated() {
    const el = $('metaUpdated');
    if (loadedAt === null) {
        el.textContent = '';
        return;
    }
    const stale = Date.now() - loadedAt > STALE_MS;
    el.textContent = stale ? `Stale \u00B7 ${fmtTime(loadedAt)}` : `Updated ${fmtTime(loadedAt)}`;
    el.classList.toggle('is-stale', stale);
}

function visibleColumns() {
    const set = new Set(settings.columns);
    return COLUMNS.filter((c) => set.has(c.key));
}

function renderTable() {
    const cols = visibleColumns();
    renderHead(cols);

    const needle = filterText.trim().toLowerCase();
    let items = settings.symbols
        .map((symbol) => ({ symbol, q: quotes.get(symbol) || null }))
        .filter(({ symbol, q }) => !needle || symbol.toLowerCase().includes(needle) || (q && q.name && q.name.toLowerCase().includes(needle)));

    if (settings.sort) {
        const { key, dir } = settings.sort;
        const col = COLUMN_BY_KEY.get(key);
        items = sortBy(items, (it) => (key === 'symbol' ? it.symbol : it.q && col ? col.value(it.q) : null), dir);
    }

    const tbody = $('tbody');
    tbody.replaceChildren();
    for (const it of items) tbody.append(buildRow(it.symbol, it.q, cols));
    $('noMatch').classList.toggle('is-visible', items.length === 0);
}

function renderHead(cols) {
    const tr = document.createElement('tr');
    tr.append(buildTh('symbol', 'Symbol', 1));
    for (const c of cols) tr.append(buildTh(c.key, c.label, c.pri));
    const act = document.createElement('th');
    act.className = 'act-cell';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = 'Actions';
    act.append(sr);
    tr.append(act);
    $('thead').replaceChildren(tr);
}

function buildTh(key, label, pri) {
    const th = document.createElement('th');
    th.scope = 'col';
    if (pri > 1) th.classList.add('pri' + pri);
    const active = settings.sort && settings.sort.key === key ? settings.sort.dir : null;
    th.setAttribute('aria-sort', active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sort-btn';
    btn.dataset.sort = key;
    btn.textContent = label + (active === 'asc' ? ' \u2191' : active === 'desc' ? ' \u2193' : '');
    btn.setAttribute('aria-label', `Sort by ${label}`);
    th.append(btn);
    return th;
}

function buildRow(symbol, q, cols) {
    const tr = document.createElement('tr');
    tr.dataset.symbol = symbol;
    if (!q) tr.classList.add('no-data');
    if (symbol === selected) tr.classList.add('is-selected');

    const first = document.createElement('td');
    const sb = document.createElement('button');
    sb.type = 'button';
    sb.className = 'sym-btn';
    sb.setAttribute('aria-label', `Select ${symbol}`);
    const s = document.createElement('div');
    s.className = 'sym';
    s.textContent = symbol;
    const nm = document.createElement('div');
    nm.className = 'sym-name';
    nm.textContent = q && q.name ? q.name : q ? '' : 'No data';
    sb.append(s, nm);
    first.append(sb);
    tr.append(first);

    for (const c of cols) {
        const td = document.createElement('td');
        if (c.pri > 1) td.classList.add('pri' + c.pri);
        if (q) fillCell(td, c, q);
        else td.textContent = '\u2014';
        tr.append(td);
    }

    const act = document.createElement('td');
    act.className = 'act-cell';
    act.append(rowButton('chart', '\u2197', `View chart for ${symbol}`), rowButton('remove', '\u00D7', `Remove ${symbol} from watchlist`));
    tr.append(act);
    return tr;
}

function rowButton(action, glyph, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'row-btn';
    b.dataset.action = action;
    b.setAttribute('aria-label', label);
    b.textContent = glyph;
    return b;
}

function fillCell(td, c, q) {
    const v = c.value(q);
    switch (c.kind) {
        case 'price':
            td.textContent = fmtPrice(v);
            if (c.key === 'last') td.classList.add('last-val');
            break;
        case 'signed':
            td.textContent = fmtSigned(v);
            td.className += ' ' + dirClass(v);
            break;
        case 'pct':
            td.textContent = fmtPct(v);
            td.className += ' ' + dirClass(v);
            break;
        case 'volume':
            td.textContent = fmtVolume(v);
            break;
        case 'range': {
            const [lo, hi] = c.bounds(q);
            const pos = rangePosition(q.last, lo, hi);
            if (pos === null) { td.textContent = '\u2014'; break; }
            const wrap = document.createElement('span');
            wrap.className = 'range';
            wrap.setAttribute('role', 'img');
            wrap.setAttribute('aria-label', `${c.label}: ${fmtPrice(lo)} to ${fmtPrice(hi)}, last ${fmtPrice(q.last)}`);
            const l = document.createElement('span');
            l.className = 'range-lo';
            l.textContent = fmtPrice(lo);
            const track = document.createElement('span');
            track.className = 'range-track';
            const dot = document.createElement('span');
            dot.className = 'range-dot';
            dot.style.left = (pos * 100).toFixed(1) + '%';
            track.append(dot);
            const h = document.createElement('span');
            h.className = 'range-hi';
            h.textContent = fmtPrice(hi);
            wrap.append(l, track, h);
            td.append(wrap);
            break;
        }
        default:
            td.textContent = '\u2014';
    }
}

// ---------- Selection + FDC3 ----------
function selectSymbol(symbol, { fromUser }) {
    selected = symbol;
    for (const tr of $('tbody').children) {
        tr.classList.toggle('is-selected', /** @type {HTMLElement} */ (tr).dataset.symbol === symbol);
    }
    const row = $('tbody').querySelector('tr.is-selected');
    if (row) row.scrollIntoView({ block: 'nearest' });
    if (fromUser) {
        const q = quotes.get(symbol);
        broadcastInstrument(symbol, q ? q.name : null);
    }
}

function onIncoming(ticker, name) {
    if (ticker === selected) return; // duplicate guard
    if (settings.symbols.includes(ticker)) {
        suggestion = null;
        renderSuggestion();
        selectSymbol(ticker, { fromUser: false }); // never rebroadcast received context
    } else {
        suggestion = { ticker, name };
        renderSuggestion();
    }
}

function renderSuggestion() {
    const el = $('suggest');
    el.classList.toggle('is-visible', Boolean(suggestion));
    if (suggestion) {
        $('suggestText').textContent = `${suggestion.ticker}${suggestion.name ? ' \u00B7 ' + suggestion.name : ''} selected elsewhere`;
    }
}

function addSymbol(raw) {
    const sym = normalizeSymbol(raw);
    if (!sym) return { ok: false, error: 'Enter a valid ticker (letters, numbers, . - = ^).' };
    if (settings.symbols.includes(sym)) return { ok: false, error: `${sym} is already on your watchlist.` };
    if (settings.symbols.length >= MAX_SYMBOLS) return { ok: false, error: `Watchlists are limited to ${MAX_SYMBOLS} symbols.` };
    settings.symbols.push(sym);
    save();
    announce(`${sym} added`);
    renderAll();
    load();
    return { ok: true };
}

// ---------- Menus ----------
const menus = {
    add: { btn: $('btnAdd'), el: $('menuAdd'), focus: () => $('addInput') },
    cols: { btn: $('btnCols'), el: $('menuCols'), focus: () => $('colList').querySelector('input') },
};

function closeMenus(returnFocus) {
    for (const m of Object.values(menus)) {
        const wasOpen = m.el.classList.contains('is-visible');
        m.el.classList.remove('is-visible');
        m.btn.setAttribute('aria-expanded', 'false');
        if (wasOpen && returnFocus) m.btn.focus();
    }
}

function toggleMenu(name) {
    const m = menus[name];
    const open = m.el.classList.contains('is-visible');
    closeMenus(false);
    if (open) return;
    if (name === 'cols') renderColList();
    if (name === 'add') $('addError').textContent = '';
    m.el.classList.add('is-visible');
    m.btn.setAttribute('aria-expanded', 'true');
    const f = m.focus();
    if (f) f.focus();
}

function renderColList() {
    const list = $('colList');
    list.replaceChildren();
    const on = new Set(settings.columns);
    for (const c of COLUMNS) {
        const label = document.createElement('label');
        label.className = 'col-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = on.has(c.key);
        cb.dataset.col = c.key;
        const t = document.createElement('span');
        t.textContent = c.label;
        label.append(cb, t);
        list.append(label);
    }
}

// ---------- Events ----------
$('btnAdd').addEventListener('click', () => toggleMenu('add'));
$('btnCols').addEventListener('click', () => toggleMenu('cols'));
$('btnRefresh').addEventListener('click', () => load());
$('btnRetry').addEventListener('click', () => load());
$('btnConnectRetry').addEventListener('click', () => load());
$('emptyRefresh').addEventListener('click', () => load());
$('emptyAdd').addEventListener('click', () => toggleMenu('add'));
$('emptyStarter').addEventListener('click', () => {
    settings.symbols = [...DEFAULT_SYMBOLS];
    save();
    load();
});

$('btnShare').addEventListener('click', () => {
    const ok = settings.symbols.length > 0 && broadcastList(settings.symbols);
    announce(ok ? 'Watchlist shared with linked views' : 'Sharing is unavailable here');
});

$('filter').addEventListener('input', (e) => {
    filterText = /** @type {HTMLInputElement} */ (e.target).value.slice(0, 24);
    if (panels.data.classList.contains('is-visible')) renderTable();
});

$('addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = /** @type {HTMLInputElement} */ ($('addInput'));
    const r = addSymbol(input.value);
    if (!r.ok) {
        $('addError').textContent = r.error;
        return;
    }
    input.value = '';
    closeMenus(true);
});

$('colList').addEventListener('change', (e) => {
    const cb = /** @type {HTMLInputElement} */ (e.target);
    const key = cb.dataset && cb.dataset.col;
    if (!key) return;
    const set = new Set(settings.columns);
    if (cb.checked) set.add(key);
    else set.delete(key);
    if (set.size === 0) {
        cb.checked = true; // keep at least one data column
        return;
    }
    settings.columns = COLUMNS.filter((c) => set.has(c.key)).map((c) => c.key);
    save();
    if (panels.data.classList.contains('is-visible')) renderTable();
});

$('btnColsReset').addEventListener('click', () => {
    settings.columns = [...DEFAULT_COLUMNS];
    save();
    renderColList();
    if (panels.data.classList.contains('is-visible')) renderTable();
});

$('suggestAdd').addEventListener('click', () => {
    if (!suggestion) return;
    const t = suggestion.ticker;
    const r = addSymbol(t);
    suggestion = null;
    renderSuggestion();
    if (r.ok) selected = t;
});

$('suggestDismiss').addEventListener('click', () => {
    suggestion = null;
    renderSuggestion();
});

$('thead').addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement} */ (e.target).closest('[data-sort]');
    if (!btn) return;
    const key = /** @type {HTMLElement} */ (btn).dataset.sort;
    const cur = settings.sort && settings.sort.key === key ? settings.sort.dir : null;
    settings.sort = cur === null ? { key, dir: key === 'symbol' ? 'asc' : 'desc' } : cur === 'desc' && key !== 'symbol' ? { key, dir: 'asc' } : cur === 'asc' && key === 'symbol' ? { key, dir: 'desc' } : null;
    save();
    renderTable();
});

$('tbody').addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const tr = target.closest('tr');
    if (!tr || !tr.dataset.symbol) return;
    const symbol = tr.dataset.symbol;
    const actionEl = target.closest('[data-action]');
    const action = actionEl ? /** @type {HTMLElement} */ (actionEl).dataset.action : null;
    if (action === 'remove') {
        settings.symbols = settings.symbols.filter((s) => s !== symbol);
        quotes.delete(symbol);
        if (selected === symbol) selected = null;
        save();
        announce(`${symbol} removed`);
        renderAll();
    } else if (action === 'chart') {
        const q = quotes.get(symbol);
        raiseViewChart(symbol, q ? q.name : null).then((ok) => {
            if (!ok) announce('No chart app is available');
        });
    } else {
        selectSymbol(symbol, { fromUser: true });
    }
});

document.addEventListener('click', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (!t.closest('.menu') && !t.closest('#btnAdd') && !t.closest('#btnCols') && !t.closest('#emptyAdd')) closeMenus(false);
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus(true);
});

// Ambient cursor glow on the table container (standard+ only via CSS).
const bodyEl = document.querySelector('.body');
if (bodyEl) {
    bodyEl.addEventListener('pointermove', (e) => {
        const r = bodyEl.getBoundingClientRect();
        /** @type {HTMLElement} */ (bodyEl).style.setProperty('--mx', e.clientX - r.left + 'px');
        /** @type {HTMLElement} */ (bodyEl).style.setProperty('--my', e.clientY - r.top + 'px');
    });
}

// ---------- Boot ----------
initFdc3(onIncoming); // register before any async work
watchTheme(() => {
    if (panels.data.classList.contains('is-visible')) renderTable();
});
setInterval(renderUpdated, 15000);
load();
