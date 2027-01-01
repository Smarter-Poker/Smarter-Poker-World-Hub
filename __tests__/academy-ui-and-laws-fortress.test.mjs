/**
 * ACADEMY UI & #SMARTERDESIGN FORTRESS LAW TESTS
 * ===========================================================================
 * Permanent source-level regression suite guarding:
 *   1. Zero $<digit> currency strings across pages/hub/training/academy/**
 *      and src/components/training/academy/** UI copy.
 *   2. Zero ~<digit> approximation tildes across pages/hub/training/academy/**
 *      and src/components/training/academy/**.
 *   3. Zero external api.qrserver.com URLs in verify/[code].js + first-party
 *      scannable SVG Verification Seal + publicReadOnlyView safe handoff.
 *   4. The focused reader and its optional Course Menu, with Academy navigation
 *      retained on dedicated practice pages.
 *   5. One set of lesson page controls, accessible suits, and TTS/video audio
 *      collision protection.
 *   6. AcademyMasteryRadarCard 5-Axis SVG Pentagon Radar, PostGraduationRoadmapCard
 *      isGraduated handoff gate, DailyMissionBar & DailyHandCard America/Chicago,
 *      PlacementQuizModal visuals & telemetry, Duel dynamic split & scoreboard,
 *      and pages/hub/training.js beginner escape-hatch + case-preservation.
 * ===========================================================================
 */

