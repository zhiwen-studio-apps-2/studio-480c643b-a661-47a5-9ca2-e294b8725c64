// Pure helpers. Return raw numbers only — formatting lives in format.js / the UI layer.

/** @param {unknown} v @returns {v is number} */
export function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
}

/**
 * @typedef {Object} DerivedChange
 * @property {number|null} change     Absolute change vs previous close.
 * @property {number|null} changePct  Percentage change (e.g. 1.25 means +1.25%).
 */

/**
 * Fill in change / changePct when the feed omitted them but gave a previous close.
 * @param {number} last
 * @param {number|null} prevClose
 * @param {number|null} change
 * @param {number|null} changePct
 * @returns {DerivedChange}
 */
export function deriveChange(last, prevClose, change, changePct) {
    let c = isNum(change) ? change : null;
    let p = isNum(changePct) ? changePct : null;
    if (isNum(prevClose) && prevClose !== 0) {
        if (c === null && p === null) {
            c = last - prevClose;
            p = (c / prevClose) * 100;
        } else if (c === null && p !== null) {
            c = last - prevClose;
        } else if (p === null && c !== null) {
            p = (c / prevClose) * 100;
        }
    }
    return { change: c, changePct: p };
}

/**
 * Position of `value` within [lo, hi], clamped to 0..1. Null when range is unusable.
 * @param {number|null} value
 * @param {number|null} lo
 * @param {number|null} hi
 * @returns {number|null}
 */
export function rangePosition(value, lo, hi) {
    if (!isNum(value) || !isNum(lo) || !isNum(hi) || hi <= lo) return null;
    return Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
}

/**
 * @typedef {Object} Breadth
 * @property {number} up
 * @property {number} down
 * @property {number} flat
 * @property {number|null} avg  Mean of the supplied values, or null when none.
 */

/**
 * @param {Array<number|null>} pcts
 * @returns {Breadth}
 */
export function breadth(pcts) {
    let up = 0, down = 0, flat = 0, sum = 0, n = 0;
    for (const v of pcts) {
        if (!isNum(v)) continue;
        n += 1;
        sum += v;
        if (v > 0) up += 1;
        else if (v < 0) down += 1;
        else flat += 1;
    }
    return { up, down, flat, avg: n ? sum / n : null };
}

/**
 * Stable sort; null/NaN keys always last regardless of direction.
 * @template T
 * @param {T[]} items
 * @param {(item: T) => number|string|null} keyFn
 * @param {'asc'|'desc'} dir
 * @returns {T[]}
 */
export function sortBy(items, keyFn, dir) {
    const m = dir === 'desc' ? -1 : 1;
    return items
        .map((item, i) => ({ item, i, k: keyFn(item) }))
        .sort((a, b) => {
            const an = a.k === null || (typeof a.k === 'number' && !isNum(a.k));
            const bn = b.k === null || (typeof b.k === 'number' && !isNum(b.k));
            if (an && bn) return a.i - b.i;
            if (an) return 1;
            if (bn) return -1;
            if (typeof a.k === 'string' && typeof b.k === 'string') {
                return a.k.localeCompare(b.k) * m || a.i - b.i;
            }
            return ((a.k) - (b.k)) * m || a.i - b.i;
        })
        .map((x) => x.item);
}
