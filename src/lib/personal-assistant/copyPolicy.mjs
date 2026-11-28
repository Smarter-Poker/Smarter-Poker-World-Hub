export const PERSONAL_ASSISTANT_COPY_CLASS = 'pa-copy-policy';

const EM_DASH_CHARACTER = String.fromCharCode(0x2014);
const EM_DASH = new RegExp(`\\s*${EM_DASH_CHARACTER}\\s*`, 'g');
// Owner rule (2026-11-28): never render the tilde (~) approximation symbol in UI copy.
const APPROX_TILDE = /(^|[\s([{-])~\s*(?=[\d$€£+\-])/g;
const WORD_START = /(^|[\s·/|:;,.!?()[\]{}"+\-–])([a-z])/g;
const VERBATIM_SELECTOR = 'pre,code,[data-pa-verbatim]';

export function normalizePersonalAssistantSeparators(value) {
  if (typeof value !== 'string') return value;
  let next = value;
  if (next.includes(EM_DASH_CHARACTER)) {
    if (next.trim() === EM_DASH_CHARACTER) return 'Not Available';
    next = next.replace(EM_DASH, ' · ');
  }
  if (next.includes('~')) {
    next = next.replace(APPROX_TILDE, '$1');
  }
  return next;
}

export function titleCasePersonalAssistantCopy(value) {
  if (typeof value !== 'string') return value;
  return value.replace(WORD_START, (_, lead, first) => `${lead}${first.toUpperCase()}`);
}

export function normalizePersonalAssistantCopy(value) {
  return titleCasePersonalAssistantCopy(normalizePersonalAssistantSeparators(value));
}

export function isPersonalAssistantVerbatimElement(element) {
  return Boolean(
    element?.matches?.(VERBATIM_SELECTOR)
    || element?.closest?.(VERBATIM_SELECTOR),
  );
}

function normalizeAttributes(element) {
  if (isPersonalAssistantVerbatimElement(element)) return;
  for (const name of ['alt', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'title', 'data-tooltip']) {
    const current = element.getAttribute?.(name);
    if (!current) continue;
    const next = normalizePersonalAssistantCopy(current);
    if (next !== current) element.setAttribute(name, next);
  }
}

function isCopyTextNode(node) {
  const parent = node?.parentElement;
  return !parent || (
    !['SCRIPT', 'STYLE', 'TEXTAREA', 'TEMPLATE'].includes(parent.tagName)
    && !isPersonalAssistantVerbatimElement(parent)
  );
}

export function applyPersonalAssistantCopyPolicy(root) {
  if (!root || typeof document === 'undefined') return;

  if (root.nodeType === Node.TEXT_NODE) {
    if (!isCopyTextNode(root)) return;
    const next = normalizePersonalAssistantCopy(root.nodeValue || '');
    if (next !== root.nodeValue) root.nodeValue = next;
    return;
  }

  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) normalizeAttributes(root);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let textNode = walker.nextNode();
  while (textNode) {
    const next = isCopyTextNode(textNode)
      ? normalizePersonalAssistantCopy(textNode.nodeValue || '')
      : textNode.nodeValue;
    if (next !== textNode.nodeValue) textNode.nodeValue = next;
    textNode = walker.nextNode();
  }

  root.querySelectorAll?.('[alt],[aria-label],[aria-description],[aria-roledescription],[aria-valuetext],[placeholder],[title],[data-tooltip]')
    .forEach(normalizeAttributes);
}