import assert from 'node:assert/strict';
import { searchHubOverlay } from '../src/lib/hub/search.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import QRCode from 'qrcode';
import { renderQrCodeSvg } from '../src/lib/seo/qrCodeSvg.js';
import { loadCertificateDetails } from '../src/lib/academy/certificateDetails.server.mjs';
import { ENGLISH_ONLY_CLIP_SLUGS, clipHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';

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

test('the lesson reader receives related game names without shipping the entire training catalog', () => {
  const course = readRel('pages/hub/training/academy/[phaseId]/[courseId].js');
  const [reader, server] = course.split('export async function getServerSideProps');
  assert.ok(server);
  assert.doesNotMatch(reader, /TRAINING_LIBRARY|getGameById/);
  assert.match(server, /course\.gtoBridgeGames[^;]*getGameById\(id\)\?\.name \|\| id/);
  assert.match(reader, /bridgeGameNames\[gid\] \|\| gid/);
});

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

test('verify/[code].js uses a 100% first-party scannable SVG Verification Seal with zero external api.qrserver.com requests and publicReadOnlyView', () => {
  const verifySrc = readRel('pages/hub/training/academy/verify/[code].js');
  assert.doesNotMatch(verifySrc, /api\.qrserver\.com/i);
  assert.match(verifySrc, /src=\{`\/api\/seo\/qr\?path=\$\{encodeURIComponent\(new URL\(canonicalVerifyUrl\)\.pathname\)\}/);
  assert.doesNotMatch(verifySrc, /buildVerificationMatrixCells/);
  assert.match(verifySrc, /<GraduationCertificateCard\s+certificate=\{certificate\}\s+publicReadOnlyView\s+showStandaloneActions=\{false\}\s*\/>/);
  assert.match(verifySrc, /Start Your Own Free Zero-To-Hero Course/);
  assert.match(verifySrc, /King's Club Free Play Tables/);
});

test('course tools are reached through the reader menu and labs keep the Academy shell', () => {
  const course = readRel('pages/hub/training/academy/[phaseId]/[courseId].js');
  const nav = readRel('src/components/training/academy/AcademyCourseNav.jsx');
  const header = readRel('src/components/training/academy/AcademyReaderHeader.jsx');

  for (const label of ['Home', 'Chapters', 'Videos', 'Practice', 'My Study']) {
    assert.ok(nav.includes(`label: '${label}'`), `Missing Academy menu destination ${label}`);
  }
  assert.match(course, /<AcademyReaderHeader\b/);
  assert.match(course, /<AcademyShellHeader\b/);
  const bar = header.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1];
  const dialog = header.match(/<dialog\b[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(bar && dialog, 'the compact bar and its native dialog must both render');
  assert.match(bar, /aria-haspopup="dialog"/);
  assert.match(bar, /Course Menu/);
  assert.doesNotMatch(bar, /AcademyCourseNav|graduate-poker-room|<h1\b/);
  assert.match(dialog, /<AcademyCourseNav\b/);
  assert.match(dialog, /\{open &&/);
  assert.match(header, /showModal\(/);
  assert.match(header, /onClose=[\s\S]*?trigger\.current\?\.focus/);
  const menuContents = course.match(/<AcademyReaderHeader\b[^>]*>([\s\S]*?)<\/AcademyReaderHeader>/)?.[1];
  assert.ok(menuContents, 'course-specific links need to be available inside the menu');
  for (const resource of ['Course Outline', 'courseQuizId', 'phase.examId', 'bridgeGameNames', 'phase5Coaching', 'JarvisBeginnerTutor', '?tab=lab']) {
    assert.ok(menuContents.includes(resource), `Missing reader menu resource ${resource}`);
  }
  assert.match(menuContents, /!phaseLocked && !requiresLogin &&[\s\S]*?<JarvisBeginnerTutor/);
  assert.match(course, /<LabDispatcher\b/);
  assert.match(course, /<LessonCanvas\b/);
});

test('the lesson presents one teaching screen and one pair of page controls', () => {
  const canvas = readRel('src/components/training/academy/LessonCanvas.jsx');

  const surface = canvas.match(/<article\b[\s\S]*?\{readerToolsHost && createPortal/)?.[0];
  assert.ok(surface, 'reader tools must live in the menu portal, outside the teaching surface');
  assert.match(surface, /data-academy-reader/);
  assert.equal(surface.match(/<section\b/g)?.length, 1);
  assert.match(surface, /data-reader-screen=\{page\.kind\}/);
  assert.equal(surface.match(/<h1\b/g)?.length, 1);
  assert.match(surface, /<h1\b[^>]*>[\s\S]*?page\.title/);
  assert.doesNotMatch(surface, /<aside\b|<details\b|<AcademyWorkedExample\b|<AcademyBeginnerPractice\b/);

  const pager = surface.match(/<nav\b[^>]*aria-label=\{ui\.lessonPages\}[\s\S]*?<\/nav>/i)?.[0];
  assert.ok(pager);
  assert.equal(surface.match(/<nav\b/g)?.length, 1);
  assert.equal(pager.match(/<button\b/g)?.length, 2);
  // Pager words come from es/readerUi.mjs ('Previous' / 'Next' in English,
  // pinned in academy-spanish-course.test.mjs).
  assert.match(pager, /> \{ui\.previous\}\s*<\/button>/);
  // On the last page the button names what the press does (the page's
  // completion label); every other page says Next.
  assert.match(pager, />\s*\{isLast && completionAction\?\.label \? completionAction\.label : ui\.next\} </);
  assert.match(pager, /onRequestPrevLesson\?\.\('last'\)/);
  assert.match(canvas, /<AcademyLessonCard\s+rank=\{firstCard\.cards\[0\]\[0\]\}\s+suit=\{firstCard\.cards\[0\]\[1\]\}/);
  assert.match(canvas, /<dt>\{ui\.rank\}<\/dt><dd>\{firstCard\.annotations\.rank\}/);
  assert.match(canvas, /<dt>\{ui\.suit\}<\/dt><dd>\{firstCard\.annotations\.suit\}/);
  assert.doesNotMatch(canvas, /Previous Idea|Next Idea|Try The Practice|aria-label="Lesson Steps"/);
  assert.match(canvas, /getSuitPalette\(suit,\s*fourColorDeck,\s*false,\s*isColorBlind\)/);
  assert.match(canvas, /palette\.badge/);
  assert.match(canvas, /sp-academy-media-play/);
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
  assert.match(radarSrc, /#F4F8FF/, 'the mastered axis is chrome white, never green');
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

  // Until Play Within Your Limits is saved, the limits page stands in front of the seat link (2026-12-11).
  assert.match(roadmapSrc, /\{isGraduated && !limitsSaved \? \(\s*<PlayLimitsFirstLink \/>\s*\) : isGraduated\s*\?\s*\(\s*<a\s+href=\{firstTwentyHref\}/);
  assert.match(certSrc, /\) : !limitsSaved \? \(\s*<PlayLimitsFirstLink \/>\s*\) : \(\s*<a\s+href=\{firstTwentyHref\}/);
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
  assert.match(placementSrc, /const currentQuestion = questions\[questionIndex\]/);
  assert.match(placementSrc, /aria-label=\{t\('Diagnostic Questions'\)\}/);
  assert.match(placementSrc, />{t\('Previous'\)}<\/button>/);
  assert.match(placementSrc, />{t\('Next'\)}<\/button>/);
  assert.match(placementSrc, /allowed\.canReadLesson\(lessonMeta\.id\)/);
  assert.doesNotMatch(placementSrc, /Fast-Track|Automatically Unlock Phase|Recommended Starting Phase/i);
  const calendar = readRel('src/components/training/academy/ThirtyDayCalendarStrip.jsx');
  assert.match(calendar, /order\.canReadLesson\(lesson\.id\)/);
  assert.match(calendar, /order\.canTakeAssessment\(selectedExam\.id\)/);
  assert.match(calendar, /aria-disabled="true"/);
  const search = readRel('src/components/training/academy/AcademyCurriculumSearch.jsx');
  assert.match(search, /canReadLesson\(lesson\.id\)/);
  assert.match(search, /canReadLesson\(course\.lessons\[0\]\.id\)/);
  const videos = readRel('src/components/training/academy/AcademyVideoLibrarySection.jsx');
  assert.match(videos, /<AcademyClipPlayer clip=\{clip\} \/>/);
  assert.match(videos, /canReadLesson\(lesson\.id\)/);
  for (const name of ['AcademyAttemptHistoryCard', 'BeginnerLeakRadarCard']) {
    const source = readRel(`src/components/training/academy/${name}.jsx`);
    assert.match(source, /canTakeAssessment\('course-1-1'\)/);
    assert.match(source, /courseOrder\?\.next\.href/);
  }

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

  // The worked example plays through the shared lesson player: its CSS
  // keeps 44px targets and a 16px speed select, the media coordinator
  // announces each audible video by id and silences every other medium.
  assert.match(workedSrc, /<AcademyLessonVideoPlayer\b/);
  const playerCss = readRel('src/components/training/academy/AcademyLessonVideoPlayer.module.css');
  const playerSrc = readRel('src/components/training/academy/AcademyLessonVideoPlayer.jsx');
  const coordinatorSrc = readRel('src/lib/academy/academyMediaCoordinator.mjs');
  assert.match(playerCss, /min-height:\s*44px/);
  assert.match(playerCss, /font-size:\s*16px/);
  assert.match(coordinatorSrc, /source: 'video', slug: id/);
  assert.match(coordinatorSrc, /silenceOthers\(id\)/);
  assert.doesNotMatch(playerSrc, /key=\{line\}/);

  for (const [name, src] of [
    ['AcademyVideoLibrarySection.jsx', libSrc],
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
  assert.equal(expectedSlugs.size, 54, 'Expected exactly 54 unique Academy video slugs');
  const clipsDir = join(ROOT, 'public/academy/clips');
  const diskFiles = readdirSync(clipsDir).filter((f) => /\.(mp4|vtt|webp)$/.test(f));
  // 54 mp4 + 54 English vtt + 54 webp, plus a Spanish track for every clip not re-made English-only (englishOnlyClips.mjs).
  const spanishTracks = 54 - ENGLISH_ONLY_CLIP_SLUGS.length;
  // 13 clips kept their published English words when they were moved in-house on 2026-12-11, and with them their Spanish track;
  // meet-the-cards was then re-worded for the four-colour deck and became English-only, leaving 12.
  assert.equal(spanishTracks, 12);
  assert.equal(diskFiles.length, 54 * 3 + spanishTracks, 'Expected 174 clip assets on disk (54 mp4 + 54 en vtt + 54 webp + 12 es vtt)');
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
  assert.match(readRel('src/world/components/GlobalSearch.tsx'), /searchHubOverlay\(query,/);
  assert.equal(searchHubOverlay('Poker Academy')[0].route, '/hub/poker-academy');
  assert.match(readRel('src/world/PremiumHub.tsx'), /\/hub\/poker-academy/);
  assert.match(readRel('pages/hub/index.js'), /Poker Academy/);

  // 2. Compact 1-file Spanish captions cover every clip that has a Spanish track
  //    (the clips re-made English-only on 2026-12-10 have none, englishOnlyClips.mjs)
  const lv = JSON.parse(readRel('src/content/academy/lessonVideos.json'));
  const bv = JSON.parse(readRel('src/content/academy/academyBonusVideos.json'));
  const es = JSON.parse(readRel('src/content/academy/videoCaptionsEs.json'));
  const allSlugs = [...lv.map((c) => c.slug), ...bv.map((c) => c.slug)];
  assert.equal(allSlugs.length, 54);
  for (const slug of allSlugs) {
    if (!clipHasSpanishCaptions(slug)) {
      assert.equal(es[slug], undefined, `${slug} is English-only: no out-of-date Spanish transcript`);
      continue;
    }
    assert.ok(es[slug] && typeof es[slug].titleEs === 'string' && Array.isArray(es[slug].transcriptEs) && es[slug].transcriptEs.length > 0, `Missing Spanish captions for ${slug}`);
  }
  assert.equal(Object.keys(es).length, 12);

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

test('video history supports legacy signed-in sessions and playback survives disabled browser storage', async () => {
  const { markVideoWatched, getWatchedVideoSlugs, WATCHED_VIDEOS_STORAGE_KEY } = await import('../src/lib/academy/videoProgress.js');
  const previous = globalThis.window;
  try {
    const tokenKey = 'sb-localfixture-auth-token';
    const values = new Map([[tokenKey, JSON.stringify({ user: { id: 'reader-one' } })]]);
    const storage = { get length() { return values.size; }, key: index => [...values.keys()][index],
      getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    globalThis.window = { localStorage: storage };
    markVideoWatched('best-five');
    assert.equal(values.get(WATCHED_VIDEOS_STORAGE_KEY + ':reader-one'), '["best-five"]');
    values.delete(tokenKey);
    assert.equal(getWatchedVideoSlugs().size, 0);
    globalThis.window = { get localStorage() { throw Error('Browser storage unavailable'); } };
    assert.equal(getWatchedVideoSlugs().size, 0);
    assert.deepEqual([...markVideoWatched('best-five')], ['best-five']);
  } finally { globalThis.window = previous; }
});

test('the verification QR image contains the complete canonical certificate URL', () => {
  for (const code of ['SP-Z2H-2026-BAC123', 'SP-Z2H-2027-00F9AC']) {
    const url = 'https://smarter.poker/hub/training/academy/verify/' + code;
    const svg = renderQrCodeSvg(url, { pixelSize: 160, label: 'Verify Academy Certificate' });
    const reference = QRCode.create([{ data: url, mode: 'byte' }], { errorCorrectionLevel: 'L', maskPattern: 0 });
    const size = reference.modules.size;
    const width = Number(svg.match(/viewBox="0 0 (\d+) \d+"/)[1]);
    const margin = (width - size) / 2;
    assert.ok(margin >= 3 && Number.isInteger(margin));
    const pixels = new Set(Array.from(svg.matchAll(/M(\d+),(\d+)h1v1h-1z/g), match => match[1] + ',' + match[2]));
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const inCode = y >= margin && x >= margin && y < size + margin && x < size + margin;
        const expected = inCode && Boolean(reference.modules.get(y - margin, x - margin));
        assert.equal(pixels.has(x + ',' + y), expected, code + ' at ' + x + ',' + y);
      }
    }
  }
});

test('a failed certificate detail read never becomes a verified empty graduate, score or badge list', async () => {
  const enrollment = { user_id: 'graduated', certificate_code: 'SP-Z2H-2026-BAC123', graduated_at: '2026-12-07' };
  for (const failed of ['profiles', 'academy_assessment_attempts', 'academy_milestones']) {
    const db = { from(table) {
      const result = table === failed ? { error: new Error('Read failed for ' + table) } : { data: null };
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        maybeSingle: () => Promise.resolve(result),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    } };
    await assert.rejects(loadCertificateDetails(db, enrollment), { message: 'Read failed for ' + failed });
  }
});

test('Academy only offers reviewed games across course, graduation and progress links', () => {
  const page = readRel('pages/hub/training/academy/index.js');
  assert.match(page, /recommendedGames\.filter\(reviewedGameId\)\.slice/);
  assert.match(page, /!drill\.gameId \|\| reviewedGameId\(drill\.gameId\)/);
  const course = readRel('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.ok(course.includes('Object.keys(bridgeGameNames).map(gid'));
  assert.ok(course.includes("getGamesByCategory('MTT').some(game => reviewedGameId(game.id))"));
  assert.match(course, /gtoBridgeGames \|\| \[\]\)\.filter\(reviewedGameId\)/);
  const academy = 'src/components/training/academy/';
  assert.match(readRel(academy + 'GraduationCertificateCard.jsx'), /recommendedGames\.find\(reviewedGameId\)/);
  assert.match(readRel(academy + 'PostGraduationRoadmapCard.jsx'), /reviewedGameId\(w\.gameId\) && <Link/);
  assert.match(readRel(academy + 'AcademyCourseDeskExtras.jsx'), /reviewedGameId\(bridge\.gameId\)/);
});

test('the introductory hand loads with Practice instead of the Academy landing page', () => {
  const source = readRel('pages/hub/training/academy/index.js');
  assert.match(source, /const AcademyFirstHand = dynamic\(\s*\(\) => import\([^)]*AcademyFirstHand/);
  const practice = source.slice(source.indexOf("activeTab === 'practice'"), source.lastIndexOf("activeTab === 'study'"));
  assert.match(practice, /<AcademyFirstHand /);
});
