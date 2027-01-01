// Measurement only: what the build produced, so two builds can be compared.
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const out = process.env.BUILD_MANIFEST_OUT || '/tmp/build-memory/outputs.json'; const rows = {};
const id = fs.readFileSync('.next/BUILD_ID', 'utf8').trim();
const sha = process.env.VERCEL_GIT_COMMIT_SHA || id;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
  if (e.isDirectory()) { if (p !== '.next/cache' && p !== '.next/standalone') walk(p); }
  else { let b = fs.readFileSync(p); if (/\.(json|html|js|css|txt|map)$/.test(p)) { let s = b.toString('utf8').split(id).join('ID').split(sha).join('SHA').split(sha.slice(0, 12)).join('SHA12');
    if (p.endsWith('.nft.json')) { const j = JSON.parse(s); j.files = [...j.files].sort(); s = JSON.stringify(j); } b = Buffer.from(s); }
    rows[p.split(id).join('ID')] = [b.length, createHash('md5').update(b).digest('hex').slice(0, 10)]; } } })('.next');
fs.writeFileSync(out, JSON.stringify(rows));
console.log('outputs', Object.keys(rows).length);
