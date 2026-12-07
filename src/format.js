/** UI-layer formatting only. Every formatter guards non-finite input. */
export const PLACEHOLDER = '\u2013';

/** @param {unknown} v @returns {v is number} */
const ok = (v) => typeof v === 'number' && Number.isFinite(v);

/** @param {unknown} v */
export function fmtPrice(v) {
    if (!ok(v)) return PLACEHOLDER;
    const digits = Math.abs(v) < 1 ? 4 : 2;
    return v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** @param {unknown} v */
export function fmtSigned(v) {
    if (!ok(v)) return PLACEHOLDER;
    const sign = v > 0 ? '+' : v < 0 ? '\u2212' : '';
    return sign + fmtPrice(Math.abs(v));
}

/** @param {unknown} v */
export function fmtPct(v) {
    if (!ok(v)) return PLACEHOLDER;
    const sign = v > 0 ? '+' : v < 0 ? '\u2212' : '';
    return sign + Math.abs(v).toFixed(2) + '%';
}

const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });
/** @param {unknown} v */
export function fmtVolume(v) {
    return ok(v) ? compact.format(v) : PLACEHOLDER;
}

/** @param {unknown} v @returns {'up'|'down'|'flat'} */
export function direction(v) {
    if (!ok(v) || v === 0) return 'flat';
    return v > 0 ? 'up' : 'down';
}

/** @param {unknown} ms @param {string} timeZone */
export function fmtTime(ms, timeZone) {
    if (!ok(ms)) return PLACEHOLDER;
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(ms));
}
