import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildBeginnerAnswer, readerPageContext } from '../src/lib/academy/academyEngine.server.js';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';

test('a question asked from a teaching page is answered about that page, from the lesson itself', () => {
  const answer = buildBeginnerAnswer({ question: 'Explain this page like I am brand new', lessonId: 'lesson-1-1-1', phaseNumber: 1, pageIndex: 0 });
  assert.match(answer.reply, /^\*\*This Page In Plain Words: Meet the Cards\*\*/);
  assert.doesNotMatch(answer.reply.split('\n')[1], /^Meet the Cards\./i, 'the page title is not read back as its first sentence');
  assert.match(answer.reply, /\*\*Rank:\*\*/, 'it defines the words the page uses');
  assert.equal(answer.page.index, 0);
  assert.match(answer.phaseGuard, /About page 1 of this lesson/);
  // A specific question still gets its specific answer.
  assert.match(buildBeginnerAnswer({ question: 'what is a kicker', lessonId: 'lesson-1-1-1', pageIndex: 0 }).reply, /^\*\*Kicker\*\*/);
  // Without a page the lesson-wide answer is unchanged.
  assert.doesNotMatch(buildBeginnerAnswer({ question: 'Explain this page like I am brand new', lessonId: 'lesson-1-1-1' }).reply, /This Page In Plain Words/);
});

test('only teaching pages are explained, so a check page never walks toward its answer', () => {
  const pages = buildLessonReaderPages(getLessonContent('lesson-1-2-1'));
  const check = pages.findIndex((page) => page.kind !== 'teaching');
  assert.ok(check >= 0, 'the lesson has a non-teaching page');
  assert.equal(readerPageContext('lesson-1-2-1', check), null);
  assert.equal(readerPageContext('lesson-1-2-1', 9999), null);
  assert.equal(readerPageContext('not-a-lesson', 0), null);
  assert.equal(readerPageContext('lesson-1-2-1', -1), null);
  assert.equal(readerPageContext('lesson-1-2-1', '0'), null, 'the index must be a whole number, never text');
  const teaching = pages.findIndex((page) => page.kind === 'teaching');
  assert.equal(readerPageContext('lesson-1-2-1', teaching).pageIndex, teaching);
});

test('every Course 1 teaching page can be explained', () => {
  let explained = 0;
  for (let phase = 1; phase <= 5; phase += 1) for (let course = 1; course <= 4; course += 1) for (let lesson = 1; lesson <= 5; lesson += 1) {
    const id = `lesson-${phase}-${course}-${lesson}`;
    const content = getLessonContent(id);
    if (!content) continue;
    buildLessonReaderPages(content).forEach((page, index) => {
      if (page.kind !== 'teaching') return;
      const context = readerPageContext(id, index);
      assert.ok(context && context.text.length > 10, `${id} page ${index}`);
      explained += 1;
    });
  }
  assert.ok(explained >= 500, 'teaching pages explained: ' + explained);
});

test('the tutor API passes only a whole-number page index through', () => {
  const api = fs.readFileSync('pages/api/training/academy/tutor.js', 'utf8');
  assert.match(api, /pageIndex: Number\.isInteger\(pageIndex\) \? pageIndex : null/);
  const tutor = fs.readFileSync('src/components/training/academy/JarvisBeginnerTutor.jsx', 'utf8');
  assert.match(tutor, /\.\.\.\(Number\.isInteger\(pageIndex\) \? \{ pageIndex \} : \{\}\)/);
});

test('the reader shows Ask About This Page on teaching pages, in an accessible sheet', async () => {
  const canvas = fs.readFileSync('src/components/training/academy/LessonCanvas.jsx', 'utf8');
  assert.match(canvas, /<AskAboutThisPage lessonId=\{lessonId\} pageIndex=\{pageNumber - 1\} pageKind=\{page\.kind\} pageTitle=\{page\.title\} lang=\{courseLang\} \/>/);
  const ask = fs.readFileSync('src/components/training/academy/AskAboutThisPage.jsx', 'utf8');
  assert.match(ask, /pageKind !== 'teaching'/);
  assert.match(ask, /role="dialog" aria-modal="true" aria-labelledby="ask-about-page-title"/);
  assert.match(ask, /event\.key === 'Escape'/);
  assert.match(ask, /openerRef\.current\?\.focus\(\)/, 'focus returns to the button');
  assert.doesNotMatch(ask, /[\u{1F300}-\u{1FAFF}]/u);
  const { phaseForLesson, PAGE_PROMPTS } = await import('../src/components/training/academy/AskAboutThisPage.jsx').catch(() => ({}));
  if (phaseForLesson) {
    assert.equal(phaseForLesson('lesson-3-2-1'), 3);
    assert.equal(phaseForLesson('c2-a-1'), 1);
    assert.ok(Object.isFrozen(PAGE_PROMPTS));
  }
});

test('the room held for Ask About This Page is the loaded button row, at every screen width', () => {
  // The reader holds the row's box while the button loads. The loaded row
  // must be that same box on a 320px phone and on a desktop, or the page
  // jumps when the button arrives (it was 48px held against 52px loaded: the
  // Training shell gives every button a 44px floor, and the button asked for 40).
  const canvas = fs.readFileSync('src/components/training/academy/LessonCanvas.jsx', 'utf8');
  const hold = /loading: \(\) => <div aria-hidden="true" data-ask-about-page-hold="" style=\{\{ height: (\d+), margin: '([^']+)' \}\} \/>/.exec(canvas);
  assert.ok(hold, 'the loading placeholder states its height and margin');
  const css = fs.readFileSync('src/components/training/academy/AskAboutThisPage.module.css', 'utf8');
  const row = /^\.row \{([^}]*)\}/m.exec(css)[1];
  const button = /^\.ask \{([^}]*)\}/m.exec(css)[1];
  assert.equal(/margin: ([^;]+);/.exec(row)[1], hold[2], 'same margin');
  assert.equal(/(?:^|[\s;])height: (\d+)px;/.exec(row)[1], hold[1], 'same row height');
  assert.match(button, /box-sizing: border-box; height: 44px; min-height: 44px; white-space: nowrap;/, 'the button is one 44px line');
  assert.equal(hold[1], '44');
  // No width-specific rule changes the row or the button.
  const media = css.slice(css.search(/@media/) === -1 ? css.length : css.search(/@media/));
  assert.doesNotMatch(media, /\.(?:row|ask)\b[^{]*\{[^}]*(?:height|margin|padding|font-size)/, 'no per-width override');
  // The Training shell's own floor for buttons is the same 44px.
  const shell = fs.readFileSync('src/styles/worlds/training.css', 'utf8');
  assert.match(shell, /body\.world-training \.sp-training-page-stage :where\(button, \[role='button'\]\):not\([^)]*\) \{\s*min-height: 44px;/);
});
