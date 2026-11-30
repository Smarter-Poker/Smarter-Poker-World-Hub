"""Jam/fold equilibrium for an opener with exactly THREE players behind (the
cutoff), with every all-in modelled, four-way included (2026-11-30).

solver_multiway.py forces everybody to fold once two players have called. With
three players behind the opener that drops exactly one event: the button and
the small blind have both called and the big blind would call too. At 9 BB and
deeper that is under 1% of jams; at 6 BB it is 3.8%, at 4 BB 19%, at 2 BB 78%
(multiway_charts.json, not_published). This file adds the missing event, so
the cutoff subgame has nothing ignored at any depth.

WHAT IS ADDED TO solver_multiway.Solver.margins
  * The big blind's decision after TWO callers (range C2).
  * The four-way all-in in the opener's jam, the button's call and the small
    blind's overcall: wherever the truncated model paid the three-way pot
    without the big blind, the big blind's C2 hands now turn it into the
    four-way main pot plus a three-way side pot.
  * The overcall ranges are split by WHO called (C1[(i, j)]: seat j after seat
    i alone called). The truncated model shares one range between "the button
    called" and "the small blind called" for the big blind; at short stacks
    those are different spots. So every player here acts on everything he can
    see: BTN one state, SB two (nobody / BTN called), BB four.

POTS (ante a, stacks S, opener CO)
  Four-way: the big blind plays for S - a, so the main pot is 4*(S-a) + a among
  all four and a side pot of 3*a among CO, BTN and SB. Three-way without the
  big blind: 3*S + 1 + a (solver_multiway.Game.pot3).

EQUITY
  Two-way and three-way terms: unchanged (exact two-way matrix, the three-way
  Monte Carlo table). Four-way terms: a stratified sample of real deals. For
  every hand class, n deals of (a combo of that class, three other hands, a
  board), all from one deck, so card removal among the four players is exact
  by construction. Each deal stores the three other classes, the hero's
  four-way share and the hero's three-way share against the first two. The
  three other hands are exchangeable, so the same deals serve every seat.
  The sample is split in 4 replicates per seed, like the three-way table.
  As everywhere in this directory, the cards of players who FOLD are treated
  as independent of everything but the hero's own hand.

Usage:
  python3 solver_fourway.py mc4      <matrix_dir> <work_dir> <seed> [n_per_class]
  python3 solver_fourway.py solve    <matrix_dir> <work_dir> <seed> [depths]
  python3 solver_fourway.py finalize <matrix_dir> <work_dir> <out.json>
"""
import json
import os
import random
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import solver_multiway as m  # noqa: E402

N, F32, REPS = m.N, m.F32, m.REPS
TABLE, OPENER = 9, 'CO'          # three players behind: BTN, SB, BB
DEPTHS = [2, 3, 4, 5, 6, 7, 8]
PAIRS = ((0, 1), (0, 2), (1, 2))  # (first caller, overcaller) among the players behind

# THE FOLDED-CARDS GUARD. Every solver here treats the hands of players who
# fold as independent of the live hands. simcheck_fourway.py measures what
# that costs by dealing real cards: nine-handed, with UTG to HJ holding hands
# they fold, the jam and call margins of marginal hands came out LOWER than the
# solver's by up to the figures below (BB, by depth; largest shortfall among
# the non-trivial hands tested, rounded up; 7 BB was not run and takes the
# larger neighbour). Small pairs and suited connectors lose most, ace-high
# hands almost nothing. With no early folders (a four-handed table) the largest
# shortfall was 0.11 BB. So a jam or call is published as PURE only when its
# margin exceeds the guard; inside it the hand is stored as mixed and never
# asked. Folds are unaffected: the effect only makes them clearer.
GUARD_NINE_HANDED = {2: 0.85, 3: 0.45, 4: 0.40, 5: 0.40, 6: 0.45, 7: 0.50, 8: 0.50}
GUARD_NO_EARLY_FOLDERS = 0.12


# ------------------------------------------------------- four-way sampling

def share(v, others):
    """Hero's share of a pot contested with `others` (hand values)."""
    top = max(others)
    if v < top:
        return 0.0
    return 1.0 / (1 + sum(1 for o in others if o == v))


