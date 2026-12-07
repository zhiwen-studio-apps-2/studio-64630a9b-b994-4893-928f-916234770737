import { DISPLAY_TIMEZONE, ALERT_OPTIONS, WIDE_PX, READ_AFTER_MS } from './config.js';
import { createNoticeStore, detectMoves } from './notifications.js';
import { fmtPct, fmtPrice, fmtTime, direction } from './format.js';

/** @typedef {import('./types.js').Quote} Quote */
/** @typedef {import('./types.js').Notice} Notice */
/** @typedef {import('./types.js').NoticeInit} NoticeInit */
/** @typedef {import('./types.js').Prefs} Prefs */

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * Right-hand notification panel: price-move alerts, data-feed warnings and cross-app events.
 * All text is rendered with DOM text APIs.
 *
 * @param {{ getPrefs: () => Prefs, savePrefs: (p: Prefs) => void, onSelect: (symbol: string) => void }} deps
 */
export function initNotifPanel({ getPrefs, savePrefs, onSelect }) {
    const store = createNoticeStore();
    const widget = $('widget');
    const panel = $('notifPanel');
    const bell = $('notifBtn');
    const list = $('notifList');

    /** @type {Map<string, number>} */
    let alerted = new Map();
    /** @type {Quote[]} */
    let lastQuotes = [];
    let failing = false;
    let open = false;
    let readTimer = 0;
    let liveTimer = 0;
    let liveCount = 0;

    const isWide = () => widget.clientWidth >= WIDE_PX;

    /* ---------- render ---------- */
    /** @param {Notice} n */
    function buildNotice(n) {
        const tone = n.type === 'move' ? (n.pct !== null && n.pct < 0 ? 'down' : 'up') : n.type;
        const li = el('li', 'notice' + (n.read ? '' : ' is-unread'));
        li.dataset.type = tone;
        li.dataset.id = String(n.id);
        li.append(el('i', 'notice-dot'));

        const main = n.symbol ? el('button', 'notice-main') : el('div', 'notice-main');
        if (n.symbol) {
            /** @type {HTMLButtonElement} */ (main).type = 'button';
            main.dataset.symbol = n.symbol;
        }
        const head = el('div', 'notice-head');
        if (n.type === 'move' && n.symbol) {
            head.append(el('strong', 'ticker', n.symbol));
            const dir = direction(n.pct);
            const pill = el('span', 'delta ' + dir, (dir === 'up' ? '\u25b2 ' : dir === 'down' ? '\u25bc ' : '') + fmtPct(n.pct));
            head.append(pill);
        } else {
            head.append(el('strong', 'notice-title', n.title || ''));
        }
        head.append(el('span', 'notice-time', fmtTime(n.at, DISPLAY_TIMEZONE)));
        main.append(head);

        let body = n.message || '';
        if (n.type === 'move') {
            body = (n.pct !== null && n.pct < 0 ? 'Down' : 'Up') + ' beyond \u00b1' + String(n.threshold) + '% \u00b7 Last ' + fmtPrice(n.last);
        }
        if (body) main.append(el('div', 'notice-body', body));
        li.append(main);

        const x = el('button', 'row-btn notice-x', '\u00d7');
        x.type = 'button';
        x.dataset.action = 'dismiss';
        x.setAttribute('aria-label', 'Dismiss notification');
        x.title = 'Dismiss';
        li.append(x);
        return li;
    }

    function render() {
        const items = store.all();
        const frag = document.createDocumentFragment();
        for (const n of items) frag.append(buildNotice(n));
        list.replaceChildren(frag);
        list.classList.toggle('is-visible', items.length > 0);
        $('notifEmpty').classList.toggle('is-visible', items.length === 0);

        const unread = store.unread();
        const badge = $('notifBadge');
        badge.textContent = unread > 9 ? '9+' : String(unread);
        badge.classList.toggle('is-visible', unread > 0);
        bell.setAttribute('aria-label', unread > 0 ? 'Notifications, ' + unread + ' unread' : 'Notifications');
        const chip = $('notifUnread');
        chip.textContent = String(unread);
        chip.classList.toggle('is-visible', unread > 0);
        /** @type {HTMLButtonElement} */ ($('notifReadAll')).disabled = unread === 0;
        /** @type {HTMLButtonElement} */ ($('notifClear')).disabled = items.length === 0;
        scheduleRead();
    }

    function scheduleRead() {
        clearTimeout(readTimer);
        if (open && store.unread() > 0) readTimer = window.setTimeout(() => store.markAllRead(), READ_AFTER_MS);
    }

    /* ---------- threshold control ---------- */
    function buildSeg() {
        const seg = $('alertSeg');
        seg.replaceChildren();
        for (const v of ALERT_OPTIONS) {
            const b = el('button', '', v === 0 ? 'Off' : String(v) + '%');
            b.type = 'button';
            b.dataset.v = String(v);
            seg.append(b);
        }
        refreshSeg();
    }

    function refreshSeg() {
        const th = getPrefs().alertPct;
        $('alertSeg')
            .querySelectorAll('button')
            .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === th)));
        $('notifHint').textContent =
            th > 0 ? 'Alerts appear when a symbol moves \u00b1' + String(th) + '% or more on the day.' : 'Price alerts are off. Pick a threshold below to turn them on.';
    }

    /* ---------- open / close ---------- */
    /** @param {boolean} next @param {boolean} persist */
    function setOpen(next, persist) {
        open = next;
        panel.classList.toggle('is-open', next);
        bell.setAttribute('aria-expanded', String(next));
        if (persist) {
            const p = getPrefs();
            p.notifOpen = next;
            savePrefs(p);
        }
        if (next) scheduleRead();
        else {
            clearTimeout(readTimer);
            store.markAllRead();
        }
    }

    /* ---------- public actions ---------- */
    /** @param {NoticeInit} init */
    function notify(init) {
        store.add(init);
        liveCount += 1;
        $('notifLive').textContent = '';
        clearTimeout(liveTimer);
        liveTimer = window.setTimeout(() => {
            $('notifLive').textContent = String(liveCount) + (liveCount === 1 ? ' new notification' : ' new notifications');
            liveCount = 0;
        }, 400);
    }

    /** @param {Quote[]} quotes */
    function checkMoves(quotes) {
        lastQuotes = quotes;
        const th = getPrefs().alertPct;
        const { entered, active } = detectMoves(quotes, alerted, th);
        alerted = active;
        for (const m of [...entered].reverse()) {
            notify({ type: 'move', symbol: m.symbol, pct: m.pct, last: m.last, threshold: th });
        }
    }

    /* ---------- wiring ---------- */
    bell.addEventListener('click', () => {
        setOpen(!open, isWide());
        if (open && !isWide()) $('notifClose').focus();
    });
    $('notifClose').addEventListener('click', () => {
        setOpen(false, isWide());
        bell.focus();
    });
    $('notifReadAll').addEventListener('click', () => store.markAllRead());
    $('notifClear').addEventListener('click', () => {
        store.clear();
        $('notifClose').focus();
    });

    $('alertSeg').addEventListener('click', (ev) => {
        const b = /** @type {HTMLElement} */ (ev.target).closest('button[data-v]');
        if (!b) return;
        const v = Number(/** @type {HTMLElement} */ (b).dataset.v);
        if (!ALERT_OPTIONS.includes(v)) return;
        const p = getPrefs();
        p.alertPct = v;
        savePrefs(p);
        alerted = new Map(); // re-evaluate against the new threshold
        refreshSeg();
        checkMoves(lastQuotes);
    });

    list.addEventListener('click', (ev) => {
        const target = /** @type {HTMLElement} */ (ev.target);
        const li = target.closest('li.notice');
        if (!li) return;
        const id = Number(/** @type {HTMLElement} */ (li).dataset.id);
        if (target.closest('button[data-action="dismiss"]')) {
            const idx = Array.from(list.children).indexOf(li);
            store.dismiss(id);
            const xs = list.querySelectorAll('.notice-x');
            const next = xs[Math.min(idx, xs.length - 1)];
            /** @type {HTMLElement} */ (next || $('notifClose')).focus();
            return;
        }
        const main = /** @type {HTMLElement|null} */ (target.closest('button.notice-main'));
        if (main && main.dataset.symbol) {
            store.markRead(id);
            onSelect(main.dataset.symbol);
        }
    });

    store.subscribe(render);
    buildSeg();
    render();
    setOpen(isWide() && getPrefs().notifOpen !== false, false);

    return {
        notify,
        checkMoves,
        /** Stop tracking a removed symbol. @param {string} symbol */
        forget(symbol) {
            alerted.delete(symbol);
            lastQuotes = lastQuotes.filter((q) => q.symbol !== symbol);
        },
        /** Clear alert memory, for example after a watchlist reset. */
        resetAlerts() {
            alerted = new Map();
            lastQuotes = [];
            refreshSeg();
        },
        /** @param {string} title @param {string} message */
        reportFailure(title, message) {
            if (failing) return; // one warning per outage
            failing = true;
            notify({ type: 'warn', title, message });
        },
        reportRecovery() {
            if (!failing) return;
            failing = false;
            notify({ type: 'info', title: 'Quotes recovered', message: 'Market data is updating again.' });
        },
        /** Close the overlay (narrow tiles only). @returns {boolean} whether it was closed */
        closeOverlay() {
            if (open && !isWide()) {
                setOpen(false, false);
                bell.focus();
                return true;
            }
            return false;
        },
    };
}
