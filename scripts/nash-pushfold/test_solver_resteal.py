"""Tests and checks for solver_resteal.py.

  python3 test_solver_resteal.py a            # (a) exact pot accounting + sweep vs brute force
  python3 test_solver_resteal.py b <ref6.json> <mine6_noraise.json> <nway_charts.json> <mine9_noraise.json>
                                              # (b) RAISE removed vs solver_nway.py
  python3 test_solver_resteal.py c <resteal_charts.json>   # (c) monotonicity report (not forced)
"""
import itertools
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import solver_resteal as sr  # noqa: E402

CLASSES, N, COMBOS = sr.CLASSES, sr.N, sr.COMBOS


# ------------------------------------------------------------------ (a)

def _brute_payoff(tree, t, vals):
    nd = tree.nodes[tree.terms[t]]
    if nd.get('fold0'):
        return -np.array(nd['contrib'])
    u = -np.array(nd['contrib'], dtype=float)
    for amt, e in nd['pots']:
        el = [p for p in range(tree.P) if e >> p & 1]
        best = max(vals[p] for p in el)
        win = [p for p in el if vals[p] == best]
        for p in win:
            u[p] += amt / len(win)
    return u


def test_pots():
    n_terms = 0
    for T in (6, 9):
        for depth in ((12, 15, 20, 25) if T == 6 else (6, 8)):
            for opener in range(T - 1):
                for allow in ((True, False) if T == 6 else (False,)):
                    tree = sr.Tree(T, depth, opener, allow)
                    S, a = float(depth), 1.0
                    for t, i in enumerate(tree.terms):
                        nd = tree.nodes[i]
                        if nd.get('fold0'):
                            assert nd['contrib'][0] == tree.posted[0]
                            continue
                        n_terms += 1
                        c = nd['contrib']
                        # every chip put in is in exactly one pot
                        assert abs(sum(x for x, _ in nd['pots']) - sum(c)) < 1e-12, (T, depth, opener, nd)
                        # posted money: SB 0.5, BB 1 + ante, the opener 2.0 after a raise, all-ins S
                        live = nd['live']
                        for p in range(tree.P):
                            if p in live and (len(live) > 1 or p != 0 or c[0] == S):
                                assert c[p] == S or (len(live) == 1 and p == 0 and c[p] == tree.raise_to)
                            elif p == 0:
                                assert c[p] in (S, tree.raise_to)
                            else:
                                assert c[p] == tree.posted[p]
                        if len(live) > 1:
                            bb_live = any(tree.is_bb[p] for p in live)
                            main = nd['pots'][0][0]
                            dead = sum(c[p] - (a if tree.is_bb[p] else 0) for p in range(tree.P) if p not in live)
                            exp_main = len(live) * (S - a if bb_live else S) + dead + a
                            assert abs(main - exp_main) < 1e-12, (nd, exp_main)
                            if bb_live and len(live) > 1:
                                assert len(nd['pots']) == 2 and abs(nd['pots'][1][0] - (len(live) - 1) * a) < 1e-12
                            else:
                                assert len(nd['pots']) == 1
                        # zero-sum for every pattern of winners (ties included)
                        for vals in itertools.product((0, 1), repeat=tree.P):
                            u = _brute_payoff(tree, t, vals)
                            assert abs(u.sum()) < 1e-9
    # hand-checked terminals, 6-handed, 20 BB
    tr = sr.Tree(6, 20, 0, True)

    def find(label_path):
        # label_path: actions from the root by name
        n = 0
        for act in label_path:
            nd = tr.nodes[n]
            n = nd['children'][nd['acts'].index(act)]
        return tr.terms.index(n) if tr.nodes[n]['kind'] == 'term' else n
    # UTG raises, everyone folds: UTG wins blinds + ante = +2.5
    t = find(['raise', 'fold', 'fold', 'fold', 'fold', 'fold'])
    u = _brute_payoff(tr, t, (0,) * 6)
    assert np.allclose(u, [2.5, 0, 0, 0, -0.5, -2.0]), u
    # UTG raises, BTN jams, the rest fold, UTG folds: BTN wins 2 + 0.5 + 2 = +4.5
    t = find(['raise', 'fold', 'fold', 'jam', 'fold', 'fold', 'fold'])
    u = _brute_payoff(tr, t, (0,) * 6)
    assert np.allclose(u, [-2, 0, 0, 4.5, -0.5, -2.0]), u
    # UTG raises, BTN jams, BB calls, UTG calls; BB best hand: BB wins main 3*19 + 0.5 + 1 = 58.5,
    # side pot 2 split by UTG/BTN by hand value
    t = find(['raise', 'fold', 'fold', 'jam', 'fold', 'call', 'call'])
    u = _brute_payoff(tr, t, (1, 0, 0, 3, 0, 9))
    assert np.allclose(u, [-20 + 0, 0, 0, -20 + 2, -0.5, 58.5 - 20]), u
    # same, UTG folds: BTN and BB all in, UTG's 2.0 dead; BTN best: main 2*19 + 2 + 0.5 + 1 = 41.5, side 1
    t = find(['raise', 'fold', 'fold', 'jam', 'fold', 'call', 'fold'])
    u = _brute_payoff(tr, t, (1, 0, 0, 3, 0, 2))
    assert np.allclose(u, [-2, 0, 0, 41.5 + 1 - 20, -0.5, -20]), u
    # SB opener raises to 2.0 total, BB jams, SB folds: BB +2
    tr2 = sr.Tree(6, 20, 4, True)
    n = tr2.nodes[0]['children'][1]          # raise
    n = tr2.nodes[n]['children'][1]          # BB jams
    n = tr2.nodes[n]['children'][0]          # SB folds
    u = _brute_payoff(tr2, tr2.terms.index(n), (0, 0))
    assert np.allclose(u, [-2, 2]), u
    print(f'(a) pots: {n_terms} terminals checked (6-handed 12/15/20/25 BB with and without RAISE, '
          f'9-handed jam-only 6/8 BB): every pot sums to the chips put in, main/side pots match the '
          f'closed form, payoffs are zero-sum for every winner pattern; 5 hand-checked terminals exact. PASS')


