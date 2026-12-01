"""Chip-EV Nash equilibrium of the RESTEAL tree (Resteal Wars), 2026-12-01.

THE GAME (one table size T, default 6; one depth S; big-blind ante a = 1 BB)
  Seats in preflop order (6-handed) UTG, HJ, CO, BTN, SB, BB. Every stack is S
  (the big blind's ante and blind, and the small blind, come out of S). The
  ante is dead money in the main pot: an all-in big blind plays for S - a, and
  the other all-in players make a side pot of a each (as solver_nway.py).
  Everyone before the opener O folded. Every terminal is a fold or an all-in
  showdown, so the game is solved exactly from showdown results:
    1. O: FOLD, RAISE to 2.0 BB (total, the small blind's 0.5 included), JAM.
    2. O jammed: each later seat in order CALL or FOLD, seeing who has called.
    3. O raised: each later seat in order JAM or FOLD (no flat calls, no small
       3-bets). After the first jam every later seat CALLs or FOLDs (overcall),
       then O CALLs or FOLDs. If O folds, its 2.0 stays in the pot.
  Nothing is truncated: every all-in up to T-way is a real showdown. Every
  decision node is its own information set (actions are public) and has one
  strategy per hand class (169).

THE SAMPLE AND THE SOLVE (the method of solver_nway.py, generalized to a tree)
  Pools of real deals (written by `deals`, byte-identical to solver_nway.py's
  pools for the same seed, size and worker count): nine hands and a board per
  deal; a T-handed table uses the first T hands. The seats in front of the
  opener keep their dealt hands and every deal is weighted by the chance they
  all folded them (their own solved first-in FOLD probability at this depth),
  so folded-hand card removal is real.
  Training: 1,000,000 deals of a seed. CFR+ (300 iterations, linear averaging
  after iteration 75), then damped best response from the CFR+ average (step
  1/(t+10), the schedule of solver_nway.py) until no
  player gains more than 0.0001 BB per decision (checked every 25), the gain
  stalls (no 10% improvement in 100) or 300 iterations. The checkpoint with the
  smallest in-sample gain is kept (solver_nway.py keeps the last one).
  Two seeds are solved separately and each solution is evaluated on the other
  seed's first 2,000,000 deals (held out): margins (EV difference between two
  actions, BB) and standard errors.
  Publication (solver_nway.py's rule): a hand is published pure at a published
  node only if both seeds play the same action with probability >= 0.995 and,
  against EVERY other action, its held-out margin exceeds 3 standard errors in
  both seeds AND still does so when every unpublished node plays its pure best
  response (the swing profile). Otherwise it is stored mixed, never asked.
  Published nodes: the opener's first-in decision, the opener's call against a
  jam over its raise with no overcaller (one per jammer seat), and every seat's
  decision facing the raise with nobody in yet (the Resteal Wars chart). With
  RAISE removed (--no-raise, check (b)) the blinds' first call against the jam
  instead, as solver_nway.py.
  Trembles: every sweep plays each action with probability at least 1e-5, so
  nodes the equilibrium never reaches (e.g. the jam branch when an opener never
  jams) still get best responses; without that, CFR leaves them at their
  uniform start and the opener's jam-versus-raise comparison would be made
  against arbitrary calls. The CFR average is weighted by the owner's own reach
  (matters for the opener's call against a jam, the only second decision).

Usage (python 3.12 with numpy and eval7):
  python3 solver_resteal.py deals <pool_dir> <seed> <n_deals> [workers]
  python3 solver_resteal.py solve <pool_dir> <out.json> [--table 6] [--no-raise]
        [--openers UTG,HJ] [--depths 12,15] [--workers 20] [--early-from nway_charts.json]
        [--n-train 1000000] [--n-eval 2000000] [--seeds 1,2] [--early-random (tests only)]
"""
import json
import os
import sys
import time

import numpy as np

RANKS = 'AKQJT98765432'
CLASSES = []
for _i, _hi in enumerate(RANKS):
    CLASSES.append(_hi + _hi)
    for _lo in RANKS[_i + 1:]:
        CLASSES += [_hi + _lo + 'o', _hi + _lo + 's']
