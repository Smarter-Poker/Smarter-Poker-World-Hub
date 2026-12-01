"""The folded-cards guard for the chart rows already installed (2026-11-30).

    python3 build_folded_cards_guard_migration.py guard <matrix_dir> <work_dir>   # needs numpy and the solver tables
    python3 build_folded_cards_guard_migration.py            # print the SQL
    python3 build_folded_cards_guard_migration.py --stats    # what changes, per game type
    python3 build_folded_cards_guard_migration.py --fixture  # rewrite tests/fixtures/training-folded-cards-guard-rows.json

Step 1 (`guard`) reads folded_cards_shortfall.json (folded_cards_measure.py)
and the solver's per-hand margins and writes folded_cards_guard.json: for
every installed row, the hands whose margin does not clear the measured
effect of the folded seats plus 3 standard errors.
  * a jam/call whose margin is at most  down(type) + 3 SE  -> candidate
  * a fold whose margin is at least   -(up(type) + 3 SE)   -> candidate, but only
    where the measured gain itself exceeds 3 SE (otherwise folds are left alone)
  type = pair / suited / offsuit. Between measured depths the guard is
  interpolated linearly; a row outside the measured depths is left alone and
  listed under not_measured. A hand type with no marginal hand at a measured
  depth takes the largest guard of the other types there.
Step 2 (no argument) rebuilds the installed rows from the migration files,
keeps only candidates that are stored as PURE today (1.0, or an explicit 0.0
fold), and writes an UPDATE that stores them as 0.89 / 0.11, the family's
never-asked encoding. The UPDATE checks the row and cell counts first and
aborts on any difference; run a second time it finds everything already
guarded and does nothing.

Which simulated table guards which rows:
  Tournament_9max_bba            nine-handed, the row's own seat
  Tournament_6max_bba            six-handed (rows are copies of the nine-handed MP+1/HJ/CO/BTN charts)
  Tournament_3max_bba            three-handed
  Tournament_bba (blind v blind) the LARGEST of nine-, six- and three-handed, because one row serves all of them
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES, unbitmap  # noqa: E402

MIGRATIONS = os.path.join(HERE, '..', '..', 'supabase', 'migrations')
KINDS = ('pair', 'suited', 'offsuit')
SIX = {'UTG': 'MP+1', 'MP': 'HJ', 'CO': 'CO', 'BTN': 'BTN'}
SEAT_BY_NODE = {'utg_push': 'UTG', 'utgp1_push': 'UTG+1', 'mp_push': 'MP', 'mpp1_push': 'MP+1',
                'hj_push': 'HJ', 'co_push': 'CO', 'btn_push': 'BTN', 'sb_push': 'SB'}
PLAY, FOLD = 0.89, 0.11            # stored frequency of a guarded jam/call and of a guarded fold


def kind_of(hand):
    return 'pair' if len(hand) == 2 else ('suited' if hand.endswith('s') else 'offsuit')


# ---------------------------------------------------------- installed rows

def _matrix(played, folded, mixed):
    out = {h: 1.0 for h in unbitmap(played)}
    out.update({h: 0.0 for h in unbitmap(folded)})
    for item in filter(None, mixed.split(',')):
        hand, permille = item.split(':')
        out[hand] = int(permille) / 1000
    return out


def _file(prefix):
    name = [f for f in os.listdir(MIGRATIONS) if f.startswith(prefix)]
    assert len(name) == 1, prefix
    return open(os.path.join(MIGRATIONS, name[0])).read()


def installed_rows():
    """{(game_type, depth, hero, villain_action): {hand: frequency of the jam/call}}
    as the five migrations leave the table."""
    rows = {}
    b64 = r"'([A-Za-z0-9+/=]*)','([A-Za-z0-9+/=]*)','([^']*)'\)"
    for depth, hero, action, p, f, mix in re.findall(r"\((\d+),'(SB|BB)','(fold_to_hero|sb_push)'," + b64,
                                                     _file('20261129204630')):
        rows[('Tournament_bba', int(depth), hero, action)] = _matrix(p, f, mix)
    for depth, hero, p, f, mix in re.findall(r"\((\d+),'([A-Z+0-9]+)'," + b64, _file('20261129220507')):
        rows[('Tournament_9max_bba', int(depth), hero, 'fold_to_hero')] = _matrix(p, f, mix)
    for (game, depth, hero, action), matrix in list(rows.items()):       # 20261129231426: copies by seat
        if game == 'Tournament_9max_bba' and action == 'fold_to_hero':
            for six, twin in SIX.items():
                if twin == hero:
                    rows[('Tournament_6max_bba', depth, six, action)] = dict(matrix)
            if hero == 'BTN':
                rows[('Tournament_3max_bba', depth, 'BTN', action)] = dict(matrix)
    for size, depth, hero, action, p, f, mix in re.findall(r"\((\d),(\d+),'(SB|BB)','([a-z0-9_]+)'," + b64,
                                                           _file('20261130004313')):
        rows[(f'Tournament_{size}max_bba', int(depth), hero, action)] = _matrix(p, f, mix)
    import build_chip_chair_migration as chip
    for r in chip.rows():
        key = (f"Tournament_{r['size']}max_bba", r['depth'], r['hero'], r['action'])
        assert key not in rows, key
        matrix = {h: 1.0 for h in r['play']}
        matrix.update({h: 0.0 for h in r['folds']})
        matrix.update({h: chip.permille(f) / 1000 for h, f in r['mixed'].items()})
        rows[key] = matrix
    return rows


def cell_name(action):
    return 'push' if action == 'fold_to_hero' else 'call'


# ------------------------------------------------------------ step 1: guard

def sim_cells(game, hero, action):
    """[(table size, role, opener as a nine-handed seat)] whose measurement guards this row."""
    if game == 'Tournament_bba':
        role = 'open' if action == 'fold_to_hero' else 'BB'
        return [(size, role, 'SB') for size in (9, 6, 3)]
    size = int(game.split('_')[1][0])
    if action == 'fold_to_hero':
        return [(size, 'open', SIX[hero] if size == 6 else hero)]
    return [(size, hero, SEAT_BY_NODE[action])]


def guard_at(measured, cell, depth):
    """{kind_side: bb} at `depth` (shortfall + 3 SE, interpolated), or None outside the measured depths."""
    grid = sorted(d for (c, d) in measured if c == cell)
    if not grid or not grid[0] <= depth <= grid[-1]:
        return None

    def at(d):
        g = measured[(cell, d)]
        out = {}
        for side in ('down', 'up'):
            have = {k: g[f'{k}_{side}']['bb'] + 3 * g[f'{k}_{side}']['se'] for k in KINDS if f'{k}_{side}' in g}
            if side == 'up':     # folds are guarded only where a gain was actually measured (beyond 3 SE)
                have = {k: (v if g[f'{k}_up']['bb'] > 3 * g[f'{k}_up']['se'] else 0.0) for k, v in have.items()}
            for k in KINDS:
                out[f'{k}_{side}'] = have.get(k, max(have.values()) if have else 0.0)
        return out
    lo = max(d for d in grid if d <= depth)
    hi = min(d for d in grid if d >= depth)
    a, b = at(lo), at(hi)
    t = 0.0 if hi == lo else (depth - lo) / (hi - lo)
    return {k: a[k] + t * (b[k] - a[k]) for k in a}


def cmd_guard(matrix_dir, work_dir):
    import folded_cards_measure as fm
    data = json.load(open(os.path.join(HERE, 'folded_cards_shortfall.json')))
    measured = {((c['table_size'], c['role'], c['opener']), c['stack_depth']): c['guard'] for c in data['cells']}
    sim = fm.Sim(matrix_dir, work_dir)
    rows, skipped = [], []
    for (game, depth, hero, action), _ in sorted(installed_rows().items()):
        cells = sim_cells(game, hero, action)
        guards = [guard_at(measured, cell, depth) for cell in cells]
        four_way = game == 'Tournament_9max_bba' and depth <= 8 and (
            action == 'co_push' or (action == 'fold_to_hero' and hero == 'CO'))
        if four_way or any(g is None for g in guards):
            skipped.append(dict(game_type=game, stack_depth=depth, hero_position=hero, villain_action=action,
                                reason='solver_fourway row (own guard)' if four_way else 'depth outside the measured grid'))
            continue
        guard = {k: max(g[k] for g in guards) for k in guards[0]}
        _, role, opener = cells[0]
        margin, _ = sim.target(depth, opener, role)
        play, fold = [], []
        for n, hand in enumerate(sim.sv.classes):
            kind = kind_of(hand)
            if margin[n] > 0 and margin[n] <= guard[f'{kind}_down']:
                play.append(hand)
            elif margin[n] <= 0 and guard[f'{kind}_up'] > 0 and margin[n] >= -guard[f'{kind}_up']:
                fold.append(hand)
        rows.append(dict(game_type=game, stack_depth=depth, hero_position=hero, villain_action=action,
                         guard_bb={k: round(v, 3) for k, v in guard.items()}, play=play, fold=fold))
    json.dump(dict(
        notes=('Per installed row: guard_bb = measured effect of the folded seats plus 3 standard errors, per hand '
               'type and direction; play = hands whose jam/call margin is inside the down guard, fold = hands '
               'whose fold margin is inside the up guard (by solver margin; the migration builder keeps only '
               'those stored as pure). See build_folded_cards_guard_migration.py.'),
        rows=rows, not_measured=skipped), open(os.path.join(HERE, 'folded_cards_guard.json'), 'w'),
        separators=(',', ':'))
    print(f'{len(rows)} rows guarded, {len(skipped)} left alone')


# ------------------------------------------------------- step 2: migration

def changes():
    """[(key, cell, [jams/calls to guard], [folds to guard])] against the installed rows, and the rows."""
    installed = installed_rows()
    guard = json.load(open(os.path.join(HERE, 'folded_cards_guard.json')))
    out = []
    for g in guard['rows']:
        key = (g['game_type'], g['stack_depth'], g['hero_position'], g['villain_action'])
        matrix = installed[key]
        play = [h for h in g['play'] if matrix.get(h) == 1.0]
        fold = [h for h in g['fold'] if matrix.get(h) == 0.0]
        if play or fold:
            out.append((key, cell_name(key[3]), sorted(play, key=CLASSES.index), sorted(fold, key=CLASSES.index)))
    return out, installed, guard


def stats(todo, installed):
    by = {}
    for key, matrix in installed.items():
        s = by.setdefault(key[0], dict(rows=0, rows_changed=0, pure_plays=0, pure_folds=0, plays_guarded=0, folds_guarded=0))
        s['rows'] += 1
        s['pure_plays'] += sum(1 for v in matrix.values() if v == 1.0)
        s['pure_folds'] += sum(1 for v in matrix.values() if v == 0.0)
    for key, _, play, fold in todo:
        s = by[key[0]]
        s['rows_changed'] += 1
        s['plays_guarded'] += len(play)
        s['folds_guarded'] += len(fold)
    return by


HEADER = """-- The folded-cards guard for the push/fold chart rows already installed
-- (2026-11-30 training answer audit). Data only: no row is added or removed,
-- {rows} rows have {cells} hand cells changed from a pure answer to the
-- family's never-asked encoding ({plays} jams/calls 1.0 -> 0.89, {folds} folds
-- 0.0 -> 0.11; the drill asks only cells at 0.9 and above or 0.1 and below).
--
-- Why. Every chart of this family was solved as if the hands of players who
-- folded did not matter. At a real table the seats in front fold hands their
-- own charts fold, and the players behind draw from what is left. A real-card
-- simulation (scripts/nash-pushfold/folded_cards_measure.py,
-- folded_cards_shortfall.json: {ncells} table/seat/depth cells, {deals:,} deals
-- per hand) shows the answers near the threshold move: a marginal jam or
-- call is worth up to {worst_down:.2f} BB LESS than the chart says. The loss
-- grows with the number of seats that folded in front: nine-handed it is at
-- most about 0.1 BB under the gun and 0.3 to 0.75 BB on the button and in
-- the blinds; three-handed it is at most about 0.1 BB, 0.3 BB at one deep
-- blind-versus-blind spot. No fold was measured to be worth more than the
-- chart says beyond noise (largest {worst_up:.2f} BB, under 3 standard errors),
-- so folds are left as they are.
-- A jam/call is left pure only when its solver margin clears the measured
-- loss for its hand type (pair / suited / offsuit) at that table size, seat
-- and depth plus 3 standard errors (0.03 to 0.08 BB each). Depths between
-- measured ones are interpolated; nothing is extrapolated.
--
-- Per game type (rows changed / jams and calls guarded, share of the pure
-- ones / folds guarded):
{table}
--
-- Tournament_bba (blind versus blind) is one row for every table size, so it
-- takes the largest of the nine-, six- and three-handed measurements.
-- NOT touched: the cutoff rows at 2 to 8 BB and 'co_push' at 2 to 8 BB (their
-- own solve, guarded when built): {skipped} rows, listed in
-- folded_cards_guard.json under not_measured.
-- Below about 8 BB the folding ranges of the seats in front are the older
-- model's and only approximate.
--
-- Run ONCE, after the short-stack rows (build_chip_chair_migration.py) are
-- installed. It first counts: every listed row must exist and every listed
-- cell must still be pure, otherwise it raises and changes nothing. Run again
-- after it has been applied, it finds every cell already guarded and does
-- nothing. Built by scripts/nash-pushfold/build_folded_cards_guard_migration.py.
"""

SQL = """DO $guard$
DECLARE
  spec jsonb := '{spec}'::jsonb;
  want_rows int := {rows};
  want_cells int := {cells};
  have_rows int;
  pure_cells int;
  done_cells int;
  touched int;
