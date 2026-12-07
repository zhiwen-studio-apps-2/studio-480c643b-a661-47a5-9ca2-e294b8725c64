// Runtime theme switching: OS preference + platform data-theme attribute.
// Colours come from CSS variables, so the callback only re-applies any JS-driven styling.

/** @param {() => void} onChange */
export function watchTheme(onChange) {
    const run = () => {
        try { onChange(); } catch { /* ignore */ }
    };
    try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', run);
    } catch { /* older engines */ }
    new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
