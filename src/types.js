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
 * @property {boolean} notifOpen  whether the docked notification panel is open (wide tiles)
 * @property {number} alertPct    day-move alert threshold in percent units; 0 = off
 */

/**
 * @typedef {Object} Source
 * @property {string} connectorId
 * @property {string} name
 */

/**
 * @typedef {'move'|'warn'|'info'} NoticeType
 */

/**
 * @typedef {Object} NoticeInit
 * @property {NoticeType} type
 * @property {string|null} [symbol]
 * @property {string|null} [title]       developer-authored text for warn/info
 * @property {string|null} [message]     developer-authored text for warn/info
 * @property {number|null} [pct]         move only: percent units, signed
 * @property {number|null} [last]        move only: last price
 * @property {number|null} [threshold]   move only: alert threshold in percent units
 */

/**
 * @typedef {Object} Notice
 * @property {number} id
 * @property {NoticeType} type
 * @property {string|null} symbol
 * @property {string|null} title
 * @property {string|null} message
 * @property {number|null} pct
 * @property {number|null} last
 * @property {number|null} threshold
 * @property {number} at              epoch ms
 * @property {boolean} read
 */

/**
 * @typedef {Object} Move
 * @property {string} symbol
 * @property {number} pct   percent units, signed
 * @property {number} last
 */

export {};