def build_mc4(matrix_dir, work_dir, seed, n_per_class=40000):
    import eval7
    classes = json.load(open(f'{matrix_dir}/classes.json'))
    idx = {c: k for k, c in enumerate(classes)}
    names = [r + s for r in m.RANKS for s in m.SUITS]
    cards = [eval7.Card(c) for c in names]
    cls_of = np.zeros((52, 52), dtype=np.uint8)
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
            cls_of[a, b] = idx[key]
    cls_of = cls_of.tolist()
    card_no = {c: i for i, c in enumerate(names)}
    combos = [[(card_no[a], card_no[b]) for a, b in m.class_combos(c)] for c in classes]
    assert n_per_class % REPS == 0
    rng = random.Random(1000 + seed)
    ev, choice, sample, deck = eval7.evaluate, rng.choice, rng.sample, range(52)
    opp = np.zeros((N, n_per_class, 3), dtype=np.uint8)
    s4 = np.zeros((N, n_per_class), dtype=F32)
    s3 = np.zeros((N, n_per_class), dtype=F32)
    t_start = time.time()
    for x in range(N):
        cx = combos[x]
        o_row, s4_row, s3_row = [], [], []
        for _ in range(n_per_class):
            h0, h1 = choice(cx)
            d = [c for c in sample(deck, 13) if c != h0 and c != h1]
            board = [cards[c] for c in d[6:11]]
            v = ev([cards[h0], cards[h1]] + board)
            v1 = ev([cards[d[0]], cards[d[1]]] + board)
            v2 = ev([cards[d[2]], cards[d[3]]] + board)
            v3 = ev([cards[d[4]], cards[d[5]]] + board)
            o_row.append((cls_of[d[0]][d[1]], cls_of[d[2]][d[3]], cls_of[d[4]][d[5]]))
            s4_row.append(share(v, (v1, v2, v3)))
            s3_row.append(share(v, (v1, v2)))
        opp[x], s4[x], s3[x] = o_row, s4_row, s3_row
        if x % 20 == 0:
            print(f'mc4 seed {seed}: class {x}/169, {time.time() - t_start:.0f}s', flush=True)
    np.savez(f'{work_dir}/mc4_seed{seed}.npz', opp=opp, s4=s4, s3=s3)
    print(f'mc4 seed {seed}: done, {N * n_per_class} deals, {time.time() - t_start:.0f}s', flush=True)


def load_mc4(work_dir, seed, replicate=None):
    d = np.load(f'{work_dir}/mc4_seed{seed}.npz')
    opp, s4, s3 = d['opp'], d['s4'], d['s3']
    if replicate is not None:
        n = opp.shape[1] // REPS
        sl = slice(replicate * n, (replicate + 1) * n)
        opp, s4, s3 = opp[:, sl], s4[:, sl], s3[:, sl]
    return dict(o1=opp[:, :, 0].astype(np.intp), o2=opp[:, :, 1].astype(np.intp),
                o3=opp[:, :, 2].astype(np.intp), s4=s4, s3=s3)


# ------------------------------------------------------------------ solver

