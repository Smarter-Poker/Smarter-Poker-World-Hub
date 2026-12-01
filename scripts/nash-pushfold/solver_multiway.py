"""Jam/fold equilibrium with overcalls and real three-way equity (2026-11-29).

solver_v2.py is exact for blind versus blind and wrong for every seat with two
or more players behind, because its first caller closes the action. This file
solves the game where a later player may overcall.

THE GAME
  Equal stacks S (quoted before posting). The BB posts a 1 BB ante first, then
  the blind, so the BB plays for S - ante. Action folds to the opener, who jams
  or folds. Each later player in turn calls all-in or folds, knowing whether
  somebody has already called. Chip EV, no rake, no ICM.
  Strategies per (table, depth, opener seat):
    J        opener jams
    C0[i]    seat i calls with NO prior caller
    C1[j]    seat j calls with ONE prior caller (conditioned on the opener seat
             and on there being one caller, not on which seat that caller is)
  TRUNCATION: after two callers every remaining player is FORCED TO FOLD
  (four-way all-ins are not modelled). 3-max has only two players behind the
  button, so nothing is truncated there. For 6-max and 9-max the probability
  that a third player would have called (using his C1 range as the proxy) is
  measured per opener and stored as `trunc`; a subgame is published only when
  that is under 1% of jams.

POTS
  Two-way against seat Q: eff = S - ante if Q is the BB else S; the pot is
  2*eff + every blind/ante of a player not in the hand. Three-way without the
  BB: 3*S + dead. Three-way with the BB: main pot 3*(S-ante) + dead among all
  three, plus a side pot of 2*ante between the other two.

EQUITY
  Two-way: the 169x169 matrix from eqmatrix.py with exact pair card removal.
  Three-way: a Monte Carlo table over hand-class triples (eval7). Each sample
  draws concrete non-overlapping combos for the three classes and a board, and
  records the three-way share of each hand AND the heads-up share of each pair
  on that same board (the side pot, and the exact two-way result when the third
  player folds). Triples are weighted by the exact number of non-overlapping
  combo triples (W3), so card removal among the players who put chips in is
  exact. The cards of players who fold are treated as independent of everything
  but the hero's own hand (the usual push/fold approximation, same as v2).
  The Monte Carlo runs in 8 independent replicates (2 seeds x 4); the standard
  error of every decision margin is the spread of that margin over the 8.

SOLVING
  Fictitious play (best response to the running average). The three-way tensor
  contractions are refreshed every few iterations, the two-way terms every
  iteration; the final margins and deviation gains use fresh contractions.
  The game is solved once per seed on that seed's own equity table. A hand is
  PURE only if its frequency is >= 0.98 or <= 0.02 in both seeds and its
  margin is more than 3 standard errors from zero; otherwise it is stored as
  mixed/unstable.

LIMITS - READ BEFORE USING A CHART
  * This is the equilibrium of the JAM-OR-FOLD game. It is a reasonable
    stand-in for full strategy at short stacks (roughly 10 BB and under, where
    a raise commits the stack anyway; arguable up to about 12-13 BB). At 15 BB
    and deeper real play includes non-all-in raises, and a caller could
    re-raise or flat. There the chart answers "is jamming better than
    folding", NOT "is jamming the best play".
  * Chip EV only: no ICM, no bounty, no rake.
  * Callers may not flat or re-jam over a caller for a side pot beyond what is
    described above; with equal stacks a call is all-in.

Usage:
  python3 solver_multiway.py w3       <matrix_dir> <work_dir>
  python3 solver_multiway.py mc       <matrix_dir> <work_dir> <seed>
  python3 solver_multiway.py solve    <matrix_dir> <work_dir> <seed> <tables> [depths]
  python3 solver_multiway.py validate <matrix_dir> <work_dir>
  python3 solver_multiway.py finalize <matrix_dir> <work_dir> <out.json> <tables>
"""
import itertools
import json
import os
import random
import sys
import time

import numpy as np

N = 169
RANKS = 'AKQJT98765432'
SUITS = 'shdc'
SEATS = {
    2: ['SB', 'BB'],
    3: ['BTN', 'SB', 'BB'],
    6: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'],
    9: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
}
DEPTHS = list(range(2, 21)) + [25]
BLIND = {'SB': 0.5, 'BB': 1.0}
PAIRS2 = 1225.0          # C(50,2)
PAIRS3 = 1225.0 * 1128.0  # C(50,2) * C(48,2)
REPS = 4                 # Monte Carlo replicates per seed
F32 = np.float32


