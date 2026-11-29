"""Fast checks for solver_multiway.py (under 30 s).

  python3 test_solver_multiway.py            # or: pytest test_solver_multiway.py

The blind-versus-blind check needs eq169.npy / w169.npy / classes.json from
eqmatrix.py; point NASH_MATRIX_DIR at them (default /home/claude/nash). It is
skipped, loudly, when they are absent.
"""
import os
import random
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import solver_multiway as m  # noqa: E402

MATRIX_DIR = os.environ.get('NASH_MATRIX_DIR', '/home/claude/nash')


def close(a, b, tol=1e-9):
    return abs(a - b) <= tol


def test_two_way_pots_with_bb_ante():
    # 3-max, 10 BB, 1 BB big-blind ante. The BB plays for 9.
    g = m.Game(3, 'BTN', 10, 1.0)
    assert g.behind == ['SB', 'BB']
    # BTN v SB: 10 + 10 + dead BB blind 1 + ante 1
    assert close(g.pot2[0], 22.0) and close(g.eff2[0], 10.0)
    # BTN v BB: 9 + 9 + ante 1 + dead SB 0.5
    assert close(g.pot2[1], 19.5) and close(g.eff2[1], 9.0)
    # SB v BB: 9 + 9 + ante 1, and the same heads-up
    assert close(m.Game(3, 'SB', 10, 1.0).pot2[0], 19.0)
    assert close(m.Game(2, 'SB', 10, 1.0).pot2[0], 19.0)
    # no ante: the classic 20 BB pot
    assert close(m.Game(2, 'SB', 10, 0.0).pot2[0], 20.0)
    # 6-max UTG v MP: both blinds and the ante are dead
    assert close(m.Game(6, 'UTG', 10, 1.0).pot2[0], 22.5)


def test_three_way_pots_conserve_chips():
    for table, opener, S, ante in [(3, 'BTN', 10, 1.0), (6, 'UTG', 8, 1.0), (9, 'HJ', 15, 1.0),
                                   (6, 'CO', 12, 0.0), (3, 'BTN', 2, 1.0)]:
        g = m.Game(table, opener, S, ante)
        for i in range(g.k):
            for j in range(i + 1, g.k):
                main, side = g.pot3(i, j)
                # every chip in the pots was put there by somebody
                live = 2 * S + (g.cost3(j) if g.behind[j] == 'BB' else S)
                dead = ante + sum(m.blind(p) for p in ('SB', 'BB')
                                  if p not in (opener, g.behind[i], g.behind[j]))
                assert close(main + side, live + dead), (table, opener, i, j)
                # the side pot exists only when the short BB is in, and is 2 * ante
                assert close(side, 2 * ante if g.behind[j] == 'BB' else 0.0)
    g = m.Game(3, 'BTN', 10, 1.0)
    assert g.pot3(0, 1) == (28.0, 2.0)          # 3 x 9 + ante, side 1 + 1
    assert close(g.cost3(1), 9.0)
    g = m.Game(6, 'UTG', 10, 1.0)
    assert g.pot3(0, 1) == (32.5, 0.0)          # UTG, MP, CO: 30 + 1.5 + 1
    assert g.pot3(0, 4) == (28.5, 2.0)          # UTG, MP, BB: 27 + 1 + dead SB 0.5
    assert g.pot3(3, 4) == (28.0, 2.0)          # UTG, SB, BB


def test_exact_triple_counts():
    classes = m.class_list()
    idx = {c: k for k, c in enumerate(classes)}
    row = m.w3_row(classes, idx['AA'])
    assert close(row.sum(), m.PAIRS3, 0.5)
    assert row[idx['KK'], idx['QQ']] == 36
    assert row[idx['AKs'], idx['AKs']] == 2      # two aces left, one AKs each
    assert row[idx['AA'], idx['AA']] == 0        # only one other AA combo exists
    assert np.allclose(row, row.T)


def test_three_way_equity_symmetry():
    import eval7
    classes = m.class_list()
    idx = {c: k for k, c in enumerate(classes)}
    cc, deck, rng = m.card_combos(classes), m.make_deck(), random.Random(7)
    a, b, c = idx['AA'], idx['KK'], idx['72o']
    t0, t1, h01, h02, h12, n = m.sample_cell(cc[a], cc[b], cc[c], 50, 5, rng, deck, eval7.evaluate)
    assert n == 1000 and 0 <= t0 + t1 <= n
    assert t0 > t1 > n - t0 - t1                 # AA > KK > 72o three ways
    assert 0.75 < h01 / n < 0.90                 # AA v KK heads-up is about 0.82
    # same class twice: the two copies must be interchangeable
    x = idx['AKo']
    r = m.sample_cell(cc[x], cc[x], cc[idx['QQ']], 400, 5, rng, deck, eval7.evaluate)
    assert abs(r[0] - r[1]) / r[5] < 0.03 and abs(r[2] / r[5] - 0.5) < 0.03
    # tensor layout: shares sum to one over the three seats, heads-up shares are complementary
    cells = np.array([[a, b, c]], dtype=np.int16)
    sums = np.array([[t0, t1, h01, h02, h12]], dtype=np.float32)
    w3n = np.ones((m.N, m.N, m.N))
    W, T, H = (z.reshape(m.N, m.N, m.N) for z in m.tensors_from_cells(cells, sums, np.array([n]), w3n))
    assert close(T[a, b, c] + T[b, a, c] + T[c, a, b], 1.0, 1e-5)
    assert close(T[a, b, c], T[a, c, b], 1e-6)
    assert close(H[a, c, b] + H[b, c, a], 1.0, 1e-5)      # a v b with c dead
    assert close(H[a, c, b], h01 / n, 1e-5) and close(H[b, a, c], h12 / n, 1e-5)


def test_blind_versus_blind_matches_solver_v2():
    if not os.path.exists(f'{MATRIX_DIR}/eq169.npy'):
        print(f'SKIPPED blind-versus-blind check: no equity matrix in {MATRIX_DIR}')
        return
    sv = m.Solver(MATRIX_DIR)
    r = sv.solve(2, 'SB', 10, 1.0, None, iters=600)
    assert abs(sv.pct(r['J']) - 74.0) < 0.5, sv.pct(r['J'])
    assert abs(sv.pct(r['C0'][0]) - 56.4) < 0.5, sv.pct(r['C0'][0])
    assert r['gain'] < 0.005
    r = sv.solve(2, 'SB', 10, 0.0, None, iters=600)
    assert abs(sv.pct(r['J']) - 58.3) < 0.5 and abs(sv.pct(r['C0'][0]) - 37.4) < 0.5
    # one player behind is the same game at every table size
    r3 = sv.solve(3, 'SB', 10, 1.0, None, iters=600)
    r9 = sv.solve(9, 'SB', 10, 1.0, None, iters=600)
    assert np.allclose(r3['J'], r9['J'])


if __name__ == '__main__':
    import time
    t = time.time()
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            print('ok', name)
    print(f'all passed in {time.time() - t:.1f}s')