class Solver4(m.Solver):
    """The opener-with-three-behind game, nothing truncated."""

    @staticmethod
    def pots4(g):
        """(four-way main pot, its three-way side pot, the three-way pot without the BB)."""
        assert g.k == 3 and g.behind[2] == 'BB' and g.behind[1] == 'SB' and g.bo == 0.0
        return 4 * (g.S - g.ante) + g.ante, 3 * g.ante, g.pot3(0, 1)[0]

    def contract4(self, g, mc, J, C0, C1, C2):
        """Four-way terms per hero class, from the sampled deals.
        open/btn/sb: what the big blind's call after two callers adds to the
        opener's jam, the button's call and the small blind's overcall
        (four-way payoff minus the three-way payoff it replaces).
        bb_num/bb_den: the big blind's call after two callers and how often he
        faces it. f4: probability that all three players behind call."""
        main4, side4, main3 = self.pots4(g)
        gain = mc['s4'] * F32(main4) + mc['s3'] * F32(side4 - main3)
        o1, o2, o3 = mc['o1'], mc['o2'], mc['o3']
        f = [x.astype(F32) for x in (J, C0[0], C1[(0, 1)], C2)]
        jam, btn, sb, bb = f
        p_open = btn[o1] * sb[o2] * bb[o3]
        p_bb = jam[o1] * btn[o2] * sb[o3]
        return dict(
            open=(p_open * gain).mean(1, dtype=np.float64),
            btn=(jam[o1] * sb[o2] * bb[o3] * gain).mean(1, dtype=np.float64),
            sb=(jam[o1] * btn[o2] * bb[o3] * gain).mean(1, dtype=np.float64),
            bb_num=(p_bb * (mc['s4'] * F32(main4) - F32(g.S - g.ante))).mean(1, dtype=np.float64),
            bb_den=p_bb.mean(1, dtype=np.float64),
            f4=p_open.mean(1, dtype=np.float64))

    def margins4(self, g, J, C0, C1, C2, con, q4):
        """Jam-minus-fold, and call-minus-fold at every caller state. con is
        m.Solver.contract(...); q4 is contract4(...) or None, which forces the
        big blind to fold after two callers (the truncated game)."""
        k, S, wn, we = g.k, g.S, self.wn, self.we
        one = np.ones(N)
        p0 = [wn @ c for c in C0]
        p1 = {ij: wn @ C1[ij] for ij in PAIRS}
        pJ, eJ = wn @ J, we @ J
        G = [one]
        for i in range(k):
            G.append(G[-1] * (1 - p0[i]))
        # ---- opener
        jm = g.bo + G[k] * (g.dead_total - g.bo)
        two_callers = np.zeros(N)
        for i in range(k):
            v = (we @ C0[i]) * g.pot2[i] - p0[i] * g.eff2[i]
            r = one
            for j in range(i + 1, k):
                c = C1[(i, j)]
                mW, mT, mH = (con[x][:, :, 1 + i] @ c for x in range(3))
                main, side = g.pot3(i, j)
                v = v + r * (-(mH * g.pot2[i] - mW * g.eff2[i]) + mT * main + mH * side - mW * S)
                two_callers = two_callers + G[i] * r * mW
                r = r * (1 - p1[(i, j)])
            jm = jm + G[i] * v
        if q4 is not None:
            jm = jm + q4['open']
        # ---- callers with nobody in yet
        RW, RT, RH = (con[x][:, :, 0] for x in range(3))
        safe = np.where(pJ > 1e-12, pJ, 1.0)
        cm0 = []
        for i in range(k):
            U = eJ * g.pot2[i] - pJ * g.eff2[i]
            r = one
            for j in range(i + 1, k):
                c = C1[(i, j)]
                main, side = g.pot3(i, j)
                U = U + r * (-((RH @ c) * g.pot2[i] - (RW @ c) * g.eff2[i])
                             + (RT @ c) * main + (RH @ c) * side - (RW @ c) * S)
                r = r * (1 - p1[(i, j)])
            if i == 0 and q4 is not None:
                U = U + q4['btn']
            cm0.append(np.where(pJ > 1e-12, U / safe + g.bl[i], -1.0))
        # ---- overcallers, by who called
        cm1, reach1 = {}, {}
        for (i, j) in PAIRS:
            main, _ = g.pot3(i, j)
            den = RW @ C0[i]
            num = (RT @ C0[i]) * main - den * g.cost3(j)
            if (i, j) == (0, 1) and q4 is not None:
                num = num + q4['sb']
            between = one
            for x in range(i + 1, j):
                between = between * (1 - p1[(i, x)])
            ok = den > 1e-12
            cm1[(i, j)] = np.where(ok, num / np.where(ok, den, 1.0) + g.bl[j], -1.0)
            reach1[(i, j)] = G[i] * between * den
        # ---- the big blind after two callers
        if q4 is not None:
            ok = q4['bb_den'] > 1e-12
            cm2 = np.where(ok, q4['bb_num'] / np.where(ok, q4['bb_den'], 1.0) + g.bl[2], -1.0)
            reach2, f4 = q4['bb_den'], q4['f4']
        else:
            cm2, reach2, f4 = np.full(N, -1.0), np.zeros(N), np.zeros(N)
        return dict(jm=jm, cm0=cm0, cm1=cm1, cm2=cm2, pJ=pJ, reach1=reach1, reach2=reach2,
                    two_callers=two_callers, f4=f4)

    def gains4(self, J, C0, C1, C2, mg):
        cb = self.combos

        def dev(mar, s, wgt):
            tot = float(wgt @ cb)
            if tot <= 0:
                return 0.0
            return float(((np.maximum(mar, 0) * (1 - s) + np.maximum(-mar, 0) * s) * wgt) @ cb / tot)
        out = [dev(mg['jm'], J, np.ones(N))]
        out += [dev(mg['cm0'][i], C0[i], mg['pJ']) for i in range(3)]
        out += [dev(mg['cm1'][ij], C1[ij], mg['reach1'][ij]) for ij in PAIRS]
        out.append(dev(mg['cm2'], C2, mg['reach2']))
        return out

    def shares(self, J, mg):
        """Of all jams: share called in two or more places, share called in three."""
        w = J * self.combos
        tot = float(w.sum())
        if tot <= 0:
            return 0.0, 0.0
        return float(w @ mg['two_callers'] / tot), float(w @ mg['f4'] / tot)

    def solve4(self, S, ante, tabs, mc, iters=2000, dense=40, every=8, table=TABLE, opener=OPENER):
        g = m.Game(table, opener, S, ante)
        J = np.zeros(N)
        J[[self.idx['AA'], self.idx['KK'], self.idx['QQ'], self.idx['AKs']]] = 1.0
        C0 = [np.zeros(N) for _ in range(3)]
        for c in C0:
            c[[self.idx['AA'], self.idx['KK']]] = 1.0
        C1 = {ij: np.zeros(N) for ij in PAIRS}
        C2 = np.zeros(N)
        con = q4 = None
        for t in range(1, iters + 1):
            if t <= dense or t % every == 0:
                con = self.contract(tabs, J, C0)
                q4 = self.contract4(g, mc, J, C0, C1, C2) if mc is not None else None
            mg = self.margins4(g, J, C0, C1, C2, con, q4)
            a = 2.0 / (t + 2.0)
            J = (1 - a) * J + a * (mg['jm'] > 0)
            for i in range(3):
                C0[i] = (1 - a) * C0[i] + a * (mg['cm0'][i] > 0)
            for ij in PAIRS:
                C1[ij] = (1 - a) * C1[ij] + a * (mg['cm1'][ij] > 0)
            if mc is not None:
                C2 = (1 - a) * C2 + a * (mg['cm2'] > 0)
        con = self.contract(tabs, J, C0)
        q4 = self.contract4(g, mc, J, C0, C1, C2) if mc is not None else None
        mg = self.margins4(g, J, C0, C1, C2, con, q4)
        return dict(game=g, J=J, C0=C0, C1=C1, C2=C2, mg=mg,
                    gain=max(self.gains4(J, C0, C1, C2, mg)), shares=self.shares(J, mg))


