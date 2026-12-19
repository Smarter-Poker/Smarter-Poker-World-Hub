// Dan, 2026-12-18: when someone clicks a news link, the article should "be up and viewable"
// without clicking "Read Full Story".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../pages/hub/article.js', import.meta.url), 'utf8');
const start = page.indexOf('const externalSourceUrl = externalSourceUrlOf(article);');
const effect = page.slice(start, page.indexOf('[article?.id, externalSourceUrl]);', start));

test('an external story opens in the reader as soon as it loads', () => {
    assert.ok(start > 0, 'the auto-open effect is missing');
    assert.match(effect, /if \(!article\?\.id \|\| !externalSourceUrl\) return;/);
    assert.match(effect, /setReaderOpen\(true\)/);
});

test('a story the reader cannot serve falls back to the summary', () => {
    assert.match(effect, /if \(!isPage\) setReaderOpen\(false\)/);
});

test('the summary page keeps a way back into the full story', () => {
    assert.match(page, /onClick=\{\(\) => setReaderOpen\(true\)\}/);
    assert.match(page, /onClose=\{\(\) => setReaderOpen\(false\)\}/);
});
