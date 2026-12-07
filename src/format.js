// UI-layer formatters. Every one guards numeric input and returns a display string.
const DASH = '\u2014';

/** @param {unknown} v @returns {v is number} */
function ok(v) {
    return typeof v === 'number' && isFinite(v);
}

/** @param {number|null} v @returns {string} */
export function fmtPrice(v) {
    if (!ok(v)) return DASH;
    return v.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2,
    });
}

/** @param {number|null} v @returns {string} */
export function fmtSigned(v) {
    if (!ok(v)) return DASH;
    const s = Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2 });
    return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + s;
}

/** @param {number|null} v @returns {string} */
export function fmtPct(v) {
    if (!ok(v)) return DASH;
    return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(2) + '%';
}

/** @param {number|null} v @returns {string} */
export function fmtVolume(v) {
    if (!ok(v)) return DASH;
    return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

/** @param {number|null} ms epoch millis @returns {string} */
export function fmtTime(ms) {
    if (!ok(ms)) return DASH;
    return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** @param {number|null} v @returns {'up'|'down'|''} */
export function dirClass(v) {
    if (!ok(v) || v === 0) return '';
    return v > 0 ? 'up' : 'down';
}
