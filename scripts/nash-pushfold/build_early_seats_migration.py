"""Build the data migration for the early seats at very short stacks (the
under-the-gun seat to the hijack, nine-handed, 2 to 8 BB), from
nway_charts.json in this directory (solver_nway.py, 2026-12-01).

    python3 scripts/nash-pushfold/build_early_seats_migration.py            # print the SQL
    python3 scripts/nash-pushfold/build_early_seats_migration.py --check    # decode it and compare with the JSON
    python3 scripts/nash-pushfold/build_early_seats_migration.py --fixture  # rewrite tests/fixtures/training-early-seat-chart-rows.json

Rows (all 1 BB big-blind ante, equal stacks, chip EV, all-in or fold),
game_type 'Tournament_9max_bba':
  the opener's jam first in         -> 'fold_to_hero', hero UTG / UTG+1 / MP / MP+1 / HJ
  each blind's call, nobody in yet  -> '<seat>_push', hero SB / BB
The big blind at 2 BB is left out of every call chart: after the 1 BB ante he
has exactly his blind, so he is already all-in and there is no decision.
None of these spots had a row before (read 2026-12-01: the early seats had
rows at 9 BB and deeper only).

Encoding as in build_facing_jam_migration.py.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES, INDEX, bitmap, unbitmap, split, permille, node  # noqa: E402

OPENERS = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ']
DEPTHS = range(2, 9)
CALLERS = ['SB', 'BB']
MAX_NODE_GAIN_BB = 0.0005


def rows():
    data = json.load(open(os.path.join(HERE, 'nway_charts.json')))
    assert data['ante_bb'] == 1.0 and data['model'] == 'jam_fold_nash_chip_ev_nway_bb_ante_v1'
    out, found = [], set()
    for chart in data['charts']:
        opener, depth, hero = chart['opener'], chart['stack_depth'], chart['hero_position']
        if chart['node'] == 'fold_to_hero':
            assert hero == opener
            action, cell = 'fold_to_hero', 'push'
        else:
            assert chart['node'] == f'facing_jam:{opener}' and hero in CALLERS
            action, cell = node(opener), 'call'
        # the published spot itself is converged
        assert chart['gain_bb'] <= MAX_NODE_GAIN_BB, (opener, depth, hero, chart['gain_bb'])
        play, folds, mixed = split(chart['play']), split(chart['near_folds']), dict(chart['mixed'])
        assert not (set(play) & set(folds)) and not (set(mixed) & (set(play) | set(folds)))
        found.add((depth, opener, hero))
        out.append(dict(
            depth=depth, hero=hero, opener=opener, action=action, cell=cell,
            play=play, folds=folds, mixed=mixed, gain=chart['gain_bb'],
            subgame_gain=chart['subgame_gain_bb'], swing=chart['swing_max_bb'], se=chart['max_se_bb'],
            played=bitmap(play), folded=bitmap(folds),
            mix=','.join(f'{h}:{permille(f)}' for h, f in sorted(mixed.items(), key=lambda kv: INDEX[kv[0]])),
        ))
    want = {(d, o, o) for d in DEPTHS for o in OPENERS}
    want |= {(d, o, h) for d in DEPTHS for o in OPENERS for h in CALLERS if not (h == 'BB' and d == 2)}
    assert found == want, sorted(want ^ found)
    order = {'fold_to_hero': 0}
    out.sort(key=lambda r: (r['cell'], OPENERS.index(r['opener']), r['depth'], order.get(r['action'], 1),
                            (OPENERS + CALLERS).index(r['hero'])))
    return out, data


HEADER = """-- Push/fold charts for the early seats at very short stacks, nine-handed,
-- 1 BB big-blind ante (2026-12-01 training answer audit). {n} rows, game_type
-- 'Tournament_9max_bba'. Equal stacks, chip EV, all-in or fold. Built by
-- scripts/nash-pushfold/build_early_seats_migration.py from nway_charts.json.
--
--   'fold_to_hero', hero UTG / UTG+1 / MP / MP+1 / HJ: that seat's jam first in
--   ({n_jam} rows, 2 to 8 BB)
--   '<seat>_push', hero SB / BB: that blind's call with nobody in yet
--   ({n_call} rows; the big blind at 2 BB has none: he is already all-in)
-- None of these spots had a row: the older solvers stop after two or three
-- callers, and from the hijack and earlier at 8 BB and under five-way and
-- larger all-ins are common, so these were withheld.
--
-- THE SOLVER. scripts/nash-pushfold/solver_nway.py, written for these rows.
-- Every player behind the opener acts on exactly who has called; every
-- all-in up to nine-way is settled by a real showdown with the big blind's
-- ante as dead money and the side pot it creates. The seats in front of the
-- opener are dealt real cards and each deal is weighted by the chance that
-- they folded them (their own solved jams), so the card removal of folded
-- hands is real: this family needs no folded-cards guard. Two pools of
-- {n_train:,} training deals (CFR+, then damped best response), each solution
-- evaluated on the other pool's {n_eval:,} deals.
--
-- Measured. Largest deviation gain at a published spot {gain:.5f} BB per
-- decision (standard: 0.0005). The rarely reached multiway spots elsewhere in
-- a subgame keep a residual (largest {sub:.4f} BB per decision), so a hand is
-- stored pure only if, in BOTH seeds, its margin is more than 3 standard
-- errors from zero (largest standard error {se:.4f} BB) AND keeps that sign
-- when every other spot of the subgame plays its pure best response instead
-- (largest margin change {swing:.3f} BB). Everything else is stored 0.11 to
-- 0.89 and never asked ({mixed} hand entries across all rows).
-- Cross-check: the same solver on the cutoff, with the early seats' cards
-- treated as random like the older solvers, gave no pure answer opposite to
-- fourway_charts.json at 2, 4, 6 or 8 BB; with folded hands dealt for real
-- its ranges are slightly tighter, the direction the folded-cards
-- measurement predicted.
--
-- Install order: either. The live code already reads these villain_action
-- values under this game type. Encoding as in
-- 20261130004313_training_nash_charts_blinds_facing_first_in_jam.sql.
-- Data only. Safe to replay: an existing row is left untouched.
"""

SQL = """WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY[{classes}]) WITH ORDINALITY AS t(c, ord)
), src(stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  {values}
), built AS (
  SELECT s.stack_depth, s.hero_position, s.villain_action,
    coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('{cell}', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ), '{{}}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('{cell}', 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{{}}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               '{cell}', split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{{}}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_9max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
"""


def render(data, source):
    parts = []
    for cell in ('call', 'push'):
        values = '\n ,'.join(
            f"({r['depth']},'{r['hero']}','{r['action']}','{r['played']}','{r['folded']}','{r['mix']}')"
            for r in data if r['cell'] == cell)
        parts.append(SQL.format(classes=','.join(f"'{c}'" for c in CLASSES), values=values, cell=cell))
    header = HEADER.format(
        n=len(data), n_jam=sum(r['cell'] == 'push' for r in data), n_call=sum(r['cell'] == 'call' for r in data),
        n_train=source['n_train'], n_eval=source['n_eval'],
        gain=max(r['gain'] for r in data), sub=max(r['subgame_gain'] for r in data),
        se=max(r['se'] for r in data), swing=max(r['swing'] for r in data),
        mixed=sum(len(r['mixed']) for r in data))
    return header, '\n'.join(parts)


def check(data, body):
    """Decode every VALUES line of the SQL text back to hand sets."""
    seen = 0
    for line in body.splitlines():
        line = line.strip().lstrip(',')
        if not line.startswith('(') or not line.endswith("')"):
            continue
        depth, hero, action, played, folded, mix = [p.strip("'") for p in line[1:-1].split(',', 5)]
        row = next(r for r in data if (str(r['depth']), r['hero'], r['action']) == (depth, hero, action))
        assert unbitmap(played) == set(row['play']), (depth, hero, action)
        assert unbitmap(folded) == set(row['folds']), (depth, hero, action)
        decoded = {m.split(':')[0]: int(m.split(':')[1]) for m in mix.split(',') if m}
        assert decoded == {h: permille(f) for h, f in row['mixed'].items()}
        assert all(110 <= v <= 890 for v in decoded.values())
        seen += 1
    assert seen == len(data), (seen, len(data))
    return seen


def fixture(data):
    """The rows as the migration stores them, for the JavaScript tests. The
    chart ids are made up (the real ones exist only once installed)."""
    out = []
    for n, r in enumerate(data):
        matrix = {h: {r['cell']: 1, 'fold': 0} for h in r['play']}
        matrix.update({h: {r['cell']: 0, 'fold': 1} for h in r['folds']})
        for h, f in r['mixed'].items():
            p = permille(f)
            matrix[h] = {r['cell']: p / 1000, 'fold': (1000 - p) / 1000}
        out.append(dict(chart_id=f'e5a17e00-0000-4000-8000-{n:012d}', game_type='Tournament_9max_bba',
                        stack_depth=r['depth'], hero_position=r['hero'], villain_action=r['action'],
                        hand_matrix=matrix))
    return dict(
        _about=('Built by scripts/nash-pushfold/build_early_seats_migration.py --fixture from '
                'nway_charts.json. These are the rows of the early-seat short-stack migration exactly '
                'as it stores them; chart_id values are made up.'),
        rows=out)


if __name__ == '__main__':
    built, source = rows()
    if '--fixture' in sys.argv:
        path = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'training-early-seat-chart-rows.json')
        json.dump(fixture(built), open(path, 'w'), separators=(',', ':'))
        print(f'{len(built)} rows written to {os.path.normpath(path)}')
        sys.exit(0)
    head, sql = render(built, source)
    if '--check' in sys.argv:
        print(f'{check(built, sql)} rows decode to the JSON hand sets; executable SQL {len(sql)} characters')
    else:
        sys.stdout.write(head + sql)