def _brute_values(tree, n, cls, U, strat, d_stats, reach, w):
    """Per-deal recursive walk: returns value vector; accumulates counterfactual sums."""
    nd = tree.nodes[n]
    if nd['kind'] == 'term':
        return U[nd['t']].astype(np.float64)
    p = nd['owner']
    pr = strat[nd['d']][cls[p]]
    R = w * np.prod([reach[x] for x in range(tree.P) if x != p])
    vals = []
    for a, c in enumerate(nd['children']):
        r2 = reach.copy()
        r2[p] *= pr[a]
        vals.append(_brute_values(tree, c, cls, U, strat, d_stats, r2, w))
    rec = d_stats.setdefault(nd['d'], dict(Rv=np.zeros((len(vals), N)), R=np.zeros(N)))
    for a in range(len(vals)):
        rec['Rv'][a, cls[p]] += R * vals[a][p]
    rec['R'][cls[p]] += R
    return sum(pr[a] * vals[a] for a in range(len(vals)))


def test_sweep():
    cl = np.load('pool/cls_1.npy', mmap_mode='r')
    va = np.load('pool/val_1.npy', mmap_mode='r')
    rng = np.random.default_rng(7)
    worst = 0.0
    for opener, allow in ((0, True), (2, True), (4, True), (1, False)):
        tree = sr.Tree(6, 15, opener, allow)
        strat = []
        for d in range(len(tree.dec)):
            x = rng.random((N, tree.nact[d]))
            strat.append(x / x.sum(axis=1, keepdims=True))
        b = 300
        c = np.asarray(cl[:b, opener:6]).astype(np.int64)
        U = tree.term_payoffs(tree.winner_masks(np.asarray(va[:b, opener:6])))
        w = rng.random(b)
        out, W, _ = sr.sweep(tree, c, U, w, strat)
        ref = {}
        for i in range(b):
            _brute_values(tree, 0, c[i], U[i], strat, ref, np.ones(tree.P), w[i])
        for d in range(len(tree.dec)):
            if d not in ref:
                continue
            worst = max(worst, float(np.abs(out[d]['Rv'] - ref[d]['Rv']).max()), float(np.abs(out[d]['R'] - ref[d]['R']).max()))
        # payoffs vs an independent showdown per deal
        for i in range(b):
            for t in range(len(tree.terms)):
                assert np.allclose(U[i, t], _brute_payoff(tree, t, tuple(int(v) for v in va[i, opener:6])), atol=1e-4)
    assert worst < 1e-3, worst
    print(f'(a) sweep: counterfactual sums equal a per-deal recursive walk (max abs difference {worst:.2e}, float32 payoffs); '
          f'terminal payoffs equal an independent showdown on 300 real deals x 4 trees. PASS')


