// Connector access + row sanitisation. Raw numbers only.
import { deriveChange, isNum } from './analytics.js';
import { normalizeSymbol } from './store.js';

/**
 * Quote endpoint contract used by this widget. The platform API catalog does not
 * document a market-data route, so it is isolated here — adjust to match the
 * connector your administrator grants.
 * Expected: GET {QUOTES_PATH}?symbols=AAPL,MSFT -> array of quote rows
 * (or { data: [...] } / { quotes: [...] } / { results: [...] }).
 */
export const QUOTES_PATH = '/quotes';
export const QUOTES_QUERY_KEY = 'symbols';

/**
 * @typedef {Object} Quote
 * @property {string} symbol
 * @property {string|null} name
 * @property {number} last
 * @property {number|null} change
 * @property {number|null} changePct
 * @property {number|null} open
 * @property {number|null} high
 * @property {number|null} low
 * @property {number|null} prevClose
 * @property {number|null} volume
 * @property {number|null} wkHigh
 * @property {number|null} wkLow
 */

/**
 * @typedef {Object} ConnectorChoice
 * @property {string} id
 * @property {string} name
 */

/** Field aliases tolerated from the feed. */
const ALIASES = {
    symbol: ['symbol', 'ticker'],
    name: ['name', 'shortName', 'companyName'],
    last: ['last', 'price', 'lastPrice', 'close'],
    change: ['change', 'chg', 'netChange'],
    changePct: ['changePct', 'changePercent', 'pctChange', 'percentChange'],
    open: ['open'],
    high: ['high', 'dayHigh'],
    low: ['low', 'dayLow'],
    prevClose: ['prevClose', 'previousClose'],
    volume: ['volume'],
    wkHigh: ['wkHigh', 'fiftyTwoWeekHigh', 'high52w', 'high52'],
    wkLow: ['wkLow', 'fiftyTwoWeekLow', 'low52w', 'low52'],
};

/** @param {unknown} v @returns {number|null} */
function toNum(v) {
    if (isNum(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/** @param {Record<string, unknown>} row @param {string[]} keys @returns {number|null} */
function pickNum(row, keys) {
    for (const k of keys) {
        const n = toNum(row[k]);
        if (n !== null) return n;
    }
    return null;
}

/** @param {unknown} payload @returns {unknown[]} */
function extractRows(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === 'object') {
        for (const k of ['data', 'quotes', 'results']) {
            const v = /** @type {Record<string, unknown>} */ (payload)[k];
            if (Array.isArray(v)) return v;
        }
    }
    throw new Error('Unexpected quote response shape');
}

/**
 * Validate + sanitise: drop rows without a valid symbol or finite last price; dedupe keeping last.
 * @param {unknown} payload
 * @returns {Quote[]}
 */
export function sanitizeQuotes(payload) {
    const rows = extractRows(payload);
    /** @type {Map<string, Quote>} */
    const out = new Map();
    for (const raw of rows) {
        if (!raw || typeof raw !== 'object') continue;
        const row = /** @type {Record<string, unknown>} */ (raw);
        let symbol = null;
        for (const k of ALIASES.symbol) {
            symbol = normalizeSymbol(row[k]);
            if (symbol) break;
        }
        const last = pickNum(row, ALIASES.last);
        if (!symbol || last === null) continue;

        let name = null;
        for (const k of ALIASES.name) {
            const v = row[k];
            if (typeof v === 'string' && v.trim()) { name = v.trim().slice(0, 60); break; }
        }
        const prevClose = pickNum(row, ALIASES.prevClose);
        const d = deriveChange(last, prevClose, pickNum(row, ALIASES.change), pickNum(row, ALIASES.changePct));
        out.set(symbol, {
            symbol,
            name,
            last,
            change: d.change,
            changePct: d.changePct,
            open: pickNum(row, ALIASES.open),
            high: pickNum(row, ALIASES.high),
            low: pickNum(row, ALIASES.low),
            prevClose,
            volume: pickNum(row, ALIASES.volume),
            wkHigh: pickNum(row, ALIASES.wkHigh),
            wkLow: pickNum(row, ALIASES.wkLow),
        });
    }
    return [...out.values()];
}

/**
 * Pick the first REST connector available to the viewer (by id, never by name).
 * @param {{ list(): Promise<Array<{connectorId: string, name: string, kind: string}>> }} connectors
 * @returns {Promise<ConnectorChoice|null>}
 */
export async function resolveQuoteConnector(connectors) {
    const list = await connectors.list();
    const rest = Array.isArray(list) ? list.find((c) => c && c.kind === 'rest' && typeof c.connectorId === 'string') : null;
    return rest ? { id: rest.connectorId, name: typeof rest.name === 'string' ? rest.name : 'market data' } : null;
}

/**
 * @param {any} connectors
 * @param {string} connectorId
 * @param {string[]} symbols
 * @returns {Promise<Quote[]>}
 */
export async function fetchQuotes(connectors, connectorId, symbols) {
    const res = await connectors.fetch(connectorId, QUOTES_PATH, {
        query: { [QUOTES_QUERY_KEY]: symbols.join(',') },
    });
    if (!res.ok) {
        let message = `Quote service returned HTTP ${res.status}`;
        try {
            const body = await res.json();
            if (body && typeof body.message === 'string') message = body.message.slice(0, 160);
        } catch { /* non-JSON error body */ }
        const err = new Error(message);
        /** @type {any} */ (err).status = res.status;
        throw err;
    }
    return sanitizeQuotes(await res.json());
}
