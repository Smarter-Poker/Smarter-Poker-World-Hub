// The dashboard's isolated renderers need the actual report component.
// Use the same React runtime as the parent, with no network or service client.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import * as report from '../../src/lib/notifications/joinReport.mjs';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../src/components/admin/JoinExplorer.jsx', import.meta.url), 'utf8');
const mod = { exports: {} };
runInNewContext(transformSync(source, { loader: 'jsx', jsx: 'automatic', format: 'cjs' }).code, {
  module: mod, exports: mod.exports,
  require: name => name === '../../lib/notifications/joinReport.mjs' ? report : require(name),
});
export default mod.exports;