BEGIN
  WITH cells AS (
    SELECT s.g, s.d, s.h, s.v, s.c, e.hand, e.yes
    FROM jsonb_to_recordset(spec) AS s(g text, d int, h text, v text, c text, p jsonb, f jsonb)
    CROSS JOIN LATERAL (
      SELECT jsonb_array_elements_text(s.p) AS hand, 1::numeric AS yes
      UNION ALL
      SELECT jsonb_array_elements_text(s.f), 0::numeric
    ) e
  ), cur AS (
    SELECT cells.*, m.game_type IS NOT NULL AS row_exists, (m.hand_matrix -> cells.hand ->> cells.c)::numeric AS stored
    FROM cells
    LEFT JOIN public.memory_charts_gold m
      ON m.game_type = cells.g AND m.stack_depth = cells.d AND m.hero_position = cells.h AND m.villain_action = cells.v
  )
  SELECT count(DISTINCT (g, d, h, v)) FILTER (WHERE row_exists),
         count(*) FILTER (WHERE stored = yes),
         count(*) FILTER (WHERE stored = CASE WHEN yes = 1 THEN {play} ELSE {fold} END)
    INTO have_rows, pure_cells, done_cells
  FROM cur;

  IF have_rows = want_rows AND done_cells = want_cells THEN
    RAISE NOTICE 'folded-cards guard: already applied (% cells), nothing to do', done_cells;
    RETURN;
  END IF;
  IF have_rows <> want_rows OR pure_cells <> want_cells THEN
    RAISE EXCEPTION 'folded-cards guard refused: expected % rows and % pure cells, found % rows, % pure and % already guarded',
      want_rows, want_cells, have_rows, pure_cells, done_cells;
  END IF;

  UPDATE public.memory_charts_gold m
     SET hand_matrix = m.hand_matrix || patch.cells
  FROM (
    SELECT s.g, s.d, s.h, s.v,
           coalesce((SELECT jsonb_object_agg(hand, jsonb_build_object(s.c, {play}, 'fold', {fold}))
                     FROM jsonb_array_elements_text(s.p) AS hand), '{{}}'::jsonb)
           || coalesce((SELECT jsonb_object_agg(hand, jsonb_build_object(s.c, {fold}, 'fold', {play}))
                        FROM jsonb_array_elements_text(s.f) AS hand), '{{}}'::jsonb) AS cells
    FROM jsonb_to_recordset(spec) AS s(g text, d int, h text, v text, c text, p jsonb, f jsonb)
  ) patch
  WHERE m.game_type = patch.g AND m.stack_depth = patch.d AND m.hero_position = patch.h AND m.villain_action = patch.v;
  GET DIAGNOSTICS touched = ROW_COUNT;
  IF touched <> want_rows THEN
    RAISE EXCEPTION 'folded-cards guard refused: updated % rows, expected %', touched, want_rows;
  END IF;
