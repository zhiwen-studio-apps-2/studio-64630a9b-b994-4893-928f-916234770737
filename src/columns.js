/** @typedef {import('./types.js').ColumnDef} ColumnDef */

const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** @type {ColumnDef[]} */
export const COLUMNS = [
    { key: 'symbol', label: 'Symbol', kind: 'symbol', priority: 0, locked: true, get: (e) => e.symbol },
    { key: 'last', label: 'Last', kind: 'price', priority: 0, get: (e) => (e.q ? e.q.last : null) },
    { key: 'change', label: 'Chg', kind: 'signed', priority: 1, get: (e) => (e.q ? e.q.change : null) },
    { key: 'changePct', label: 'Chg %', kind: 'pct', priority: 0, get: (e) => (e.q ? e.q.changePct : null) },
    { key: 'volume', label: 'Volume', kind: 'volume', priority: 2, get: (e) => (e.q ? e.q.volume : null) },
    { key: 'open', label: 'Open', kind: 'price', priority: 2, get: (e) => (e.q ? e.q.open : null) },
    { key: 'high', label: 'High', kind: 'price', priority: 2, get: (e) => (e.q ? e.q.high : null) },
    { key: 'low', label: 'Low', kind: 'price', priority: 2, get: (e) => (e.q ? e.q.low : null) },
    { key: 'prevClose', label: 'Prev close', kind: 'price', priority: 2, get: (e) => (e.q ? e.q.prevClose : null) },
    {
        key: 'range',
        label: 'Day range',
        kind: 'range',
        priority: 2,
        /** Position of last within the day's low-high, 0..1 */
        get: (e) => {
            const q = e.q;
            if (!q) return null;
            const hi = fin(q.high);
            const lo = fin(q.low);
            if (hi === null || lo === null || hi <= lo) return null;
            return Math.min(1, Math.max(0, (q.last - lo) / (hi - lo)));
        },
    },
];

export const COLUMN_KEYS = COLUMNS.map((c) => c.key);

/** @param {string} key @returns {ColumnDef|undefined} */
export function getColumn(key) {
    return COLUMNS.find((c) => c.key === key);
}
