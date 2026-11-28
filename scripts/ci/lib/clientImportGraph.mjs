/**
 * CLIENT IMPORT GRAPH (2026-11-28)
 *
 * A static walk of what a browser bundle can contain, starting from a page
 * file: every static `import`/`export ... from` and every `require('...')`
 * call, through local files, the `@/` alias, the vendored
 * @smarter-poker/commander-shared package and node_modules, resolved the way
 * webpack resolves for the browser (package.json `exports` with the `browser`
 * condition first, then `browser`/`module`/`main`, and object `browser` maps
 * including `false`). Dynamic `import()` is NOT followed: it is a separate
 * chunk that loads on demand, which is exactly what these laws allow.
 *
 * A `require()` is followed even inside a runtime branch such as
 * `typeof window === 'undefined'`, because webpack bundles it either way.
 * That is how src/lib/passwordStrength.js put crypto-browserify in the
 * sign-in page. Next itself, React and React DOM are leaves: their client
 * runtime is not ours to change, and Next's own server-only requires are
 * compiled out of the browser build.
 *
 * Node builtins are reported, not walked, as `node:<name>`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { builtinModules, createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const EXTS = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '/index.js', '/index.jsx', '/index.ts', '/index.tsx', '/index.mjs', '/index.cjs'];
const BUILTINS = new Set(builtinModules.filter((m) => !m.startsWith('_')));
const LEAF_PACKAGES = new Set(['next', 'react', 'react-dom', 'scheduler']);
const ASSET = /\.(css|scss|sass|less|json|svg|png|jpe?g|gif|webp|avif|woff2?|ttf|otf|mp3|mp4|wasm|md|txt)$/i;
const CODE = /\.(m?js|cjs|jsx|tsx?)$/;

// next.config.js webpack() aliases these .js files to their .ts siblings.
const NEXT_CONFIG_ALIASES = ['src/lib/supabase', 'src/lib/authUtils'];

export function createClientImportGraph(root) {
  const specCache = new Map();
  const pkgJsonCache = new Map();
  const resolveCache = new Map();
  const aliases = new Map(NEXT_CONFIG_ALIASES.map((a) => [path.join(root, `${a}.js`), path.join(root, `${a}.ts`)]));

  const isFile = (p) => {
    try { return fs.statSync(p).isFile(); } catch { return false; }
  };
  const tryFile = (base) => {
    for (const ext of EXTS) if (isFile(base + ext)) return base + ext;
    return null;
  };
  const readPkg = (dir) => {
    if (!pkgJsonCache.has(dir)) {
      let pj = null;
      try { pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { pj = null; }
      pkgJsonCache.set(dir, pj);
    }
    return pkgJsonCache.get(dir);
  };
  const pickCondition = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return pickCondition(v[0]);
    for (const c of ['browser', 'import', 'module', 'default', 'require']) if (v[c]) return pickCondition(v[c]);
    return null;
  };
  const packageEntry = (dir, sub) => {
    const pj = readPkg(dir) || {};
    const key = sub ? `./${sub}` : '.';
    if (pj.exports && typeof pj.exports === 'object') {
      let target = null;
      const keys = Object.keys(pj.exports);
      if (keys.some((k) => k.startsWith('.'))) {
        if (pj.exports[key]) target = pickCondition(pj.exports[key]);
        if (!target) {
          for (const k of keys) {
            if (k.endsWith('*') && key.startsWith(k.slice(0, -1))) {
              const t = pickCondition(pj.exports[k]);
              if (t) target = t.replace('*', key.slice(k.length - 1));
            }
          }
        }
      } else if (key === '.') {
        target = pickCondition(pj.exports);
      }
      if (target) {
        const f = tryFile(path.join(dir, target));
        if (f) return f;
      }
    }
    if (sub) return tryFile(path.join(dir, sub));
    const main = (typeof pj.browser === 'string' && pj.browser) || pj.module || pj.main || 'index.js';
    return tryFile(path.join(dir, main));
  };
  // The nearest package.json above a node_modules file, with its object `browser` map.
  const owningPackage = (file) => {
    for (let d = path.dirname(file); d.includes(`${path.sep}node_modules${path.sep}`); d = path.dirname(d)) {
      const pj = readPkg(d);
      if (pj) return { dir: d, pj };
    }
    return null;
  };
  const browserMapped = (file) => {
    const owner = owningPackage(file);
    const map = owner && owner.pj.browser;
    if (!map || typeof map !== 'object') return file;
    for (const [k, v] of Object.entries(map)) {
      if (!k.startsWith('.')) continue;
      if (tryFile(path.join(owner.dir, k)) === file) return v === false ? null : (tryFile(path.join(owner.dir, v)) || file);
    }
    return file;
  };
  const browserMapsBareToFalse = (fromFile, spec) => {
    const owner = owningPackage(fromFile);
    const map = owner && owner.pj.browser;
    return Boolean(map && typeof map === 'object' && map[spec] === false);
  };
  const findPackageDir = (fromFile, name) => {
    for (let d = path.dirname(fromFile); ; d = path.dirname(d)) {
      const cand = path.join(d, 'node_modules', name);
      if (fs.existsSync(cand)) return cand;
      if (path.dirname(d) === d) break;
    }
    const top = path.join(root, 'node_modules', name);
    return fs.existsSync(top) ? top : null;
  };

  /** Resolve one specifier: a file path, `node:<builtin>`, `leaf:<pkg>`, or null. */
  function resolveSpec(fromFile, rawSpec) {
    const key = `${fromFile}\0${rawSpec}`;
    if (resolveCache.has(key)) return resolveCache.get(key);
    let out = null;
    const spec = rawSpec.replace(/^node:/, '');
    if (ASSET.test(spec)) out = null;
    else if (spec.startsWith('.') || spec.startsWith('/')) out = tryFile(path.resolve(path.dirname(fromFile), spec));
    else if (spec.startsWith('@/')) out = tryFile(path.join(root, spec.slice(2)));
    else if (spec === '@smarter-poker/commander-shared' || spec.startsWith('@smarter-poker/commander-shared/')) {
      out = packageEntry(path.join(root, 'vendor/commander-shared'), spec.slice('@smarter-poker/commander-shared'.length).replace(/^\//, ''));
    } else if (browserMapsBareToFalse(fromFile, rawSpec) || browserMapsBareToFalse(fromFile, spec)) out = null;
    else if (BUILTINS.has(spec.split('/')[0])) out = `node:${spec.split('/')[0]}`;
    else {
      const parts = spec.split('/');
      const scoped = spec.startsWith('@');
      const name = scoped ? parts.slice(0, 2).join('/') : parts[0];
      const sub = parts.slice(scoped ? 2 : 1).join('/');
      if (LEAF_PACKAGES.has(name)) out = `leaf:${name}`;
      else {
        const dir = findPackageDir(fromFile, name);
        out = dir ? packageEntry(dir, sub) : null;
      }
    }
    if (out && !out.startsWith('node:') && !out.startsWith('leaf:')) {
      out = browserMapped(out);
      if (out && aliases.has(out)) out = aliases.get(out);
    }
    resolveCache.set(key, out);
    return out;
  }

  /** Static specifiers of one file (type-only imports and dynamic import() excluded). */
  function staticSpecifiers(file) {
    if (specCache.has(file)) return specCache.get(file);
    const src = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    const out = [];
    const visit = (node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const typeOnly = ts.isImportDeclaration(node) ? Boolean(node.importClause && node.importClause.isTypeOnly) : node.isTypeOnly;
        if (!typeOnly) out.push(node.moduleSpecifier.text);
      } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require'
        && node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) {
        out.push(node.arguments[0].text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    specCache.set(file, out);
    return out;
  }

  /**
   * Walk from an entry (path relative to root). Returns
   * { files: Map<abs file, parent>, builtins: [{ name, from }], packages: Set }.
   */
  function walk(entry) {
    const start = path.join(root, entry);
    if (!isFile(start)) throw new Error(`clientImportGraph: entry ${entry} does not exist`);
    const parent = new Map([[start, null]]);
    const builtins = [];
    const packages = new Set();
    const queue = [start];
    while (queue.length) {
      const file = queue.shift();
      if (!CODE.test(file)) continue;
      const pkg = file.match(/node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/);
      if (pkg) packages.add(pkg[1].replace(/\\/g, '/'));
      for (const spec of staticSpecifiers(file)) {
        const target = resolveSpec(file, spec);
        if (!target || target.startsWith('leaf:')) continue;
        if (target.startsWith('node:')) { builtins.push({ name: target.slice(5), from: file }); continue; }
        if (!parent.has(target)) { parent.set(target, file); queue.push(target); }
      }
    }
    const rel = (f) => path.relative(root, f).split(path.sep).join('/').replace(/^.*node_modules\//, 'node_modules/');
    const chainTo = (file) => {
      const chain = [];
      for (let at = file; at; at = parent.get(at)) chain.unshift(rel(at));
      return chain.join(' -> ');
    };
    return { files: parent, builtins, packages, chainTo, rel };
  }

  return { walk, resolveSpec };
}
