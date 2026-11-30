"""Measure what "the hands of players who folded do not matter" costs, per
table size, seat and depth, by dealing real cards (2026-11-30).

Every solver in this directory treats the cards of players who fold as
independent of the live hands. At a real table the seats that folded in front
hold hands their own charts fold, and the players behind draw from what is
left. This script deals that table and compares the hero's jam or call margin
with the solver's, for the marginal hands of each installed chart.

THE SIMULATION (one cell = table size, hero's seat and role, depth)
  * The hero holds a combo of a panel hand: the pure jams/calls with the
    smallest solver margins and the pure folds closest to playing, three of
    each per hand type.
  * Every seat in front is dealt a hand it FOLDS first in, seat by seat, from
    the deck that is left (ranges: the two-seed average of solver_multiway's
    first-in solution at that depth, which is the installed chart from 9 BB up
    and only a proxy below that, where that model truncates). When the hero is
    a blind facing a jam, the opener is dealt a hand he jams and every seat in
    between a hand that folds to the jam.
  * Dealing seat by seat is not quite the joint distribution; each deal is
    weighted by the product of the seats' acceptance mass in the deck they
    drew from, which makes it exact.
  * The players behind act on the solver's own strategies (one caller, then an
    overcall, then forced folds, exactly the modelled game), the board runs,
    and the pots are paid from contributions and side pots.
  The panel is taken per hand type (pair, suited, offsuit) and per direction:
  `down` = solver minus simulated margin for the weakest hands the chart
  plays, `up` = simulated minus solver for the best hands it folds, each the
  largest over its panel hands, never below zero, with that hand's standard
  error. Measured 2026-11-30: `down` grows with the number of seats that
  folded in front (nine-handed about 0.1 BB under the gun, 0.3 to 0.75 BB on
  the button and in the blinds); no `up` exceeded 3 standard errors.
  With no folded seat at all (run(2, ...)) the simulation reproduces the
  solver within noise, which is the check that it deals and pays correctly.

Usage:
  python3 folded_cards_measure.py cells                                   # list the grid
  python3 folded_cards_measure.py run   <matrix_dir> <work_dir> <out.json> [part/of | tail] [deals_per_hand]
  python3 folded_cards_measure.py merge <out.json> <part.json> [<part.json> ...]
work_dir needs w3.npy, mc_seed{1,2}.npz and sol_9_seed{1,2}.npz.
"""
import json
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import solver_multiway as m  # noqa: E402

N = m.N
SEATS9 = m.SEATS[9]
POSTED = {'SB': 0.5, 'BB': 1.0}
EARLY = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO']
SIX = {'UTG': 'MP+1', 'MP': 'HJ', 'CO': 'CO', 'BTN': 'BTN'}     # six-handed seat -> nine-handed twin
BTN_DEPTHS = [2, 3, 4, 6, 8, 10, 12, 15]
BVB_DEPTHS = [2, 3, 4, 6, 8, 10, 13, 16, 20, 25]


KINDS = ('pair', 'suited', 'offsuit')


def kind_of(hand):
    return 'pair' if len(hand) == 2 else ('suited' if hand.endswith('s') else 'offsuit')


def first_depths(seat):
    return [10, 12, 15] if seat in ('UTG+1', 'HJ') else [9, 12, 15]


# three-handed blinds against a button jam below 6 BB (the short-stack rows); kept last so the
# part/of split of the cells before them does not move
TAIL = [(3, 'SB', 'BTN', 2), (3, 'SB', 'BTN', 3), (3, 'SB', 'BTN', 4), (3, 'BB', 'BTN', 3), (3, 'BB', 'BTN', 4)]