INDEX = {c: i for i, c in enumerate(CLASSES)}
N = 169
SEATS = {6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
         9: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB']}
ANTE = 1.0
RAISE_TO = 2.0
RANK_CHARS = '23456789TJQKA'
SUITS = 'cdhs'


def class_of(c1, c2):
    r1, s1, r2, s2 = c1 // 4, c1 % 4, c2 // 4, c2 % 4
    hi, lo = max(r1, r2), min(r1, r2)
    if hi == lo:
        name = RANK_CHARS[hi] * 2
    else:
        name = RANK_CHARS[hi] + RANK_CHARS[lo] + ('s' if s1 == s2 else 'o')
    return INDEX[name]


CLASS_TABLE = np.zeros((52, 52), dtype=np.uint8)
for _a in range(52):
    for _b in range(52):
        if _a != _b:
            CLASS_TABLE[_a, _b] = class_of(_a, _b)
COMBOS = np.zeros(N)
for _a in range(52):
    for _b in range(_a + 1, 52):
        COMBOS[CLASS_TABLE[_a, _b]] += 1


# ------------------------------------------------------------------- deals
# Identical to solver_nway.py, so the same seed, size and worker count give
# the same pool.

def _deal_worker(args):
    seed, n = args
    import eval7
    cards = [eval7.Card(RANK_CHARS[i // 4] + SUITS[i % 4]) for i in range(52)]
    rng = np.random.default_rng(seed)
    cls = np.zeros((n, 9), dtype=np.uint8)
    val = np.zeros((n, 9), dtype=np.int32)
    ev = eval7.evaluate
    order = np.argsort(rng.random((n, 52)), axis=1)[:, :23]
    for d in range(n):
        o = order[d]
        board = [cards[o[18]], cards[o[19]], cards[o[20]], cards[o[21]], cards[o[22]]]
        for p in range(9):
            a, b = o[2 * p], o[2 * p + 1]
            cls[d, p] = CLASS_TABLE[a, b]
            val[d, p] = ev([cards[a], cards[b]] + board)
    return cls, val


def cmd_deals(pool_dir, seed, n, workers=24):
    from multiprocessing import Pool
    os.makedirs(pool_dir, exist_ok=True)
    per = -(-n // workers)
    t = time.time()
    with Pool(workers) as pool:
        parts = pool.map(_deal_worker, [(seed * 1000 + w, per) for w in range(workers)])
    cls = np.concatenate([p[0] for p in parts])[:n]
    val = np.concatenate([p[1] for p in parts])[:n]
    np.save(os.path.join(pool_dir, f'cls_{seed}.npy'), cls)
    np.save(os.path.join(pool_dir, f'val_{seed}.npy'), val)
    print(f'seed {seed}: {n:,} deals in {time.time() - t:.0f}s')


# -------------------------------------------------------------------- tree

def pots_for(contrib, live, is_bb, ante):
    """Pots of a terminal: list of [amount, eligible bitmask]. contrib: total
    chips each player put in (the big blind's ante included); live: players
    in the showdown (or the single player left). The big blind's ante is dead
    money in the main pot and does not count toward what it can win from each
    opponent."""
    P = len(contrib)
    if len(live) == 1:
        return [[float(sum(contrib)), 1 << live[0]]]
    lc = [contrib[i] - (ante if is_bb[i] else 0.0) for i in range(P)]
    levels = sorted({lc[i] for i in live})
    pots, prev = [], 0.0
    for lev in levels:
        amt = sum(min(lc[i], lev) - min(lc[i], prev) for i in range(P))
        elig = 0
        for i in live:
            if lc[i] >= lev:
                elig |= 1 << i
        pots.append([amt, elig])
        prev = lev
    pots[0][0] += ante if any(is_bb) else 0.0
    # chips put in above the highest live level (cannot happen in this tree)
    over = sum(max(lc[i] - prev, 0.0) for i in range(P))
    assert over == 0.0, 'folded chips above the all-in level'
    return pots


class Tree:
    """One opener subgame. Players: 0 = opener, 1..k = the seats behind in order."""

    def __init__(self, T, depth, opener, allow_raise=True, ante=ANTE, raise_to=RAISE_TO):
        self.T, self.S, self.a, self.o, self.raise_to = T, float(depth), float(ante), opener, float(raise_to)
        assert opener < T - 1
        assert self.S - self.a > self.raise_to, 'stack too short for this tree'
        self.seats = list(range(opener, T))
        self.P = len(self.seats)
        self.k = self.P - 1
        self.names = [SEATS[T][s] for s in self.seats]
        self.is_bb = [s == T - 1 for s in self.seats]
        self.is_sb = [s == T - 2 for s in self.seats]
        self.posted = [0.5 if self.is_sb[i] else (1.0 + self.a if self.is_bb[i] else 0.0) for i in range(self.P)]
        self.allow_raise = allow_raise
        self.nodes = []
        root = self._new(dict(kind='dec', owner=0, label='first_in',
                              acts=['fold', 'raise', 'jam'] if allow_raise else ['fold', 'jam']))
        ch = [self._new(dict(kind='term', live=(), contrib=[self.posted[0]] + [0.0] * self.k, fold0=True))]
        if allow_raise:
            ch.append(self._raise(1))
        ch.append(self._jam(1, ()))
        self.nodes[root]['children'] = ch
        self.dec = [i for i, nd in enumerate(self.nodes) if nd['kind'] == 'dec']
        self.terms = [i for i, nd in enumerate(self.nodes) if nd['kind'] == 'term']
        for d, i in enumerate(self.dec):
            self.nodes[i]['d'] = d
        elig = {}
        for t, i in enumerate(self.terms):
            nd = self.nodes[i]
            nd['t'] = t
            if nd.get('fold0'):
                nd['pots'] = []
            else:
                nd['pots'] = pots_for(nd['contrib'], list(nd['live']), self.is_bb, self.a)
            for amt, e in nd['pots']:
                elig.setdefault(e, len(elig))
        self.elig = sorted(elig, key=elig.get)
        self.eidx = {e: j for j, e in enumerate(self.elig)}
        self.A = np.zeros((len(self.terms), len(self.elig)), dtype=np.float32)
        self.C = np.zeros((len(self.terms), self.P), dtype=np.float32)
        for t, i in enumerate(self.terms):
            nd = self.nodes[i]
            for amt, e in nd['pots']:
                self.A[t, self.eidx[e]] += amt
            self.C[t] = nd['contrib']
        self.labels = [self.nodes[i]['label'] for i in self.dec]
        self.owner = [self.nodes[i]['owner'] for i in self.dec]
        self.nact = [len(self.nodes[i]['acts']) for i in self.dec]

    def _new(self, nd):
        self.nodes.append(nd)
        return len(self.nodes) - 1

    def _cs(self, players):
        return '+'.join(self.names[p] for p in players) or '-'

    def _term(self, live, opener_amt):
        c = list(self.posted)
        c[0] = opener_amt
        for p in live:
            if p != 0:
                c[p] = self.S
        return self._new(dict(kind='term', live=tuple(sorted(live)), contrib=c))

    def _jam(self, q, callers):
        if q > self.k:
            return self._term((0,) + callers, self.S)
        n = self._new(dict(kind='dec', owner=q, label=f'vs_jam|callers={self._cs(callers)}', acts=['fold', 'call']))
        self.nodes[n]['children'] = [self._jam(q + 1, callers), self._jam(q + 1, callers + (q,))]
        return n

    def _raise(self, q):
        if q > self.k:
            return self._term((0,), self.raise_to)
        n = self._new(dict(kind='dec', owner=q, label='vs_raise', acts=['fold', 'jam']))
        self.nodes[n]['children'] = [self._raise(q + 1), self._facing(q + 1, q, ())]
        return n

    def _facing(self, q, j, callers):
        if q > self.k:
            n = self._new(dict(kind='dec', owner=0, label=f'opener_vs_jam|jammer={self.names[j]}|callers={self._cs(callers)}',
                               acts=['fold', 'call']))
            self.nodes[n]['children'] = [self._term((j,) + callers, self.raise_to),
                                         self._term((0, j) + callers, self.S)]
            return n
        n = self._new(dict(kind='dec', owner=q,
                           label=f'vs_raise_jam|jammer={self.names[j]}|callers={self._cs(callers)}', acts=['fold', 'call']))
        self.nodes[n]['children'] = [self._facing(q + 1, j, callers), self._facing(q + 1, j, callers + (q,))]
        return n

    def published(self):
        """Decision indices of the published nodes."""
        out = []
        for d, lab in enumerate(self.labels):
            q = self.owner[d]
            if lab == 'first_in' or lab == 'vs_raise':
                out.append(d)
            elif lab.startswith('opener_vs_jam|') and lab.endswith('|callers=-'):
                out.append(d)
            elif lab == 'vs_jam|callers=-' and (self.is_sb[q] or self.is_bb[q]) and not self.allow_raise:
                out.append(d)  # RAISE removed: solver_nway.py's published blind calls
        return out

    def term_payoffs(self, wm):
        """wm: (b, E) uint16 winner bitmasks per eligibility set -> U (b, Tn, P)."""
        share = _share_table(self.P)[wm]  # (b, E, P)
        U = np.einsum('bep,te->btp', share, self.A, optimize=True)
        U -= self.C[None, :, :]
        return U.astype(np.float32)

    def winner_masks(self, val):
        """val: (b, P) hand values (higher wins) -> (b, E) uint16."""
        v = val.astype(np.int64)
        b = len(v)
        out = np.zeros((b, len(self.elig)), dtype=np.uint16)
        bits = 1 << np.arange(self.P)
        for j, e in enumerate(self.elig):
            m = (e >> np.arange(self.P)) & 1
            vm = np.where(m[None, :] == 1, v, -1)
            win = vm == vm.max(axis=1, keepdims=True)
            out[:, j] = (win * bits[None, :]).sum(axis=1)
        return out


_SHARE = {}


def _share_table(P):
    if P not in _SHARE:
        t = np.zeros((1 << P, P), dtype=np.float32)
        for m in range(1, 1 << P):
            members = [p for p in range(P) if m >> p & 1]
            for p in members:
                t[m, p] = 1.0 / len(members)
        _SHARE[P] = t
    return _SHARE[P]


def pairs_of(A):
    return [(1, 0)] if A == 2 else [(1, 0), (2, 0), (2, 1)]


# ------------------------------------------------------------------- sweep

def sweep(tree, cls, U, w, strat, want_eval=False):
    """One pass over a batch. cls (b, P) hand classes of the subgame players,
    U (b, Tn, P) terminal payoffs, w (b,) chance weights, strat[d] (169, A).
    Per decision node d (owner p) returns the counterfactual sums
      Rv[a, c] = sum over deals with p's class c of R * v_a,   R[c] = sum R
    where R = w * product of every OTHER player's action probabilities on the
    path, v_a = p's value after action a. With want_eval also, per action pair
    (x, y), R2 = sum R^2, R2d = sum R^2 (v_x - v_y), R2dd = sum R^2 (v_x - v_y)^2."""
    nodes = tree.nodes
    V = [None] * len(nodes)
    PR = [None] * len(nodes)
    for n in range(len(nodes) - 1, -1, -1):
        nd = nodes[n]
        if nd['kind'] == 'term':
            V[n] = U[:, nd['t'], :]
            continue
        pr = strat[nd['d']][cls[:, nd['owner']]].astype(np.float32)
        PR[n] = pr
        ch = nd['children']
        v = pr[:, 0:1] * V[ch[0]]
        for a in range(1, len(ch)):
            v = v + pr[:, a:a + 1] * V[ch[a]]
        V[n] = v
    out = {}
    term = np.zeros(len(tree.terms))
    pi = {0: np.ones((len(w), tree.P), dtype=np.float64)}
    for n in range(len(nodes)):
        nd = nodes[n]
        pin = pi.pop(n)
        if nd['kind'] == 'term':
            if want_eval:
                term[nd['t']] = float((w * pin.prod(axis=1)).sum())
            continue
        p = nd['owner']
        R = w * np.delete(pin, p, axis=1).prod(axis=1)
        idx = cls[:, p]
        ch = nd['children']
        A = len(ch)
        vals = np.stack([V[c][:, p] for c in ch], axis=1).astype(np.float64)
        rec = dict(Rv=np.stack([np.bincount(idx, weights=R * vals[:, a], minlength=N) for a in range(A)]),
                   R=np.bincount(idx, weights=R, minlength=N))
        if want_eval:
            R2 = R * R
            rec['R2'] = np.bincount(idx, weights=R2, minlength=N)
            ds = [vals[:, x] - vals[:, y] for x, y in pairs_of(A)]
            rec['R2d'] = np.stack([np.bincount(idx, weights=R2 * d, minlength=N) for d in ds])
            rec['R2dd'] = np.stack([np.bincount(idx, weights=R2 * d * d, minlength=N) for d in ds])
        out[nd['d']] = rec
        for a, c in enumerate(ch):
            x = pin.copy()
            x[:, p] *= PR[n][:, a]
            pi[c] = x
    return out, float(w.sum()), term


# ------------------------------------------------------------ parallel run

def _add(acc, part):
    if acc is None:
        return part
    out, W, term = acc
    po, pW, pt = part
    for d in out:
        for key in out[d]:
            out[d][key] = out[d][key] + po[d][key]
    return out, W + pW, term + pt


def _worker(conn, pool_dir, seeds, i, W, chunk):
    data = {}
    for s in seeds:
        c = np.load(os.path.join(pool_dir, f'cls_{s}.npy'), mmap_mode='r')
        v = np.load(os.path.join(pool_dir, f'val_{s}.npy'), mmap_mode='r')
        data[s] = (np.ascontiguousarray(c[i::W]), np.ascontiguousarray(v[i::W]))
    cache, trees = {}, {}
    while True:
        msg = conn.recv()
        if msg is None:
            break
        seed, n_deals, T, depth, opener, allow_raise, early, strat, want_eval, use_cache = msg
        tkey = (T, depth, opener, allow_raise)
        if tkey not in trees:
            trees.clear()
            trees[tkey] = Tree(T, depth, opener, allow_raise)
        tree = trees[tkey]
        cl_all, va_all = data[seed]
        n = max(0, -(-(n_deals - i) // W))
        key = (seed, n) + tkey
        if use_cache and key not in cache:
            cache.clear()
            cache[key] = [tree.term_payoffs(tree.winner_masks(va_all[s0:min(n, s0 + chunk), opener:T]))
                          for s0 in range(0, n, chunk)]
        acc = None
        for ci, s0 in enumerate(range(0, n, chunk)):
            s1 = min(n, s0 + chunk)
            cl = cl_all[s0:s1]
            w = np.ones(s1 - s0)
            for seat, fold_p in early:
                w = w * fold_p[cl[:, seat]]
            U = cache[key][ci] if use_cache else tree.term_payoffs(tree.winner_masks(va_all[s0:s1, opener:T]))
            keep = w > 0
            if not keep.all():
                cl, w, U = cl[keep], w[keep], U[keep]
            if len(w) == 0:
                continue
            acc = _add(acc, sweep(tree, cl[:, opener:T].astype(np.int64), U, w, strat, want_eval))
        conn.send(acc)


TREMBLE = 1e-5


def trembled(strat, eps=None):
    """Every action of every node played with probability at least eps:
    (1 - A eps) sigma + eps. Every sweep uses it, so every node is reached and
    off-path responses are best responses to the trembles (a perfect-equilibrium
    refinement); with eps = 1e-5 on-path values move by far less than one
    standard error."""
    eps = TREMBLE if eps is None else eps
    return [(1.0 - x.shape[1] * eps) * x + eps for x in strat]


class Runner:
    def __init__(self, pool_dir, seeds=(1, 2), workers=20, chunk=4096):
        import multiprocessing as mp
        self.conns, self.procs = [], []
        for i in range(workers):
            a, b = mp.Pipe()
            p = mp.Process(target=_worker, args=(b, pool_dir, seeds, i, workers, chunk), daemon=True)
            p.start()
            self.conns.append(a)
            self.procs.append(p)

    def run(self, seed, n_deals, spec, early, strat, want_eval=False, use_cache=True):
        T, depth, opener, allow_raise = spec
        strat = trembled(strat)
        for c in self.conns:
            c.send((seed, n_deals, T, depth, opener, allow_raise, early, strat, want_eval, use_cache))
        acc = None
        for c in self.conns:
            part = c.recv()
            if part is not None:
                acc = _add(acc, part)
        return acc

    def close(self):
        for c in self.conns:
            c.send(None)
        for p in self.procs:
            p.join()


# ------------------------------------------------------------------- solve

def own_reach(tree, strat):
    """Per decision node, the owner's own probability (per hand class) of the
    actions that lead there: 1 for a seat behind (it acts once per path), the
    root RAISE probability for the opener's call against a jam."""
    out = [None] * len(tree.dec)
    stack = [(0, [np.ones(N)] * tree.P)]
    while stack:
        n, reach = stack.pop()
        nd = tree.nodes[n]
        if nd['kind'] == 'term':
            continue
        p, d = nd['owner'], nd['d']
        out[d] = reach[p]
        for a, c in enumerate(nd['children']):
            r = list(reach)
            r[p] = reach[p] * strat[d][:, a]
            stack.append((c, r))
    return out


def regret_strategy(reg):
    tot = reg.sum(axis=1, keepdims=True)
    return np.where(tot > 0, reg / np.where(tot > 0, tot, 1.0), 1.0 / reg.shape[1])


def analyse(tree, acc, strat):
    """Per decision node: values, margins per action pair, standard errors,
    reach, and the deviation gain (BB per decision). Per player: gain per
    decision over all its nodes (solver_nway.py's convergence measure)."""
    out, W, term = acc
    res = {}
    pl_g = np.zeros(tree.P)
    pl_r = np.zeros(tree.P)
    for d in range(len(tree.dec)):
        rec = out[d]
        r = rec['R']
        rr = np.where(r > 0, r, 1.0)
        Rv = rec['Rv']
        sig = strat[d].T  # (A, 169)
        g_c = Rv.max(axis=0) - (sig * Rv).sum(axis=0)
        g = float(g_c.sum())
        node = dict(reach=r, value=Rv / rr, gain=g / max(r.sum(), 1e-300), gain_sum=g, gain_c=g_c)
        if 'R2' in rec:
            ms, ses = [], []
            for j, (x, y) in enumerate(pairs_of(Rv.shape[0])):
                m = (Rv[x] - Rv[y]) / rr
                se2 = np.maximum(rec['R2dd'][j] - 2 * m * rec['R2d'][j] + m * m * rec['R2'], 0) / (rr * rr)
                ms.append(m)
                ses.append(np.where(r > 0, np.sqrt(se2), np.inf))
            node['margin'] = np.array(ms)
            node['se'] = np.array(ses)
        res[d] = node
        q = tree.owner[d]
        pl_g[q] += g
        pl_r[q] += r.sum()
    gains = [float(pl_g[q] / max(pl_r[q], 1e-300)) for q in range(tree.P)]
    return res, gains, W, term


def solve_subgame(runner, spec, seed, n_train, early, cfr_iters=300, cfr_check=100, cfr_max=300, cfr_delay=75,
                  fp_iters=300, fp_offset=10, target_gain=1e-4, log=None):
    tree = Tree(*spec)
    D = len(tree.dec)
    reg = [np.zeros((N, tree.nact[d])) for d in range(D)]
    avg = [np.zeros((N, tree.nact[d])) for d in range(D)]
    wsum = 0.0

    def check(strat, t, stage):
        acc = runner.run(seed, n_train, spec, early, strat, want_eval=True)
        _, gains, _, _ = analyse(tree, acc, strat)
        if log:
            log(f'  seed {seed} {stage} {t}: in-sample gain {max(gains):.6f} BB (by player {[round(g, 6) for g in gains]})')
        return gains

    best = None
    t = 0
    while True:
        t += 1
        sig = [regret_strategy(reg[d]) for d in range(D)]
        out = runner.run(seed, n_train, spec, early, sig)[0]
        for d in range(D):
            Rv = out[d]['Rv'].T  # (169, A)
            ev = (sig[d] * Rv).sum(axis=1, keepdims=True)
            reg[d] = np.maximum(reg[d] + Rv - ev, 0)
        if t > cfr_delay:
            wt = t - cfr_delay
            own = own_reach(tree, trembled(sig))
            for d in range(D):
                avg[d] += wt * own[d][:, None] * sig[d]
            wsum += wt
        if t >= cfr_iters and (t - cfr_iters) % cfr_check == 0:
            strat = [a / a.sum(axis=1, keepdims=True) for a in avg]
            gains = check(strat, t, 'cfr+')
            if best is None or max(gains) < max(best[2]):
                best = ([x.copy() for x in strat], t, gains)
            if max(gains) < target_gain or t >= cfr_max:
                break
    cfr_done = t
    strat = [x.copy() for x in best[0]]
    history = [max(best[2])]
    if max(best[2]) < target_gain:
        return best
    for t in range(1, fp_iters + 1):
        out = runner.run(seed, n_train, spec, early, strat)[0]
        step = 1.0 / (t + fp_offset)
        for d in range(D):
            Rv = out[d]['Rv'].T
            br = np.zeros_like(Rv)
            br[np.arange(N), Rv.argmax(axis=1)] = 1.0
            tie = Rv.max(axis=1) == Rv.min(axis=1)  # unreached (or exactly indifferent): keep
            br[tie] = strat[d][tie]
            strat[d] = strat[d] + step * (br - strat[d])
        if t % 25 == 0:
            gains = check(strat, t, 'best-response')
            history.append(max(gains))
            if max(gains) < max(best[2]):
                best = ([x.copy() for x in strat], cfr_done + t, gains)
            if max(gains) < target_gain:
                break
            if len(history) >= 5 and history[-1] > 0.9 * min(history[:-4]):
                break
    # unlike solver_nway.py, return the least exploitable checkpoint (the CFR+
    # average or a best-response checkpoint), not necessarily the last one
    return best


def best_response_gains(runner, spec, seed, n, early, strat):
    """Exploitability on the given deals: per player, what a full best response
    gains over its solved strategy, in BB per occurrence of this subgame (the
    deals weighted by the chance it is folded to the opener). Seats behind act
    once per path, so their best response is node by node; the opener acts at
    the root and again against a jam, so its final calls are replaced by their
    best response first and the root is then re-evaluated."""
    tree = Tree(*spec)
    acc = runner.run(seed, n, spec, early, strat)
    res, _, W, _ = analyse(tree, acc, strat)
    gain = np.zeros(tree.P)
    for d in range(len(tree.dec)):
        if tree.owner[d] != 0:
            gain[tree.owner[d]] += res[d]['gain_sum']
    br = [s.copy() for s in strat]
    for d in range(len(tree.dec)):
        if tree.owner[d] == 0 and d != 0:
            Rv = acc[0][d]['Rv'].T
            reached = acc[0][d]['R'] > 0
            b = np.zeros_like(Rv)
            b[np.arange(N), Rv.argmax(axis=1)] = 1.0
            br[d] = np.where(reached[:, None], b, strat[d])
    acc2 = runner.run(seed, n, spec, early, br)
    Rv2 = acc2[0][0]['Rv']
    Rv1 = acc[0][0]['Rv']
    gain[0] = float((Rv2.max(axis=0) - (strat[0].T * Rv1).sum(axis=0)).sum())
    return [float(g / W) for g in gain], W


def swing_profile(tree, res_in, strat):
    pub = set(tree.published())
    out = [s.copy() for s in strat]
    for d in range(len(tree.dec)):
        if d in pub:
            continue
        v = res_in[d]['value']  # (A, 169)
        b = np.zeros((N, v.shape[0]))
        b[np.arange(N), v.argmax(axis=0)] = 1.0
        tie = v.max(axis=0) == v.min(axis=0)
        b[tie] = strat[d][tie]
        out[d] = b
    return out


def pair_margin(node, x, y):
    """Margin (v_x - v_y) and its standard error from the stored pairs."""
    A = node['margin'].shape[0] + 1 if node['margin'].shape[0] == 1 else 3
    for j, (a, b) in enumerate(pairs_of(A)):
        if (a, b) == (x, y):
            return node['margin'][j], node['se'][j]
        if (a, b) == (y, x):
            return -node['margin'][j], node['se'][j]
    raise KeyError((x, y))


def publish(acts, s1, s2, ev1, ev2, sw1, sw2):
    """Per hand class: the published pure action or None (solver_nway.py's rule,
    generalized to three actions)."""
    A = len(acts)
    out = []
    for i in range(N):
        a = int(np.argmax(s1[i] + s2[i]))
        ok = s1[i, a] >= 0.995 and s2[i, a] >= 0.995
        if ok:
            for b in range(A):
                if b == a:
                    continue
                for ev, sw in ((ev1, sw1), (ev2, sw2)):
                    m, se = pair_margin(ev, a, b)
                    msw, _ = pair_margin(sw, a, b)
                    if not (m[i] > 3 * se[i] and msw[i] > 3 * se[i]):
                        ok = False
        out.append(acts[a] if ok else None)
    return out


def chart_entry(tree, d, acts, sol, ev, sw, info, spec):
    T, depth, opener, _ = spec
    s1, s2 = sol[1][d], sol[2][d]
    pub = publish(acts, s1, s2, ev[1][d], ev[2][d], sw[1][d], sw[2][d])
    A = len(acts)
    pair_names = [f'{acts[x]}-{acts[y]}' for x, y in pairs_of(A)]
    mean = (s1 + s2) / 2
    hands = {}
    for i in range(N):
        m = (ev[1][d]['margin'][:, i] + ev[2][d]['margin'][:, i]) / 2
        se = np.maximum(ev[1][d]['se'][:, i], ev[2][d]['se'][:, i])
        hands[CLASSES[i]] = dict(
            strategy={acts[a]: round(float(mean[i, a]), 4) for a in range(A)},
            margin={pair_names[j]: (round(float(m[j]), 4) if np.isfinite(m[j]) else None) for j in range(len(pair_names))},
            se={pair_names[j]: (round(float(se[j]), 4) if np.isfinite(se[j]) else None) for j in range(len(pair_names))},
            published=pub[i])
    q = tree.owner[d]
    pct = {acts[a]: round(float((mean[:, a] * COMBOS).sum() / COMBOS.sum() * 100), 2) for a in range(A)}
    swing = max(float(np.nanmax(np.abs(np.where(np.isfinite(ev[s][d]['margin']), sw[s][d]['margin'] - ev[s][d]['margin'], 0))))
                for s in (1, 2))
    finite_se = [ev[s][d]['se'][np.isfinite(ev[s][d]['se'])] for s in (1, 2)]
    reach_share = float(np.mean([ev[s][d]['reach'].sum() / max(ev[s][0]['reach'].sum(), 1e-300) for s in (1, 2)]))
    return dict(table_size=T, stack_depth=depth, opener=tree.names[0], hero_position=tree.names[q],
                node=tree.labels[d], actions=acts, pct=pct, reach_share=round(reach_share, 6),
                n_published={a: sum(1 for p in pub if p == a) for a in acts},
                n_published_total=sum(1 for p in pub if p is not None),
                gain_bb_in_sample=max(info[1]['node_gain'][d], info[2]['node_gain'][d]),
                gain_bb_held_out=max(ev[1][d]['gain'], ev[2][d]['gain']),
                swing_max_bb=round(swing, 4),
                max_se_bb=round(float(max(x.max() if len(x) else 0 for x in finite_se)), 5),
                hands=hands)


def cmd_solve(pool_dir, out_path, T=6, allow_raise=True, openers=None, depths=None, workers=20,
              n_train=1000000, n_eval=2000000, early_from=None, early_random=False, seeds=(1, 2)):
    seats = SEATS[T]
    openers = openers or seats[:-1]
    depths = depths or [12, 15, 20, 25]
    t0 = time.time()

    def log(msg):
        print(f'[{time.time() - t0:7.0f}s] {msg}', flush=True)

    ext = json.load(open(early_from)) if early_from else None
    runner = Runner(pool_dir, seeds, workers)
    results = json.load(open(out_path)) if os.path.exists(out_path) else dict(
        model='resteal_tree_nash_chip_ev_bb_ante_v1', table_size=T, ante_bb=ANTE, raise_to_bb=RAISE_TO,
        allow_raise=allow_raise, n_train=n_train, n_eval=n_eval, seeds=list(seeds),
        charts=[], other_nodes=[], strategies={}, solves=[])
    done = {(s['stack_depth'], s['opener']) for s in results['solves']}

    def early_for(depth, opener, s):
        out = []
        if early_random:  # testing only: the seats in front are not conditioned on folding
            return out
        for e in range(opener):
            if ext is not None:
                jam = np.array(ext['strategies'][f'{depth}|{seats[e]}|{s}'])
                out.append((e, 1.0 - jam))
            else:
                fi = np.array(results['strategies'][f'{depth}|{seats[e]}|{s}'])  # (169, A), column 0 = fold
                out.append((e, fi[:, 0]))
        return out

    for depth in depths:
        for opener_name in openers:
            if (depth, opener_name) in done:
                continue
            opener = seats.index(opener_name)
            spec = (T, depth, opener, allow_raise)
            tree = Tree(*spec)
            log(f'{opener_name} {depth} BB: {len(tree.dec)} decision nodes, {len(tree.terms)} terminals')
            ts = time.time()
            sol, ev, sw, info = {}, {}, {}, {}
            for s in seeds:
                early = early_for(depth, opener, s)
                sol[s], iters, g_in = solve_subgame(runner, spec, s, n_train, early, log=log)
                acc = runner.run(s, n_train, spec, early, sol[s], want_eval=True)
                res_in, g_pl, _, term_in = analyse(tree, acc, sol[s])
                brg, W = best_response_gains(runner, spec, s, n_train, early, sol[s])
                info[s] = dict(iterations=iters, in_sample_gain_bb_per_decision=round(max(g_pl), 7),
                               in_sample_gain_by_player=[round(g, 7) for g in g_pl],
                               node_gain=[round(res_in[d]['gain'], 7) for d in range(len(tree.dec))],
                               best_response_gain_bb_per_hand=[round(g, 7) for g in brg],
                               exploitability_bb_per_hand=round(float(sum(brg)), 7),
                               published_node_gain_bb=max(res_in[d]['gain'] for d in tree.published()))
                sw[s] = swing_profile(tree, res_in, sol[s])
                results['strategies'][f'{depth}|{opener_name}|{s}'] = [[round(float(x), 6) for x in row] for row in sol[s][0]]
            for s in seeds:
                other = seeds[1] if s == seeds[0] else seeds[0]
                early = early_for(depth, opener, s)
                acc = runner.run(other, n_eval, spec, early, sol[s], want_eval=True, use_cache=False)
                ev[s], g_ho, _, term = analyse(tree, acc, sol[s])
                info[s]['held_out_gain_by_player'] = [round(g, 7) for g in g_ho]
                accs = runner.run(other, n_eval, spec, early, sw[s], want_eval=True, use_cache=False)
                sw[s], _, _, _ = analyse(tree, accs, sw[s])
                tw = term / max(term.sum(), 1e-300)
                outc = {}
                for t, i in enumerate(tree.terms):
                    nd = tree.nodes[i]
                    if nd.get('fold0'):
                        key = 'opener_folds'
                    else:
                        n_live = len(nd['live'])
                        branch = 'raise' if nd['contrib'][0] == tree.raise_to or (
                            tree.allow_raise and _in_raise_branch(tree, i)) else 'jam'
                        key = f'{branch}:{"uncontested" if n_live == 1 else str(n_live) + "-way"}'
                    outc[key] = outc.get(key, 0.0) + float(tw[t])
                info[s]['held_out_outcomes'] = {k2: round(v, 6) for k2, v in sorted(outc.items())}
            # chart builders index the two seeds as 1 and 2
            sol, ev, sw, info_ix = ({1: x[seeds[0]], 2: x[seeds[1]]} for x in (sol, ev, sw, info))
            pub = tree.published()
            for d in pub:
                results['charts'].append(chart_entry(tree, d, tree.nodes[tree.dec[d]]['acts'], sol, ev, sw, info_ix, spec))
            for d in range(len(tree.dec)):
                if d in pub:
                    continue
                mean = (sol[1][d] + sol[2][d]) / 2
                results['other_nodes'].append(dict(
                    stack_depth=depth, opener=opener_name, hero_position=tree.names[tree.owner[d]], node=tree.labels[d],
                    actions=tree.nodes[tree.dec[d]]['acts'],
                    gain_bb_in_sample=max(info_ix[1]['node_gain'][d], info_ix[2]['node_gain'][d]),
                    reach=round(float(ev[1][d]['reach'].sum() / max(ev[1][0]['reach'].sum(), 1e-300)), 6),
                    aggressive={CLASSES[i]: round(float(mean[i, 1]), 3) for i in range(N)}))
            results['solves'].append(dict(stack_depth=depth, opener=opener_name, seconds=round(time.time() - ts, 1),
                                          decision_nodes=len(tree.dec), terminals=len(tree.terms),
                                          seeds={str(s): {k2: v for k2, v in info[s].items() if k2 != 'node_gain'}
                                                 for s in seeds}))
            tmp = out_path + '.tmp'
            json.dump(results, open(tmp, 'w'), indent=None, separators=(',', ':'))
            os.replace(tmp, out_path)
            log(f'  saved {opener_name} {depth} BB in {time.time() - ts:.0f}s: '
                f'{ {s: (info[s]["iterations"], info[s]["in_sample_gain_bb_per_decision"], info[s]["exploitability_bb_per_hand"]) for s in seeds} }')
    runner.close()


def _in_raise_branch(tree, node_id):
    """True when a terminal lies under the opener's RAISE action."""
    root = tree.nodes[0]
    if not tree.allow_raise:
        return False
    lo = root['children'][1]
    hi = root['children'][2]
    return lo <= node_id < hi


def _arg(name, default=None):
    if name in sys.argv:
        return sys.argv[sys.argv.index(name) + 1]
    return default


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'deals':
        cmd_deals(sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]) if len(sys.argv) > 5 else 24)
    elif cmd == 'solve':
        op = _arg('--openers')
        dp = _arg('--depths')
        cmd_solve(sys.argv[2], sys.argv[3], T=int(_arg('--table', 6)), allow_raise='--no-raise' not in sys.argv,
                  openers=op.split(',') if op else None, depths=[int(x) for x in dp.split(',')] if dp else None,
                  workers=int(_arg('--workers', 20)), n_train=int(_arg('--n-train', 1000000)),
                  n_eval=int(_arg('--n-eval', 2000000)), early_from=_arg('--early-from'),
                  early_random='--early-random' in sys.argv,
                  seeds=tuple(int(x) for x in _arg('--seeds', '1,2').split(',')))
    else:
        raise SystemExit(__doc__)
