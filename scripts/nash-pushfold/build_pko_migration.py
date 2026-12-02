"""Build the data migration for PKO Bounty Hunter (mtt-005): six-handed, 1 BB
big-blind ante, equal starting stacks, +0.25x starting stack immediate cash
bounty per knockout (50% of a 50%-bounty PKO buy-in), 6 to 15 BB. From
pko_charts.json in this directory (solver_pko.py, 2026-12-01).

    python3 scripts/nash-pushfold/build_pko_migration.py            # print the SQL
    python3 scripts/nash-pushfold/build_pko_migration.py --check    # decode it and compare with the JSON
    python3 scripts/nash-pushfold/build_pko_migration.py --fixture  # rewrite tests/fixtures/training-pko-chart-rows.json

Rows, game_type 'Tournament_6max_pko_bba':
  each opener's jam first in         -> 'fold_to_hero', hero UTG / HJ / CO / BTN / SB (25 rows)
  each blind's call, nobody in yet   -> '<seat>_push',  hero SB / BB (45 rows; SB vs SB omitted)

Encoding as in build_facing_jam_migration.py.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES, INDEX, bitmap, unbitmap, split, permille, node  # noqa: E402

OPENERS = ['UTG', 'HJ', 'CO', 'BTN', 'SB']
DEPTHS = [6, 8, 10, 12, 15]
CALLERS = ['SB', 'BB']
MAX_NODE_GAIN_BB = 0.0005
MODEL = 'jam_fold_nash_pko_6max_bb_ante_v1'
GAME_TYPE = 'Tournament_6max_pko_bba'


def rows():
    data = json.load(open(os.path.join(HERE, 'pko_charts.json')))
    assert data['model'] == MODEL and data['ante_bb'] == 1.0 and data['table_size'] == 6
    assert abs(float(data['bounty_cash_factor']) - 0.25) < 1e-9
    out, found = [], set()
    for chart in data['charts']:
        opener, depth, hero = chart['opener'], chart['stack_depth'], chart['hero_position']
        if chart['node'] == 'fold_to_hero':
            assert hero == opener
            action, cell = 'fold_to_hero', 'push'
        else:
            assert chart['node'] == f'facing_jam:{opener}' and hero in CALLERS
            assert not (opener == 'SB' and hero == 'SB')
            action, cell = node(opener), 'call'
        assert chart['gain_bb'] <= MAX_NODE_GAIN_BB, (opener, depth, hero, chart['gain_bb'])
        play, folds, mixed = split(chart['play']), split(chart['near_folds']), dict(chart['mixed'])
        assert not (set(play) & set(folds)) and not (set(mixed) & (set(play) | set(folds)))
        found.add((depth, opener, hero, action))
        out.append(dict(
            depth=depth, hero=hero, opener=opener, action=action, cell=cell,
            play=play, folds=folds, mixed=mixed, gain=chart['gain_bb'],
            subgame_gain=chart['subgame_gain_bb'], swing=chart['swing_max_bb'], se=chart['max_se_bb'],
            played=bitmap(play), folded=bitmap(folds),
            mix=','.join(f'{h}:{permille(f)}' for h, f in sorted(mixed.items(), key=lambda kv: INDEX[kv[0]])),
        ))
    want = {(d, o, o, 'fold_to_hero') for d in DEPTHS for o in OPENERS}
    want |= {
        (d, o, h, node(o))
        for d in DEPTHS
        for o in OPENERS
        for h in CALLERS
        if not (o == 'SB' and h == 'SB')
    }
    assert found == want, sorted(want ^ found)
    order = {'fold_to_hero': 0}
    out.sort(key=lambda r: (
        r['cell'],
        OPENERS.index(r['opener']),
        r['depth'],
        order.get(r['action'], 1),
        (OPENERS + ['BB']).index(r['hero']),
    ))
    return out, data


HEADER = """-- PKO Bounty Hunter (mtt-005) push/fold charts, six-handed, 1 BB big-blind
-- ante, equal stacks, +0.25x starting stack immediate cash bounty per knockout
-- (2026-12-02 training answer audit). {n} rows, game_type
-- 'Tournament_6max_pko_bba'. Built by
-- scripts/nash-pushfold/build_pko_migration.py from pko_charts.json.
--
--   'fold_to_hero', hero UTG / HJ / CO / BTN / SB: first-in jam ({n_jam} rows, 6 to 15 BB)
--   '<seat>_push',  hero SB / BB: blind's call facing first-in jam ({n_call} rows)
--
-- THE MODEL (stated in every question and explanation). Equal starting stacks
-- at 6, 8, 10, 12 and 15 BB, 1 BB big-blind ante, all-in or fold. Standard
-- progressive knockout (PKO) early/mid-stage starting bounty: 50% of buy-in is
-- bounty pool, 50% of each knocked-out player's bounty pays immediately in
-- cash (+0.25x starting stack in chip-equivalent EV per knockout; split evenly
-- on tied showdowns). Every player behind the opener acts on who has called;
-- every all-in up to six-way is settled by a real showdown with the big
-- blind's ante as dead money and exact side-pot + bounty conservation.
--
-- THE SOLVER. scripts/nash-pushfold/solver_pko.py, written for these rows.
-- Real deals with folded-hand card removal weighted by solved earlier-seat
-- folds. Two pools of {n_train:,} training deals (CFR+, then damped best
-- response), each solution evaluated on the other pool's {n_eval:,} deals.
--
-- Measured. Largest deviation gain at a published spot {gain:.5f} BB per
-- decision (standard: 0.0005). Largest residual at rarely reached multiway
-- subgame nodes {sub:.4f} BB; a hand is stored pure only if, in BOTH seeds,
-- its margin exceeds 3 standard errors (largest SE {se:.4f} BB) AND keeps that
-- sign when every other subgame node plays its pure best response (largest
-- margin change {swing:.3f} BB). Everything else is stored 0.11 to 0.89 and
-- never asked ({mixed} hand entries across all rows).
--
-- Install order: either. Live code reads 'Tournament_6max_pko_bba' only for
-- mtt-005 (config chartGameType: 'Tournament_6max_pko_bba', 6 to 12 BB).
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
SELECT 'Tournament_6max_pko_bba', stack_depth, hero_position, villain_action, hand_matrix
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
        n=len(data),
        n_jam=sum(r['cell'] == 'push' for r in data),
        n_call=sum(r['cell'] == 'call' for r in data),
        n_train=source['n_train'],
        n_eval=source['n_eval'],
        gain=max(r['gain'] for r in data),
        sub=max(r['subgame_gain'] for r in data),
        se=max(r['se'] for r in data),
        swing=max(r['swing'] for r in data),
        mixed=sum(len(r['mixed']) for r in data),
    )
    return header, '\n'.join(parts)


