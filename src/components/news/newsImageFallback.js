/**
 * ref + onError for a news picture, so a failed one always ends on our art.
 *
 * onError alone is not enough. /hub/news is server rendered, so the browser
 * asks for the pictures before React attaches any handler; one that fails in
 * that gap fired its error at nobody and stayed a broken icon. The ref looks
 * at the picture the moment React takes over and catches that case.
 *
 * `onExhausted(img)` runs when the fallback art fails as well.
 */
export function newsImageFallback(fallbackUrl, onExhausted) {
    const recover = (img) => {
        if (!img) return;
        if (img.getAttribute('src') !== fallbackUrl) {
            img.setAttribute('src', fallbackUrl);
        } else if (onExhausted) {
            onExhausted(img);
        }
    };
    return {
        ref: (img) => {
            // A lazy picture that has not started is not `complete`, so it is left alone.
            if (img && img.getAttribute('src') && img.complete && img.naturalWidth === 0) recover(img);
        },
        onError: (e) => recover(e?.currentTarget || e?.target),
    };
}
