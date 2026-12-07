/**
 * ACADEMY UI & #SMARTERDESIGN FORTRESS LAW TESTS
 * ===========================================================================
 * Permanent source-level regression suite guarding:
 *   1. Zero $<digit> currency strings across pages/hub/training/academy/**
 *      and src/components/training/academy/** UI copy.
 *   2. Zero ~<digit> approximation tildes across pages/hub/training/academy/**
 *      and src/components/training/academy/**.
 *   3. Zero external api.qrserver.com URLs in verify/[code].js + first-party
 *      inline SVG Verification Seal + publicReadOnlyView safe handoff.
 *   4. Unlocked [courseId].js Mini-Lab tab switcher, Course Quiz vs Boss Exam
 *      progression, Next Step GTO Drills, and Phase 5 Goal-Track banner.
 *   5. LessonCanvas Previous Idea navigation, inline key points, colorBlindDeck
 *      suit badges, and TTS/video audio collision protection.
 *   6. AcademyMasteryRadarCard 5-Axis SVG Pentagon Radar, PostGraduationRoadmapCard
 *      isGraduated handoff gate, DailyMissionBar & DailyHandCard America/Chicago,
 *      PlacementQuizModal visuals & telemetry, Duel dynamic split & scoreboard,
 *      and pages/hub/training.js beginner escape-hatch + case-preservation.
 * ===========================================================================
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const ACADEMY_UI_DIRS = [
  'pages/hub/training/academy',
  'src/components/training/academy',
];

const BUILDER4_OWNED_ACADEMY_FILES = [
  'pages/hub/training/academy/index.js',
  'pages/hub/training/academy/[phaseId]/[courseId].js',
  'pages/hub/training/academy/exam/[examId].js',
  'pages/hub/training/academy/verify/[code].js',
  'pages/hub/training/academy/duel/[code].js',
  'src/components/training/academy/AcademyCourseNav.jsx',
  'src/components/training/academy/LessonCanvas.jsx',
  'src/components/training/academy/AcademyMasteryRadarCard.jsx',
  'src/components/training/academy/AcademyDailyMissionBar.jsx',
  'src/components/training/academy/AcademyDailyHandCard.jsx',
  'src/components/training/academy/AcademyFirstHand.jsx',
  'src/components/training/academy/MistakeVaultWarmup.jsx',
  'src/components/training/academy/PlacementQuizModal.jsx',
  'src/components/training/academy/JarvisBeginnerTutor.jsx',
  'src/components/training/academy/ChallengeFriendDuelCard.jsx',
  'src/components/training/academy/GraduationCertificateCard.jsx',
  'src/components/training/academy/PostGraduationRoadmapCard.jsx',
  'src/components/training/academy/AcademyStudyDataDrawer.jsx',
  'src/components/training/academy/LingoEncyclopediaModal.jsx',
  'src/components/training/academy/AcademyCurriculumSearch.jsx',
  'src/components/training/academy/FirstTablePath.jsx',
  'src/components/training/academy/labs/AcademyFoundationPractice.jsx',
  'src/components/training/academy/AcademyTrainingResumeBanner.jsx',
  'src/components/training/academy/AcademyLiveReadinessCard.jsx',
  'src/components/training/academy/BeginnerLeakRadarCard.jsx',
  'src/components/training/academy/AcademyLabArcadeCard.jsx',
  'src/components/training/academy/ThirtyDayCalendarStrip.jsx',
  'src/components/training/academy/AcademyGraduateBadge.jsx',
  'src/components/training/academy/AcademyPreSessionRitual.jsx',
];

function collectAcademyUiFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      out.push(...collectAcademyUiFiles(rel));
    } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

function readRel(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

test('Academy pages and components contain zero $<digit> currency strings in UI copy', () => {
  const offenders = [];
  for (const dir of ACADEMY_UI_DIRS) {
    for (const rel of collectAcademyUiFiles(dir)) {
      const text = readRel(rel);
      const matches = text.match(/\$\d+(?:[.,]\d+)?/g);
      if (matches && matches.length > 0) {
        offenders.push(`${rel}: ${[...new Set(matches)].slice(0, 8).join(', ')}`);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Play-credit Academy UI must contain zero $<digit> currency strings:\n${offenders.join('\n')}`
  );
});

test('Academy pages and components contain zero ~<digit> approximation tildes', () => {
  const offenders = [];
  for (const dir of ACADEMY_UI_DIRS) {
    for (const rel of collectAcademyUiFiles(dir)) {
      const text = readRel(rel);
      const matches = text.match(/~\d+(?:\.\d+)?/g);
      if (matches && matches.length > 0) {
        offenders.push(`${rel}: ${[...new Set(matches)].join(', ')}`);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Academy UI must contain zero ~<digit> approximation tildes:\n${offenders.join('\n')}`
  );
});

test('verify/[code].js uses a 100% first-party inline SVG Verification Seal with zero external api.qrserver.com requests and publicReadOnlyView', () => {
  const verifySrc = readRel('pages/hub/training/academy/verify/[code].js');
  assert.doesNotMatch(verifySrc, /api\.qrserver\.com/i);
  assert.match(verifySrc, /<svg[\s\S]*?First-Party Verification Matrix Seal/);
  assert.match(verifySrc, /<GraduationCertificateCard\s+certificate=\{certificate\}\s+publicReadOnlyView\s+showStandaloneActions=\{false\}\s*\/>/);
  assert.match(verifySrc, /Start Your Own Free Zero-To-Hero Course/);
  assert.match(verifySrc, /King's Club Free Play Tables/);
});

test('[courseId].js exposes the Mini-Lab tab switcher for unlocked learners, Course Quiz & Boss Exam CTAs, GTO drills, and Phase 5 Goal-Track coaching', () => {
  const courseSrc = readRel('pages/hub/training/academy/[phaseId]/[courseId].js');
  const navSrc = readRel('src/components/training/academy/AcademyCourseNav.jsx');

  for (const label of ['Home', 'Chapters', 'Videos', 'Practice', 'My Study']) {
    assert.ok(navSrc.includes(`label: '${label}'`), `Missing Academy menu destination ${label}`);
  }
  assert.match(courseSrc, /<AcademyShellHeader activeTab=\{activeTab === 'lab' \? 'practice' : 'chapters'\}/);

  assert.match(courseSrc, /Boolean\(effectiveLabId\)\s*&&/);
  assert.match(courseSrc, /role="tablist"\s+aria-label="Course Study And Mini-Lab Mode"/);
  assert.match(courseSrc, /Interactive Mini-Lab/);
  assert.match(courseSrc, /Complete & Take Course Quiz/);
  assert.match(courseSrc, /Take Course Quiz/);
  assert.match(courseSrc, /Take Phase Boss Exam/);
  assert.match(courseSrc, /Next Step GTO Drills/);
  assert.match(courseSrc, /Phase 5 Goal-Track Coaching Focus/);
  assert.match(courseSrc, /<JarvisBeginnerTutor[\s\S]*?goalTrack=\{goalTrack\}[\s\S]*?defaultOpen/);
});

test('LessonCanvas renders Previous Idea navigation, inline key points, colorBlindDeck suit badges, and TTS/video audio collision guard', () => {
  const canvasSrc = readRel('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvasSrc, /Previous Idea/);
  assert.match(canvasSrc, /Next Idea/);
  assert.match(canvasSrc, /section\.bullets\.slice\(0,\s*3\)/);
  assert.match(canvasSrc, /getSuitPalette\(suit,\s*fourColorDeck,\s*false,\s*isColorBlind\)/);
  assert.match(canvasSrc, /palette\.badge/);
  assert.match(canvasSrc, /sp-academy-media-play/);
  assert.match(canvasSrc, /Try The Practice/);
});

test('AcademyMasteryRadarCard renders the 5-Axis SVG Pentagon Radar and Command Center wires Goal-Track drills & Lingo search', () => {
  const radarSrc = readRel('src/components/training/academy/AcademyMasteryRadarCard.jsx');
  const indexSrc = readRel('pages/hub/training/academy/index.js');
  const missionSrc = readRel('src/components/training/academy/AcademyDailyMissionBar.jsx');
  const dailyHandSrc = readRel('src/components/training/academy/AcademyDailyHandCard.jsx');

  assert.match(radarSrc, /<svg[\s\S]*?5-Axis Mastery Pentagon Radar/);
  for (const axis of [
    'Rules',
    'Lingo & Etiquette',
    'Preflop & Math',
    'Postflop Tactics',
    'Exploits & Mindset',
  ]) {
    assert.ok(radarSrc.includes(axis), `Radar must include axis label: ${axis}`);
  }
  assert.match(radarSrc, /#10B981/);
  assert.match(radarSrc, /#00D4FF/);

  assert.doesNotMatch(indexSrc, /5-Pillar Winning Player Readiness Meter/);
  assert.match(indexSrc, /certificateCode=\{certificate\?\.code/);
  assert.match(indexSrc, /MTT_GRADUATE_BRIDGE_DRILLS/);
  assert.match(indexSrc, /onOpenLingoTerm=/);
  assert.match(indexSrc, /colorBlindDeck: false/);

  assert.match(missionSrc, /Boolean\(labSummary\?\.labActiveToday\)/);
  assert.match(dailyHandSrc, /timeZone:\s*'America\/Chicago'/);
});

test('PostGraduationRoadmapCard & GraduationCertificateCard gate localStorage handoff safely and avoid Next Link prefetches on /hub/club-arena', () => {
  const roadmapSrc = readRel('src/components/training/academy/PostGraduationRoadmapCard.jsx');
  const certSrc = readRel('src/components/training/academy/GraduationCertificateCard.jsx');

  assert.match(roadmapSrc, /\{isGraduated\s*\?\s*\(\s*<a\s+href=\{firstTwentyHref\}/);
  assert.match(roadmapSrc, /Unlock First 20 Hands At Day 30 Graduation/);
  assert.doesNotMatch(roadmapSrc, /<Link[\s\S]{0,60}href=\{firstTwentyHref\}/);

  assert.match(certSrc, /publicReadOnlyView\s*\?\s*\(\s*<Link\s+href="\/hub\/(?:poker-academy|training\/academy)"/);
  assert.match(certSrc, /<a\s+href=\{firstTwentyHref\}/);
  assert.doesNotMatch(certSrc, /<Link[\s\S]{0,60}href=\{firstTwentyHref\}/);
});

test('PlacementQuizModal, exam/[examId].js, duel/[code].js, ChallengeFriendDuelCard, and training.js uphold UX, caching, and case-isolation contracts', () => {
  const placementSrc = readRel('src/components/training/academy/PlacementQuizModal.jsx');
  const examSrc = readRel('pages/hub/training/academy/exam/[examId].js');
  const duelPageSrc = readRel('pages/hub/training/academy/duel/[code].js');
  const duelCardSrc = readRel('src/components/training/academy/ChallengeFriendDuelCard.jsx');
  const trainingSrc = readRel('pages/hub/training.js');

  assert.match(placementSrc, /PlacementQuestionVisual/);
  assert.match(placementSrc, /Next Question/);
  assert.match(placementSrc, /recordAcademyFunnelEvent\('placement_start'/);
  assert.match(placementSrc, /recordAcademyFunnelEvent\('placement_complete'/);
  assert.match(placementSrc, /document\.body\.style\.overflow\s*=\s*'hidden'/);

  assert.match(examSrc, /saveAcademyProgressCache\(data\.progress,\s*authUser\.id\)/);

  assert.match(duelPageSrc, /<AcademyShellHeader\s+activeTab="practice"/);
  assert.match(duelPageSrc, /\^SP-D-\[A-Z0-9\]\{4,24\}\$\/i/);
  assert.match(duelPageSrc, /dynamic\(\s*\(\)\s*=>\s*import\([^)]*ChallengeFriendDuelCard/);

  assert.match(duelCardSrc, /Save My Name To Scoreboard/);
  assert.match(duelCardSrc, /clientRematchId/);
  assert.match(duelCardSrc, /challengerAnswers/);

  assert.match(trainingSrc, /New To Poker\? Start Zero-To-Hero Day 1/);
  assert.match(trainingSrc, /data-academy-preserve-case="true"/);
});

test('All 29 Builder 4 owned Academy pages & components contain zero $<digit>, ~<digit>, borderRadius > 8, CSS border-radius >= 10px, or purple hexes', () => {
  const issues = [];
  for (const rel of BUILDER4_OWNED_ACADEMY_FILES) {
    const text = readRel(rel);
    const dollars = text.match(/\$\d+(?:[.,]\d+)?/g);
    const tildes = text.match(/~\d+(?:\.\d+)?/g);
    const cssRad = text.match(/border-radius:\s*(?:1[0-9]|[2-9]\d|\d{3,})px/gi);
    const inlineRad = text.match(/borderRadius:\s*(?:9|1\d|[2-9]\d|\d{3,})\b/g);
    const purples = text.match(/#(?:a855f7|9333ea|8b5cf6|7c3aed|c084fc|d8b4fe|1c1c2e|2f2f44|131321|44446a|2a2a40|9c69d2|4a2476)\b/gi);
    if (dollars) issues.push(`${rel} dollars: ${dollars.join(', ')}`);
    if (tildes) issues.push(`${rel} tildes: ${tildes.join(', ')}`);
    if (cssRad) issues.push(`${rel} cssRad: ${cssRad.join(', ')}`);
    if (inlineRad) issues.push(`${rel} inlineRad: ${inlineRad.join(', ')}`);
    if (purples) issues.push(`${rel} purples: ${purples.join(', ')}`);
  }
  assert.deepEqual(issues, []);
});


test('Video players enforce 44px touch targets, 16px select anti-zoom, video-to-video audio mutex, stable keys, and zero orphan clips', () => {
  const readRel = (rel) => readFileSync(join(ROOT, rel), 'utf8');
  const libSrc = readRel('src/components/training/academy/AcademyVideoLibrarySection.jsx');
  const workedSrc = readRel('src/components/training/academy/AcademyWorkedExample.jsx');
  const lessonVideos = JSON.parse(readRel('src/content/academy/lessonVideos.json'));
  const bonusVideos = JSON.parse(readRel('src/content/academy/academyBonusVideos.json'));

  for (const [name, src] of [
    ['AcademyVideoLibrarySection.jsx', libSrc],
    ['AcademyWorkedExample.jsx', workedSrc],
  ]) {
    assert.match(src, /minHeight:\s*44/, `${name} must enforce 44px touch targets`);
    assert.match(src, /fontSize:\s*16/, `${name} select must use 16px font to prevent iOS Safari auto-zoom`);
    assert.match(src, /source:\s*'video',\s*slug:\s*clip\.slug/, `${name} must dispatch clip.slug for video-to-video audio mutex`);
    assert.match(src, /source === 'video' && slug !== clip\.slug/, `${name} must pause when another video starts playing`);
    assert.doesNotMatch(src, /key=\{line\}/, `${name} must not use raw transcript line text as a React key`);
  }

  assert.match(libSrc, /id="video-library"/);
  assert.match(libSrc, /aria-pressed=\{isActive\}/);
  assert.match(libSrc, /aria-expanded=\{isOpen\}/);
  assert.doesNotMatch(libSrc, /minHeight:\s*38/, 'AcademyVideoLibrarySection must not use sub-44px touch targets');

  assert.match(workedSrc, /<details\s+key=\{lessonId\}/, 'AcademyWorkedExample must key <details> by lessonId');
  assert.match(workedSrc, /setOpen\(false\)/, 'AcademyWorkedExample must reset open state on lessonId change');

  for (const clip of bonusVideos) {
    assert.ok(
      libSrc.includes(`'${clip.category}'`),
      `Bonus video ${clip.slug} category "${clip.category}" must exist in AcademyVideoLibrarySection CATEGORIES`
    );
  }

  const expectedSlugs = new Set([...lessonVideos.map((c) => c.slug), ...bonusVideos.map((c) => c.slug)]);
  assert.equal(expectedSlugs.size, 52, 'Expected exactly 52 unique Academy video slugs');
  const clipsDir = join(ROOT, 'public/academy/clips');
  const diskFiles = readdirSync(clipsDir).filter((f) => /\.(mp4|vtt|webp)$/.test(f));
  assert.ok(diskFiles.length >= 208, 'Expected at least 208 clip assets on disk (52 mp4 + 52 en vtt + 52 es vtt + 52 webp)');
  const diskSlugs = new Set(diskFiles.map((f) => f.replace(/(?:\.es)?\.(mp4|vtt|webp)$/, '')));
  assert.deepEqual([...diskSlugs].sort(), [...expectedSlugs].sort(), 'Zero orphaned or missing clips in public/academy/clips');
});

test('Felt Lab page gates LabDispatcher mount on router.isReady to prevent deep-link Tier 1 hydration race', () => {
  const feltLabPage = readFileSync(join(ROOT, 'pages/hub/training/academy/felt-lab.js'), 'utf8');
  assert.match(
    feltLabPage,
    /router\.isReady\s*\?\s*\(\s*<LabDispatcher\b/,
    'pages/hub/training/academy/felt-lab.js must gate <LabDispatcher> behind router.isReady'
  );
});

test('All Academy pages and components enforce borderRadius <= 8 (excluding 999+ pills) and fontSize >= 12', () => {
  const roots = [
    join(ROOT, 'pages/hub/training/academy'),
    join(ROOT, 'src/components/training/academy'),
  ];
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|css)$/.test(entry.name)) files.push(full);
    }
  };
  roots.forEach(walk);
  assert.ok(files.length >= 40, 'Expected at least 40 Academy UI files');

  const issues = [];
  for (const full of files) {
    const rel = full.slice(ROOT.length + 1);
    const text = readFileSync(full, 'utf8');
    for (const m of text.matchAll(/borderRadius:\s*(\d+)\b/g)) {
      const v = Number(m[1]);
      if (v > 8 && v < 900) issues.push(`${rel}: inline borderRadius:${v}`);
    }
    for (const m of text.matchAll(/border-radius:\s*(\d+)px\b/gi)) {
      const v = Number(m[1]);
      if (v > 8 && v < 900) issues.push(`${rel}: css border-radius:${v}px`);
    }
    for (const m of text.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)\b/g)) {
      const v = Number(m[1]);
      if (v < 12) issues.push(`${rel}: inline fontSize:${v}`);
    }
    for (const m of text.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px\b/gi)) {
      const v = Number(m[1]);
      if (v < 12) issues.push(`${rel}: css font-size:${v}px`);
    }
  }
  assert.deepEqual(issues, []);
});


test('Next-wave World Hub Poker Academy card, VideoObject SEO, Spanish captions, watched progress, inline video triggers, and offline video cache are permanently wired', () => {
  const readRel = (rel) => readFileSync(join(ROOT, rel), 'utf8');

  // 1. World Hub Poker Academy card pinned & wired across all hub surfaces (with club-arena still first)
  const registry = readRel('src/orbs/manifest/registry.ts');
  assert.match(registry, /PINNED_ORB_IDS[\s\S]*'poker-academy'/);
  assert.match(readRel('src/world/components/CardCustomizerPanel.tsx'), /'poker-academy'/);
  assert.match(readRel('src/world/components/GlobalSearch.tsx'), /'poker-academy'/);
  assert.match(readRel('src/world/PremiumHub.tsx'), /\/hub\/poker-academy/);
  assert.match(readRel('pages/hub/index.js'), /Poker Academy/);

  // 2. Compact 1-file Spanish captions cover all 52 clips
  const lv = JSON.parse(readRel('src/content/academy/lessonVideos.json'));
  const bv = JSON.parse(readRel('src/content/academy/academyBonusVideos.json'));
  const es = JSON.parse(readRel('src/content/academy/videoCaptionsEs.json'));
  const allSlugs = [...lv.map((c) => c.slug), ...bv.map((c) => c.slug)];
  assert.equal(allSlugs.length, 52);
  for (const slug of allSlugs) {
    assert.ok(es[slug] && typeof es[slug].titleEs === 'string' && Array.isArray(es[slug].transcriptEs) && es[slug].transcriptEs.length > 0, `Missing Spanish captions for ${slug}`);
  }

  // 3. VideoObject SEO, inline video triggers, watched telemetry, and offline video cache wiring
  assert.match(readRel('pages/hub/training/academy/index.js'), /buildAcademyVideoListSchema/);
  assert.match(readRel('pages/hub/training/academy/index.js'), /AcademyInlineVideoButton/);
  assert.match(readRel('pages/hub/training/academy/index.js'), /cachePhaseVideos/);
  assert.match(readRel('pages/hub/training/academy/[phaseId]/[courseId].js'), /buildCourseVideoSchema/);
  assert.match(readRel('pages/hub/training/academy/[phaseId]/[courseId].js'), /AcademyInlineVideoButton/);
  assert.match(readRel('src/components/training/academy/labs/LabDispatcher.jsx'), /AcademyInlineVideoButton/);
  assert.match(readRel('pages/api/training/academy/telemetry.js'), /video_watched/);
  assert.match(readRel('src/lib/academy/offlineCache.js'), /cachePhaseVideos/);

  // 4. Spanish caption toggle button must never be gated behind lazy-loaded esEntry
  for (const rel of [
    'src/components/training/academy/AcademyVideoLibrarySection.jsx',
    'src/components/training/academy/AcademyWorkedExample.jsx',
    'src/components/training/academy/AcademyInlineVideoButton.jsx',
  ]) {
    assert.doesNotMatch(
      readRel(rel),
      /\{esEntry\s*&&\s*\(\s*<button/,
      `${rel} must render the English / Español toggle unconditionally so lazy loading can trigger on click`
    );
  }
});
