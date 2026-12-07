/** Path of the quotes endpoint on the market-data REST connector. Adjust to match your connector. */
export const QUOTES_PATH = '/v1/quotes';

export const STORAGE_KEY = 'here.watchlist.prefs.v1';
export const MAX_SYMBOLS = 50;
export const STALE_AFTER_MS = 120000;
export const DISPLAY_TIMEZONE = 'Europe/London';

export const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'TSLA', 'JPM', 'XOM'];
export const DEFAULT_COLUMNS = ['symbol', 'last', 'change', 'changePct', 'volume', 'range'];
