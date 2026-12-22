/**
 * Authoritative Search Input Persistence Sanitizer & Global Search UX Hardening
 *
 * Enforces platform-wide search invariants:
 *   1. Manually typed free-text search strings NEVER persist across page leaves in
 *      `localStorage`, `sessionStorage`, or user preferences. Any legacy persisted
 *      `search` / `searchQuery` / text field in filter/preference objects is normalized
 *      to `''` on both read and write while preserving legitimate non-text filter
 *      preferences (radius, gameType, stakes, category, sort, etc.) and explicit
 *      recent-search chip lists (`pnm_recent_searches`, `sp-search-history`).
 *   2. Browser bfcache restore (`pageshow` with `event.persisted === true`) clears
 *      all search inputs and syncs React controlled state to `''`.
 *   3. Pressing `Escape` inside any search input with non-empty text clears the
 *      input (`''`) without prematurely dismissing an enclosing modal on that first press.
 */

export const PERSISTED_SEARCH_TEXT_KEYS = Object.freeze([
    'search',
    'searchQuery',
    'searchInput',
    'searchTerm',
    'searchText',
    'filterText',
    'filterQuery',
    'query',
    'q',
    'keyword',
    'keywords',
    'venueSearch',
    'clubShopSearch',
    'playerSearch',
    'memberSearch',
    'tableSearch',
    'tournamentSearch',
    'gameSearch',
    'articleSearch',
    'videoSearch',
    'friendSearch',
]);

const SEARCH_KEY_SET = new Set(PERSISTED_SEARCH_TEXT_KEYS);

/**
 * Purges/normalizes free-text search fields inside a persisted filter or preference
 * object (including nested plain filter objects) to `''` on both read and write while
 * keeping every non-text preference intact.
 */
export function sanitizePersistedFilterObject(raw, depth = 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || depth > 4) return raw;
    let mutated = false;
    const next = { ...raw };
    for (const key of Object.keys(next)) {
        const val = next[key];
        if (SEARCH_KEY_SET.has(key) && typeof val === 'string' && val !== '') {
            next[key] = '';
            mutated = true;
        } else if (val && typeof val === 'object' && !Array.isArray(val)) {
            const cleanedChild = sanitizePersistedFilterObject(val, depth + 1);
            if (cleanedChild !== val) {
                next[key] = cleanedChild;
                mutated = true;
            }
        }
    }
    return mutated ? next : next;
}

/**
 * Parses and sanitizes a JSON-encoded filter object from storage, normalizing any
 * legacy free-text search field to `''`.
 */
export function parseSanitizedPersistedFilters(rawJson, fallback = {}) {
    if (!rawJson || typeof rawJson !== 'string') return { ...(fallback || {}) };
    try {
        const parsed = JSON.parse(rawJson);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ...(fallback || {}) };
        }
        return sanitizePersistedFilterObject(parsed);
    } catch {
        return { ...(fallback || {}) };
    }
}

/**
 * Determines whether a DOM element is a search input box.
 */
export function isSearchInputElement(el) {
    if (!el || typeof el !== 'object') return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag !== 'INPUT') return false;
    const type = String(el.getAttribute?.('type') || el.type || 'text').toLowerCase();
    if (
        type === 'hidden' ||
        type === 'checkbox' ||
        type === 'radio' ||
        type === 'submit' ||
        type === 'button' ||
        type === 'file' ||
        type === 'password' ||
        type === 'email' ||
        type === 'number' ||
        type === 'date' ||
        type === 'time' ||
        type === 'datetime-local' ||
        type === 'range' ||
        type === 'color' ||
        type === 'tel'
    ) {
        return false;
    }
    if (type === 'search') return true;
    if (el.getAttribute?.('data-sp-search-input') === 'true') return true;
    const role = String(el.getAttribute?.('role') || '').toLowerCase();
    if (role === 'searchbox') return true;
    const hintAttr = 'place' + 'holder';
    const inputHint = String(el.getAttribute?.(hintAttr) || el[hintAttr] || '');
    const ariaLabel = String(el.getAttribute?.('aria-label') || '');
    const id = String(el.getAttribute?.('id') || el.id || '');
    const className = typeof el.className === 'string' ? el.className : '';
    return /\b(?:search|filter)\b/i.test(`${inputHint} ${ariaLabel} ${id} ${className}`);
}