def blind(pos):
    return BLIND.get(pos, 0.0)


# ---------------------------------------------------------------- the pots

class Game:
    """Pot accounting for one opener seat. Everything is in big blinds."""

    def __init__(self, table, opener, S, ante):
        order = SEATS[table]
        self.table, self.opener, self.S, self.ante = table, opener, float(S), float(ante)
        self.behind = order[order.index(opener) + 1:]
        self.k = len(self.behind)
        self.bo = blind(opener)
        self.bl = [blind(p) for p in self.behind]
        self.dead_total = 1.5 + self.ante
        # two-way against behind[i]
        self.eff2 = [self.S - self.ante if p == 'BB' else self.S for p in self.behind]
        self.pot2 = [2 * e + self.dead_total - self.bo - b for e, b in zip(self.eff2, self.bl)]

    def pot3(self, i, j):
        """Opener + behind[i] + behind[j] (i < j) all-in: (main pot, side pot).
        The side pot is contested by the opener and behind[i] only."""
        if self.behind[j] != 'BB':
            return 3 * self.S + self.dead_total - self.bo - self.bl[i] - self.bl[j], 0.0
        return 3 * (self.S - self.ante) + self.ante + 0.5 - self.bo - self.bl[i], 2 * self.ante

    def cost3(self, j):
        """Chips behind[j] risks as the overcaller."""
        return self.S - self.ante if self.behind[j] == 'BB' else self.S


# ------------------------------------------------------------ hand classes

def class_list():
    out = []
    for i, r1 in enumerate(RANKS):
        for j, r2 in enumerate(RANKS):
            out.append(r1 + r2 if i == j else (r1 + r2 + 's' if i < j else r2 + r1 + 'o'))
    return sorted(set(out), key=lambda c: (RANKS.index(c[0]), RANKS.index(c[1]), c[2:]))


def class_combos(cls):
    r1, r2 = cls[0], cls[1]
    if len(cls) == 2:
        return [(r1 + a, r2 + b) for a, b in itertools.combinations(SUITS, 2)]
    if cls[2] == 's':
        return [(r1 + a, r2 + a) for a in SUITS]
    return [(r1 + a, r2 + b) for a in SUITS for b in SUITS if a != b]


def _combo_tables(classes):
    cards = [r + s for r in RANKS for s in SUITS]
    cidx = {c: i for i, c in enumerate(cards)}
    combos, owner = [], []
    for k, cls in enumerate(classes):
        for a, b in class_combos(cls):
            combos.append((cidx[a], cidx[b]))
            owner.append(k)
    n = len(combos)
    mask = np.zeros((n, 52), dtype=F32)
    for i, (a, b) in enumerate(combos):
        mask[i, a] = mask[i, b] = 1
    D = ((mask @ mask.T) == 0).astype(F32)          # 1 when two combos share no card
    G = np.zeros((n, len(classes)), dtype=F32)
    G[np.arange(n), owner] = 1
    first = [owner.index(k) for k in range(len(classes))]
    return D, G, first


def w3_row(classes, x, tabs=None):
    """Exact count of non-overlapping (y-combo, z-combo) pairs, per class pair,
    given one concrete combo of class x. Sums to C(50,2)*C(48,2)."""
    D, G, first = tabs or _combo_tables(classes)
    v = D[first[x]]
    return (G.T * v) @ D @ (G * v[:, None])


def build_w3(classes):
    tabs = _combo_tables(classes)
    return np.stack([w3_row(classes, x, tabs) for x in range(len(classes))]).astype(F32)


# ------------------------------------------------------ three-way sampling

def make_deck():
    import eval7
    return [eval7.Card(r + s) for r in RANKS for s in SUITS]


def card_combos(classes):
    import eval7
    return [[[eval7.Card(a), eval7.Card(b)] for a, b in class_combos(c)] for c in classes]