# ------------------------------------------------------------------ (b)

def _first_in(js, depth, opener, T):
    """(jam prob per hand (mean of seeds), published dict hand -> 'jam'/'fold'/None, margins, se)."""
    for c in js['charts']:
        if c['stack_depth'] == depth and c['opener'] == opener and c['node'] in ('fold_to_hero', 'first_in'):
            if c['node'] == 'fold_to_hero':  # solver_nway.py format
                play = set(filter(None, c['play'].split(',')))
                mixed = c['mixed']
                jam = {h: (1.0 if h in play else (mixed[h] if h in mixed else 0.0)) for h in CLASSES}
                pub = {h: ('jam' if h in play else (None if h in mixed else 'fold')) for h in CLASSES}
                return jam, pub, c['margins'], c['se'], c['pct']
            jam = {h: c['hands'][h]['strategy']['jam'] for h in CLASSES}
            pub = {h: c['hands'][h]['published'] for h in CLASSES}
            return (jam, pub, {h: c['hands'][h]['margin']['jam-fold'] for h in CLASSES},
                    {h: c['hands'][h]['se']['jam-fold'] for h in CLASSES}, c['pct']['jam'])
    return None


def check_b(ref6, mine6, ref9, mine9):
    rows = []
    worst = dict(conflicts=0, pct=0.0, z=0.0)
    for refp, minep, T in ((ref6, mine6, 6), (ref9, mine9, 9)):
        if not (os.path.exists(refp) and os.path.exists(minep)):
            print(f'(b) {T}-handed: missing {refp} or {minep}: NOT RUN')
            continue
        R, M = json.load(open(refp)), json.load(open(minep))
        keys = sorted({(s['stack_depth'], s['opener']) for s in M['solves']})
        for depth, opener in keys:
            a = _first_in(R, depth, opener, T)
            b = _first_in(M, depth, opener, T)
            if a is None or b is None:
                continue
            ja, pa, ma, sa, pcta = a
            jb, pb, mb, sb, pctb = b
            conflicts = [h for h in CLASSES if pa[h] and pb[h] and pa[h] != pb[h]]
            same_pub = sum(1 for h in CLASSES if pa[h] == pb[h])
            dj = max(abs(ja[h] - jb[h]) for h in CLASSES)
            zs = [abs(ma[h] - mb[h]) / np.hypot(sa[h], sb[h]) for h in CLASSES
                  if sa[h] not in (None, 0) and sb[h] not in (None, 0) and np.isfinite(sa[h]) and np.isfinite(sb[h])]
            dm = max(abs(ma[h] - mb[h]) for h in CLASSES)
            pct_a = float(sum(ja[h] * COMBOS[i] for i, h in enumerate(CLASSES)) / COMBOS.sum() * 100)
            pct_b = float(sum(jb[h] * COMBOS[i] for i, h in enumerate(CLASSES)) / COMBOS.sum() * 100)
            rows.append((T, depth, opener, round(pct_a, 2), round(pct_b, 2), len(conflicts), same_pub,
                         round(dj, 4), round(dm, 4), round(max(zs), 2)))
            worst['conflicts'] += len(conflicts)
            worst['pct'] = max(worst['pct'], abs(pct_a - pct_b))
            worst['z'] = max(worst['z'], max(zs))
    print('(b) RAISE removed vs solver_nway.py first-in jam charts')
    print('T depth opener | jam% ref | jam% mine | opposite pure | same publication (of 169) | max |jam prob diff| | max |margin diff| BB | max |margin diff|/combined SE')
    for r in rows:
        print(' '.join(str(x) for x in r))
    ok = worst['conflicts'] == 0 and worst['pct'] <= 1.0 and worst['z'] <= 3.0
    print(f'(b) tolerance: no hand published pure in opposite directions; jam% within 1.0 point; every per-hand '
          f'held-out margin within 3 combined standard errors. worst: {worst}. {"PASS" if ok and rows else "FAIL" if rows else "NOT RUN"}')
    return rows


