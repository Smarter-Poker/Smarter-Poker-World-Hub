/**
 * Tournament blind structure: the one place the blind ladder, the finish
 * estimate and the colour-up schedule are generated for the calculator page,
 * its Markdown twin, the share card and the MCP tool.
 *
 * Method (stated on every surface):
 *   1. Finish rule of thumb: play usually ends when the chips in play equal
 *      about 25 big blinds (20 to 30 is the usual range). The finish big blind
 *      is therefore total chips / 25. This is an estimate, not a prediction.
 *   2. The target hours of play fix how many levels there are before that
 *      point: levels = hours x 60 / level minutes.
 *   3. The big blind grows geometrically from level 1 to the finish big blind
 *      across those levels, and each level is snapped to the nearest
 *      chip-friendly size (1, 1.2, 1.6, 2, 3, 4, 5, 6, 8 times a power of ten),
 *      always strictly above the level before.
 *   4. The ladder continues past the target until the finish rule is actually
 *      met, so the finish level is always a real level in the schedule.
 *   5. A chip denomination is coloured up at the first break at or after the
 *      last level that needs it, never before.
 *
 * Not modelled: rebuys, add-ons and late registration (they add chips and move
 * the finish later), the speed of play, and how many players a field loses
 * per level.
 */

export const BLIND_STRUCTURE_DEFAULTS = Object.freeze({
  players: 18,
  targetHours: 4,
  startingStack: 20000,
  levelMinutes: 20,
  anteFormat: 'bb-ante',
});

/** Play usually ends near this many big blinds in play (rule of thumb). */
export const FINISH_BIG_BLINDS_IN_PLAY = 25;
export const SMALLEST_CHIP = 100;
export const LEVEL_ONE_BIG_BLIND = 200;
export const BREAK_MINUTES = 10;
/** A break is scheduled at least this often, in minutes of play. */
export const MAX_PLAY_MINUTES_BETWEEN_BREAKS = 120;
/** Levels listed after the estimated finish level, for a heads-up match that runs long. */
export const LEVELS_AFTER_FINISH = 2;
export const MAX_LEVELS = 80;

/** Denominations handed out at the start; colour conventions vary by chip set. */
export const CHIP_DENOMINATIONS = Object.freeze([
  Object.freeze({ value: 100, commonColor: 'Black' }),
  Object.freeze({ value: 500, commonColor: 'Purple' }),
  Object.freeze({ value: 1000, commonColor: 'Yellow' }),
  Object.freeze({ value: 5000, commonColor: 'Orange' }),
]);

export const BLIND_STRUCTURE_METHOD_LINE =
  'Method: Geometric Blind Growth From Level 1 To The Finish Big Blind (Total Chips / 25, A Rule Of Thumb) Across The Target Hours, Snapped To Chip-Friendly Sizes. Not Modelled: Rebuys, Add-Ons, Late Registration And Pace Of Play.';

const MANTISSAS = [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8];

