import { build } from 'esbuild';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);

/**
 * Bundle one component file and return its exports, so a test can render the
 * real markup. CSS modules answer with the class name that was asked for.
 * `doubles` stands in for a module by the last part of its name.
 */
export async function loadJsx(path, doubles = {}) {
  globalThis.__jsxDoubles = doubles;
  const result = await build({
    entryPoints: [path], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    loader: { '.js': 'jsx' }, logLevel: 'silent',
    external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/server'],
    plugins: [{
      name: 'stubs',
      setup(b) {
        b.onResolve({ filter: /./ }, (a) => {
          const name = a.path.split('/').pop();
          return a.kind !== 'entry-point' && Object.hasOwn(doubles, name) ? { path: name, namespace: 'double' } : undefined;
        });
        b.onLoad({ filter: /./, namespace: 'double' }, (a) => ({ contents: `module.exports = { __esModule: true, ...globalThis.__jsxDoubles[${JSON.stringify(a.path)}] };`, loader: 'js' }));
        b.onLoad({ filter: /\.css$/ }, () => ({ contents: 'module.exports = { __esModule: true, default: new Proxy({}, { get: (_, n) => String(n) }) };', loader: 'js' }));
        b.onResolve({ filter: /^next\/|(?:supabase|authUtils|checkoutAuthorization|broadcastSync|AvatarContext)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({
          contents: a.path === 'next/link'
            ? "const { createElement } = require('react'); module.exports = { __esModule: true, default: ({ children, ...p }) => createElement('a', p, children) };"
            : 'module.exports = new Proxy(function () {}, { get: (_, n) => (n === "__esModule" ? true : () => null) });',
          loader: 'js', resolveDir: process.cwd(),
        }));
      },
    }],
  });
  const module = { exports: {} };
  vm.runInThisContext(`(function (module, exports, require) {${result.outputFiles[0].text}\n})`)(module, module.exports, require);
  return module.exports;
}

export const { createElement } = require('react');
export const { renderToStaticMarkup } = require('react-dom/server');
