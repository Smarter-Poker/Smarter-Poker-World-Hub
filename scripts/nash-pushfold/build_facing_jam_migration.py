"""Build the data migration for the blinds' call-or-fold charts against a
first-in jam (2026-11-30), from multiway_charts.json in this directory.

    python3 scripts/nash-pushfold/build_facing_jam_migration.py            # print the SQL
    python3 scripts/nash-pushfold/build_facing_jam_migration.py --check    # decode it and compare with the JSON

Rows: the solver's 'facing_jam:<opener>' charts (a seat's call with NO prior
caller) for callers SB and BB, opener before the blinds:
  nine-handed, 8 to 13 BB  -> game_type 'Tournament_9max_bba'
  three-handed, 6 to 12 BB -> game_type 'Tournament_3max_bba'
stored as villain_action '<opener>_push' (lower case, '+' written 'p').
An opener subgame the solver withheld (not_published: a third caller would
matter in 1% of jams or more) has no chart in the file and so no row here.
The big blind against the small blind's jam is already installed as
'Tournament_bba' / 'sb_push' and is not repeated.

Encoding, identical to 20261129220507_training_nash_charts_9max_first_in_bb_ante.sql:
two base64 bitmaps over the 169 hand classes (bit n is the n%8
least-significant bit of byte n/8) for the hands played and the near-threshold
folds, plus 'HAND:permille' for mixed or unstable hands, clamped to 0.11..0.89
so a drill never asks them.
"""
import base64
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RANKS = 'AKQJT98765432'
CLASSES = []
for i, hi in enumerate(RANKS):
    CLASSES.append(hi + hi)
    for lo in RANKS[i + 1:]:
        CLASSES += [hi + lo + 'o', hi + lo + 's']
INDEX = {c: i for i, c in enumerate(CLASSES)}
SCOPE = ((9, 8, 13, 'Tournament_9max_bba'), (3, 6, 12, 'Tournament_3max_bba'))
SEAT_ORDER = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN']
CALLERS = ['SB', 'BB']


def node(seat):
    return seat.lower().replace('+', 'p') + '_push'


