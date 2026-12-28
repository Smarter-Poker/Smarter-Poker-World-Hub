// A blocked or unavailable clipboard should leave the text available for manual copying.
export async function copyLabText(text, browser = globalThis.navigator) {
  try {
    if (typeof browser?.clipboard?.writeText !== 'function') return false;
    await browser.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
