// Finds the words a player or host can see in a Home Games source file,
// including the ones scripts/ci/check-title-case.mjs leaves to their authors:
// strings inside expressions, attributes, dialog settings, toasts and messages.
import { createRequire } from 'node:module';
import { titleCaseText } from '../../scripts/ci/check-title-case.mjs';

const ts = createRequire(import.meta.url)('typescript');
const K = ts.SyntaxKind;
const ATTRIBUTES = /^(?:aria-label|aria-description|title|alt|placeholder|label|message|eyebrow|confirmLabel|cancelLabel|heading|subtitle|description|hint|text|actionName)$/;
const KEYS = /^(?:title|message|eyebrow|label|confirmLabel|cancelLabel|heading|subtitle|hint|finding|text)$/;
const SPEAKS = /^(?:toast|confirm|set\w*(?:Message|Error|Failure|Notice|Note|Status|Toast|Result)|showToast|notify)$/;
const HOLDS = /(?:msg|message|warning|notice)$/i;
const NOT_COPY = /^(?:https?:|\/|#|\?|\.)|^[a-z0-9]+(?:[-_:][a-z0-9]+)*$|^[\w.+-]+@|^\([0-9]{3}\)/; // routes, ids, single lower-case tokens

export function visibleCopy(file, source) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = new Map();
  let inline = false; // the string sits inside a sentence or between tags
  const within = (fn) => { const was = inline; inline = true; fn(); inline = was; };
  const add = (node, before, text, after) => out.set(node.getStart(sf), { start: node.getStart(sf), end: node.end, inline, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, before, text, after });
  // Follows an expression to the strings it can become. Conditions, calls and
  // indexes are not followed: their strings are compared, not shown.
  const shown = new Map(); // variables shown by name, whose own strings count too
  const say = (n) => {
    if (!n) return;
    if (ts.isIdentifier(n)) { if (!shown.has(n.text)) shown.set(n.text, false); return; }
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return add(n, '', n.text, '');
    if (ts.isTemplateExpression(n)) {
      add(n.head, '', n.head.text, '{');
      for (const span of n.templateSpans) { within(() => say(span.expression)); const last = span === n.templateSpans.at(-1); add(span.literal, '}', span.literal.text, last ? '' : '{'); }
      return;
    }
    if (ts.isConditionalExpression(n)) { say(n.whenTrue); say(n.whenFalse); return; }
    if (ts.isBinaryExpression(n)) {
      if (n.operatorToken.kind === K.PlusToken) {
        const edge = (x, side) => { if (ts.isStringLiteral(x)) add(x, side === 'l' ? '' : '}', x.text, side === 'l' ? '{' : ''); else within(() => say(x)); };
        edge(n.left, ts.isBinaryExpression(n.left) ? 'r' : 'l'); edge(n.right, 'r'); return;
      }
      if ([K.BarBarToken, K.QuestionQuestionToken].includes(n.operatorToken.kind)) { say(n.left); say(n.right); }
      if (n.operatorToken.kind === K.AmpersandAmpersandToken) say(n.right);
      return;
    }
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return say(n.expression);
    if (ts.isCallExpression(n) && n.expression.getText(sf) === 'tr') return say(n.arguments[0]);
    if (ts.isObjectLiteralExpression(n)) n.properties.forEach((p) => ts.isPropertyAssignment(p) && KEYS.test(p.name.getText(sf).replace(/['"]/g, '')) && say(p.initializer));
  };
  // Everything else that reads as a sentence. A string that is compared, sent,
  // logged, queried or used as a class is data, not copy.
  const DATA_CALL = /^(?:console\.\w+|JSON\.stringify|require|import)$|\.(?:select|rpc|or|order|from|on|eq|in|querySelector\w*|closest|join|split|test|match|includes|setHeader|startsWith|endsWith|getContext)$/;
  const COMPARES = [K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken];
  const CLASSES = /\b(?:flex|grid|max-w|min-w|w-\d|h-\d|text-|bg-|border-|rounded|disabled:|hover:|sd-|pnc-)|rgba?\(|#[0-9a-f]{3}|\dpx|\d(?:vw|vh|fr|%) |^px |^\s*id,\s|s-maxage|no-store|:\s*[\w#-]+;|^[a-z_]+(?:, ?[a-z_]+)+$/; // the last form is a column list
  const prose = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer) && !ATTRIBUTES.test(n.name.getText(sf))) return;
    if (ts.isJsxAttribute(n) && /^(?:className|style)$/.test(n.name.getText(sf))) return;
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === 'style') return;
    if (ts.isCallExpression(n) && DATA_CALL.test(n.expression.getText(sf))) return;
    if (ts.isBinaryExpression(n) && COMPARES.includes(n.operatorToken.kind)) return;
    if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name)) { prose(n.initializer); return; }
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      if (!out.has(n.getStart(sf)) && (/[A-Za-z]{2,},? +[A-Za-z]/.test(n.text) || (!ts.isStringLiteralLike(n) && /^ [a-z]+ ?$|^ ?[a-z]+ $/.test(n.text))) && !CLASSES.test(n.text)) within(() => add(n, ts.isTemplateMiddle(n) || ts.isTemplateTail(n) ? '}' : '', n.text, ts.isTemplateHead(n) || ts.isTemplateMiddle(n) ? '{' : ''));
      return;
    }
    ts.forEachChild(n, prose);
  };
  const visit = (n) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === 'style') return;
    if (ts.isJsxExpression(n) && n.expression && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) within(() => say(n.expression));
    if (ts.isJsxAttribute(n) && n.initializer && ATTRIBUTES.test(n.name.getText(sf))) say(ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer);
    if (ts.isPropertyAssignment(n) && KEYS.test(n.name.getText(sf).replace(/['"]/g, ''))) say(n.initializer);
    if (ts.isVariableDeclaration(n) && HOLDS.test(n.name.getText(sf))) say(n.initializer);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken && HOLDS.test(n.left.getText(sf))) say(n.right);
    if (ts.isCallExpression(n)) {
      const called = n.expression.getText(sf);
      if (SPEAKS.test(called) || /^toast\.\w+$/.test(called)) n.arguments.forEach(say);
    }
    if (ts.isNewExpression(n) && n.expression.getText(sf) === 'Error') say(n.arguments?.[0]);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  inline = false;
  const follow = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && shown.has(n.name.text) && n.initializer) say(n.initializer); // not inline: a lone lower-case word may be a status value
    ts.forEachChild(n, follow);
  };
  for (let size = -1; size !== shown.size;) { size = shown.size; follow(sf); }
  prose(sf);
  return [...out.values()];
}