def cells():
    """(table size, role, opener seat as a nine-handed seat, depth). role is
    'open' (the opener's jam) or the blind that faces the opener's jam."""
    out = []
    for seat in EARLY:                                   # nine-handed first-in
        out += [(9, 'open', seat, d) for d in first_depths(seat)]
    out += [(9, 'open', 'BTN', d) for d in BTN_DEPTHS]
    for seat in EARLY + ['BTN']:                         # nine-handed blinds facing a jam
        if seat == 'BTN':          # down to the short-stack rows of build_chip_chair_migration.py
            out += [(9, 'SB', seat, d) for d in (2, 3, 5, 8, 11, 13)] + [(9, 'BB', seat, d) for d in (3, 5, 8, 11, 13)]
        else:
            out += [(9, hero, seat, d) for hero in ('SB', 'BB') for d in (first_depths(seat)[0], 11, 13)]
    for six, twin in SIX.items():                        # six-handed first-in
        out += [(6, 'open', twin, d) for d in (BTN_DEPTHS if six == 'BTN' else first_depths(twin))]
    out += [(3, 'open', 'BTN', d) for d in BTN_DEPTHS]   # three-handed
    out += [(3, hero, 'BTN', d) for hero in ('SB', 'BB') for d in (6, 9, 12)]
    for size in (9, 6, 3):                               # blind versus blind, read by every table size
        out += [(size, role, 'SB', d) for role in ('open', 'BB') for d in BVB_DEPTHS]
    out += TAIL
    return out


