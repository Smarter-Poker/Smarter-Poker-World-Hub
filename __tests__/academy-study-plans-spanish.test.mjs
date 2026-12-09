import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as navigation from '../src/content/academy/es/navigation.mjs';
import * as formatting from '../src/lib/format/countLabel.mjs';

const filename = fileURLToPath(new URL('../src/components/training/academy/AcademyStudySessionPlans.jsx', import.meta.url));
const require = createRequire(filename);
const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
  fileName: filename,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText;
const output = {};
vm.runInThisContext('(function(exports, require) {\n' + compiled + '\n})', { filename })(output, id => {
  if (id.includes('navigation.mjs')) return navigation;
  if (id.includes('countLabel.mjs')) return formatting;
  if (id === 'next/link') return 'a';
  return require(id);
});

function render(courseLang, signedIn = false, count = 0) {
  const lesson = { id: 'lesson-1-1-1', courseId: 'course-1-1', phaseId: 'phase-1', title: 'Meet The Cards' };
  const pillar = { name: 'Rules & Mechanics', scorePct: 24, label: 'Hand Rank Battle Lab', href: '/lab' };
  const plan = {
    weakestPillar: pillar, uniqueVaultTags: signedIn ? ['Read Card Rank And Suit'] : [],
    lowestLab: { label: 'Showdown Judge Lab', accuracyPct: signedIn ? 74 : null, href: '/lab' },
    reviewLesson: lesson, reviewLessonHref: '/review',
    primaryLaunch: { label: signedIn ? 'Review My Errors' : 'Launch Showdown Judge Lab', href: signedIn ? '#mistake-vault' : '/lab', isAnchor: signedIn },
  };
  return renderToStaticMarkup(React.createElement(output.default, {
    courseLang, signedIn, dueWarmupCount: count, weakestWarmupOpen: true, smartSessionOpen: true,
    weakestSpotPlan: plan, weakestPillar: pillar, reviewTopics: signedIn ? ['Conoce Las Cartas'] : [],
    pathname: '/hub/poker-academy', nextLesson: lesson,
  }));
}

test('both Spanish study plans render guest directions with accessible names and working destinations', () => {
  const page = render('es');
  for (const label of ['Calentamiento de tres minutos', 'Sesión de estudio de cinco minutos', 'Reglas y mecánica del juego',
    'Practica con la mano del día', 'Compara la fuerza de las manos', 'Decide qué mano gana', 'Conoce Las Cartas',
    'Aún no tienes temas pendientes', 'Cerrar', 'href="/lab"', 'href="/review"']) assert.ok(page.includes(label), label);
  assert.doesNotMatch(page, /Rules &amp; Mechanics|Target Lab|Daily Hand Of The Day|Smart Session Queue|Showdown Judge Lab/);
  const english = render('en');
  assert.match(english, /3-Min Weakest-Spot Warmup Diagnostic/);
  assert.match(english, /Launch Showdown Judge Lab/);
  assert.match(english, /Meet The Cards/);
});

test('signed-in plans show the number of due reviews, the matched Spanish lesson and measured accuracy', () => {
  const one = render('es', true, 1);
  assert.match(one, /Completa 1 repaso pendiente/);
  assert.match(one, /href="#mistake-vault"/);
  assert.match(one, /Temas prioritarios: Conoce Las Cartas/);
  assert.match(one, /Decide qué mano gana \(74%\)/);
  assert.doesNotMatch(one, /Read Card Rank And Suit|Review My Errors/);
  assert.match(render('es', true, 3), /Completa 3 repasos pendientes/);
});
