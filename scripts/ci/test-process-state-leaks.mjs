/**
 * Finds test-file code that changes process-wide state at MODULE TOP LEVEL.
 *
 * Why: __tests__/_test-guards-exist.test.mjs imports hundreds of test files
 * into one process. Anything a file does while it is being imported (switching
 * on fake timers, replacing fetch or Date, writing process.env, registering a
 * root-level hook) is still in force when the next file's tests run.
 *
 * "Top level" means: not inside any function body. A function that is called
 * on the spot (an IIFE) still counts as top level. Code inside a test(),
 * describe(), it() or hook callback is inside a function and is not reported.
 *
 * Used by __tests__/tests-do-not-leak-process-state.law.test.mjs.
 */
import ts from 'typescript';

export const LEAK_KINDS = Object.freeze({
    FAKE_TIMERS: 'fake-timers',
    GLOBAL_REPLACED: 'global-replaced',
    ENV_WRITE: 'env-write',
    ROOT_HOOK: 'root-hook',
});

const HOOK_NAMES = new Set(['before', 'after', 'beforeEach', 'afterEach']);
const HOOK_OWNERS = new Set(['test', 'it', 'describe', 'suite', 'default']);
const GLOBAL_TARGETS = /^(?:globalThis|global)\.(?:fetch|Date|setTimeout|setInterval|performance)(?:\.now)?$|^Date\.now$/;
const GLOBAL_OBJECTS = /^(?:globalThis|global|Date)$/;
const GLOBAL_PROPS = new Set(['fetch', 'Date', 'now', 'setTimeout', 'setInterval']);

function isFunctionLike(node) {
    return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
        || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)
        || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);
}

/** A function expression that is called where it is written. */
function isCalledOnTheSpot(fn) {
    let node = fn;
    while (node.parent && ts.isParenthesizedExpression(node.parent)) node = node.parent;
    return Boolean(node.parent && ts.isCallExpression(node.parent) && node.parent.expression === node);
}

function compact(node, sf) {
    return node.getText(sf).replace(/\s+/g, '').replace(/\?\./g, '.');
}

function isAssignment(kind) {
    return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function isEnvTarget(text) {
    return /^process\.env(?:\.|\[)/.test(text);
}

/**
 * @param {string} source
 * @param {string} [fileName]
 * @returns {{kind: string, line: number, text: string}[]}
 */
export function findTopLevelLeaks(source, fileName = 'file.mjs') {
    const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

    // Names bound to node:test hooks in this file (import { before as b } ...).
    const hookBindings = new Set();
    const hookOwners = new Set();
    for (const stmt of sf.statements) {
        if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
        if (!/^(?:node:)?test$/.test(stmt.moduleSpecifier.text)) continue;
        // `import test from`, `import * as t from`, `import { test, describe } from`:
        // test.after(...) at top level is the same root hook as after(...).
        if (stmt.importClause?.name) hookOwners.add(stmt.importClause.name.text);
        const named = stmt.importClause?.namedBindings;
        if (!named) continue;
        if (ts.isNamespaceImport(named)) { hookOwners.add(named.name.text); continue; }
        for (const el of named.elements) {
            const imported = (el.propertyName || el.name).text;
            if (HOOK_NAMES.has(imported)) hookBindings.add(el.name.text);
            if (HOOK_OWNERS.has(imported)) hookOwners.add(el.name.text);
        }
    }

    const hits = [];
    const report = (kind, node) => {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        hits.push({ kind, line, text: node.getText(sf).split('\n')[0].slice(0, 120) });
    };

    const visit = node => {
        if (isFunctionLike(node) && !isCalledOnTheSpot(node)) return; // not top level
        if (ts.isCallExpression(node)) {
            const callee = compact(node.expression, sf);
            if (/(?:^|\.)timers\.enable$/.test(callee)) report(LEAK_KINDS.FAKE_TIMERS, node);
            if (ts.isIdentifier(node.expression) && hookBindings.has(node.expression.text)) {
                report(LEAK_KINDS.ROOT_HOOK, node);
            }
            if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)
                && hookOwners.has(node.expression.expression.text) && HOOK_NAMES.has(node.expression.name.text)) {
                report(LEAK_KINDS.ROOT_HOOK, node);
            }
            const [first, second] = node.arguments;
            if (/(?:^|\.)mock\.(?:method|getter|setter)$/.test(callee) || callee === 'Object.defineProperty') {
                const target = first ? compact(first, sf) : '';
                const prop = second && ts.isStringLiteralLike(second) ? second.text : '';
                if (GLOBAL_OBJECTS.test(target) && GLOBAL_PROPS.has(prop)) report(LEAK_KINDS.GLOBAL_REPLACED, node);
                if (target === 'process.env') report(LEAK_KINDS.ENV_WRITE, node);
            }
            if (callee === 'Object.assign' && first && compact(first, sf) === 'process.env') {
                report(LEAK_KINDS.ENV_WRITE, node);
            }
        }
        if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind)) {
            const left = compact(node.left, sf);
            if (GLOBAL_TARGETS.test(left)) report(LEAK_KINDS.GLOBAL_REPLACED, node);
            if (isEnvTarget(left) || left === 'process.env') report(LEAK_KINDS.ENV_WRITE, node);
        }
        if (ts.isDeleteExpression(node) && isEnvTarget(compact(node.expression, sf))) {
            report(LEAK_KINDS.ENV_WRITE, node);
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return hits;
}
