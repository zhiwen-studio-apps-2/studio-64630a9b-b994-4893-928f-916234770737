/**
 * Notifies when the OS or platform theme changes. Colours come from CSS variables,
 * so this only re-runs dynamic rendering that depends on them.
 * @param {() => void} cb
 */
export function onThemeChange(cb) {
    try {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        if (typeof mq.addEventListener === 'function') mq.addEventListener('change', cb);
    } catch {
        /* matchMedia unavailable */
    }
    try {
        new MutationObserver(cb).observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme'],
        });
    } catch {
        /* observer unavailable */
    }
}
