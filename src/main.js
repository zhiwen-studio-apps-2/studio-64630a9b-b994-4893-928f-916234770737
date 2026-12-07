import './styles.css';
import './notifications.css';
import { connect } from '@here-io/studio';
import { MAX_SYMBOLS, STALE_AFTER_MS, DISPLAY_TIMEZONE, DEFAULT_SYMBOLS, DEFAULT_COLUMNS } from './config.js';
import { COLUMNS, getColumn } from './columns.js';
import { fetchQuotes, normalizeSymbol, codedError } from './data.js';
import { fmtPrice, fmtSigned, fmtPct, fmtVolume, direction, fmtTime, PLACEHOLDER } from './format.js';
import { loadPrefs, savePrefs, defaultPrefs } from './storage.js';
import { initFdc3, broadcastInstrument, raiseViewChart } from './fdc3.js';
import { initNotifPanel } from './notifPanel.js';
import { onThemeChange } from './theme.js';

/** @typedef {import('./types.js').Quote} Quote */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').ColumnDef} ColumnDef */
/** @typedef {import('./types.js').Source} Source */

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const panels = { loading: $('loading'), empty: $('empty'), error: $('error'), data: $('data') };
let currentState = 'loading';

function showState(state) {
    currentState = state;
    Object.entries(panels).forEach(([key, el]) => el.classList.toggle('is-visible', key === state));
}
showState('loading');

const state = {
    prefs: loadPrefs(),
    /** @type {Map<string, Quote>} */ quotes: new Map(),
    /** @type {Map<string, 'up'|'down'>} */ flash: new Map(),
    /** @type {Source[]} */ sources: [],
    updatedAt: /** @type {number|null} */ (null),
    error: /** @type {string|null} */ (null),
    filter: '',
    selected: /** @type {string|null} */ (null),
    /** @type {string[]} */ pending: [],
    emptyKind: 'watchlist',
    retryHandler: () => loadQuotes(false),
};

/** @type {ReturnType<typeof initNotifPanel>} */
let notif;

/* ---------- small DOM helpers ---------- */
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function setMsg(text) {
    const m = $('liveMsg');
    m.textContent = text || '';
    m.classList.toggle('is-visible', Boolean(text));
}

/* ---------- connectors ---------- */
let connectPromise = null;
function getConnectors() {
    if (!connectPromise) {
        connectPromise = connect().catch((err) => {
            connectPromise = null;
            throw err;
        });
    }
    return connectPromise;
}

async function resolveConnectorId(connectors) {
    const list = await connectors.list();
    state.sources = (Array.isArray(list) ? list : [])
        .filter((c) => c && c.kind === 'rest' && typeof c.connectorId === 'string')
        .map((c) => ({ connectorId: c.connectorId, name: typeof c.name === 'string' ? c.name : c.connectorId }));
    if (!state.sources.length) throw codedError('NO_CONNECTOR', 'No market data connector');
    const stored = state.prefs.connectorId;
    const hit = state.sources.find((s) => s.connectorId === stored);
    return (hit || state.sources[0]).connectorId;
}

function describeError(err) {
    const code = err && typeof err.code === 'string' ? err.code : '';
    switch (code) {
        case 'ERROR_STUDIO_CONNECTORS_UNAVAILABLE':
            return { title: 'Open in HERE Enterprise Browser', msg: 'Live quotes need connectors, which are only available in HERE Enterprise Browser.' };
        case 'ERROR_STUDIO_CONNECTOR_USER_NOT_AUTHORIZED':
            return { title: 'Connect your market data', msg: 'Connect the market data connector in Manage Connectors, then retry.' };
        case 'ERROR_STUDIO_CONNECTORS_NOT_ENABLED':
            return { title: 'Connectors are off', msg: 'This app is not set up to use connectors.' };
        case 'ERROR_STUDIO_CONNECTOR_NOT_ASSIGNED':
            return { title: 'No access', msg: "You don't have access to the market data connector." };
        case 'ERROR_STUDIO_CONNECTOR_RESPONSE_TOO_LARGE':
            return { title: 'Too much data', msg: 'Remove some symbols and try again.' };
        case 'NO_CONNECTOR':
            return { title: 'No data source', msg: 'No market data connector is available to you. Ask an administrator to grant one.' };
        case 'BAD_SHAPE':
            return { title: 'Unexpected data', msg: 'The connector returned data this widget cannot read.' };
        default:
            return { title: "Couldn't load quotes", msg: 'Something went wrong fetching market data. Please retry.' };
    }
}