def bitmap(hands):
    raw = bytearray(22)
    for hand in hands:
        raw[INDEX[hand] // 8] |= 1 << (INDEX[hand] % 8)
    return base64.b64encode(bytes(raw)).decode()


def unbitmap(text):
    raw = base64.b64decode(text)
    return {c for c, i in INDEX.items() if raw[i // 8] >> (i % 8) & 1}


def split(text):
    return [h for h in text.split(',') if h]


def permille(freq):
    return round(min(0.89, max(0.11, freq)) * 1000)


def rows():
    data = json.load(open(os.path.join(HERE, 'multiway_charts.json')))
    assert data['ante_bb'] == 1.0
    out = []
    for size, lo, hi, game_type in SCOPE:
        withheld = {(w['stack_depth'], w['opener']) for w in data['not_published'] if w['table_size'] == size}
        for chart in data['charts']:
            if chart['table_size'] != size or not lo <= chart['stack_depth'] <= hi:
                continue
            if not chart['node'].startswith('facing_jam:') or chart['hero_position'] not in CALLERS:
                continue
            opener = chart['node'].split(':', 1)[1]
            if opener == 'SB':
                continue
            assert opener in SEAT_ORDER and (chart['stack_depth'], opener) not in withheld
            assert chart['trunc'] < 0.01
            play, folds, mixed = split(chart['play']), split(chart['near_folds']), chart['mixed']
            assert not (set(play) & set(folds)) and not (set(mixed) & (set(play) | set(folds)))
            out.append(dict(
                game_type=game_type, size=size, depth=chart['stack_depth'], hero=chart['hero_position'],
                opener=opener, node=node(opener), play=play, folds=folds, mixed=mixed,
                played=bitmap(play), folded=bitmap(folds),
                mix=','.join(f'{h}:{permille(f)}' for h, f in sorted(mixed.items(), key=lambda kv: INDEX[kv[0]])),
            ))
    # The header names the withheld nine-handed subgames; keep it true.
    nine = {(r['depth'], r['opener']) for r in out if r['size'] == 9}
    missing = {(d, o) for d in range(8, 14) for o in SEAT_ORDER} - nine
    assert missing == {(8, o) for o in SEAT_ORDER[:6]} | {(9, 'UTG+1'), (9, 'HJ')}, sorted(missing)
    out.sort(key=lambda r: (-r['size'], r['depth'], SEAT_ORDER.index(r['opener']), CALLERS.index(r['hero'])))
    return out


HEADER = """-- The blinds' call-or-fold charts against a first-in all-in, with a 1 BB
-- big-blind ante: nine-handed at 8 to 13 BB and three-handed at 6 to 12 BB
-- (2026-11-30 training answer audit).
--
-- Output of scripts/nash-pushfold/solver_multiway.py (multiway_charts.json,
-- its 'facing_jam:<opener>' charts), built by
-- scripts/nash-pushfold/build_facing_jam_migration.py. {n} rows.
--
-- What a row is: villain_action '<seat>_push' means that seat moved all-in
-- first in, every player between it and the hero folded, and nobody has
-- called yet. hero_position 'SB' is the small blind's call with the big
-- blind still to act behind. hero_position 'BB' is the big blind's call
-- after the small blind folded, which closes the action. Equal stacks, chip
-- EV, all-in or fold; a later player may overcall and three-way all-ins use
-- Monte Carlo three-way equity. Nine-handed, a third caller is ignored,
-- which affects at most {trunc:.2f}% of jams in any chart here; opener seats and
-- depths where it would reach 1% are not included (UTG, MP, MP+1 and CO at
-- 8 BB; UTG+1 and HJ at 8 and 9 BB). Three-handed nothing is ignored.
-- Largest remaining deviation gain {gain:.5f} BB per decision.
--
-- The seat is lower case with '+' written 'p' (utgp1_push, mpp1_push). The
-- big blind against the small blind's jam stays where it is, 'sb_push' under
-- 'Tournament_bba'. hand_matrix cells are {{call, fold}}.
--
-- INSTALL ONLY AFTER the code that knows this node is live. The release
-- before it reads every row of these two game types, cannot validate
-- '<seat>_push', and deals no chart question on a draw that lands on one.
--
-- Encoding as in 20261129220507_training_nash_charts_9max_first_in_bb_ante.sql:
-- hands called, near-threshold folds (explicit 0.0 so a drill asks real
-- decisions), and 'HAND:permille' for hands the solve mixes or could not
-- settle (0.11 to 0.89, never asked).
-- Data only. Safe to replay: an existing row is left untouched.
"""

SQL = """WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY[{classes}]) WITH ORDINALITY AS t(c, ord)
), src(n, stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  {values}
), built AS (
  SELECT s.n, s.stack_depth, s.hero_position, s.villain_action,
    (
      SELECT jsonb_object_agg(c.c, jsonb_build_object('call', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('call', 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{{}}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               'call', split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{{}}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_' || n || 'max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
"""


def render(data):
    values = '\n ,'.join(
        f"({r['size']},{r['depth']},'{r['hero']}','{r['node']}','{r['played']}','{r['folded']}','{r['mix']}')"
        for r in data)
    body = SQL.format(classes=','.join(f"'{c}'" for c in CLASSES), values=values)
    source = json.load(open(os.path.join(HERE, 'multiway_charts.json')))
    kept = {(r['size'], r['depth'], r['opener'], r['hero']) for r in data}
    used = [c for c in source['charts'] if c['node'].startswith('facing_jam:')
            and (c['table_size'], c['stack_depth'], c['node'].split(':', 1)[1], c['hero_position']) in kept]
    header = HEADER.format(n=len(data), trunc=max(c['trunc'] for c in used) * 100,
                           gain=max(c['gain_bb'] for c in used))
    return header, body


def check(data, body):
    """Decode every VALUES line of the SQL text back to hand sets."""
    seen = 0
    for line in body.splitlines():
        line = line.strip().lstrip(',')
        if not line.startswith('(') or "_push'" not in line:
            continue
        size, depth, hero, action, played, folded, mix = [p.strip("'") for p in line.strip('()').split(',', 6)]
        mix = mix.strip("'")
        row = next(r for r in data if (str(r['size']), str(r['depth']), r['hero'], r['node']) == (size, depth, hero, action))
        assert unbitmap(played) == set(row['play']), (size, depth, hero, action)
        assert unbitmap(folded) == set(row['folds']), (size, depth, hero, action)
        decoded = {m.split(':')[0]: int(m.split(':')[1]) for m in mix.split(',') if m}
        assert decoded == {h: permille(f) for h, f in row['mixed'].items()}
        assert all(110 <= v <= 890 for v in decoded.values())
        seen += 1
    assert seen == len(data), (seen, len(data))
    return seen


if __name__ == '__main__':
    assert len(CLASSES) == 169 and len(set(CLASSES)) == 169
    built = rows()
    head, sql = render(built)
    if '--check' in sys.argv:
        print(f'{check(built, sql)} rows decode to the JSON hand sets; executable SQL {len(sql)} characters')
    else:
        sys.stdout.write(head + sql)