# --------------------------------------------------------------------- CLI

def cmd_solve(matrix_dir, work_dir, seed, depths=None):
    sv = Solver4(matrix_dir)
    tabs = m.load_tables(work_dir, [seed])
    mc = load_mc4(work_dir, seed)
    out = {}
    t_start = time.time()
    for S in depths or DEPTHS:
        r = sv.solve4(S, 1.0, tabs, mc)
        out[f'{S}|J'] = r['J']
        out[f'{S}|C0'] = np.array(r['C0'])
        out[f'{S}|C1'] = np.array([r['C1'][ij] for ij in PAIRS])
        out[f'{S}|C2'] = r['C2']
        out[f'{S}|info'] = np.array([r['gain'], r['shares'][0], r['shares'][1]])
        print(f"[four-way seed {seed}] S={S}: {OPENER} jams {sv.pct(r['J']):.1f}%, calls "
              + ', '.join(f"{p} {sv.pct(c):.1f}%" for p, c in zip(r['game'].behind, r['C0']))
              + f", BB after two callers {sv.pct(r['C2']):.1f}%, gain {r['gain']:.5f}, "
              f"two callers {r['shares'][0] * 100:.1f}%, four-way {r['shares'][1] * 100:.2f}% "
              f"({time.time() - t_start:.0f}s)", flush=True)
        np.savez(f'{work_dir}/sol4_seed{seed}.npz', **out)


def btn_guard(sv, work_dir, seeds=(1, 2)):
    """The same guard for the blinds' calls against a BUTTON jam, whose charts
    live in multiway_charts.json: '<table>|<depth>|<seat>' -> hands that call
    with a margin inside the guard. Needs sol_<table>_seed<n>.npz in work_dir."""
    tabs = m.load_tables(work_dir, list(seeds))
    out = {}
    for table, depths in ((9, range(2, 8)), (3, range(2, 6))):
        sols = [np.load(f'{work_dir}/sol_{table}_seed{s}.npz') for s in seeds]
        for S in depths:
            key = f'{S}|BTN'
            J = (sols[0][key + '|J'] + sols[1][key + '|J']) / 2
            C0 = list((sols[0][key + '|C0'] + sols[1][key + '|C0']) / 2)
            C1 = list((sols[0][key + '|C1'] + sols[1][key + '|C1']) / 2)
            g = m.Game(table, 'BTN', S, 1.0)
            mg = sv.margins(g, J, C0, C1, sv.contract(tabs, J, C0))
            guard = GUARD_NINE_HANDED[S] if table == 9 else GUARD_NO_EARLY_FOLDERS
            for i, pos in enumerate(g.behind):
                out[f'{table}|{S}|{pos}'] = [sv.classes[h] for h in range(N) if 0 < mg['cm0'][i][h] <= guard]
    return out