/* ---------- loading ---------- */
let reqId = 0;

async function loadQuotes(silent) {
    const mine = ++reqId;
    if (!state.prefs.symbols.length) {
        showEmpty('watchlist');
        return;
    }
    $('refreshBtn').classList.add('is-loading');
    if (!silent) showState('loading');
    try {
        const connectors = await getConnectors();
        const id = await resolveConnectorId(connectors);
        const quotes = await fetchQuotes(connectors, id, state.prefs.symbols);
        if (mine !== reqId) return;

        const flash = new Map();
        for (const q of quotes) {
            const prev = state.quotes.get(q.symbol);
            if (prev && prev.last !== q.last) flash.set(q.symbol, q.last > prev.last ? 'up' : 'down');
        }
        state.flash = flash;
        state.quotes = new Map(quotes.map((q) => [q.symbol, q]));
        state.updatedAt = Date.now();
        state.error = null;
        setMsg('');
        notif.reportRecovery();
        notif.checkMoves(quotes);
        if (!quotes.length) {
            showEmpty('noquotes');
        } else {
            showState('data');
            renderAll();
        }
    } catch (err) {
        if (mine !== reqId) return;
        const d = describeError(err);
        notif.reportFailure(d.title, d.msg);
        if (silent && state.quotes.size) {
            state.error = d.msg;
            setMsg(d.msg);
            renderStatus();
        } else {
            showError(d.title, d.msg);
        }
    } finally {
        if (mine === reqId) $('refreshBtn').classList.remove('is-loading');
    }
}

function showError(title, msg) {
    $('errTitle').textContent = title;
    $('errMsg').textContent = msg;
    showState('error');
    renderStatus();
}

function showEmpty(kind) {
    state.emptyKind = kind;
    if (kind === 'watchlist') {
        $('emptyTitle').textContent = 'Your watchlist is empty';
        $('emptyMsg').textContent = 'Add a symbol above to start tracking prices, or restore the starter list.';
        $('emptyPrimary').textContent = 'Add a symbol';
        $('emptySecondary').textContent = 'Restore defaults';
        $('emptySecondary').classList.add('is-shown');
    } else {
        $('emptyTitle').textContent = 'No quotes came back';
        $('emptyMsg').textContent = 'The data source returned nothing for these symbols. Try again or check the symbols.';
        $('emptyPrimary').textContent = 'Retry';
        $('emptySecondary').classList.remove('is-shown');
    }
    showState('empty');
    renderStatus();
    renderCount();
}

/* ---------- status ---------- */
function renderCount() {
    $('count').textContent = String(state.prefs.symbols.length);
}

function renderStatus() {
    const s = $('status');
    if (state.updatedAt === null) {
        s.textContent = '';
        s.classList.remove('is-stale');
        return;
    }
    const stale = Boolean(state.error) || Date.now() - state.updatedAt > STALE_AFTER_MS;
    s.textContent = (stale ? 'Stale \u00b7 ' : 'Updated ') + fmtTime(state.updatedAt, DISPLAY_TIMEZONE);
    s.classList.toggle('is-stale', stale);
}
setInterval(renderStatus, 30000);

/* ---------- table ---------- */
function visibleColumns() {
    const set = new Set(state.prefs.columns);
    return COLUMNS.filter((c) => c.locked || set.has(c.key));
}