def sample_cell(ca, cb, cc, nsuit, ndraw, rng, deck, ev):
    """Deal classes (a, b, c) nsuit times with fresh suits, 4*ndraw boards each.
    Returns sums of: a's 3-way share, b's 3-way share, a-vs-b, a-vs-c, b-vs-c
    heads-up shares on the same boards, and the number of boards."""
    t0 = t1 = h01 = h02 = h12 = 0.0
    n = 0
    choice, sample = rng.choice, rng.sample
    for _ in range(nsuit):
        while True:
            h0, h1, h2 = choice(ca), choice(cb), choice(cc)
            dead = {h0[0], h0[1], h1[0], h1[1], h2[0], h2[1]}
            if len(dead) == 6:
                break
        rem = [c for c in deck if c not in dead]
        for _ in range(ndraw):
            s = sample(rem, 20)
            for q in (0, 5, 10, 15):
                b = s[q:q + 5]
                v0, v1, v2 = ev(h0 + b), ev(h1 + b), ev(h2 + b)
                n += 1
                if v0 > v1:
                    h01 += 1
                elif v0 == v1:
                    h01 += 0.5
                if v0 > v2:
                    h02 += 1
                elif v0 == v2:
                    h02 += 0.5
                if v1 > v2:
                    h12 += 1
                elif v1 == v2:
                    h12 += 0.5
                m = v0 if v0 > v1 else v1
                if v2 > m:
                    continue
                w0, w1 = v0 == m, v1 == m
                if v2 < m:
                    if w0 and w1:
                        t0 += 0.5
                        t1 += 0.5
                    elif w0:
                        t0 += 1
                    else:
                        t1 += 1
                else:
                    sh = 1.0 / (1 + w0 + w1)
                    if w0:
                        t0 += sh
                    if w1:
                        t1 += sh
    return t0, t1, h01, h02, h12, n


def build_mc(matrix_dir, work_dir, seed, ndraw=3, mult_high=4):
    """Monte Carlo over every unordered class triple. Triples with at least two
    hands from the stronger half of the classes get mult_high times the boards,
    because those are the triples that occur in jam/call/overcall pots."""
    import eval7
    classes = json.load(open(f'{matrix_dir}/classes.json'))
    eq, w = np.load(f'{matrix_dir}/eq169.npy'), np.load(f'{matrix_dir}/w169.npy')
    w3 = np.load(f'{work_dir}/w3.npy')
    strength = (w * eq).sum(1)
    hi = strength >= np.median(strength)
    combos, deck, ev = card_combos(classes), make_deck(), eval7.evaluate
    rng = random.Random(seed)
    cells, sums, cnt = [], [], []
    t_start = time.time()
    for i in range(N):
        for j in range(i, N):
            for k in range(j, N):
                if w3[i, j, k] == 0:
                    continue
                ns = mult_high if int(hi[i]) + int(hi[j]) + int(hi[k]) >= 2 else 1
                row = []
                for _ in range(REPS):
                    r = sample_cell(combos[i], combos[j], combos[k], ns, ndraw, rng, deck, ev)
                    row.append(r[:5])
                cells.append((i, j, k))
                sums.append(row)
                cnt.append(r[5])
        if i % 10 == 0:
            print(f'seed {seed}: class {i}/169, {len(cells)} cells, {time.time() - t_start:.0f}s', flush=True)
    np.savez(f'{work_dir}/mc_seed{seed}.npz', cells=np.array(cells, dtype=np.int16),
             sums=np.array(sums, dtype=F32), cnt=np.array(cnt, dtype=np.int32))
    print(f'seed {seed}: done, {int(np.sum(cnt)) * REPS} boards, {time.time() - t_start:.0f}s', flush=True)


def tensors_from_cells(cells, sums, cnt, w3n):
    """(cells, per-cell sums over `cnt` boards) -> the three tensors the solver
    contracts, each flattened to (N*N, N) so the LAST index is contracted:
      W[x, y, z]  probability weight of (y, z) given hero x          (exact)
      T[x, y, z]  W * hero's three-way share against y and z
      H[x, d, o]  W * hero's heads-up share against o with d's cards dead
    """
    c = cells.astype(np.int64)
    n = cnt.astype(np.float64)
    t = [sums[:, 0] / n, sums[:, 1] / n]
    t.append(1.0 - t[0] - t[1])
    h = {(0, 1): sums[:, 2] / n, (0, 2): sums[:, 3] / n, (1, 2): sums[:, 4] / n}
    for (p, r) in list(h):
        h[(r, p)] = 1.0 - h[(p, r)]
    T = np.zeros((N, N, N))
    H = np.zeros((N, N, N))
    K = np.zeros((N, N, N))
    for p, q, r in itertools.permutations(range(3)):
        idx = (c[:, p], c[:, q], c[:, r])
        np.add.at(T, idx, t[p])
        np.add.at(H, idx, h[(p, r)])
        np.add.at(K, idx, 1.0)
    K[K == 0] = 1.0
    T /= K
    H /= K
    return (w3n.reshape(N * N, N).astype(F32),
            (w3n * T).reshape(N * N, N).astype(F32),
            (w3n * H).reshape(N * N, N).astype(F32))