class Sim:
    def __init__(self, matrix_dir, work_dir, seed=11):
        import eval7
        self.sv = m.Solver(matrix_dir)
        self.tabs = m.load_tables(work_dir, [1, 2])
        self.sols = [np.load(f'{work_dir}/sol_9_seed{s}.npz') for s in (1, 2)]
        names = [r + s for r in m.RANKS for s in m.SUITS]
        self.cards = [eval7.Card(c) for c in names]
        self.ev = eval7.evaluate
        idx = self.sv.idx
        cls = np.zeros((52, 52), dtype=np.int64)
        for a in range(52):
            for b in range(52):
                if a == b:
                    continue
                ra, rb = names[a][0], names[b][0]
                if ra == rb:
                    key = ra + rb
                else:
                    hi, lo = (ra, rb) if m.RANKS.index(ra) < m.RANKS.index(rb) else (rb, ra)
                    key = hi + lo + ('s' if names[a][1] == names[b][1] else 'o')
                cls[a, b] = idx[key]
        self.cls = cls
        no = {c: i for i, c in enumerate(names)}
        self.combos = [np.array([(no[a], no[b]) for a, b in m.class_combos(c)]) for c in self.sv.classes]
        self.rng = np.random.default_rng(seed)
        self.offdiag = (1 - np.eye(52)).astype(np.float32)
        self.plain_rejection = False

    def strategy(self, S, opener):
        key = f'{S}|{opener}'
        return tuple((self.sols[0][key + n] + self.sols[1][key + n]) / 2 for n in ('|J', '|C0', '|C1'))

    def margins(self, S, opener):
        J, C0, C1 = self.strategy(S, opener)
        g = m.Game(9, opener, S, 1.0)
        con = self.sv.contract(self.tabs, J, list(C0)) if g.k >= 2 else None
        return self.sv.margins(g, J, list(C0), list(C1), con), (J, C0, C1), g

    def target(self, S, opener, role):
        """(solver margin per hand, chart frequency per hand) of the hero's decision."""
        mg, (J, C0, _), g = self.margins(S, opener)
        if role == 'open':
            return mg['jm'], J
        i = g.behind.index(role)
        return mg['cm0'][i], C0[i]

    def panel(self, S, opener, role, per=3):
        """Per hand type (pair, suited, offsuit): the `per` pure jams/calls with
        the smallest margins and the `per` pure folds closest to playing."""
        mar, freq = self.target(S, opener, role)
        pick = []
        for kind in KINDS:
            mine = [h for h in range(N) if kind_of(self.sv.classes[h]) == kind]
            pick += sorted((h for h in mine if freq[h] >= 0.98 and mar[h] > 0), key=lambda h: mar[h])[:per]
            pick += sorted((h for h in mine if freq[h] <= 0.02 and mar[h] < 0), key=lambda h: -mar[h])[:per]
        return pick

    # ---- dealing
    def _draw(self, avail, count, accept=None):
        """`count` cards per row from the row's deck, accepted (pairs only) with
        probability accept[class]. Returns the cards and the acceptance mass of
        the deck (1 when accept is None). Marks the cards as gone."""
        R = avail.shape[0]
        out = np.zeros((R, count), dtype=np.int64)
        pending = np.arange(R)
        rng = self.rng
        while pending.size:
            c = rng.integers(0, 52, size=(pending.size, count))
            ok = avail[pending[:, None], c].all(1)
            cs = np.sort(c, axis=1)
            ok &= (cs[:, 1:] != cs[:, :-1]).all(1)          # no card twice
            if count == 2:
                if accept is not None:
                    ok &= rng.random(pending.size) < accept[self.cls[c[:, 0], c[:, 1]]]
            out[pending[ok]] = c[ok]
            pending = pending[~ok]
        mass = None
        if accept is not None:
            A = avail.astype(np.float32)
            F = (accept[self.cls] * self.offdiag).astype(np.float32)
            mass = ((A @ F) * A).sum(1).astype(np.float64)
        avail[np.arange(R)[:, None], out] = False
        return out, mass

    def run(self, size, role, opener, S, deals):
        """One cell. Returns per panel hand: solver margin, simulated margin, SE."""
        J, C0, C1 = self.strategy(S, opener)
        g = m.Game(9, opener, S, 1.0)
        oi = SEATS9.index(opener)
        fronts = SEATS9[oi - (oi - (9 - size)):oi] if oi - (9 - size) > 0 else []
        mar, _ = self.target(S, opener, role)
        panel = self.panel(S, opener, role)
        if not panel:
            return []
        hero_seat = opener if role == 'open' else role
        R = deals * len(panel)
        rng = self.rng
        hero_cls = np.repeat(np.array(panel), deals)
        hero = np.zeros((R, 2), dtype=np.int64)
        for h in panel:
            rows = np.nonzero(hero_cls == h)[0]
            hero[rows] = self.combos[h][rng.integers(0, len(self.combos[h]), size=rows.size)]
        avail = np.ones((R, 52), dtype=bool)
        avail[np.arange(R)[:, None], hero] = False
        W = np.ones(R)
        # seats whose action is already known: they are dealt hands that take it
        known = [(seat, 1.0 - self.strategy(S, seat)[0]) for seat in fronts]
        hands = {hero_seat: hero}
        if role != 'open':
            known.append((opener, J))
            known += [(g.behind[i], 1.0 - C0[i]) for i in range(g.behind.index(role))]
        for seat, accept in known:
            if self.plain_rejection:     # cross-check: deal anything, keep the deal only if the seat takes its action
                got, _ = self._draw(avail, 2)
                W *= rng.random(R) < accept[self.cls[got[:, 0], got[:, 1]]]
            else:
                got, mass = self._draw(avail, 2, accept)
                W *= mass
            if seat == opener:
                hands[opener] = got
        live = g.behind if role == 'open' else g.behind[g.behind.index(role) + 1:]
        callers = np.full(R, 0 if role == 'open' else 1)
        called = {}
        for seat in live:
            got, _ = self._draw(avail, 2)
            j = g.behind.index(seat)
            c = self.cls[got[:, 0], got[:, 1]]
            freq = np.where(callers == 0, C0[j][c], np.where(callers == 1, C1[j][c], 0.0))
            yes = rng.random(R) < freq
            callers = callers + yes
            hands[seat], called[seat] = got, yes
        board, _ = self._draw(avail, 5)
        # ---- pay
        put = {s: float(S) for s in SEATS9}
        put['BB'] = S - 1.0
        fixed = [hero_seat] if role == 'open' else [opener, hero_seat]
        pay = np.zeros(R)
        base_dead = 1.0 + sum(POSTED[p] for p in POSTED if p not in fixed)
        show = np.ones(R, dtype=bool)
        if role == 'open':
            show = callers > 0
            pay[~show] = base_dead + POSTED.get(hero_seat, 0.0)
        cards, ev = self.cards, self.ev
        lists = {s: hands[s].tolist() for s in hands}
        yes_lists = {s: called[s].tolist() for s in called}
        boards = board.tolist()
        posted_hero = POSTED.get(hero_seat, 0.0)
        for r in np.nonzero(show)[0].tolist():
            parts = fixed + [s for s in live if yes_lists[s][r]]
            b = [cards[c] for c in boards[r]]
            val = {s: ev([cards[lists[s][r][0]], cards[lists[s][r][1]]] + b) for s in parts}
            dead = 1.0 + sum(POSTED[p] for p in POSTED if p not in parts)
            stacks = {s: put[s] for s in parts}
            top = sorted(stacks.values())[-2]
            won, prev, first = 0.0, 0.0, True
            for level in sorted({min(v, top) for v in stacks.values()}):
                inpot = [s for s in parts if min(stacks[s], top) >= level]
                pot = (level - prev) * len(inpot) + (dead if first else 0.0)
                best = max(val[s] for s in inpot)
                winners = [s for s in inpot if val[s] == best]
                if hero_seat in winners:
                    won += pot / len(winners)
                prev, first = level, False
            pay[r] = won - min(stacks[hero_seat], top) + posted_hero
        out = []
        for h in panel:
            rows = hero_cls == h
            w, p = W[rows], pay[rows]
            mean = float((w * p).sum() / w.sum())
            se = float(np.sqrt((w * w * (p - mean) ** 2).sum()) / w.sum())
            out.append(dict(hand=self.sv.classes[h], solver=round(float(mar[h]), 4), sim=round(mean, 4), se=round(se, 4)))
        return out


