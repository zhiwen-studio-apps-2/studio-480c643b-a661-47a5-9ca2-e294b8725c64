import { rangePosition } from './analytics.js';

/** @typedef {import('./data.js').Quote} Quote */

/**
 * @typedef {Object} Column
 * @property {string} key
 * @property {string} label
 * @property {1|2|3} pri  1 = always, 2 = from ~360px wide, 3 = from ~520px wide.
 * @property {'price'|'signed'|'pct'|'volume'|'range'} kind
 * @property {(q: Quote) => number|null} value  Raw sortable number.
 * @property {(q: Quote) => [number|null, number|null]} [bounds]  Low/high for range columns.
 */

/** @type {Column[]} */
export const COLUMNS = [
    { key: 'last', label: 'Last', pri: 1, kind: 'price', value: (q) => q.last },
    { key: 'changePct', label: 'Chg %', pri: 1, kind: 'pct', value: (q) => q.changePct },
    { key: 'change', label: 'Chg', pri: 2, kind: 'signed', value: (q) => q.change },
    { key: 'volume', label: 'Volume', pri: 2, kind: 'volume', value: (q) => q.volume },
    { key: 'range', label: 'Day range', pri: 3, kind: 'range', value: (q) => rangePosition(q.last, q.low, q.high), bounds: (q) => [q.low, q.high] },
    { key: 'open', label: 'Open', pri: 3, kind: 'price', value: (q) => q.open },
    { key: 'high', label: 'High', pri: 3, kind: 'price', value: (q) => q.high },
    { key: 'low', label: 'Low', pri: 3, kind: 'price', value: (q) => q.low },
    { key: 'prevClose', label: 'Prev close', pri: 3, kind: 'price', value: (q) => q.prevClose },
    { key: 'wkRange', label: '52w range', pri: 3, kind: 'range', value: (q) => rangePosition(q.last, q.wkLow, q.wkHigh), bounds: (q) => [q.wkLow, q.wkHigh] },
];

export const COLUMN_BY_KEY = new Map(COLUMNS.map((c) => [c.key, c]));
export const DEFAULT_COLUMNS = ['last', 'changePct', 'change', 'volume', 'range'];
