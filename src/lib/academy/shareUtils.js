/**
 * Zero-to-Hero Poker Academy — Native Web Share & Clipboard Utility
 * ===========================================================================
 * Attempts native mobile/browser sharing via `navigator.share` first, falling
 * back cleanly to `navigator.clipboard.writeText` and finally a hidden
 * `<textarea>` + `document.execCommand('copy')` so sharing works reliably on
 * iOS Safari, Android Chrome, and every desktop browser.
 * ===========================================================================
 */

function buildCombinedText({ title = '', text = '', url = '' } = {}) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  const cleanText = typeof text === 'string' ? text.trim() : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';

  const parts = [];
  if (cleanTitle && (!cleanText || !cleanText.includes(cleanTitle))) {
    parts.push(cleanTitle);
  }
  if (cleanText) {
    parts.push(cleanText);
  }
  if (cleanUrl && !parts.some((p) => p.includes(cleanUrl))) {
    parts.push(cleanUrl);
  }
  return parts.join('\n').trim();
}

export async function shareOrCopy({ title = '', text = '', url = '' } = {}) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  const cleanText = typeof text === 'string' ? text.trim() : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';

  // 1. Native Web Share API (iOS / Android / modern desktop browsers)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const sharePayload = {};
    if (cleanTitle) sharePayload.title = cleanTitle;
    if (cleanText) sharePayload.text = cleanText;
    if (cleanUrl) sharePayload.url = cleanUrl;

    if (Object.keys(sharePayload).length > 0) {
      try {
        await navigator.share(sharePayload);
        return { ok: true, method: 'native' };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { ok: false, cancelled: true, method: 'native' };
        }
        // Fall through to clipboard copy if native share is unavailable/blocked
      }
    }
  }

  const combinedText = buildCombinedText({ title: cleanTitle, text: cleanText, url: cleanUrl });
  return copyAcademyText(combinedText);
}

export async function copyAcademyText(combinedText) {
  if (typeof combinedText !== 'string' || !combinedText.trim()) {
    return { ok: false, method: 'failed' };
  }

  // 2. Async Clipboard API
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(combinedText);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to execCommand fallback
    }
  }

  // 3. Hidden <textarea> + document.execCommand('copy') fallback
  if (
    typeof document !== 'undefined' &&
    document.body &&
    typeof document.createElement === 'function' &&
    typeof document.execCommand === 'function'
  ) {
    let textarea = null;
    try {
      textarea = document.createElement('textarea');
      textarea.value = combinedText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      if (typeof textarea.focus === 'function') textarea.focus();
      if (typeof textarea.select === 'function') textarea.select();
      if (typeof textarea.setSelectionRange === 'function') {
        textarea.setSelectionRange(0, combinedText.length);
      }
      const copied = Boolean(document.execCommand('copy'));
      if (copied) {
        return { ok: true, method: 'execCommand' };
      }
    } catch {
      // Ignore DOM fallback errors
    } finally {
      try {
        if (textarea && textarea.parentNode) {
          textarea.parentNode.removeChild(textarea);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  return { ok: false, method: 'failed' };
}

export default shareOrCopy;
