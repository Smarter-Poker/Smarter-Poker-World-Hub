# Satellite seat math is exact ICM, from one module

December 17, 2026

## What was wrong

The satellite calculator showed a "Seat Lock Percentage", a bubble factor and a
required calling equity that were not computed from any poker model. The page
used a hand-tuned curve (`pow(stack / target, 0.78) * 86 * bonus`), and four
other surfaces each had a different curve of their own: the Markdown version
for AI crawlers, the share-card engine, the MCP tool
`calculate_satellite_bubble_factor` and the `!sat` stream command. The page
also printed a reference table whose ranges were typed in by hand.

Roger at Find Poker Tournaments tested the page against exact ICM after an
outreach email asked him to. On his six-stack, five-seat table the calculator's
table put a 30,000-chip stack at "15% to 28%"; exact ICM put it at about 57%.
He declined to link the tool for that reason. He was right.

## What changed

`src/lib/poker/satelliteIcm.mjs` is now the only place satellite seat math is
computed. It enumerates the Malmuth-Harville finishing-order model exactly (no
sampling, no fitted curve) and returns:

- seat probability: the chance of finishing inside the seats;
- required calling equity: `(fold - lose) / (win - lose)`;
- bubble factor: `(fold - lose) / (win - fold)`;

where fold, win and lose are the hero's seat probability after each outcome of
one all-in for the shorter of the two stacks.

All five surfaces import it. The calculator has a new optional field for every
other remaining stack (up to 17 opponents), which makes the result exact for
the real table. With only the hero's stack entered, every opponent is assumed
to hold an equal share of the other chips, and the page says so next to the
numbers. The reference table is computed from the same module for the
satellite on screen. Each surface states what the model leaves out: blinds and
antes, position, future hands and skill.

The Markdown route under `/api/hub-tool-markdown` was passing the raw query to
the renderer under the wrong key names, so a shared scenario link always
rendered the default scenario. It now maps the keys.

## Why it broke

Each surface was written separately as content, with a formula that produced
plausible-looking output, and nothing compared any of them with the model the
page named. One existing test pinned the share card's typed-in "Lock 88,000",
which protected the guess instead of the math.

## The guard

`__tests__/satellite-seat-math-is-exact-icm.law.test.mjs`:

- checks the module against an independent brute-force walk of every finishing
  order, plus monotonicity, edge cases and the three-outcome identities;
- reproduces the three figures from Roger's own exact-ICM run on stacks of
  220k, 150k, 100k, 60k, 40k and 30k: 93.5%, 56.9% and 75.9% required equity;
- fails if any of the five surfaces stops importing the module;
- fails if any retired formula or typed-in range returns to those files;
- renders the Markdown version and checks its numbers equal the module's.

The share-card test now asserts the exact value.

## Not changed

Tool names and titles that say "Seat-Lock" are names, and stay. Editorial
lessons and the satellite research report were not re-derived in this change.