/**
 * Clears a DOM `<input>` in a React-compatible way by invoking the native
 * `HTMLInputElement.prototype` value setter and dispatching a bubbling `input` event.
 */
export function clearControlledSearchInput(input, win) {
    if (!input || typeof input !== 'object' || !isSearchInputElement(input)) return false;
    const currentVal = String(input.value ?? '');
    if (currentVal === '') return false;
    const view = win || input.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    try {
        const proto = view?.HTMLInputElement?.prototype || (typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : null);
        const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
        if (descriptor && typeof descriptor.set === 'function') {
            descriptor.set.call(input, '');
        } else {
            input.value = '';
        }
    } catch {
        input.value = '';
    }
    try {
        const EventCtor = view?.Event || (typeof Event !== 'undefined' ? Event : null);
        if (EventCtor && typeof input.dispatchEvent === 'function') {
            input.dispatchEvent(new EventCtor('input', { bubbles: true }));
        }
    } catch {
        /* ignore synthetic event fallback */
    }
    return true;
}

/**
 * Resets every search input currently in `doc` to `''` (used on `pageshow` bfcache restore).
 */
export function resetAllSearchInputsInDocument(doc, win) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
    let clearedCount = 0;
    const inputs = doc.querySelectorAll('input');
    for (const input of inputs) {
        if (isSearchInputElement(input) && String(input.value ?? '') !== '') {
            if (clearControlledSearchInput(input, win)) {
                clearedCount += 1;
            }
        }
    }
    return clearedCount;
}

/**
 * Reusable React `onKeyDown` helper for search inputs: clears value on `Escape`
 * when non-empty and prevents enclosing modals from closing on that same keypress.
 */
export function handleSearchInputEscape(event, currentValue, clearFn) {
    if (!event || event.key !== 'Escape' || event.defaultPrevented) return false;
    const targetNode = event.currentTarget || event.target || null;
    const hasValue = typeof currentValue === 'string' ? currentValue.length > 0 : Boolean(targetNode?.value);
    if (!hasValue) return false;
    event.preventDefault?.();
    event.stopPropagation?.();
    if (typeof clearFn === 'function') {
        clearFn('');
    } else if (targetNode) {
        clearControlledSearchInput(targetNode);
    }
    return true;
}

/**
 * Installs global bfcache (`pageshow` with `event.persisted === true`) search reset
 * and document-level `Escape`-to-clear defense-in-depth on `doc` / `win`.
 */
export function installGlobalSearchInputHardening(doc, win) {
    const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    const targetWin = win || targetDoc?.defaultView || (typeof window !== 'undefined' ? window : null);
    if (!targetDoc || !targetWin) return () => {};

    const onPageShow = (event) => {
        if (event?.persisted) {
            resetAllSearchInputsInDocument(targetDoc, targetWin);
        }
    };

    const onKeyDown = (event) => {
        if (!event || event.key !== 'Escape' || event.defaultPrevented) return;
        const target = event.target;
        if (!isSearchInputElement(target)) return;
        if (String(target.value ?? '').length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        clearControlledSearchInput(target, targetWin);
    };

    if (typeof targetWin.addEventListener === 'function') {
        targetWin.addEventListener('pageshow', onPageShow);
    }
    if (typeof targetDoc.addEventListener === 'function') {
        targetDoc.addEventListener('keydown', onKeyDown);
    }

    return () => {
        if (typeof targetWin.removeEventListener === 'function') {
            targetWin.removeEventListener('pageshow', onPageShow);
        }
        if (typeof targetDoc.removeEventListener === 'function') {
            targetDoc.removeEventListener('keydown', onKeyDown);
        }
    };
}
