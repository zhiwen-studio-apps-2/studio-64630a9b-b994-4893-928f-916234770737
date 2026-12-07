/**
 * FDC3 helpers. Only window.fdc3 is used; every call is guarded and wrapped.
 * Broadcasts must only be called from direct user actions, never from listeners.
 */

/** @param {unknown} p */
function swallow(p) {
    if (p && typeof /** @type {Promise<unknown>} */ (p).catch === 'function') {
        /** @type {Promise<unknown>} */ (p).catch(() => {});
    }
}

/**
 * @param {{ onInstrument: (ctx: any) => void, onInstrumentList: (ctx: any) => void }} handlers
 */
export function initFdc3(handlers) {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        swallow(
            window.fdc3.addContextListener('fdc3.instrument', (context) => {
                try {
                    handlers.onInstrument(context);
                } catch {
                    /* inner catch */
                }
            }),
        );
    } catch {
        /* registration failed: widget stays usable */
    }
    try {
        swallow(
            window.fdc3.addContextListener('fdc3.instrumentList', (context) => {
                try {
                    handlers.onInstrumentList(context);
                } catch {
                    /* inner catch */
                }
            }),
        );
    } catch {
        /* registration failed */
    }
}

/** @param {string} symbol @param {string|null} name */
function instrumentContext(symbol, name) {
    const ctx = { type: 'fdc3.instrument', id: { ticker: symbol } };
    if (name) ctx.name = name;
    return ctx;
}

/** @param {string} symbol @param {string|null} name */
export function broadcastInstrument(symbol, name) {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        swallow(window.fdc3.broadcast(instrumentContext(symbol, name)));
    } catch {
        /* no-op */
    }
}

/** @param {string} symbol @param {string|null} name */
export async function raiseViewChart(symbol, name) {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        await window.fdc3.raiseIntent('ViewChart', instrumentContext(symbol, name));
    } catch {
        /* no handler or broker unavailable */
    }
}
