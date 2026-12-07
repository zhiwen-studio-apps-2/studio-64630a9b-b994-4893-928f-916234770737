import { QUOTES_PATH } from './config.js';

/** @typedef {import('./types.js').Quote} Quote */

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-^=]{0,11}$/;

/**
 * Validate and normalise a user / FDC3 supplied symbol.
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeSymbol(value) {
    if (typeof value !== 'string') return null;
    const s = value.trim().toUpperCase();
    return SYMBOL_RE.test(s) ? s : null;
}

/** @param {unknown} v @returns {number|null} */
function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/** @param {Record<string, unknown>} row @param {string[]} keys */
function pick(row, keys) {
    for (const k of keys) {
        if (row[k] !== undefined && row[k] !== null) return row[k];
    }
    return null;
}

/**
 * Normalise one raw API row. Returns null when required fields are missing.
 * @param {unknown} raw
 * @returns {Quote|null}
 */
export function normalizeQuote(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const row = /** @type {Record<string, unknown>} */ (raw);
    const symbol = normalizeSymbol(pick(row, ['symbol', 'ticker']));
    const last = num(pick(row, ['last', 'price', 'close', 'regularMarketPrice']));
    if (!symbol || last === null) return null;

    const nameRaw = pick(row, ['name', 'longName', 'description']);
    const name = typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim().slice(0, 80) : null;

    const prevClose = num(pick(row, ['prevClose', 'previousClose', 'prev_close']));
    let change = num(pick(row, ['change', 'netChange']));
    let changePct = num(pick(row, ['changePercent', 'changePct', 'change_percent', 'pctChange']));
    if (change === null && prevClose !== null) change = last - prevClose;
    if (changePct === null && change !== null && prevClose !== null && prevClose !== 0) {
        changePct = (change / prevClose) * 100;
    }

    return {
        symbol,
        name,
        last,
        change,
        changePct,
        open: num(row.open),
        high: num(pick(row, ['high', 'dayHigh'])),
        low: num(pick(row, ['low', 'dayLow'])),
        prevClose,
        volume: num(pick(row, ['volume', 'regularMarketVolume'])),
    };
}

/**
 * Validate shape and sanitise rows. Keeps only requested symbols; last duplicate wins.
 * @param {unknown} payload
 * @param {string[]} requested
 * @returns {Quote[]}
 */
export function sanitizeQuotes(payload, requested) {
    let rows = null;
    if (Array.isArray(payload)) rows = payload;
    else if (payload && typeof payload === 'object') {
        const p = /** @type {Record<string, unknown>} */ (payload);
        for (const k of ['data', 'quotes', 'results']) {
            if (Array.isArray(p[k])) {
                rows = p[k];
                break;
            }
        }
    }
    if (!rows) throw codedError('BAD_SHAPE', 'Unexpected response from the market data connector');

    const wanted = new Set(requested);
    /** @type {Map<string, Quote>} */
    const bySymbol = new Map();
    for (const raw of rows) {
        const q = normalizeQuote(raw);
        if (q && wanted.has(q.symbol)) bySymbol.set(q.symbol, q);
    }
    return [...bySymbol.values()];
}

/**
 * @param {string} code @param {string} message
 * @returns {Error & {code: string}}
 */
export function codedError(code, message) {
    const err = /** @type {Error & {code: string}} */ (new Error(message));
    err.code = code;
    return err;
}

/**
 * @param {{ fetch: Function }} connectors
 * @param {string} connectorId
 * @param {string[]} symbols
 * @returns {Promise<Quote[]>}
 */
export async function fetchQuotes(connectors, connectorId, symbols) {
    const response = await connectors.fetch(connectorId, QUOTES_PATH, {
        query: { symbols: symbols.join(',') },
    });
    if (!response.ok) throw codedError('HTTP_' + String(response.status), 'Market data request failed');
    const payload = await response.json();
    return sanitizeQuotes(payload, symbols);
}
