// FDC3 via window.fdc3 only. Every call is guarded; every callback has its own try/catch.
import { normalizeSymbol } from './store.js';

/** @param {any} ctx @returns {string|null} */
function tickerOf(ctx) {
    return ctx && ctx.id ? normalizeSymbol(ctx.id.ticker) : null;
}

/** @param {any} ctx @returns {string|null} */
function nameOf(ctx) {
    return ctx && typeof ctx.name === 'string' && ctx.name.trim() ? ctx.name.trim().slice(0, 60) : null;
}

/**
 * Register listeners immediately at init (before any async work).
 * @param {(ticker: string, name: string|null) => void} onIncoming
 */
export function initFdc3(onIncoming) {
    if (typeof window.fdc3 === 'undefined') return;
    /** @param {any} ctx */
    const handle = (ctx) => {
        try {
            const t = tickerOf(ctx);
            if (t) onIncoming(t, nameOf(ctx));
        } catch {
            /* inner catch — callback errors must not escape */
        }
    };
    try {
        Promise.resolve(window.fdc3.addContextListener('fdc3.instrument', handle)).catch(() => {});
    } catch { /* widget stays usable without interop */ }
    try {
        Promise.resolve(window.fdc3.addIntentListener('ViewChart', handle)).catch(() => {});
    } catch { /* ignore */ }
}

/** User-initiated only. @param {string} ticker @param {string|null} name */
export function broadcastInstrument(ticker, name) {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        /** @type {any} */
        const ctx = { type: 'fdc3.instrument', id: { ticker } };
        if (name) ctx.name = name;
        Promise.resolve(window.fdc3.broadcast(ctx)).catch(() => {});
    } catch { /* ignore */ }
}

/** User-initiated only. @param {string[]} tickers */
export function broadcastList(tickers) {
    if (typeof window.fdc3 === 'undefined') return false;
    try {
        Promise.resolve(window.fdc3.broadcast({
            type: 'fdc3.instrumentList',
            instruments: tickers.map((t) => ({ type: 'fdc3.instrument', id: { ticker: t } })),
        })).catch(() => {});
        return true;
    } catch {
        return false;
    }
}

/** @param {string} ticker @param {string|null} name @returns {Promise<boolean>} */
export async function raiseViewChart(ticker, name) {
    if (typeof window.fdc3 === 'undefined') return false;
    try {
        /** @type {any} */
        const ctx = { type: 'fdc3.instrument', id: { ticker } };
        if (name) ctx.name = name;
        await window.fdc3.raiseIntent('ViewChart', ctx);
        return true;
    } catch {
        return false;
    }
}
