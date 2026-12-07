/** Path of the quotes endpoint on the market-data REST connector. Adjust to match your connector. */
export const QUOTES_PATH = '/v1/quotes';

export const STORAGE_KEY = 'here.watchlist.prefs.v1';
export const MAX_SYMBOLS = 50;
export const STALE_AFTER_MS = 120000;
export const DISPLAY_TIMEZONE = 'Europe/London';

export const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'TSLA', 'JPM', 'XOM'];
export const DEFAULT_COLUMNS = ['symbol', 'last', 'change', 'changePct', 'volume', 'range'];

/* ---- notification panel ---- */
/** Day-move alert thresholds in percent. 0 turns price alerts off. */
export const ALERT_OPTIONS = [0, 1, 2, 3, 5];
export const DEFAULT_ALERT_PCT = 2;
export const MAX_NOTICES = 50;
/** Container width at which the panel docks beside the table instead of sliding over it. */
export const WIDE_PX = 600;
/** While the panel is open, new notifications are marked read after this long. */
export const READ_AFTER_MS = 6000;
