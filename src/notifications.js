import { MAX_NOTICES } from './config.js';

/** @typedef {import('./types.js').Quote} Quote */
/** @typedef {import('./types.js').Notice} Notice */
/** @typedef {import('./types.js').NoticeInit} NoticeInit */
/** @typedef {import('./types.js').Move} Move */

/**
 * Find symbols whose day move has newly crossed the alert threshold.
 * A symbol alerts once when it enters the zone (or flips sign inside it), not on every refresh.
 * Returns raw numbers only; formatting lives in the UI layer.
 *
 * @param {Quote[]} quotes
 * @param {Map<string, number>} alerted  symbol -> sign (1 | -1) of the move already alerted
 * @param {number} thresholdPct          percent units; 0 disables alerts
 * @returns {{ entered: Move[], active: Map<string, number> }}  entered is sorted by largest absolute move first
 */
export function detectMoves(quotes, alerted, thresholdPct) {
    /** @type {Map<string, number>} */
    const active = new Map();
    /** @type {Move[]} */
    const entered = [];
    if (typeof thresholdPct === 'number' && Number.isFinite(thresholdPct) && thresholdPct > 0) {
        for (const q of quotes) {
            const pct = q.changePct;
            if (typeof pct !== 'number' || !Number.isFinite(pct) || Math.abs(pct) < thresholdPct) continue;
            const sign = pct > 0 ? 1 : -1;
            active.set(q.symbol, sign);
            if (alerted.get(q.symbol) !== sign) entered.push({ symbol: q.symbol, pct, last: q.last });
        }
    }
    entered.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    return { entered, active };
}

/**
 * In-memory notification store. Newest first, capped at `max`.
 * @param {number} [max]
 */
export function createNoticeStore(max = MAX_NOTICES) {
    /** @type {Notice[]} */
    let items = [];
    let nextId = 1;
    /** @type {Set<() => void>} */
    const subs = new Set();
    const emit = () => {
        for (const fn of subs) {
            try {
                fn();
            } catch {
                /* a failing subscriber must not break the store */
            }
        }
    };
    return {
        /** @param {NoticeInit} init @returns {Notice} */
        add(init) {
            /** @type {Notice} */
            const n = {
                id: nextId++,
                type: init.type,
                symbol: init.symbol ?? null,
                title: init.title ?? null,
                message: init.message ?? null,
                pct: typeof init.pct === 'number' ? init.pct : null,
                last: typeof init.last === 'number' ? init.last : null,
                threshold: typeof init.threshold === 'number' ? init.threshold : null,
                at: Date.now(),
                read: false,
            };
            items = [n, ...items].slice(0, max);
            emit();
            return n;
        },
        /** @returns {Notice[]} */
        all: () => items,
        /** @returns {number} */
        unread: () => items.reduce((c, n) => c + (n.read ? 0 : 1), 0),
        markAllRead() {
            if (!items.some((n) => !n.read)) return;
            items = items.map((n) => (n.read ? n : { ...n, read: true }));
            emit();
        },
        /** @param {number} id */
        markRead(id) {
            if (!items.some((n) => n.id === id && !n.read)) return;
            items = items.map((n) => (n.id === id ? { ...n, read: true } : n));
            emit();
        },
        /** @param {number} id */
        dismiss(id) {
            items = items.filter((n) => n.id !== id);
            emit();
        },
        clear() {
            if (!items.length) return;
            items = [];
            emit();
        },
        /** @param {() => void} fn @returns {() => void} */
        subscribe(fn) {
            subs.add(fn);
            return () => subs.delete(fn);
        },
    };
}
