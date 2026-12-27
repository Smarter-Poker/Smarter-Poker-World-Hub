/**
 * MAGAZINE MANIFEST EDIT CLEARS THE PDF LAW (2026-12-10, installed 2026-12-25)
 *
 * The downloadable PDF is cached in magazine_issues.pdf_url and rebuilt only
 * when that link is empty. The compiler clears it, but a direct manifest edit
 * (copy edit, fact fix, caption fix) left the old PDF in place, so the
 * download kept the uncorrected text.
 *
 *   M1: A BEFORE UPDATE OF manifest_json trigger clears pdf_url whenever the
 *       manifest changes and the same statement did not set a new link, and
 *       stamps updated_at.
 *   M2: The migration asserts the trigger exists and carries its rollback.
 *   M3: The compiler still clears pdf_url itself, so the trigger is a second
 *       line, not the only one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261225204652_magazine_manifest_edit_clears_pdf.sql'),
    'utf8'
);

test('M1: a manifest edit clears the cached PDF link and stamps updated_at', () => {
    assert.match(sql, /BEFORE UPDATE OF manifest_json ON public\.magazine_issues/);
    assert.match(sql, /IF NEW\.manifest_json IS DISTINCT FROM OLD\.manifest_json THEN/);
    assert.match(sql, /IF NEW\.pdf_url IS NOT DISTINCT FROM OLD\.pdf_url THEN\s+NEW\.pdf_url := NULL;/);
    assert.match(sql, /NEW\.updated_at := now\(\);/);
    assert.match(sql, /SET search_path = public/);
});

test('M2: the migration checks itself and carries its rollback', () => {
    assert.match(sql, /RAISE EXCEPTION 'trg_magazine_manifest_edit_clears_pdf is missing after install'/);
    assert.match(sql, /-- ROLLBACK \(copy and paste\):/);
    assert.match(sql, /DROP TRIGGER IF EXISTS trg_magazine_manifest_edit_clears_pdf ON public\.magazine_issues;/);
});

test('M3: the compiler still clears pdf_url on recompile', () => {
    const libDir = path.join(root, 'src/lib/magazine');
    const corpus = fs
        .readdirSync(libDir)
        .filter((f) => f.endsWith('.mjs') || f.endsWith('.js'))
        .map((f) => fs.readFileSync(path.join(libDir, f), 'utf8'))
        .join('\n');
    assert.match(corpus, /pdf_url:\s*null/);
});