END
$guard$;
"""


def render():
    todo, installed, guard = changes()
    spec = json.dumps([dict(g=k[0], d=k[1], h=k[2], v=k[3], c=cell, p=play, f=fold) for k, cell, play, fold in todo],
                      separators=(',', ':'))
    assert "'" not in spec
    plays = sum(len(p) for _, _, p, _ in todo)
    folds = sum(len(f) for _, _, _, f in todo)
    by = stats(todo, installed)
    table = '\n'.join(
        f"--   {g:20s} {s['rows_changed']:3d} of {s['rows']:3d} rows / {s['plays_guarded']:5d} of {s['pure_plays']:5d} "
        f"({100 * s['plays_guarded'] / max(1, s['pure_plays']):.0f}%) / {s['folds_guarded']:4d} of {s['pure_folds']:4d}"
        for g, s in sorted(by.items()))
    short = json.load(open(os.path.join(HERE, 'folded_cards_shortfall.json')))
    downs = [v['bb'] for c in short['cells'] for k, v in c['guard'].items() if k.endswith('_down')]
    ups = [v['bb'] for c in short['cells'] for k, v in c['guard'].items() if k.endswith('_up')]
    header = HEADER.format(rows=len(todo), cells=plays + folds, plays=plays, folds=folds, ncells=len(short['cells']),
                           deals=short['deals_per_hand'], worst_down=max(downs), worst_up=max(ups), table=table,
                           skipped=len(guard['not_measured']))
    body = SQL.format(spec=spec, rows=len(todo), cells=plays + folds, play=PLAY, fold=FOLD)
    return header, body, todo, installed, by


def fixture(todo, installed):
    """A few guarded rows in their state AFTER the migration, for the JavaScript test."""
    want = [('Tournament_9max_bba', 10, 'CO', 'fold_to_hero'), ('Tournament_9max_bba', 12, 'UTG', 'fold_to_hero'),
            ('Tournament_9max_bba', 10, 'BB', 'utg_push'), ('Tournament_9max_bba', 9, 'SB', 'btn_push'),
            ('Tournament_bba', 10, 'SB', 'fold_to_hero'), ('Tournament_bba', 10, 'BB', 'sb_push')]
    by_key = {k: (cell, p, f) for k, cell, p, f in todo}
    rows = []
    for n, key in enumerate(want):
        cell, play, fold = by_key[key]
        matrix = {}
        for hand in sorted(installed[key], key=CLASSES.index):
            v = installed[key][hand]
            v = PLAY if hand in play else FOLD if hand in fold else v
            matrix[hand] = {cell: v, 'fold': round(1 - v, 3)}
        rows.append(dict(chart_id=f'f01ded00-0000-4000-8000-{n:012d}', game_type=key[0], stack_depth=key[1],
                         hero_position=key[2], villain_action=key[3], hand_matrix=matrix,
                         guarded_plays=play, guarded_folds=fold))
    return dict(
        _about=('Built by scripts/nash-pushfold/build_folded_cards_guard_migration.py --fixture: six installed chart '
                'rows as the folded-cards guard migration leaves them, with the hands it guarded. chart_id made up.'),
        migration_rows=len(todo), migration_cells=sum(len(p) + len(f) for _, _, p, f in todo), rows=rows)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'guard':
        cmd_guard(sys.argv[2], sys.argv[3])
        sys.exit(0)
    head, sql, todo, installed, by = render()
    if '--stats' in sys.argv:
        print(json.dumps(by, indent=1))
        print(len(todo), 'rows,', sum(len(p) + len(f) for _, _, p, f in todo), 'cells')
    elif '--fixture' in sys.argv:
        path = os.path.join(HERE, '..', '..', 'tests', 'fixtures', 'training-folded-cards-guard-rows.json')
        json.dump(fixture(todo, installed), open(path, 'w'), separators=(',', ':'))
        print('fixture written to', os.path.normpath(path))
    else:
        sys.stdout.write(head + sql)