def load_tables(work_dir, seeds, replicate=None):
    """Tensors pooled over `seeds`; replicate=(seed, r) selects one replicate."""
    w3n = np.load(f'{work_dir}/w3.npy').astype(np.float64) / PAIRS3
    if replicate is not None:
        d = np.load(f'{work_dir}/mc_seed{replicate[0]}.npz')
        return tensors_from_cells(d['cells'], d['sums'][:, replicate[1], :], d['cnt'], w3n)
    cells = total = None
    k = 0
    for s in seeds:
        d = np.load(f'{work_dir}/mc_seed{s}.npz')
        cells = d['cells']
        part = d['sums'].sum(1)
        total = part if total is None else total + part
        k += REPS
        cnt = d['cnt']
    return tensors_from_cells(cells, total, cnt * k, w3n)


# ------------------------------------------------------------------ solver

class Solver:
    def __init__(self, matrix_dir):
        self.eq = np.load(f'{matrix_dir}/eq169.npy')
        self.w = np.load(f'{matrix_dir}/w169.npy')
        self.classes = json.load(open(f'{matrix_dir}/classes.json'))
        self.idx = {c: k for k, c in enumerate(self.classes)}
        self.combos = np.array([6 if len(c) == 2 else (4 if c.endswith('s') else 12) for c in self.classes], dtype=float)
        self.wn = self.w / PAIRS2            # P(opponent holds class b | hero a)
        self.we = self.wn * self.eq

    @staticmethod
    def contract(tabs, J, C0):
        """Contract each tensor with the opener's range (slot 0) and with each
        first-caller range except the last seat's (slots 1..k-1)."""
        k = len(C0)
        V = np.stack([J] + list(C0[:k - 1]), axis=1).astype(F32)
        return [(M @ V).reshape(N, N, k).astype(np.float64) for M in tabs]

    def margins(self, g, J, C0, C1, con):
        """Jam-minus-fold for the opener, call-minus-fold for every caller node
        (conditional on that node being reached), plus reach weights and the
        truncation proxy. con=None switches every three-way term off."""
        k, S, wn, we = g.k, g.S, self.wn, self.we
        one = np.ones(N)
        p0 = [wn @ c for c in C0]
        p1 = [wn @ c for c in C1]
        pJ, eJ = wn @ J, we @ J
        C1M = np.stack(C1, axis=1)
        C0M = np.stack(C0, axis=1)
        G = [one]
        for i in range(k):
            G.append(G[-1] * (1 - p0[i]))
        suf = [one] * k                      # P(nobody after j calls with C1)
        for j in range(k - 2, -1, -1):
            suf[j] = suf[j + 1] * (1 - p1[j + 1])
        three = con is not None and k >= 2
        # ---- opener
        jm = g.bo + G[k] * (g.dead_total - g.bo)
        m2 = np.zeros(N)
        m3p = np.zeros(N)
        for i in range(k):
            v = (we @ C0[i]) * g.pot2[i] - p0[i] * g.eff2[i]
            if three and i < k - 1:
                mW, mT, mH = (con[x][:, :, 1 + i] @ C1M for x in range(3))
                r = one
                for j in range(i + 1, k):
                    main, side = g.pot3(i, j)
                    v = v + r * (-(mH[:, j] * g.pot2[i] - mW[:, j] * g.eff2[i])
                                 + mT[:, j] * main + mH[:, j] * side - mW[:, j] * S)
                    m2 = m2 + G[i] * r * mW[:, j]
                    m3p = m3p + G[i] * r * mW[:, j] * (1 - suf[j])
                    r = r * (1 - p1[j])
            jm = jm + G[i] * v
        # ---- first callers
        if three:
            RW, RT, RH = (con[x][:, :, 0] for x in range(3))
            rW1, rT1, rH1 = RW @ C1M, RT @ C1M, RH @ C1M
            rW0, rT0 = RW @ C0M, RT @ C0M
        cm0 = []
        safe = np.where(pJ > 1e-12, pJ, 1.0)
        for i in range(k):
            U = eJ * g.pot2[i] - pJ * g.eff2[i]
            if three and i < k - 1:
                r = one
                for j in range(i + 1, k):
                    main, side = g.pot3(i, j)
                    U = U + r * (-(rH1[:, j] * g.pot2[i] - rW1[:, j] * g.eff2[i])
                                 + rT1[:, j] * main + rH1[:, j] * side - rW1[:, j] * S)
                    r = r * (1 - p1[j])
            cm0.append(np.where(pJ > 1e-12, U / safe + g.bl[i], -1.0))
        # ---- overcallers
        cm1 = [np.full(N, -1.0)] * k
        reach1 = [np.zeros(N)] * k
        if three:
            for j in range(1, k):
                num = np.zeros(N)
                den = np.zeros(N)
                r = one
                for i in range(j - 1, -1, -1):
                    main, _ = g.pot3(i, j)
                    wgt = G[i] * r
                    num = num + wgt * (rT0[:, i] * main - rW0[:, i] * g.cost3(j))
                    den = den + wgt * rW0[:, i]
                    r = r * (1 - p1[i])
                ok = den > 1e-12
                cm1[j] = np.where(ok, num / np.where(ok, den, 1.0) + g.bl[j], -1.0)
                reach1[j] = den
        return dict(jm=jm, cm0=cm0, cm1=cm1, pJ=pJ, reach1=reach1, m2=m2, m3p=m3p)

    def gains(self, g, J, C0, C1, mg, overcalls=True):
        """Largest gain any player gets by deviating, in BB per time his
        decision arises. Zero is an exact equilibrium of the modelled game."""
        cb = self.combos

        def dev(m, s, wgt):
            tot = float(wgt @ cb)
            if tot <= 0:
                return 0.0
            return float(((np.maximum(m, 0) * (1 - s) + np.maximum(-m, 0) * s) * wgt) @ cb / tot)
        out = [dev(mg['jm'], J, np.ones(N))]
        out += [dev(mg['cm0'][i], C0[i], mg['pJ']) for i in range(g.k)]
        if overcalls:
            out += [dev(mg['cm1'][j], C1[j], mg['reach1'][j]) for j in range(1, g.k)]
        return out

    def trunc(self, J, mg):
        """Of all jams: share called in two places, and the share where a third
        player would also have called (C1 range as proxy) - what is ignored."""
        tot = float((J * self.combos).sum())
        if tot <= 0:
            return 0.0, 0.0
        return (float((J * self.combos) @ mg['m2'] / tot), float((J * self.combos) @ mg['m3p'] / tot))

    def solve(self, table, opener, S, ante, tabs=None, iters=1200, overcalls=True, dense=40, every=8):
        g = Game(table, opener, S, ante)
        k = g.k
        J = np.zeros(N)
        J[[self.idx['AA'], self.idx['KK'], self.idx['QQ'], self.idx['AKs']]] = 1.0
        C0 = [np.zeros(N) for _ in range(k)]
        C1 = [np.zeros(N) for _ in range(k)]
        for c in C0:
            c[[self.idx['AA'], self.idx['KK']]] = 1.0
        use3 = overcalls and tabs is not None and k >= 2
        con = None
        for t in range(1, iters + 1):
            if use3 and (t <= dense or t % every == 0):
                con = self.contract(tabs, J, C0)
            mg = self.margins(g, J, C0, C1, con)
            a = 2.0 / (t + 2.0)
            J = (1 - a) * J + a * (mg['jm'] > 0)
            for i in range(k):
                C0[i] = (1 - a) * C0[i] + a * (mg['cm0'][i] > 0)
            if use3:
                for j in range(1, k):
                    C1[j] = (1 - a) * C1[j] + a * (mg['cm1'][j] > 0)
        if use3:
            con = self.contract(tabs, J, C0)
        mg = self.margins(g, J, C0, C1, con)
        return dict(game=g, J=J, C0=C0, C1=C1, mg=mg, gain=max(self.gains(g, J, C0, C1, mg, use3)),
                    trunc=self.trunc(J, mg))

    def pct(self, strat):
        return float((strat * self.combos).sum() / 1326 * 100)