def cmd_finalize(matrix_dir, work_dir, out_path, seeds=(1, 2)):
    sv = Solver4(matrix_dir)
    reps = [(m.load_tables(work_dir, None, replicate=(s, r)), load_mc4(work_dir, s, r))
            for s in seeds for r in range(REPS)]
    nrep = len(reps)
    sols = [np.load(f'{work_dir}/sol4_seed{s}.npz') for s in seeds]
    depths = sorted({int(k.split('|')[0]) for k in sols[0].files} & {int(k.split('|')[0]) for k in sols[1].files})
    charts = []
    stat = dict(depths=depths, worst_gain=0.0, worst_gain_c2=0.0, worst_gain_seed=0.0, pure=0, mixed=0,
                charts=0, max_se=0.0, c2_swing=0.0, c2_demoted=0, guard_demoted=0)
    for S in depths:
        g = m.Game(TABLE, OPENER, S, 1.0)
        Js = [s[f'{S}|J'] for s in sols]
        C0s = [s[f'{S}|C0'] for s in sols]
        J = (Js[0] + Js[1]) / 2
        C0 = list((C0s[0] + C0s[1]) / 2)
        C1 = {ij: (sols[0][f'{S}|C1'][n] + sols[1][f'{S}|C1'][n]) / 2 for n, ij in enumerate(PAIRS)}
        C2 = (sols[0][f'{S}|C2'] + sols[1][f'{S}|C2']) / 2
        per = [sv.margins4(g, J, C0, C1, C2, sv.contract(t, J, C0), sv.contract4(g, mc, J, C0, C1, C2))
               for t, mc in reps]
        mean = {name: np.mean([p[name] for p in per], axis=0)
                for name in ('jm', 'pJ', 'cm2', 'reach2', 'two_callers', 'f4')}
        mean['cm0'] = [np.mean([p['cm0'][i] for p in per], axis=0) for i in range(3)]
        for name in ('cm1', 'reach1'):
            mean[name] = {ij: np.mean([p[name][ij] for p in per], axis=0) for ij in PAIRS}
        gains = sv.gains4(J, C0, C1, C2, mean)
        gain, gain_c2 = max(gains[:-1]), gains[-1]
        seed_gain = max(float(s[f'{S}|info'][0]) for s in sols)
        two, four = sv.shares(J, mean)
        # The big blind's range after two callers is the one thing the sampled
        # deals pin down least: his unsettled hands are played both ways here,
        # all called and all folded, and a published hand must keep its sign
        # under both.
        C2s = [s[f'{S}|C2'] for s in sols]
        se2 = np.std([p['cm2'] for p in per], axis=0, ddof=1) / nrep ** 0.5
        settled = ((np.minimum(*C2s) >= 0.98) | (np.maximum(*C2s) <= 0.02)) & (np.abs(mean['cm2']) > 3 * se2)
        swing = []
        for fill in (0.0, 1.0):
            alt = np.where(settled, C2, fill)
            alt_per = [sv.margins4(g, J, C0, C1, alt, sv.contract(t, J, C0), sv.contract4(g, mc, J, C0, C1, alt))
                       for t, mc in reps]
            swing.append([np.mean([p['jm'] for p in alt_per], axis=0)]
                         + [np.mean([p['cm0'][i] for p in alt_per], axis=0) for i in range(3)])
        nodes = [('fold_to_hero', OPENER, J, Js, mean['jm'],
                  np.std([p['jm'] for p in per], axis=0, ddof=1) / nrep ** 0.5)]
        for i, pos in enumerate(g.behind):
            nodes.append((f'facing_jam:{OPENER}', pos, C0[i], [c[i] for c in C0s], mean['cm0'][i],
                          np.std([p['cm0'][i] for p in per], axis=0, ddof=1) / nrep ** 0.5))
        for which, (node, pos, f, fs, mar, se) in enumerate(nodes):
            pure_play, mixed, folds = [], {}, []
            m_lo, m_hi = swing[0][which], swing[1][which]
            stat['c2_swing'] = max(stat['c2_swing'], float(np.abs(m_hi - m_lo).max()))
            for h in range(N):
                lo = all(x[h] <= 0.02 for x in fs)
                hi = all(x[h] >= 0.98 for x in fs)
                clear = abs(mar[h]) > 3 * se[h] and ((hi and mar[h] > 0) or (lo and mar[h] < 0))
                if clear and (m_lo[h] > 0) != (m_hi[h] > 0):
                    clear = False
                    stat['c2_demoted'] += 1
                if clear and hi and min(mar[h], m_lo[h], m_hi[h]) <= GUARD_NINE_HANDED[S]:
                    clear = False
                    stat['guard_demoted'] += 1
                if clear and hi:
                    pure_play.append(sv.classes[h])
                elif clear and lo:
                    folds.append(h)
                else:
                    mixed[sv.classes[h]] = round(float(f[h]), 3)
            folds.sort(key=lambda h: -mar[h])
            near = [sv.classes[h] for h in folds[:max(12, min(40, round(len(pure_play) * 0.6)))]]
            charts.append(dict(table_size=TABLE, stack_depth=S, hero_position=pos, node=node,
                               pct=round(sv.pct(f), 1), gain_bb=round(gain, 5),
                               gain_bb_after_two_callers=round(gain_c2, 5),
                               bb_unsettled_after_two_callers=int((~settled).sum()), trunc=0.0,
                               two_callers=round(two, 4), four_way=round(four, 4),
                               max_se_bb=round(float(se.max()), 5),
                               play=','.join(pure_play), mixed=mixed, near_folds=','.join(near)))
            stat['pure'] += N - len(mixed)
            stat['mixed'] += len(mixed)
            stat['charts'] += 1
            stat['max_se'] = max(stat['max_se'], float(se.max()))
        stat['worst_gain'] = max(stat['worst_gain'], gain)
        stat['worst_gain_c2'] = max(stat['worst_gain_c2'], gain_c2)
        stat['worst_gain_seed'] = max(stat['worst_gain_seed'], seed_gain)
        print(f'S={S}: gain {gain:.5f}, big blind after two callers {gain_c2:.5f} with '
              f'{int((~settled).sum())} unsettled hands (seed {seed_gain:.5f}), two callers {two * 100:.1f}%, '
              f'four-way {four * 100:.2f}%', flush=True)
    doc = dict(
        model='jam_fold_nash_chip_ev_fourway_bb_ante_v1', ante_bb=1.0, opener=OPENER,
        notes=('Cutoff first-in subgame (three players behind), jam-or-fold, chip EV, equal stacks, '
               '1 BB big-blind ante. Nothing is truncated: four-way all-ins are modelled from sampled '
               'deals and every caller acts on exactly who has called. Same chart fields as '
               'multiway_charts.json; four_way = share of jams called by all three players; trunc is 0 '
               'because no caller is ignored. Folded hands are treated as independent of the live hands. '
               'gain_bb = largest deviation gain per decision over the jam, the three first calls and the '
               'three overcalls. gain_bb_after_two_callers = the same for the big blind after two callers, '
               'a rare node the sampled deals pin down least; his unsettled hands there were played all-call '
               'and all-fold, and a hand whose sign changed between the two is stored as mixed '
               '(summary.c2_demoted; summary.c2_swing = largest margin change in BB).'),
        guard_bb=dict(nine_handed={str(k): v for k, v in GUARD_NINE_HANDED.items()},
                      no_early_folders=GUARD_NO_EARLY_FOLDERS),
        btn_guard=btn_guard(sv, work_dir, seeds),
        deals_per_class_per_seed=int(np.load(f'{work_dir}/mc4_seed{seeds[0]}.npz')['s4'].shape[1]),
        summary=stat, charts=charts)
    json.dump(doc, open(out_path, 'w'), separators=(',', ':'))
    print(json.dumps(stat))
    print(f'saved {len(charts)} charts, {os.path.getsize(out_path)} bytes')


def main():
    cmd, matrix_dir, work_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    rest = sys.argv[4:]
    if cmd == 'mc4':
        build_mc4(matrix_dir, work_dir, int(rest[0]), int(rest[1]) if len(rest) > 1 else 40000)
    elif cmd == 'solve':
        cmd_solve(matrix_dir, work_dir, int(rest[0]),
                  [int(x) for x in rest[1].split(',')] if len(rest) > 1 else None)
    elif cmd == 'finalize':
        cmd_finalize(matrix_dir, work_dir, rest[0])
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