// titleCaseText with the Home Games spellings: Co-Host is not the CO acronym,
// iPhone keeps its name, and an accent does not start a new word.
const cased = (text) => text.split(/(https?:\/\/[^\s)]+|\b[a-z]+(?:_[a-z]+)+\b)/).map((part, i) => (i % 2 ? part : spell(part))).join('');
const spell = (text) => titleCaseText(text).replace(/\bCO-/g, 'Co-').replace(/\bIPhone/g, 'iPhone').replace(/(?<=[\u00C0-\u024F])[A-Z]/g, (c) => c.toLowerCase());

// {n}s and x{count} are one word cut by an expression, so a suffix and a
// one-letter prefix stay as written. Everything else starts with a capital.
export function properCase({ before, text, after, inline }) {
  if (!/[A-Za-z]/.test(text) || (text.length === 1 && !before && !after)) return text;
  if (/^(?:https?:|\/|#|\?)/.test(text)) return text;
  if (before && /^ mi$/.test(text)) return text; // a unit, spelled as formatDistance spells it
  if (!inline && !before && !after && NOT_COPY.test(text.trim())) return text;
  let out = cased(text);
  const head = before && text.match(/^['’]?[A-Za-z][A-Za-z0-9'’]*/);
  if (head) out = head[0] + out.slice(head[0].length);
  if (after && /(?:^|[^A-Za-z0-9'’])[a-z]$/.test(text)) out = out.slice(0, -1) + text.at(-1);
  return out;
}

export const copyProblems = (file, source) => visibleCopy(file, source)
  .filter((c) => properCase(c) !== c.text)
  .map((c) => `${file}:${c.line}: ${JSON.stringify(c.text)} should be ${JSON.stringify(properCase(c))}`);