# --------------------------------------------------------------------- CLI

def cmd_w3(matrix_dir, work_dir):
    classes = json.load(open(f'{matrix_dir}/classes.json'))
    assert classes == class_list()
    t = time.time()
    w3 = build_w3(classes)
    assert abs(w3.sum(axis=(1, 2)) - PAIRS3).max() < 1
    np.save(f'{work_dir}/w3.npy', w3)
    print(f'w3 saved, {time.time() - t:.0f}s')


def cmd_solve(matrix_dir, work_dir, seed, tables, depths=None):
    sv = Solver(matrix_dir)
    tabs = load_tables(work_dir, [seed])
    depths = depths or DEPTHS
    for table in tables:
        iters = {3: 2000, 6: 1500, 9: 1000}[table]
        out = {}
        t_start = time.time()
        for S in depths:
            line = []
            for opener in SEATS[table][:-1]:
                r = sv.solve(table, opener, S, 1.0, tabs, iters=iters)
                key = f'{S}|{opener}'
                out[key + '|J'] = r['J']
                out[key + '|C0'] = np.array(r['C0'])
                out[key + '|C1'] = np.array(r['C1'])
                out[key + '|info'] = np.array([r['gain'], r['trunc'][0], r['trunc'][1]])
                line.append(f"{opener} {sv.pct(r['J']):.1f}% g{r['gain']:.4f} t{r['trunc'][1] * 100:.2f}%")
            print(f'[{table}-max seed {seed}] S={S}: ' + ', '.join(line) + f' ({time.time() - t_start:.0f}s)', flush=True)
            np.savez(f'{work_dir}/sol_{table}_seed{seed}.npz', **out)


