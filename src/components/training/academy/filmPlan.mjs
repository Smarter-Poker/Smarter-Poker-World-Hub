import { resolveArenaCardUrl } from '../../../lib/clubArenaCardUrl.js';
import { readAlongPlan, voiceHashFromUrl, sentenceTimeline, targetTextRange, renderedSentences } from '../../../lib/academy/readAlong.mjs';

import { narrationPartsForPage } from '../../../lib/academy/narrationScript.mjs';

const suits = { s:'spades', d:'diamonds', c:'clubs', h:'hearts' };

export function face(code) {
  const rank = code.slice(0, -1).replace('T','10').toLowerCase();
  return resolveArenaCardUrl(suits[code.slice(-1).toLowerCase()], rank);
}

// Preserve the author's grouping. In particular, a river illustration isn't
// seven board cards, and a practice hand must never reveal the correct option.
export function shots(page, lang) {
  const es = lang === 'es';
  const rows = [];
  function row(label, cards, detail = '') {
    if (cards?.length || detail) rows.push({ label, cards: cards || [], detail });
  }
  for (const example of page.examples || []) row(example.label, example.cards);
  const cards = page.question?.cards || page.cards;
  if (Array.isArray(cards)) row(es ? 'Cartas' : 'Cards', cards);
  const groups = (hero, board, villain) => {
    row(es ? 'Tus cartas' : 'Your hand', hero);
    row(es ? 'Cartas comunitarias' : 'Board', board);
    row(es ? 'Rival' : 'Opponent', villain);
  };
  groups(cards?.hero, cards?.board, cards?.villain);
  for (const [label, value] of page.situation || []) row(label, null, value);
  for (const chip of page.chips || []) {
    const { label, count, denomination } = chip;
    rows.push({ label, cards:[], count, denomination, detail:count + ' × ' + denomination + ' = ' + count*denomination });
  }
  if (page.tableHighlight) {
    const { label, active, seats } = page.tableHighlight;
    row(label || page.title, null, (active || seats || []).join(' · '));
  }
  if (page.mathBox) {
    const { formula, inputs, result } = page.mathBox;
    row(formula, null, inputs);
    row(formula, null, result);
  }
  return rows;
}

export function usesMatrix(topic) {
  return topic === 'read-a-starting-hand-chart' || topic === 'compare-starting-hands';
}

export function filmPlan(page, lang, url, duration, timing, topic) {
  const hash = voiceHashFromUrl(url);
  const plan = readAlongPlan(page, lang, hash);
  if (!plan || !Number.isFinite(duration) || duration <= 0) throw Error('Recording mismatch');
  const { sentences } = plan;
  const clock = sentenceTimeline(sentences, duration, undefined, timing);
  const rows = shots(page, lang);
  // Count the actual spoken parts preceding each illustration. Never time
  // the streets by splitting the recording into equal thirds.
  const boundaries = (page.examples || []).map((example,i) => {
    const prefix = { title:page.title, copy:page.copy, blocks:page.blocks, examples:page.examples.slice(0,i) };
    return renderedSentences(narrationPartsForPage(prefix,{lang}).text).length;
  });
  const spoken = narrationPartsForPage(page,{lang});
  const segments = renderedSentences(spoken.text);
  const figures = spoken.parts.filter(part => !part.field);
  const beats = sentences.map(({ text, target }, i) => {
    const start = clock?.[i].start ?? duration * i / sentences.length;
    const field = target?.field || '';
    let source = page[field];
    if (field.startsWith('block-')) source = page.blocks[Number(field.slice(6))].text;
    if (field === 'prompt') source = page.question.prompt;
    if (field.startsWith('option-')) source = page.question.options[Number(field.slice(7))];
    const range = typeof source === 'string' && targetTextRange(source,target);
    let figure = page.kind === 'teaching' ? rows[0] : rows[Math.floor(i * rows.length / sentences.length)];
    if (page.kind === 'teaching' && !boundaries.length && figures.length) {
      const partIndex = figures.findLastIndex(p => p.start <= segments[i].start);
      if (partIndex >= 0) figure = rows[Math.min(partIndex,rows.length-1)];
    }
    if (boundaries.length) {
      let idx = Math.max(0,boundaries.findLastIndex(at => at <= i));
      if (page.id === 'deal' && i < boundaries[0]) {
        if (/flop/i.test(text)) idx = 1;
        if (/turn|tern/i.test(text)) idx = 2;
        if (/five|cinco/i.test(text)) idx = 3;
      }
      figure = rows[idx];
    }
    const caption = range ? source.slice(...range) :
      [figure?.label, figure?.detail, figure?.cards?.map(c => c.slice(0,-1).replace('T','10')+'♠♥♦♣'['shdc'.indexOf(c.at(-1))]).join(' ')].filter(Boolean).join(' · ') ||
      (lang === 'es' ? 'Elige una opción' : 'Choose an option');
    // A page can discuss a prior deal while its separate activity uses an
    // entirely different hand. Illustrate only cards named in the script.
    if (!figure && range) {
      const codes = [...caption.matchAll(/(10|[2-9TJQKA])([♠♥♦♣])/gu)].map(([,r,s]) =>
        r.replace('10','T') + 'shdc'['♠♥♦♣'.indexOf(s)]);
      if (codes.length && codes.length<=7 && new Set(codes).size===codes.length) {
        figure = { cards:codes, label:lang==='es'?'Cartas mencionadas':'Cards mentioned', detail:'' };
      }
    }
    const label = page.topicHeading || (page.question ? (lang === 'es' ? 'Tu decisión' : 'Your decision') : page.title);
    return { start, text:caption, label, cards:[], detail:caption, ...figure };
  });
  const table = page.tableHighlight;
  const active = table?.active || table?.seats || [];
  const seats = table?.seats?.length >= 6 ? table.seats :
    table && active.every(seat=>['UTG','HJ','CO','BTN','SB','BB'].includes(seat)) ?
      ['UTG','HJ','CO','BTN','SB','BB'] : null;
  return { matrix:usesMatrix(topic), corner: !!page.examples?.[0]?.annotations, seats, active, beats, seed: parseInt(hash.slice(0,8),16) };
}
