/**
 * Applies a read-along target (readAlong.mjs) to the reader page.
 * ===========================================================================
 * The page text keeps its own DOM: nothing is wrapped, split or re-rendered,
 * so React, the lingo highlighter and the card pills are never disturbed.
 * Where the browser has the CSS Custom Highlight API the exact sentence is
 * painted through ::highlight(academy-read-along); elsewhere the element that
 * holds it is marked data-read-along="active" and styled as a whole.
 * Every failure is silent: the page reads exactly as it would without it.
 * ===========================================================================
 */

import { targetTextRange } from './readAlong.mjs';

export const READ_ALONG_HIGHLIGHT = 'academy-read-along';
const ACTIVE_ATTR = 'data-read-along';

function highlightRegistry() {
  try {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : null;
    return registry && typeof Highlight === 'function' ? registry : null;
  } catch {
    return null;
  }
}

/** Every text node under `element` with its offset in the element's text. */
function textNodes(element) {
  const doc = element.ownerDocument;
  const walker = doc.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push({ node, start: text.length });
    text += node.nodeValue;
  }
  return { nodes, text };
}

function rangeFor(element, [start, end], { nodes }) {
  const at = (offset, preferNext) => {
    for (let index = 0; index < nodes.length; index++) {
      const { node, start: from } = nodes[index];
      const to = from + node.nodeValue.length;
      if (offset < to || (offset === to && !preferNext) || index === nodes.length - 1) {
        return [node, Math.max(0, Math.min(offset - from, node.nodeValue.length))];
      }
    }
    return null;
  };
  const first = at(start, true);
  const last = at(end, false);
  if (!first || !last) return null;
  const range = element.ownerDocument.createRange();
  range.setStart(first[0], first[1]);
  range.setEnd(last[0], last[1]);
  return range;
}

/** Remove the current read-along highlight under `root` (and the shared highlight). */
export function clearReadAlong(root) {
  try {
    highlightRegistry()?.delete(READ_ALONG_HIGHLIGHT);
  } catch {}
  try {
    root?.querySelectorAll?.('[' + ACTIVE_ATTR + ']').forEach((element) => element.removeAttribute(ACTIVE_ATTR));
  } catch {}
}

/**
 * Highlight `target` ({ field, index, of }) under `root`. Returns true when
 * something was highlighted. A missing element, empty text or any DOM error
 * clears the highlight and returns false.
 */
export function applyReadAlong(root, target) {
  clearReadAlong(root);
  if (!root || !target?.field || !/^[a-z0-9-]+$/.test(target.field)) return false;
  try {
    const element = root.querySelector('[data-narration="' + target.field + '"]');
    if (!element) return false;
    const registry = highlightRegistry();
    if (registry) {
      const map = textNodes(element);
      const span = targetTextRange(map.text, target);
      const range = span ? rangeFor(element, span, map) : null;
      if (range) {
        registry.set(READ_ALONG_HIGHLIGHT, new Highlight(range));
        element.setAttribute(ACTIVE_ATTR, 'sentence');
        return true;
      }
    }
    element.setAttribute(ACTIVE_ATTR, 'active');
    return true;
  } catch {
    clearReadAlong(root);
    return false;
  }
}