def cmd_validate(matrix_dir, work_dir):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import solver_v2
    sv, v2 = Solver(matrix_dir), solver_v2.Solver(matrix_dir)
    print('(a) blind versus blind, 10 BB, 3000 iterations')
    for ante in (1.0, 0.0):
        r = sv.solve(2, 'SB', 10, ante, None, iters=3000)
        J2, C2 = v2.solve(2, 'SB', 10, ante)[:2]
        print(f"  ante {ante}: multiway SB {sv.pct(r['J']):.2f}% BB {sv.pct(r['C0'][0]):.2f}% | "
              f"solver_v2 SB {v2.pct(J2):.2f}% BB {v2.pct(C2[0]):.2f}% | gain {r['gain']:.5f}")
    print('(b) 6-max, 10 BB, ante 0, overcalls disabled, 3000 iterations')
    for pos in ['UTG', 'MP', 'CO', 'BTN']:
        r = sv.solve(6, pos, 10, 0.0, None, iters=3000, overcalls=False)
        J2 = v2.solve(6, pos, 10, 0.0)[0]
        print(f"  {pos}: multiway {sv.pct(r['J']):.2f}% | solver_v2 {v2.pct(J2):.2f}% | "
              f"max |diff| per hand {np.abs(r['J'] - J2).max():.4f}")


