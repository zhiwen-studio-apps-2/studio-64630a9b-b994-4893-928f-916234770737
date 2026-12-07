/**
 * @typedef {Object} Quote
 * @property {string} symbol
 * @property {string|null} name
 * @property {number} last
 * @property {number|null} change     absolute change vs previous close
 * @property {number|null} changePct  percent units (1.25 = +1.25%)
 * @property {number|null} open
 * @property {number|null} high
 * @property {number|null} low
 * @property {number|null} prevClose
 * @property {number|null} volume
 */

/**
 * @typedef {Object} Entry
 * @property {string} symbol
 * @property {Quote|null} q
 */

/**
 * @typedef {'symbol'|'price'|'signed'|'pct'|'volume'|'range'} ColumnKind
 */

/**
 * @typedef {Object} ColumnDef
 * @property {string} key
 * @property {string} label
 * @property {ColumnKind} kind
 * @property {0|1|2} priority   0 = always, 1 = standard+, 2 = expanded only
 * @property {boolean} [locked] cannot be hidden
 * @property {(e: Entry) => (number|string|null)} get  raw value, never formatted
 */

/**
 * @typedef {Object} Prefs
 * @property {string[]} symbols
 * @property {string[]} columns
 * @property {string|null} sortKey
 * @property {'asc'|'desc'} sortDir
 * @property {string|null} connectorId
 */

/**
 * @typedef {Object} Source
 * @property {string} connectorId
 * @property {string} name
 */

export {};
