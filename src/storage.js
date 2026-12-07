import { STORAGE_KEY, MAX_SYMBOLS, DEFAULT_SYMBOLS, DEFAULT_COLUMNS, ALERT_OPTIONS, DEFAULT_ALERT_PCT } from './config.js';
import { COLUMN_KEYS } from './columns.js';
import { normalizeSymbol } from './data.js';

/** @typedef {import('./types.js').Prefs} Prefs */

/** @returns {Prefs} */
export function defaultPrefs() {
    return {
        symbols: [...DEFAULT_SYMBOLS],
        columns: [...DEFAULT_COLUMNS],
        sortKey: null,
        sortDir: 'desc',
        connectorId: null,
        notifOpen: true,
        alertPct: DEFAULT_ALERT_PCT,
    };
}

/** Load and validate stored prefs (stored values are untrusted). @returns {Prefs} */
export function loadPrefs() {
    const prefs = defaultPrefs();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return prefs;
        const p = JSON.parse(raw);
        if (!p || typeof p !== 'object') return prefs;

        if (Array.isArray(p.symbols)) {
            const seen = new Set();
            for (const s of p.symbols) {
                const n = normalizeSymbol(s);
                if (n) seen.add(n);
            }
            prefs.symbols = [...seen].slice(0, MAX_SYMBOLS);
        }
        if (Array.isArray(p.columns)) {
            const cols = COLUMN_KEYS.filter((k) => k === 'symbol' || p.columns.includes(k));
            if (cols.length) prefs.columns = cols;
        }
        if (typeof p.sortKey === 'string' && COLUMN_KEYS.includes(p.sortKey)) prefs.sortKey = p.sortKey;
        if (p.sortDir === 'asc' || p.sortDir === 'desc') prefs.sortDir = p.sortDir;
        if (typeof p.connectorId === 'string' && p.connectorId.length <= 100) prefs.connectorId = p.connectorId;
        if (typeof p.notifOpen === 'boolean') prefs.notifOpen = p.notifOpen;
        if (typeof p.alertPct === 'number' && ALERT_OPTIONS.includes(p.alertPct)) prefs.alertPct = p.alertPct;
    } catch {
        /* corrupt storage: fall back to defaults */
    }
    return prefs;
}

/** @param {Prefs} prefs */
export function savePrefs(prefs) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
        /* storage unavailable: preferences last for the session only */
    }
}