def check(data, body):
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
    out = []
    for n, r in enumerate(data):
        matrix = {h: {r['cell']: 1, 'fold': 0} for h in r['play']}
        matrix.update({h: {r['cell']: 0, 'fold': 1} for h in r['folds']})
        for h, f in r['mixed'].items():
            p = permille(f)
            matrix[h] = {r['cell']: p / 1000, 'fold': (1000 - p) / 1000}
        out.append(dict(
            chart_id=f'7b000000-0000-4000-8000-{n:012d}',
            game_type=GAME_TYPE,
            stack_depth=r['depth'],
            hero_position=r['hero'],
            villain_action=r['action'],
            hand_matrix=matrix,
        ))
    return dict(
        _about=('Built by scripts/nash-pushfold/build_pko_migration.py --fixture from '
                'pko_charts.json. These are the rows of the PKO Bounty Hunter migration '
                'exactly as it stores them; chart_id values are made up.'),
        rows=out,
    )


if __name__ == '__main__':
    built, source = rows()
    if '--fixture' in sys.argv:
        path = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'training-pko-chart-rows.json')
        json.dump(fixture(built), open(path, 'w'), separators=(',', ':'))
        print(f'{len(built)} rows written to {os.path.normpath(path)}')
        sys.exit(0)
    head, sql = render(built, source)
    if '--check' in sys.argv:
        print(f'{check(built, sql)} rows decode to the JSON hand sets; executable SQL {len(sql)} characters')
    else:
        sys.stdout.write(head + sql)