function renderHead() {
    const tr = document.createElement('tr');
    for (const col of visibleColumns()) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.dataset.p = String(col.priority);
        th.dataset.kind = col.kind;
        const active = state.prefs.sortKey === col.key;
        th.setAttribute('aria-sort', active ? (state.prefs.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
        const btn = el('button', 'sort-btn');
        btn.type = 'button';
        btn.dataset.key = col.key;
        btn.append(el('span', '', col.label), el('span', 'arrow', active ? (state.prefs.sortDir === 'asc' ? '\u25b2' : '\u25bc') : ''));
        th.append(btn);
        tr.append(th);
    }
    const act = document.createElement('th');
    act.className = 'col-actions';
    act.scope = 'col';
    act.append(el('span', 'sr-only', 'Actions'));
    tr.append(act);
    $('thead').replaceChildren(tr);
}

/** @returns {Entry[]} */
function buildEntries() {
    const f = state.filter.trim().toLowerCase();
    let list = state.prefs.symbols.map((symbol) => ({ symbol, q: state.quotes.get(symbol) || null }));
    if (f) {
        list = list.filter((e) => e.symbol.toLowerCase().includes(f) || (e.q && e.q.name && e.q.name.toLowerCase().includes(f)));
    }
    const col = state.prefs.sortKey ? getColumn(state.prefs.sortKey) : null;
    if (col) {
        const dir = state.prefs.sortDir === 'asc' ? 1 : -1;
        list = list
            .map((e, i) => ({ e, i, v: col.get(e) }))
            .sort((a, b) => {
                const an = a.v === null || a.v === undefined;
                const bn = b.v === null || b.v === undefined;
                if (an || bn) return an === bn ? a.i - b.i : an ? 1 : -1; // missing always last
                if (typeof a.v === 'string' && typeof b.v === 'string') return a.v.localeCompare(b.v) * dir;
                return (Number(a.v) - Number(b.v)) * dir || a.i - b.i;
            })
            .map((x) => x.e);
    }
    return list;
}

/** @param {ColumnDef} col @param {Entry} e */
function buildCell(col, e) {
    const td = document.createElement('td');
    td.dataset.p = String(col.priority);
    td.dataset.kind = col.kind;
    const v = col.get(e);
    switch (col.kind) {
        case 'symbol': {
            const wrap = el('div', 'sym');
            wrap.append(el('strong', 'ticker', e.symbol));
            if (e.q && e.q.name) wrap.append(el('span', 'name', e.q.name));
            else if (!e.q) wrap.append(el('span', 'name', 'No data'));
            td.append(wrap);
            break;
        }
        case 'price': {
            td.textContent = fmtPrice(v);
            if (col.key === 'last') {
                const fl = state.flash.get(e.symbol);
                if (fl) td.classList.add('flash-' + fl);
            }
            break;
        }
        case 'signed':
        case 'pct': {
            const dir = e.q ? direction(e.q.change !== null ? e.q.change : e.q.changePct) : 'flat';
            const pill = el('span', 'delta ' + dir);
            const arrow = dir === 'up' ? '\u25b2 ' : dir === 'down' ? '\u25bc ' : '';
            pill.textContent = (typeof v === 'number' ? arrow : '') + (col.kind === 'signed' ? fmtSigned(v) : fmtPct(v));
            td.append(pill);
            break;
        }
        case 'volume':
            td.textContent = fmtVolume(v);
            break;
        case 'range': {
            if (typeof v === 'number') {
                const r = el('div', 'range');
                r.style.setProperty('--pos', String(Math.round(v * 100)));
                r.setAttribute('role', 'img');
                r.setAttribute('aria-label', 'Last price at ' + Math.round(v * 100) + ' percent of day range');
                r.append(el('i', 'range-dot'));
                td.append(r);
            } else td.textContent = PLACEHOLDER;
            break;
        }
        default:
            td.textContent = PLACEHOLDER;
    }
    return td;
}

function renderBody() {
    const cols = visibleColumns();
    const entries = buildEntries();
    const frag = document.createDocumentFragment();
    if (!entries.length) {
        const tr = document.createElement('tr');
        const td = el('td', 'no-match', 'No symbols match your filter.');
        td.colSpan = cols.length + 1;
        tr.append(td);
        frag.append(tr);
    }
    for (const e of entries) {
        const tr = document.createElement('tr');
        tr.dataset.symbol = e.symbol;
        tr.tabIndex = 0;
        if (state.selected === e.symbol) tr.classList.add('selected');
        for (const col of cols) tr.append(buildCell(col, e));

        const act = el('td', 'col-actions');
        const chart = el('button', 'row-btn', '\u2197');
        chart.type = 'button';
        chart.dataset.action = 'chart';
        chart.setAttribute('aria-label', 'Open chart for ' + e.symbol);
        chart.title = 'Open chart';
        const rm = el('button', 'row-btn', '\u00d7');
        rm.type = 'button';
        rm.dataset.action = 'remove';
        rm.setAttribute('aria-label', 'Remove ' + e.symbol + ' from watchlist');
        rm.title = 'Remove';
        act.append(chart, rm);
        tr.append(act);
        frag.append(tr);
    }
    $('tbody').replaceChildren(frag);
    state.flash = new Map(); // flash once per refresh only
}

function renderAll() {
    renderCount();
    renderStatus();
    renderHead();
    renderBody();
}

function updateSelection(scroll) {
    $('tbody')
        .querySelectorAll('tr[data-symbol]')
        .forEach((tr) => {
            const on = tr.dataset.symbol === state.selected;
            tr.classList.toggle('selected', on);
            if (on && scroll) tr.scrollIntoView({ block: 'nearest' });
        });
}

/* ---------- actions ---------- */
function selectSymbol(symbol) {
    state.selected = symbol;
    updateSelection(false);
    const q = state.quotes.get(symbol);
    broadcastInstrument(symbol, q ? q.name : null); // user action only
}

/** A notification was clicked: select its row (user action, so it broadcasts), or offer to add the symbol. */
function selectFromNotice(symbol) {
    if (!state.prefs.symbols.includes(symbol)) {
        queuePending(symbol, false);
        return;
    }
    if (currentState === 'data' && state.filter) {
        state.filter = '';
        /** @type {HTMLInputElement} */ ($('filterInput')).value = '';
        renderBody();
    }
    selectSymbol(symbol);
    if (currentState === 'data') updateSelection(true);
}

function removeSymbol(symbol) {
    state.prefs.symbols = state.prefs.symbols.filter((s) => s !== symbol);
    state.quotes.delete(symbol);
    notif.forget(symbol);
    if (state.selected === symbol) state.selected = null;
    savePrefs(state.prefs);
    renderCount();
    if (!state.prefs.symbols.length) showEmpty('watchlist');
    else renderBody();
}

function addSymbol(raw) {
    const sym = normalizeSymbol(raw);
    if (!sym) {
        setMsg('Enter a valid symbol, such as AAPL or BRK.B.');
        return false;
    }
    if (state.prefs.symbols.includes(sym)) {
        setMsg(sym + ' is already in your watchlist.');
        if (currentState === 'data') {
            state.selected = sym;
            state.filter = '';
            $('filterInput').value = '';
            renderBody();
            updateSelection(true);
        }
        return false;
    }
    if (state.prefs.symbols.length >= MAX_SYMBOLS) {
        setMsg('Watchlist is full (' + MAX_SYMBOLS + ' symbols). Remove one to add another.');
        return false;
    }
    state.prefs.symbols.push(sym);
    savePrefs(state.prefs);
    setMsg('');
    renderCount();
    loadQuotes(state.quotes.size > 0);
    return true;
}

function resetWatchlist() {
    const keep = { connectorId: state.prefs.connectorId, notifOpen: state.prefs.notifOpen, alertPct: state.prefs.alertPct };
    state.prefs = defaultPrefs();
    state.prefs.symbols = [...DEFAULT_SYMBOLS];
    state.prefs.columns = [...DEFAULT_COLUMNS];
    Object.assign(state.prefs, keep);
    state.selected = null;
    savePrefs(state.prefs);
    notif.resetAlerts();
    setMsg('');
    renderCount();
    closeSettings();
    loadQuotes(false);
}

/* ---------- pending (FDC3 inbound) ---------- */
function renderPending() {
    const box = $('pending');
    box.replaceChildren();
    for (const sym of state.pending) {
        const chip = el('div', 'chip');
        chip.append(el('strong', '', sym));
        const add = el('button', 'chip-btn', 'Add');
        add.type = 'button';
        add.setAttribute('aria-label', 'Add ' + sym + ' to watchlist');
        add.addEventListener('click', () => {
            state.pending = state.pending.filter((s) => s !== sym);
            renderPending();
            addSymbol(sym);
        });
        const dismiss = el('button', 'chip-btn', '\u00d7');
        dismiss.type = 'button';
        dismiss.setAttribute('aria-label', 'Dismiss ' + sym);
        dismiss.addEventListener('click', () => {
            state.pending = state.pending.filter((s) => s !== sym);
            renderPending();
        });
        chip.append(add, dismiss);
        box.append(chip);
    }
    box.classList.toggle('is-visible', state.pending.length > 0);
}

/** @param {string} sym @param {boolean} [announce] also post a notification @returns {boolean} whether a new chip was queued */
function queuePending(sym, announce = true) {
    if (state.prefs.symbols.includes(sym) || state.pending.includes(sym)) return false;
    state.pending = [...state.pending, sym].slice(-4);
    renderPending();
    if (announce) {
        notif.notify({ type: 'info', symbol: sym, title: sym + ' received', message: 'Shared by another app. Use the chip above to add it to your watchlist.' });
    }
    return true;
}

function handleInstrument(ctx) {
    const sym = normalizeSymbol(ctx && ctx.id && ctx.id.ticker);
    if (!sym || sym === state.selected) return; // duplicate guard; never rebroadcast
    if (state.prefs.symbols.includes(sym)) {
        state.selected = sym;
        if (currentState === 'data') updateSelection(true);
    } else {
        queuePending(sym);
    }
}

function handleInstrumentList(ctx) {
    const list = ctx && Array.isArray(ctx.instruments) ? ctx.instruments.slice(0, 20) : [];
    let added = 0;
    for (const item of list) {
        const sym = normalizeSymbol(item && item.id && item.id.ticker);
        if (sym && queuePending(sym, false)) added += 1;
    }
    if (added > 0) {
        notif.notify({
            type: 'info',
            title: String(added) + (added === 1 ? ' instrument received' : ' instruments received'),
            message: 'Shared by another app. Use the chips above to add them to your watchlist.',
        });
    }
}

/* ---------- settings popover ---------- */
function closeSettings() {
    $('settings').classList.remove('is-visible');
    $('settingsBtn').setAttribute('aria-expanded', 'false');
}

function buildSettings() {
    const root = $('settings');
    root.replaceChildren();

    root.append(el('h2', 'set-title', 'Columns'));
    const colBox = el('div', 'set-group');
    for (const col of COLUMNS) {
        if (col.locked) continue;
        const label = el('label', 'chk');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = state.prefs.columns.includes(col.key);
        input.addEventListener('change', () => {
            const set = new Set(state.prefs.columns);
            if (input.checked) set.add(col.key);
            else set.delete(col.key);
            state.prefs.columns = COLUMNS.filter((c) => c.locked || set.has(c.key)).map((c) => c.key);
            if (!input.checked && state.prefs.sortKey === col.key) state.prefs.sortKey = null;
            savePrefs(state.prefs);
            if (currentState === 'data') {
                renderHead();
                renderBody();
            }
        });
        label.append(input, el('span', '', col.label));
        colBox.append(label);
    }
    root.append(colBox);
    root.append(el('p', 'set-hint', 'Narrow tiles show fewer columns automatically.'));

    if (state.sources.length > 1) {
        root.append(el('h2', 'set-title', 'Data source'));
        const srcBox = el('div', 'set-group set-col');
        const active = (state.sources.find((s) => s.connectorId === state.prefs.connectorId) || state.sources[0]).connectorId;
        for (const src of state.sources) {
            const label = el('label', 'chk');
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'source';
            input.checked = src.connectorId === active;
            input.addEventListener('change', () => {
                state.prefs.connectorId = src.connectorId;
                savePrefs(state.prefs);
                closeSettings();
                loadQuotes(false);
            });
            label.append(input, el('span', '', src.name));
            srcBox.append(label);
        }
        root.append(srcBox);
    }

    const reset = el('button', 'btn btn-block', 'Reset watchlist');
    reset.type = 'button';
    reset.addEventListener('click', resetWatchlist);
    root.append(reset);
}

function toggleSettings() {
    const root = $('settings');
    const open = !root.classList.contains('is-visible');
    if (!open) {
        closeSettings();
        return;
    }
    buildSettings();
    root.classList.add('is-visible');
    $('settingsBtn').setAttribute('aria-expanded', 'true');
    const first = root.querySelector('input');
    if (first) /** @type {HTMLElement} */ (first).focus();
}

/* ---------- wiring ---------- */
function wire() {
    $('toolbar').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const input = /** @type {HTMLInputElement} */ ($('addInput'));
        if (addSymbol(input.value)) input.value = '';
    });
    $('addInput').addEventListener('input', () => setMsg(''));
    $('filterInput').addEventListener('input', (ev) => {
        state.filter = /** @type {HTMLInputElement} */ (ev.target).value.slice(0, 30);
        if (currentState === 'data') renderBody();
    });

    $('refreshBtn').addEventListener('click', () => loadQuotes(state.quotes.size > 0));
    $('retryBtn').addEventListener('click', () => loadQuotes(false));
    $('settingsBtn').addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleSettings();
    });
    $('emptyPrimary').addEventListener('click', () => {
        if (state.emptyKind === 'watchlist') $('addInput').focus();
        else loadQuotes(false);
    });
    $('emptySecondary').addEventListener('click', resetWatchlist);

    $('thead').addEventListener('click', (ev) => {
        const btn = /** @type {HTMLElement} */ (ev.target).closest('button.sort-btn');
        if (!btn) return;
        const key = btn.dataset.key;
        if (state.prefs.sortKey === key) {
            if (state.prefs.sortDir === 'desc') state.prefs.sortDir = 'asc';
            else {
                state.prefs.sortKey = null; // third click clears sorting
                state.prefs.sortDir = 'desc';
            }
        } else {
            state.prefs.sortKey = key || null;
            state.prefs.sortDir = key === 'symbol' ? 'asc' : 'desc';
        }
        savePrefs(state.prefs);
        renderHead();
        renderBody();
    });

    const tbody = $('tbody');
    tbody.addEventListener('click', (ev) => {
        const target = /** @type {HTMLElement} */ (ev.target);
        const tr = target.closest('tr[data-symbol]');
        if (!tr) return;
        const sym = tr.dataset.symbol;
        if (!sym) return;
        const btn = target.closest('button[data-action]');
        if (btn && btn.dataset.action === 'remove') return removeSymbol(sym);
        if (btn && btn.dataset.action === 'chart') {
            const q = state.quotes.get(sym);
            return void raiseViewChart(sym, q ? q.name : null);
        }
        selectSymbol(sym);
    });
    tbody.addEventListener('dblclick', (ev) => {
        const tr = /** @type {HTMLElement} */ (ev.target).closest('tr[data-symbol]');
        if (!tr || !tr.dataset.symbol) return;
        const q = state.quotes.get(tr.dataset.symbol);
        void raiseViewChart(tr.dataset.symbol, q ? q.name : null);
    });
    tbody.addEventListener('keydown', (ev) => {
        const tr = /** @type {HTMLElement} */ (ev.target);
        if (tr.tagName !== 'TR' || !tr.dataset.symbol) return;
        if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectSymbol(tr.dataset.symbol);
        } else if (ev.key === 'Delete') {
            removeSymbol(tr.dataset.symbol);
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            const next = ev.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling;
            if (next instanceof HTMLElement) next.focus();
        }
    });

    document.addEventListener('click', (ev) => {
        const root = $('settings');
        if (root.classList.contains('is-visible') && !root.contains(/** @type {Node} */ (ev.target))) closeSettings();
    });
    document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        if ($('settings').classList.contains('is-visible')) {
            closeSettings();
            $('settingsBtn').focus();
        } else {
            notif.closeOverlay();
        }
    });

    onThemeChange(() => {
        if (currentState === 'data') renderBody();
    });
}

function init() {
    // The panel exists before any FDC3 callback or async work can reach it
    notif = initNotifPanel({
        getPrefs: () => state.prefs,
        savePrefs,
        onSelect: selectFromNotice,
    });
    // FDC3 listeners register first, before any async work
    initFdc3({ onInstrument: handleInstrument, onInstrumentList: handleInstrumentList });
    wire();
    renderCount();
    loadQuotes(false);
}

init();
