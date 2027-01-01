// Finds yellow, gold and amber text in source. Shared by the no-yellow laws.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const HEX_OR_RGB = /(?<!&)#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(([^()]*)\)/gi;
const NAMED = /(?:^|[?:|]\s*)['"`{]*\s*(yellow|gold|goldenrod|darkgoldenrod|khaki)(?![-\w ])/;
const TAILWIND = /(?<![-\w])(?:[a-z-]+:)*(?:text|fill|placeholder|decoration)-(?:yellow|amber)-\d+/g;
const TAILWIND_HEX = /(?<![-\w])(?:[a-z-]+:)*text-\[(#[0-9a-fA-F]{3,8})\]/g;

// Comments are blanked, not removed, so line numbers stay true.
export const code = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\w])\/\/.*$/gm, '$1');

export function isYellow([r, g, b]) {
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d === 0 || d / max <= 0.28 || max <= 128 || max === b) return false;
    const h = max === r ? 60 * ((g - b) / d) : 60 * ((b - r) / d + 2);
    return h >= 30 && h <= 70;
}

// Every yellow literal (hex or rgb) in a piece of source.
export function yellowLiterals(source) {
    const found = [];
    for (const m of source.matchAll(HEX_OR_RGB)) {
        const hex = m[1] && (m[1].length < 6 ? m[1].replace(/./g, '$&$&') : m[1]);
        const rgb = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : (m[2].match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        if (rgb.length === 3 && isYellow(rgb)) found.push(m[0]);
    }
    return found;
}

// The value written after a text colour: up to the end of the declaration,
// following a ternary on to the next lines.
const TEXT_COLOR = /(?<![-\w$.])(?:color|textColor|text_color|fg|-webkit-text-fill-color|WebkitTextFillColor|caret-color|caretColor)['"]?\s*(?::|=(?![=>]))\s*((?:\([^()\n]*\)|[^;,\n])*(?:\n\s*[?:](?:\([^()\n]*\)|[^;,\n])*)*)/g;
const YELLOW_NAME = /(?:^|[{,;(\s])['"]?(--[\w-]+|[A-Za-z_$][\w$]*)['"]?\s*(?::|=(?![=>]))\s*['"`]?(#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\))/g;

export function yellowNames(source) {
    const names = new Set();
    for (const m of source.matchAll(YELLOW_NAME)) if (yellowLiterals(m[2]).length) names.add(m[1]);
    names.delete('id');
    // const oddsColor = good ? green : yellow;
    for (const m of source.matchAll(/\b(?:const|let|var)\s+(\w*[cC]olou?r)\s*=\s*([^;]*)/g)) if (yellowLiterals(m[2]).length) names.add(m[1]);
    return names;
}

const lineOf = (s, i) => s.slice(0, i).split('\n').length;

// Yellow text in one file. `names` are palette entries and custom properties
// that hold a yellow, so `color: C.gold` and `color: var(--x-gold)` count.
export function yellowText(source, names = yellowNames(code(source))) {
    const s = code(source);
    const found = new Map();
    const add = (i, what) => { const n = lineOf(s, i); if (!found.has(n)) found.set(n, what); };
    for (const m of s.matchAll(TEXT_COLOR)) {
        const v = m[1];
        const hit = yellowLiterals(v)[0] || v.match(NAMED)?.[1]
            || [...v.matchAll(/var\(\s*(--[\w-]+)|\.([A-Za-z_$][\w$]*)|(?<![-\w'"#.])([A-Za-z_$][\w$]*)/g)].map((x) => x[1] || x[2] || x[3])
                .find((n) => n !== 'color' && names.has(n));
        if (hit) add(m.index + m[0].indexOf(v), hit);
    }
    for (const m of s.matchAll(TAILWIND)) add(m.index, m[0]);
    for (const m of s.matchAll(TAILWIND_HEX)) if (yellowLiterals(m[1]).length) add(m.index, m[0]);
    // A helper that answers with a colour: `return '#f59e0b'`.
    for (const m of s.matchAll(/\breturn\s+([^;\n]*)/g)) if (/^['"`]|\?\s*['"`]/.test(m[1]) && yellowLiterals(m[1]).length) add(m.index, yellowLiterals(m[1])[0]);
    // Words drawn on a canvas, SVG words, and gradients clipped to words.
    for (const m of s.matchAll(/<(?:text|tspan)\b[^>]*?\bfill=(\{[^}]*\}|"[^"]*"|'[^']*')/g)) if (yellowLiterals(m[1]).length) add(m.index, m[1]);
    if (/fillText\(/.test(s)) for (const m of s.matchAll(/fillStyle\s*=\s*([^;\n]*)/g)) if (yellowLiterals(m[1]).length) add(m.index, m[1]);
    for (const m of s.matchAll(/(?:background-clip|backgroundClip|WebkitBackgroundClip)\s*:\s*['"]?text/g)) {
        const from = Math.max(s.lastIndexOf('{', m.index), 0);
        const to = s.indexOf('}', m.index);
        const hit = yellowLiterals(s.slice(from, to < 0 ? undefined : to))[0];
        if (hit) add(m.index, hit);
    }
    return [...found].map(([line, what]) => ({ line, what }));
}

const SOURCE = /\.(jsx?|tsx?|mjs|css)$/;
export const listSource = (root, dirs) => dirs.filter((d) => existsSync(resolve(root, d)))
    .flatMap((d) => readdirSync(resolve(root, d), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`))
    .filter((f) => SOURCE.test(f) && !/\.(test|spec|stories)\./.test(f));

function localImports(root, file, source) {
    return [...source.matchAll(/(?:from|import|require\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1]).flatMap((spec) => {
        const base = spec.startsWith('.') ? resolve(root, dirname(file), spec) : spec.startsWith('@/') ? resolve(root, 'src', spec.slice(2)) : null;
        return base ? ['', '.js', '.jsx', '.ts', '.tsx', '.mjs'].map((x) => base + x).filter((p) => SOURCE.test(p) && existsSync(p)).slice(0, 1) : [];
    });
}

// Every yellow text in the given folders: { file, line, what }.
export function findYellowText(root, dirs) {
    const files = listSource(root, dirs);
    const text = new Map(files.map((f) => [resolve(root, f), readFileSync(resolve(root, f), 'utf8')]));
    const names = new Map();
    const namesOf = (p) => { if (!names.has(p)) names.set(p, yellowNames(code(text.get(p) ?? readFileSync(p, 'utf8')))); return names.get(p); };
    // A CSS module's own custom properties belong to that module alone.
    const vars = new Set([...text.keys()].filter((p) => !p.endsWith('.module.css')).flatMap((p) => [...namesOf(p)].filter((n) => n.startsWith('--'))));
    return files.flatMap((file) => {
        const p = resolve(root, file);
        const source = text.get(p);
        const own = new Set([...vars, ...namesOf(p)]);
        for (const i of localImports(root, file, source)) {
            // The file's own key of the same name wins over an imported one.
            for (const n of namesOf(i)) if (own.has(n) || !new RegExp(`(?<![\\w$.])${n.replaceAll('$', '\\$')}\\s*:`).test(source)) own.add(n);
        }
        return yellowText(source, own).map((h) => ({ file, ...h }));
    });
}
