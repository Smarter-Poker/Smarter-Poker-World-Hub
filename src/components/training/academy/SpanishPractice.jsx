import { Children, cloneElement, isValidElement } from 'react';
import { spanishPracticeText } from '../../../content/academy/es/inlinePractice.es.mjs';

const spokenProps = ['title', 'alt', 'aria-label', 'aria-valuetext'];

// Only presentation strings at the render boundary are localized. The
// authored calculators keep their numbers, IDs, keys, handlers and state.
function translateView(node) {
  if (typeof node === 'string') return spanishPracticeText(node);
  if (Array.isArray(node)) return Children.map(node, translateView);
  if (!isValidElement(node)) return node;
  const props = {};
  for (const name of spokenProps) {
    if (typeof node.props[name] === 'string') props[name] = spanishPracticeText(node.props[name]);
  }
  if (node.props.children !== undefined) props.children = translateView(node.props.children);
  return Object.keys(props).length ? cloneElement(node, props) : node;
}

export default function SpanishPractice({ children }) {
  return cloneElement(translateView(children), { lang: 'es' });
}
