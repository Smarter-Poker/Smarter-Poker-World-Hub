"""Build the data migration for Resteal Wars (mtt-009): six-handed, 1 BB
big-blind ante, 12 to 25 BB, a seat raises to 2 BB first in and the hero
re-jams or folds. From resteal_charts.json in this directory
(solver_resteal.py, 2026-12-01).

    python3 scripts/nash-pushfold/build_resteal_migration.py            # print the SQL
    python3 scripts/nash-pushfold/build_resteal_migration.py --check    # decode it and compare with the JSON
    python3 scripts/nash-pushfold/build_resteal_migration.py --fixture  # rewrite tests/fixtures/training-resteal-chart-rows.json

Rows, game_type 'Tournament_6max_bba':
  every seat behind the raiser, nobody in yet -> '<opener>_raise'
  (utg_raise, hj_raise, co_raise, btn_raise, sb_raise), hero HJ ... BB,
  cell 'push' (the re-jam).
The tree is restricted and the prompt says so: the opener folds, raises to
2 BB or jams; every reply to the raise is all-in or fold (no flat calls, no
small 3-bets). Inside that tree the answer is an exact chip-EV equilibrium.

Encoding as in build_facing_jam_migration.py.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES, INDEX, bitmap, unbitmap, permille  # noqa: E402

SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']
OPENERS = SEATS[:-1]
DEPTHS = [12, 15, 20, 25]
MAX_NODE_GAIN_BB = 0.0005
MODEL = 'resteal_tree_nash_chip_ev_bb_ante_v1'


def node(seat):
    return seat.lower().replace('+', 'p') + '_raise'


def rows():
    data = json.load(open(os.path.join(HERE, 'resteal_charts.json')))
    assert data['model'] == MODEL and data['ante_bb'] == 1.0 and data['raise_to_bb'] == 2.0
    assert data['table_size'] == 6 and data['allow_raise'] is True
    out, found, withheld = [], set(), []
    for chart in data['charts']:
        if chart['node'] != 'vs_raise':
            continue
        opener, depth, hero = chart['opener'], chart['stack_depth'], chart['hero_position']
        assert chart['actions'] == ['fold', 'jam'], chart['actions']
        assert SEATS.index(hero) > SEATS.index(opener)
        found.add((depth, opener, hero))
        if chart['gain_bb_in_sample'] > MAX_NODE_GAIN_BB:
            # Not converged to the standard: the spot is withheld, never asked.
            withheld.append((depth, opener, hero, chart['gain_bb_in_sample']))
            continue
        play, folds, mixed = [], [], {}
        for hand in CLASSES:
            jam, published, margin, se = chart['hands'][hand]
            if published == 'J':
                assert jam >= 0.995 and margin > 3 * se, (opener, depth, hero, hand)
                play.append(hand)
            elif published == 'F':
                assert jam <= 0.005 and -margin > 3 * se, (opener, depth, hero, hand)
                folds.append(hand)
            else:
                assert published is None
                mixed[hand] = jam
        out.append(dict(
            depth=depth, hero=hero, opener=opener, action=node(opener), cell='push',
            play=play, folds=folds, mixed=mixed, gain=chart['gain_bb_in_sample'],
            held_out=chart['gain_bb_held_out'], swing=chart['swing_max_bb'], se=chart['max_se_bb'],
            played=bitmap(play), folded=bitmap(folds),
            mix=','.join(f'{h}:{permille(f)}' for h, f in sorted(mixed.items(), key=lambda kv: INDEX[kv[0]])),
        ))
    want = {(d, o, h) for d in DEPTHS for o in OPENERS for h in SEATS if SEATS.index(h) > SEATS.index(o)}
    assert found == want, sorted(want ^ found)
    out.sort(key=lambda r: (OPENERS.index(r['opener']), r['depth'], SEATS.index(r['hero'])))
    data['withheld'] = sorted(withheld)
    return out, data


HEADER = """-- Resteal Wars (mtt-009) re-jam charts, six-handed, 1 BB big-blind ante,
-- 12 to 25 BB (2026-12-01 training answer audit). {n} rows, game_type
-- 'Tournament_6max_bba', villain_action '<opener>_raise' (utg_raise ...
-- sb_raise), hero every seat behind the raiser, cell 'push'. Built by
-- scripts/nash-pushfold/build_resteal_migration.py from resteal_charts.json.
--
-- THE TREE (stated in every question and explanation). Equal stacks, chip
-- EV. Everyone in front of the opener folded. The opener folds, raises to
-- 2 BB (total) or jams. Facing the raise every later seat re-jams or folds:
-- no flat calls, no small 3-bets. After a jam the others call or fold and the
-- opener calls or folds. Every terminal is a fold or an all-in showdown, so
-- the tree is solved exactly from showdown results.
--
-- THE SOLVER. scripts/nash-pushfold/solver_resteal.py, written for these
-- rows. Real deals; the seats in front of the opener are dealt real cards and
-- every deal is weighted by the chance they folded them (their own solved
-- first-in folds), so folded-hand card removal is real. Two pools of
-- {n_train:,} training deals (CFR+, then damped best response), each solution
-- evaluated on the other pool's {n_eval:,} deals.
--
-- Measured. Largest deviation gain at a published spot {gain:.5f} BB per
-- decision in sample (standard: 0.0005), {held:.5f} BB held out. A hand is
-- stored pure only if both seeds play it with probability 0.995 or more and,
-- in BOTH seeds, its margin is more than 3 standard errors from zero (largest
-- standard error {se:.4f} BB) AND keeps that sign when every unpublished spot
-- plays its pure best response (largest margin change {swing:.3f} BB).
-- Everything else is stored 0.11 to 0.89 and never asked ({mixed} hand
-- entries across all rows).
--
-- Withheld (in-sample gain above 0.0005 BB, so no row; never asked):
{withheld}
--
-- Install order: either. The live code reads these villain_action values
-- only for mtt-009 (chartNodes facing_raise). Encoding as in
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
      SELECT jsonb_object_agg(c.c, jsonb_build_object('push', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ), '{{}}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('push', 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{{}}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               'push', split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{{}}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_6max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
"""


def render(data, source):
    values = '\n ,'.join(
        f"({r['depth']},'{r['hero']}','{r['action']}','{r['played']}','{r['folded']}','{r['mix']}')" for r in data)
    body = SQL.format(classes=','.join(f"'{c}'" for c in CLASSES), values=values)
    header = HEADER.format(
        n=len(data), n_train=source['n_train'], n_eval=source['n_eval'],
        gain=max(r['gain'] for r in data), held=max(r['held_out'] for r in data),
        se=max(r['se'] for r in data), swing=max(r['swing'] for r in data),
        mixed=sum(len(r['mixed']) for r in data),
        withheld='\n'.join(f'--   {o} raises, {h} responds, {d} BB: {g:.6f} BB' for d, o, h, g in source['withheld']))
    return header, body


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
        assert len(row['play']) + len(row['folds']) + len(decoded) == 169
        seen += 1
    assert seen == len(data), (seen, len(data))
    return seen


def fixture(data):
    out = []
    for n, r in enumerate(data):
        matrix = {h: {'push': 1, 'fold': 0} for h in r['play']}
        matrix.update({h: {'push': 0, 'fold': 1} for h in r['folds']})
        for h, f in r['mixed'].items():
            p = permille(f)
            matrix[h] = {'push': p / 1000, 'fold': (1000 - p) / 1000}
        out.append(dict(chart_id=f'7e57ea10-0000-4000-8000-{n:012d}', game_type='Tournament_6max_bba',
                        stack_depth=r['depth'], hero_position=r['hero'], villain_action=r['action'],
                        hand_matrix=matrix))
    return dict(
        _about=('Built by scripts/nash-pushfold/build_resteal_migration.py --fixture from '
                'resteal_charts.json. These are the rows of the Resteal Wars migration exactly as it '
                'stores them; chart_id values are made up.'),
        rows=out)


if __name__ == '__main__':
    built, source = rows()
    if '--fixture' in sys.argv:
        path = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'training-resteal-chart-rows.json')
        json.dump(fixture(built), open(path, 'w'), separators=(',', ':'))
        print(f'{len(built)} rows written to {os.path.normpath(path)}')
        sys.exit(0)
    head, sql = render(built, source)
    if '--check' in sys.argv:
        print(f'{check(built, sql)} rows decode to the JSON hand sets; executable SQL {len(sql)} characters')
    else:
        sys.stdout.write(head + sql)