function numberOr(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Normalise the ante setting from any surface: 'none' / 'no-ante' turn it off. */
export function normalizeAnteFormat(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return v === 'none' || v === 'no-ante' || v === 'noante' || v === 'off' ? 'no-ante' : 'bb-ante';
}

/** Chip-friendly big blinds in ascending order, from LEVEL_ONE_BIG_BLIND up to `max`. */
export function chipFriendlyBigBlinds(max) {
  const out = [];
  for (let power = 100; out.length < 400; power *= 10) {
    let added = false;
    for (const m of MANTISSAS) {
      const bb = Math.round(m * power);
      if (bb < LEVEL_ONE_BIG_BLIND || bb % SMALLEST_CHIP !== 0) continue;
      if (bb > max) return out;
      if (out.length === 0 || bb > out[out.length - 1]) {
        out.push(bb);
        added = true;
      }
    }
    if (!added && power > max) return out;
  }
  return out;
}

/** Small blind: half the big blind, rounded down to a whole smallest chip. */
export function smallBlindFor(bigBlind) {
  return Math.max(SMALLEST_CHIP, Math.floor(bigBlind / 2 / SMALLEST_CHIP) * SMALLEST_CHIP);
}

/**
 * Starting chips per player. Ten 100s and eight 500s (5,000 in small chips for
 * the early levels), the rest in 1,000s, with 5,000 chips replacing 1,000s once
 * there are more than ten of them. Falls back to the fewest chips that make the
 * stack when the stack is too small or is not a whole number of 500s above 5,000.
 */
export function startingChipBreakdown(startingStack) {
  const stack = Math.max(0, Math.round(Number(startingStack) || 0));
  const counts = { 100: 0, 500: 0, 1000: 0, 5000: 0 };
  const rest = stack - 5000;
  if (rest >= 1000 && rest % 500 === 0) {
    counts[100] = 10;
    counts[500] = 8 + (rest % 1000 === 500 ? 1 : 0);
    let thousands = Math.floor(rest / 1000);
    const fives = Math.max(0, Math.floor((thousands - 10) / 5));
    thousands -= fives * 5;
    counts[1000] = thousands;
    counts[5000] = fives;
  } else {
    let left = Math.floor(stack / SMALLEST_CHIP) * SMALLEST_CHIP;
    for (const d of [5000, 1000, 500, 100]) {
      counts[d] = Math.floor(left / d);
      left -= counts[d] * d;
    }
  }
  const rows = CHIP_DENOMINATIONS.map((d) => ({
    value: d.value,
    commonColor: d.commonColor,
    count: counts[d.value],
    stackValue: counts[d.value] * d.value,
  }));
  return {
    rows,
    totalChips: rows.reduce((a, r) => a + r.count, 0),
    totalValue: rows.reduce((a, r) => a + r.stackValue, 0),
  };
}

/**
 * Build the schedule. Accepts the page's names and the URL / MCP aliases.
 */
export function buildBlindSchedule(input = {}) {
  const players = clamp(Math.round(numberOr(input.players, BLIND_STRUCTURE_DEFAULTS.players)), 2, 5000);
  const targetHours = clamp(numberOr(input.targetHours ?? input.hours ?? input.target_hours, BLIND_STRUCTURE_DEFAULTS.targetHours), 1, 24);
  const startingStack = clamp(
    Math.round(numberOr(input.startingStack ?? input.stack ?? input.starting_stack, BLIND_STRUCTURE_DEFAULTS.startingStack)),
    1000,
    10000000,
  );
  const levelMinutes = clamp(
    Math.round(numberOr(input.levelMinutes ?? input.mins ?? input.level_minutes, BLIND_STRUCTURE_DEFAULTS.levelMinutes)),
    5,
    120,
  );
  const anteFormat = normalizeAnteFormat(input.anteFormat ?? input.ante ?? input.ante_format ?? BLIND_STRUCTURE_DEFAULTS.anteFormat);
  const useBbAnte = anteFormat === 'bb-ante';

  const totalChipsInPlay = players * startingStack;
  const finishBigBlind = totalChipsInPlay / FINISH_BIG_BLINDS_IN_PLAY;
  const targetLevels = clamp(Math.round((targetHours * 60) / levelMinutes), 2, MAX_LEVELS - LEVELS_AFTER_FINISH);
  const growth = Math.max(1, Math.pow(Math.max(1, finishBigBlind / LEVEL_ONE_BIG_BLIND), 1 / (targetLevels - 1)));

  const ladder = chipFriendlyBigBlinds(Math.max(finishBigBlind, LEVEL_ONE_BIG_BLIND) * 1e4);
  const bigBlinds = [];
  let cursor = 0; // index into ladder of the last level used
  let finishIndex = -1;
  for (let k = 0; k < MAX_LEVELS; k += 1) {
    let pick;
    if (k === 0) {
      pick = 0;
    } else if (finishIndex >= 0) {
      // Past the estimated finish: one chip-friendly step per level.
      pick = cursor + 1;
    } else {
      const ideal = LEVEL_ONE_BIG_BLIND * Math.pow(growth, k);
      // Nearest chip-friendly size on a ratio scale, never at or below the last level.
      pick = cursor + 1;
      while (
        pick + 1 < ladder.length &&
        Math.abs(Math.log(ladder[pick + 1] / ideal)) < Math.abs(Math.log(ladder[pick] / ideal))
      ) {
        pick += 1;
      }
    }
    if (pick >= ladder.length) break;
    cursor = pick;
    bigBlinds.push(ladder[pick]);
    if (finishIndex < 0 && totalChipsInPlay / ladder[pick] <= FINISH_BIG_BLINDS_IN_PLAY) finishIndex = k;
    if (finishIndex >= 0 && k >= finishIndex + LEVELS_AFTER_FINISH) break;
  }
  if (finishIndex < 0) finishIndex = bigBlinds.length - 1;

  const levels = bigBlinds.map((bb, i) => {
    const sb = smallBlindFor(bb);
    const ante = useBbAnte ? bb : 0;
    return { level: i + 1, sb, bb, ante, orbitCost: sb + bb + ante };
  });

  // Colour-up: a denomination is needed through the last level where some
  // blind or ante is not a whole number of the next denomination up. It is
  // removed at the first break at or after that level, never before.
  const colorUps = CHIP_DENOMINATIONS.map((chip, d) => {
    const next = CHIP_DENOMINATIONS[d + 1];
    let lastNeeded = 0;
    if (!next) {
      lastNeeded = levels.length;
    } else {
      for (const l of levels) {
        if (l.sb % next.value !== 0 || l.bb % next.value !== 0 || l.ante % next.value !== 0) lastNeeded = l.level;
      }
    }
    return {
      value: chip.value,
      commonColor: chip.commonColor,
      lastLevelNeeded: lastNeeded,
      removeAfterLevel: null,
      neverNeeded: lastNeeded === 0,
    };
  });

  // Breaks: when a colour-up is waiting (but not within two levels of the last
  // break), and otherwise before play runs past the limit. A timed break waits
  // when a colour-up is due within two levels, so the two share one break.
  const levelsBetweenBreaks = Math.max(1, Math.floor(MAX_PLAY_MINUTES_BETWEEN_BREAKS / levelMinutes));
  const minGap = Math.min(2, levelsBetweenBreaks);
  let sinceBreak = 0;
  let breakMinutesSoFar = 0;
  const schedule = levels.map((l, i) => {
    sinceBreak += 1;
    const isLast = i === levels.length - 1;
    const waiting = colorUps.filter(
      (c) => !c.neverNeeded && c.removeAfterLevel === null && c.lastLevelNeeded <= l.level && c.lastLevelNeeded < levels.length,
    );
    const dueSoon = colorUps.some(
      (c) => !c.neverNeeded && c.removeAfterLevel === null && c.lastLevelNeeded > l.level && c.lastLevelNeeded <= l.level + 2 && c.lastLevelNeeded < levels.length,
    );
    const breakAfter =
      !isLast && ((waiting.length > 0 && sinceBreak >= minGap) || (sinceBreak >= levelsBetweenBreaks && !dueSoon));
    const removed = breakAfter ? waiting.map((c) => c.value) : [];
    if (breakAfter) {
      for (const c of waiting) c.removeAfterLevel = l.level;
    }
    const row = {
      ...l,
      increasePct: i === 0 ? null : (l.bb / levels[i - 1].bb - 1) * 100,
      startStackBbs: startingStack / l.bb,
      totalBbsInPlay: totalChipsInPlay / l.bb,
      playMinutesAtStart: i * levelMinutes,
      clockMinutesAtStart: i * levelMinutes + breakMinutesSoFar,
      isEstimatedFinishLevel: i === finishIndex,
      breakAfter,
      breakMinutes: breakAfter ? BREAK_MINUTES : 0,
      colorUpAfter: removed,
    };
    if (breakAfter) {
      breakMinutesSoFar += BREAK_MINUTES;
      sinceBreak = 0;
    }
    return row;
  });

  const finishRow = schedule[finishIndex];
  const finishLevel = finishRow.level;
  const playMinutesToFinish = finishLevel * levelMinutes;
  const breaksBeforeFinish = schedule.filter((r) => r.level < finishLevel && r.breakAfter).length;
  const clockMinutesToFinish = playMinutesToFinish + breaksBeforeFinish * BREAK_MINUTES;
  const increases = schedule.slice(1, finishLevel).map((r) => r.increasePct);
  const targetMinutes = targetHours * 60;

  return {
    players,
    targetHours,
    startingStack,
    levelMinutes,
    anteFormat,
    useBbAnte,
    totalChipsInPlay,
    finishBigBlind,
    targetLevels,
    growthPerLevelPct: (growth - 1) * 100,
    schedule,
    finishLevel,
    finishLevelBigBlind: finishRow.bb,
    finishBbsInPlay: finishRow.totalBbsInPlay,
    playMinutesToFinish,
    breaksBeforeFinish,
    clockMinutesToFinish,
    // Chip-friendly rounding, or a field too small for the hours asked, can
    // move the finish away from the target; say by how much instead of hiding it.
    minutesVersusTarget: playMinutesToFinish - targetMinutes,
    // Level length that would make this same ladder fill the target hours.
    levelMinutesToFillTarget: Math.max(1, Math.round(targetMinutes / finishLevel)),
    minIncreasePct: increases.length ? Math.min(...increases) : null,
    maxIncreasePct: increases.length ? Math.max(...increases) : null,
    colorUps,
    chips: startingChipBreakdown(startingStack),
    startingBigBlinds: startingStack / LEVEL_ONE_BIG_BLIND,
  };
}

/** One-line finish estimate used by every surface. */
export function describeFinish(result) {
  const play = (result.playMinutesToFinish / 60).toFixed(1);
  const clock = (result.clockMinutesToFinish / 60).toFixed(1);
  return `Estimated Finish: Level ${result.finishLevel} (${play} Hours Of Play, ${clock} Hours With ${result.breaksBeforeFinish} ${result.breaksBeforeFinish === 1 ? 'Break' : 'Breaks'})`;
}

/** Says plainly when the ladder cannot land on the target hours, and what would. */
export function describeTargetFit(result) {
  const diff = result.minutesVersusTarget;
  if (Math.abs(diff) < result.levelMinutes) return 'Lands On The Target Hours Of Play';
  const hours = (Math.abs(diff) / 60).toFixed(1);
  return diff < 0
    ? `Finishes ${hours} Hours Before The Target: The Slowest Chip-Friendly Ladder Reaches The Finish Big Blind Sooner. ${result.levelMinutesToFillTarget}-Minute Levels Would Fill The Target`
    : `Finishes ${hours} Hours After The Target: ${result.levelMinutesToFillTarget}-Minute Levels Would Meet It`;
}

/** Words for one denomination's colour-up, derived from the schedule. */
export function describeColorUp(colorUp, result) {
  if (colorUp.neverNeeded) return 'Not Needed By This Schedule';
  if (colorUp.removeAfterLevel === null) return 'Stays In Play To The End';
  const next = result.schedule[colorUp.removeAfterLevel];
  const before = next ? ` (Before ${next.sb.toLocaleString('en-US')}/${next.bb.toLocaleString('en-US')})` : '';
  return `After Level ${colorUp.removeAfterLevel}${before}`;
}
