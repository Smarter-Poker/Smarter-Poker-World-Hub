"""Build the data migration for the very short stack charts (Chip & Chair,
2 to 6 BB, and the same seats up to where the installed rows begin), from
multiway_charts.json and fourway_charts.json in this directory (2026-11-30).

    python3 scripts/nash-pushfold/build_chip_chair_migration.py            # print the SQL
    python3 scripts/nash-pushfold/build_chip_chair_migration.py --check    # decode it and compare with the JSON
    python3 scripts/nash-pushfold/build_chip_chair_migration.py --fixture  # rewrite tests/fixtures/training-chip-chair-chart-rows.json

Rows (all 1 BB big-blind ante, equal stacks, chip EV, all-in or fold):
  A. Blinds against a first-in BUTTON jam, from multiway_charts.json
     ('facing_jam:BTN'; two players behind the button, so the three-way model
     ignores nothing):
       nine-handed 2 to 7 BB  -> 'Tournament_9max_bba' / 'btn_push'
       three-handed 2 to 5 BB -> 'Tournament_3max_bba' / 'btn_push'
     (8 to 13 BB nine-handed and 6 to 12 BB three-handed are already installed.)
  B. The CUTOFF first in, nine-handed 2 to 8 BB, from fourway_charts.json
     (solver_fourway.py; three players behind, four-way all-ins modelled):
       the cutoff's jam               -> 'fold_to_hero', hero CO
       the blinds' call, nobody in yet -> 'co_push', hero SB / BB
     (9 BB and deeper are already installed from the three-way model.)
The big blind at 2 BB is left out of every call chart: after the 1 BB ante he
has exactly his blind, so he is already all-in and there is no decision.

Encoding as in build_facing_jam_migration.py.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES, INDEX, bitmap, unbitmap, split, permille, node  # noqa: E402

# (source file, table size, opener, lowest depth, highest depth, publish the opener's jam)
SCOPE = (
    ('multiway_charts.json', 9, 'BTN', 2, 7, False),
    ('multiway_charts.json', 3, 'BTN', 2, 5, False),
    ('fourway_charts.json', 9, 'CO', 2, 8, True),
)
CALLERS = ['SB', 'BB']
MAX_GAIN_BB = 0.0005


def rows():
    out = []
    btn_guard = json.load(open(os.path.join(HERE, 'fourway_charts.json')))['btn_guard']
    for source, size, opener, lo, hi, with_jam in SCOPE:
        data = json.load(open(os.path.join(HERE, source)))
        assert data['ante_bb'] == 1.0
        found = set()
        for chart in data['charts']:
            if chart['table_size'] != size or not lo <= chart['stack_depth'] <= hi:
                continue
            if chart['node'] == 'fold_to_hero':
                if not (with_jam and chart['hero_position'] == opener):
                    continue
                action, cell = 'fold_to_hero', 'push'
            elif chart['node'] == f'facing_jam:{opener}' and chart['hero_position'] in CALLERS:
                action, cell = node(opener), 'call'
                if chart['hero_position'] == 'BB' and chart['stack_depth'] - data['ante_bb'] <= 1.0:
                    assert chart['pct'] == 100.0     # already all-in: not a decision, not a row
                    continue
            else:
                continue
            # nothing ignored, converged, and two seeds agree on every pure hand
            assert chart['trunc'] == 0.0 and chart['gain_bb'] <= MAX_GAIN_BB, chart['gain_bb']
            play, folds, mixed = split(chart['play']), split(chart['near_folds']), dict(chart['mixed'])
            if source == 'multiway_charts.json':
                # the folded-cards guard (solver_fourway.py): a call inside it is never asked
                inside = set(btn_guard[f"{size}|{chart['stack_depth']}|{chart['hero_position']}"]) & set(play)
                play = [h for h in play if h not in inside]
                mixed.update({h: 1.0 for h in inside})
            assert not (set(play) & set(folds)) and not (set(mixed) & (set(play) | set(folds)))
            found.add((chart['stack_depth'], chart['hero_position'], action))
            out.append(dict(
                source=source, size=size, depth=chart['stack_depth'], hero=chart['hero_position'],
                opener=opener, action=action, cell=cell, play=play, folds=folds, mixed=mixed,
                gain=chart['gain_bb'], se=chart['max_se_bb'], four_way=chart.get('four_way', 0.0),
                played=bitmap(play), folded=bitmap(folds),
                mix=','.join(f'{h}:{permille(f)}' for h, f in sorted(mixed.items(), key=lambda kv: INDEX[kv[0]])),
            ))
        want = {(d, h, node(opener)) for d in range(lo, hi + 1) for h in CALLERS if not (h == 'BB' and d == 2)}
        if with_jam:
            want |= {(d, opener, 'fold_to_hero') for d in range(lo, hi + 1)}
        assert found == want, sorted(want ^ found)
    order = {'fold_to_hero': 0}
    out.sort(key=lambda r: (r['cell'], -r['size'], r['opener'], r['depth'], order.get(r['action'], 1),
                            (CALLERS + ['CO']).index(r['hero'])))
    return out


HEADER = """-- Very short stack push/fold charts with a 1 BB big-blind ante, for Chip &
-- Chair (2 to 6 BB) and the same seats up to where the installed rows begin
-- (2026-11-30 training answer audit). {n} rows. Equal stacks, chip EV, all-in
-- or fold. Built by scripts/nash-pushfold/build_chip_chair_migration.py.
--
-- A. The blinds against a first-in BUTTON jam ({n_btn} rows), villain_action
--    'btn_push': 'Tournament_9max_bba' at 2 to 7 BB and 'Tournament_3max_bba'
--    at 2 to 5 BB. Source: multiway_charts.json (solver_multiway.py). Only two
--    players sit behind the button, so its overcall model with three-way
--    Monte Carlo equity covers every all-in: nothing is ignored.
-- B. The CUTOFF first in, nine-handed, 2 to 8 BB ({n_co} rows):
--    'fold_to_hero' / hero CO is the cutoff's jam ({{push, fold}} cells), and
--    'co_push' / hero SB or BB is that blind's call. Source:
--    fourway_charts.json (solver_fourway.py), written for this migration.
--    Three players sit behind the cutoff; the older three-way model dropped
--    the big blind's call after two callers, which is 3.8% of jams at 6 BB
--    and 78% at 2 BB, so these depths were withheld. The new solve models
--    that four-way all-in ({deals} sampled real deals per seed) and
--    lets every caller act on exactly who has called, so nothing is ignored
--    here either. Four-way all-ins are {f4lo:.1f}% of cutoff jams at 8 BB
--    and {f4hi:.1f}% at 2 BB.
--
-- What a call row is: '<seat>_push' means that seat moved all-in first in,
-- every player between it and the hero folded, and nobody has called yet.
-- hero 'SB' calls with the big blind still to act; hero 'BB' calls after the
-- small blind folded. The big blind at 2 BB has no row: after the ante he has
-- only his blind and is already all-in. At 3 BB his chart is "call with
-- every hand" (he is getting better than 4 to 1).
--
-- Measured. Largest remaining deviation gain {gain:.5f} BB per decision at
-- every node these rows come from (standard so far: about 0.0003 to 0.0005).
-- One node of the cutoff solve does NOT meet that: the big blind after two
-- callers, a rare spot the sampled deals pin down least ({gain_c2:.4f} BB per
-- time it arises at worst). It is not a row here. Its unsettled hands were
-- played all-call and all-fold: no published answer changed sign (largest
-- margin change {swing:.3f} BB). Two independent Monte Carlo seeds were solved
-- separately; a hand is pure only if both seeds play it the same way and its
-- margin is more than 3 standard errors from zero (largest {se:.4f} BB).
--
-- THE FOLDED-CARDS GUARD. Like every chart of this family the solve treats
-- the hands of players who folded as independent of the live hands. A
-- real-card simulation (scripts/nash-pushfold/simcheck_fourway.py) measured
-- what that costs: nine-handed, with five early seats holding hands they
-- fold, marginal jams and calls were worth up to 0.85 BB less at 2 BB and
-- 0.40 to 0.50 BB less at 3 to 8 BB than the solve says (small pairs and
-- suited connectors most, ace-high hands almost nothing); with no early
-- folders, at most 0.11 BB. So in these rows a jam or call is stored as pure
-- only when its margin clears that figure (0.12 BB for the three-handed
-- rows). Every hand inside the guard, mixed by the solve, or different
-- between seeds is stored 0.11 to 0.89 and is never asked ({mixed} hand
-- entries across all rows). Folds are kept: the effect only makes them
-- clearer. The early seats' folding ranges in that simulation are the older
-- model's and are themselves approximate at these depths. The installed
-- nine-handed rows at deeper stacks carry no such guard.
-- All-in or fold is a fair stand-in for real play at these depths.
--
-- NOT included, because it cannot be done honestly yet: first-in jams from
-- the hijack and earlier at 8 BB and under (four or more players behind;
-- five-way all-ins are not modelled), and the button's own call against a
-- cutoff jam (solved, but the drill only seats the caller in a blind).
--
-- Install order: either. The live code already reads 'btn_push', 'co_push'
-- and 'fold_to_hero' under these game types, and a release without these
-- rows simply deals the charts it has. Encoding as in
-- 20261130004313_training_nash_charts_blinds_facing_first_in_jam.sql.
-- Data only. Safe to replay: an existing row is left untouched.
"""

SQL = """WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY[{classes}]) WITH ORDINALITY AS t(c, ord)
), src(n, stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  {values}
), built AS (
  SELECT s.n, s.stack_depth, s.hero_position, s.villain_action,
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
SELECT 'Tournament_' || n || 'max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
"""


def render(data):
    parts = []
    for cell in ('call', 'push'):
        values = '\n ,'.join(
            f"({r['size']},{r['depth']},'{r['hero']}','{r['action']}','{r['played']}','{r['folded']}','{r['mix']}')"
            for r in data if r['cell'] == cell)
        parts.append(SQL.format(classes=','.join(f"'{c}'" for c in CLASSES), values=values, cell=cell))
    co = [r for r in data if r['opener'] == 'CO']
    four = json.load(open(os.path.join(HERE, 'fourway_charts.json')))
    header = HEADER.format(
        n=len(data), n_btn=len(data) - len(co), n_co=len(co),
        deals=f"{four['deals_per_class_per_seed'] * 169:,}",
        f4lo=min(r['four_way'] for r in co) * 100, f4hi=max(r['four_way'] for r in co) * 100,
        gain=max(r['gain'] for r in data), se=max(r['se'] for r in data),
        gain_c2=four['summary']['worst_gain_c2'], swing=four['summary']['c2_swing'],
        mixed=sum(len(r['mixed']) for r in data))
    return header, '\n'.join(parts)


def check(data, body):
    """Decode every VALUES line of the SQL text back to hand sets."""
    seen = 0
    for line in body.splitlines():
        line = line.strip().lstrip(',')
        if not line.startswith('(') or not line.endswith("')"):
            continue
        size, depth, hero, action, played, folded, mix = [p.strip("'") for p in line[1:-1].split(',', 6)]
        row = next(r for r in data if (str(r['size']), str(r['depth']), r['hero'], r['action']) == (size, depth, hero, action))
        assert unbitmap(played) == set(row['play']), (size, depth, hero, action)
        assert unbitmap(folded) == set(row['folds']), (size, depth, hero, action)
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
        out.append(dict(chart_id=f'c41bc4a1-0000-4000-8000-{n:012d}', game_type=f"Tournament_{r['size']}max_bba",
                        stack_depth=r['depth'], hero_position=r['hero'], villain_action=r['action'],
                        hand_matrix=matrix))
    return dict(
        _about=('Built by scripts/nash-pushfold/build_chip_chair_migration.py --fixture from '
                'multiway_charts.json and fourway_charts.json. These are the rows of the Chip & Chair '
                'short-stack migration exactly as it stores them; chart_id values are made up.'),
        rows=out)


if __name__ == '__main__':
    built = rows()
    if '--fixture' in sys.argv:
        path = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'training-chip-chair-chart-rows.json')
        json.dump(fixture(built), open(path, 'w'), separators=(',', ':'))
        print(f'{len(built)} rows written to {os.path.normpath(path)}')
        sys.exit(0)
    head, sql = render(built)
    if '--check' in sys.argv:
        print(f'{check(built, sql)} rows decode to the JSON hand sets; executable SQL {len(sql)} characters')
    else:
        sys.stdout.write(head + sql)
