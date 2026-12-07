// Persisted user customisation: symbols, columns, sort. localStorage is untrusted — validated on read.
import { COLUMNS, DEFAULT_COLUMNS } from './columns.js';

const KEY = 'here.watchlist.v1';
export const MAX_SYMBOLS = 50;
export const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'TSLA', 'JPM'];
const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-=^]{0,11}$/;

/**
 * @typedef {Object} SortState
 * @property {string} key  'symbol' or a column key.
 * @property {'asc'|'desc'} dir
 */

/**
 * @typedef {Object} Settings
 * @property {string[]} symbols
 * @property {string[]} columns
 * @property {SortState|null} sort
 */

/** @param {unknown} s @returns {string|null} */
export function normalizeSymbol(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim().toUpperCase();
    return SYMBOL_RE.test(t) ? t : null;
}

/** @returns {Settings} */
export function defaultSettings() {
    return { symbols: [...DEFAULT_SYMBOLS], columns: [...DEFAULT_COLUMNS], sort: null };
}

/** @returns {Settings} */
export function loadSettings() {
    const base = defaultSettings();
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return base;
        const p = JSON.parse(raw);
        if (!p || typeof p !== 'object') return base;
        if (Array.isArray(p.symbols)) {
            const seen = new Set();
            for (const s of p.symbols) {
                const n = normalizeSymbol(s);
                if (n) seen.add(n);
                if (seen.size >= MAX_SYMBOLS) break;
            }
            base.symbols = [...seen];
        }
        if (Array.isArray(p.columns)) {
            const valid = new Set(COLUMNS.map((c) => c.key));
            base.columns = p.columns.filter((k) => typeof k === 'string' && valid.has(k));
        }
        if (p.sort && typeof p.sort.key === 'string' && (p.sort.dir === 'asc' || p.sort.dir === 'desc')) {
            const ok = p.sort.key === 'symbol' || COLUMNS.some((c) => c.key === p.sort.key);
            if (ok) base.sort = { key: p.sort.key, dir: p.sort.dir };
        }
    } catch {
        /* corrupted storage — fall back to defaults */
    }
    return base;
}

/** @param {Settings} settings */
export function saveSettings(settings) {
    try {
        localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
        /* storage unavailable — settings last for this session only */
    }
}