# ------------------------------------------------------------------ (c)

def check_c(path):
    js = json.load(open(path))
    ch = js['charts']
    seats = sr.SEATS[js['table_size']]
    depths = sorted({c['stack_depth'] for c in ch})
    fi = {(c['stack_depth'], c['opener']): c['pct'] for c in ch if c['node'] == 'first_in'}
    vr = {(c['stack_depth'], c['opener'], c['hero_position']): c['pct']['jam'] for c in ch if c['node'] == 'vs_raise'}
    print('(c) monotonicity report (reported, not forced)')
    print('first-in % by depth (fold/raise/jam):')
    for o in seats[:-1]:
        print(f'  {o}: ' + '  '.join(f'{d}BB {fi[(d, o)]["fold"]:.1f}/{fi[(d, o)]["raise"]:.1f}/{fi[(d, o)]["jam"]:.1f}'
                                      for d in depths if (d, o) in fi))
    v1 = []
    for o in seats[:-1]:
        js_ = [fi[(d, o)]['jam'] for d in depths if (d, o) in fi]
        for i in range(1, len(js_)):
            if js_[i] > js_[i - 1] + 0.5:
                v1.append((o, depths[i - 1], depths[i], js_[i - 1], js_[i]))
    print(f'  first-in jam % that GROWS with depth by more than 0.5 point: {len(v1)} {v1}')
    v1b = []
    for d in depths:
        tot = [fi[(d, o)]['raise'] + fi[(d, o)]['jam'] for o in seats[:-1] if (d, o) in fi]
        for i in range(1, len(tot)):
            if tot[i] + 0.5 < tot[i - 1]:
                v1b.append((d, seats[i - 1], seats[i], tot[i - 1], tot[i]))
    print(f'  first-in open % (raise+jam) that SHRINKS from an earlier to a later opener by more than 0.5 point: {len(v1b)} {v1b}')
    print('resteal (jam vs the raise) % by responder, opener and depth:')
    v2, v3 = [], []
    for d in depths:
        for r in seats[1:]:
            row = [(o, vr[(d, o, r)]) for o in seats[:seats.index(r)] if (d, o, r) in vr]
            print(f'  {d}BB {r}: ' + ', '.join(f'vs {o} {p:.1f}' for o, p in row))
            for i in range(1, len(row)):
                if row[i][1] + 0.5 < row[i - 1][1]:
                    v2.append((d, r, row[i - 1], row[i]))
    for r in seats[1:]:
        for o in seats[:seats.index(r)]:
            vals = [(d, vr[(d, o, r)]) for d in depths if (d, o, r) in vr]
            for i in range(1, len(vals)):
                if vals[i][1] > vals[i - 1][1] + 0.5:
                    v3.append((o, r, vals[i - 1], vals[i]))
    print(f'  resteal % WIDER against an earlier opener than a later one (by more than 0.5 point): {len(v2)} {v2}')
    print(f'  resteal % that GROWS with depth (by more than 0.5 point): {len(v3)} {v3}')
    return dict(first_in_jam_grows_with_depth=v1, open_shrinks_later=v1b, resteal_wider_vs_earlier=v2,
                resteal_grows_with_depth=v3)


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    what = sys.argv[1] if len(sys.argv) > 1 else 'a'
    if what == 'a':
        test_pots()
        test_sweep()
    elif what == 'b':
        check_b(*sys.argv[2:6])
    elif what == 'c':
        check_c(sys.argv[2])