def summarise(size, role, opener, S, rows, seconds):
    """Per hand type: `down` = how much LESS a marginal jam/call is really worth
    than the solver says (largest over its panel hands, never below zero), `up`
    = how much MORE a marginal fold is worth; each with its hand and that
    hand's standard error. A type with no marginal hand on a side has no entry."""
    guard = {}
    for kind in KINDS:
        for side, sign in (('down', 1.0), ('up', -1.0)):
            mine = [r for r in rows if kind_of(r['hand']) == kind and (r['solver'] > 0) == (side == 'down')]
            if not mine:
                continue
            worst = max(mine, key=lambda r: sign * (r['solver'] - r['sim']))
            guard[f'{kind}_{side}'] = dict(bb=round(max(0.0, sign * (worst['solver'] - worst['sim'])), 4),
                                           se=worst['se'], hand=worst['hand'])
    return dict(table_size=size, role=role, opener=opener, stack_depth=S, panel=rows, guard=guard,
                seconds=round(seconds, 1))


def main():
    cmd = sys.argv[1]
    if cmd == 'cells':
        for c in cells():
            print(*c)
        print(len(cells()), 'cells')
    elif cmd == 'run':
        matrix_dir, work_dir, out_path = sys.argv[2:5]
        spec = sys.argv[5] if len(sys.argv) > 5 else '0/1'
        todo = cells()
        if spec == 'tail':                       # only the TAIL cells
            todo, part, of = [None] * (len(todo) - len(TAIL)) + TAIL, 0, 1
        else:
            part, of = (int(x) for x in spec.split('/'))
            todo = [c if n < len(todo) - len(TAIL) else None for n, c in enumerate(todo)]
        deals = int(sys.argv[6]) if len(sys.argv) > 6 else 100000
        sim = Sim(matrix_dir, work_dir, seed=11 + part)
        done = []
        t_all = time.time()
        for n, cell in enumerate(todo):
            if cell is None or n % of != part:
                continue
            size, role, opener, S = cell
            t = time.time()
            res = summarise(size, role, opener, S, sim.run(size, role, opener, S, deals), 0)
            res['seconds'] = round(time.time() - t, 1)
            done.append(res)
            print(f"{size}-handed {role:4s} opener {opener:5s} S={S:2d}: "
                  + ' '.join(f"{k} {v['bb']:.2f}+-{v['se']:.2f}" for k, v in res['guard'].items())
                  + f" | {res['seconds']}s, total {time.time() - t_all:.0f}s", flush=True)
            json.dump(dict(deals_per_hand=deals, cells=done), open(out_path, 'w'))
    elif cmd == 'merge':
        parts = [json.load(open(p)) for p in sys.argv[3:]]
        order = {c: n for n, c in enumerate(cells())}
        merged = sorted((c for p in parts for c in p['cells']),
                        key=lambda c: order[(c['table_size'], c['role'], c['opener'], c['stack_depth'])])
        assert len(merged) == len(order), (len(merged), len(order))
        json.dump(dict(
            notes=('Solver margin against real-card simulated margin for the marginal hands of each chart, per '
                   'hand type: guard.<type>_down = how much less a marginal jam/call is worth, <type>_up = how '
                   'much more a marginal fold is worth (bb, with the standard error of that hand). opener is a '
                   'nine-handed seat name; a six-handed UTG/MP is MP+1/HJ here. See folded_cards_measure.py.'),
            deals_per_hand=parts[0]['deals_per_hand'], cells=merged), open(sys.argv[2], 'w'), separators=(',', ':'))
        print(len(merged), 'cells merged')
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