def cmd_finalize(matrix_dir, work_dir, out_path, tables, seeds=(1, 2)):
    sv = Solver(matrix_dir)
    reps = [load_tables(work_dir, None, replicate=(s, r)) for s in seeds for r in range(REPS)]
    nrep = len(reps)
    charts, skipped, summary = [], [], {}
    for table in tables:
        sols = [np.load(f'{work_dir}/sol_{table}_seed{s}.npz') for s in seeds]
        depths = sorted({int(k.split('|')[0]) for k in sols[0].files} & {int(k.split('|')[0]) for k in sols[1].files})
        stat = dict(depths=depths, worst_gain=0.0, pure=0, mixed=0, charts=0, worst_trunc=0.0,
                    max_se=0.0, worst_gain_seed=0.0)
        for S in depths:
            for opener in SEATS[table][:-1]:
                key = f'{S}|{opener}'
                g = Game(table, opener, S, 1.0)
                Js = [s[key + '|J'] for s in sols]
                C0s = [s[key + '|C0'] for s in sols]
                C1s = [s[key + '|C1'] for s in sols]
                J = (Js[0] + Js[1]) / 2
                C0 = list((C0s[0] + C0s[1]) / 2)
                C1 = list((C1s[0] + C1s[1]) / 2)
                per = [sv.margins(g, J, C0, C1, sv.contract(t, J, C0) if g.k >= 2 else None) for t in reps]
                mean = {}
                for name in ('jm', 'pJ', 'm2', 'm3p'):
                    mean[name] = np.mean([p[name] for p in per], axis=0)
                for name in ('cm0', 'cm1', 'reach1'):
                    mean[name] = [np.mean([p[name][i] for p in per], axis=0) for i in range(g.k)]
                gain = max(sv.gains(g, J, C0, C1, mean, g.k >= 2))
                seed_gain = max(float(s[key + '|info'][0]) for s in sols)
                tr2, tr3 = sv.trunc(J, mean)
                nodes = [('fold_to_hero', opener, J, Js, mean['jm'], np.std([p['jm'] for p in per], axis=0, ddof=1) / nrep ** 0.5)]
                for i, pos in enumerate(g.behind):
                    nodes.append((f'facing_jam:{opener}', pos, C0[i], [c[i] for c in C0s], mean['cm0'][i],
                                  np.std([p['cm0'][i] for p in per], axis=0, ddof=1) / nrep ** 0.5))
                if tr3 >= 0.01:
                    skipped.append(dict(table_size=table, stack_depth=S, opener=opener,
                                        reason='truncation', trunc=round(tr3, 4), gain_bb=round(gain, 5)))
                    continue
                for node, pos, f, fs, m, se in nodes:
                    pure_play, mixed, folds = [], {}, []
                    for h in range(N):
                        lo = all(x[h] <= 0.02 for x in fs)
                        hi = all(x[h] >= 0.98 for x in fs)
                        clear = abs(m[h]) > 3 * se[h] and ((hi and m[h] > 0) or (lo and m[h] < 0))
                        if clear and hi:
                            pure_play.append(sv.classes[h])
                        elif clear and lo:
                            folds.append(h)
                        else:
                            mixed[sv.classes[h]] = round(float(f[h]), 3)
                    folds.sort(key=lambda h: -m[h])
                    near = [sv.classes[h] for h in folds[:max(12, min(40, round(len(pure_play) * 0.6)))]]
                    charts.append(dict(table_size=table, stack_depth=S, hero_position=pos, node=node,
                                       pct=round(sv.pct(f), 1), gain_bb=round(gain, 5),
                                       trunc=round(tr3, 5), two_callers=round(tr2, 4),
                                       max_se_bb=round(float(se.max()), 5),
                                       play=','.join(pure_play), mixed=mixed, near_folds=','.join(near)))
                    stat['pure'] += N - len(mixed)
                    stat['mixed'] += len(mixed)
                    stat['charts'] += 1
                    stat['max_se'] = max(stat['max_se'], float(se.max()))
                stat['worst_gain'] = max(stat['worst_gain'], gain)
                stat['worst_gain_seed'] = max(stat['worst_gain_seed'], seed_gain)
                stat['worst_trunc'] = max(stat['worst_trunc'], tr3)
        summary[str(table)] = stat
        print(table, json.dumps(stat), flush=True)
    doc = dict(
        model='jam_fold_nash_chip_ev_multiway_bb_ante_v1', ante_bb=1.0,
        notes=('Equilibrium of the jam-or-fold game, chip EV, equal stacks, 1 BB big-blind ante. '
               'play = pure jam/call hands (frequency 1); mixed = hands that are mixed or unstable '
               'across seeds or within 3 standard errors of indifference (value = frequency played); '
               'near_folds = pure folds closest to the threshold, nearest first. '
               'gain_bb = largest gain any player in that opener subgame gets by deviating, per decision. '
               'trunc = share of jams where a third caller was ignored. At 15 BB and deeper the charts '
               'answer "is jamming better than folding", not "is jamming the best play".'),
        summary=summary, not_published=skipped, charts=charts)
    json.dump(doc, open(out_path, 'w'), separators=(',', ':'))
    print(f'saved {len(charts)} charts, {len(skipped)} subgames withheld, {os.path.getsize(out_path)} bytes')


def main():
    cmd, matrix_dir, work_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    rest = sys.argv[4:]
    if cmd == 'w3':
        cmd_w3(matrix_dir, work_dir)
    elif cmd == 'mc':
        build_mc(matrix_dir, work_dir, int(rest[0]))
    elif cmd == 'solve':
        cmd_solve(matrix_dir, work_dir, int(rest[0]), [int(x) for x in rest[1].split(',')],
                  [int(x) for x in rest[2].split(',')] if len(rest) > 2 else None)
    elif cmd == 'validate':
        cmd_validate(matrix_dir, work_dir)
    elif cmd == 'finalize':
        cmd_finalize(matrix_dir, work_dir, rest[0], [int(x) for x in rest[1].split(',')])
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
