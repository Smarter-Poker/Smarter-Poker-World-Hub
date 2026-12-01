"""Checks for solver_fourway.py.

  python3 test_solver_fourway.py

The comparison with solver_multiway needs the equity matrix (NASH_MATRIX_DIR,
default /home/claude/nash) and the three-way tables (NASH_WORK_DIR, default
/home/claude/nash4: w3.npy, mc_seed1.npz). It is skipped, loudly, without them.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import solver_multiway as m  # noqa: E402
import solver_fourway as f  # noqa: E402

MATRIX_DIR = os.environ.get('NASH_MATRIX_DIR', '/home/claude/nash')
WORK_DIR = os.environ.get('NASH_WORK_DIR', '/home/claude/nash4')


def test_share():
    assert f.share(5, (4, 3, 2)) == 1.0
    assert f.share(5, (5, 3, 2)) == 0.5
    assert f.share(5, (5, 5, 5)) == 0.25
    assert f.share(4, (5, 3)) == 0.0


def test_four_way_pots_conserve_chips():
    for S in (2, 3, 6, 8):
        g = m.Game(9, 'CO', S, 1.0)
        assert g.behind == ['BTN', 'SB', 'BB']
        main4, side4, main3 = f.Solver4.pots4(g)
        # CO, BTN and SB put in S each, the BB S - 1 after his 1 BB ante, which is in the pot too
        assert abs(main4 + side4 - (3 * S + (S - 1) + 1)) < 1e-9
        # without the BB: three stacks, his blind and his ante
        assert abs(main3 - (3 * S + 2)) < 1e-9
    assert f.Solver4.pots4(m.Game(6, 'CO', 5, 1.0)) == f.Solver4.pots4(m.Game(9, 'CO', 5, 1.0))


def test_truncated_game_matches_solver_multiway():
    """With the big blind forced to fold after two callers and one overcall
    range per seat, margins4 must reproduce solver_multiway.margins exactly."""
    need = [f'{MATRIX_DIR}/eq169.npy', f'{WORK_DIR}/w3.npy', f'{WORK_DIR}/mc_seed1.npz']
    if not all(os.path.exists(p) for p in need):
        print('SKIPPED comparison with solver_multiway: equity tables not found')
        return False
    sv = f.Solver4(MATRIX_DIR)
    tabs = m.load_tables(WORK_DIR, None, replicate=(1, 0))
    rng = np.random.default_rng(3)
    for S in (3, 6):
        g = m.Game(9, 'CO', S, 1.0)
        J = rng.random(m.N)
        C0 = [rng.random(m.N) for _ in range(3)]
        sb, bb = rng.random(m.N), rng.random(m.N)
        con = sv.contract(tabs, J, C0)
        old = sv.margins(g, J, C0, [np.zeros(m.N), sb, bb], con)
        new = sv.margins4(g, J, C0, {(0, 1): sb, (0, 2): bb, (1, 2): bb}, np.zeros(m.N), con, None)
        assert np.allclose(old['jm'], new['jm'], atol=1e-9)
        for i in range(3):
            assert np.allclose(old['cm0'][i], new['cm0'][i], atol=1e-9), i
        assert np.allclose(old['cm1'][1], new['cm1'][(0, 1)], atol=1e-9)
        assert np.allclose(old['m2'], new['two_callers'], atol=1e-9)
        # the pooled big-blind overcall margin is the reach-weighted mix of the two split ones
        mix = (new['reach1'][(0, 2)] * (new['cm1'][(0, 2)] - 1) + new['reach1'][(1, 2)] * (new['cm1'][(1, 2)] - 1))
        mix = mix / (new['reach1'][(0, 2)] + new['reach1'][(1, 2)]) + 1
        assert np.allclose(old['cm1'][2], mix, atol=1e-7)
    return True


def test_four_way_terms_on_a_tiny_sample():
    """contract4 on hand-made deals: everybody calls everything."""
    if not os.path.exists(f'{MATRIX_DIR}/eq169.npy'):
        print('SKIPPED contract4 check: no equity matrix')
        return False
    sv = f.Solver4(MATRIX_DIR)
    g = m.Game(9, 'CO', 5, 1.0)
    zeros = np.zeros((m.N, 2), dtype=np.intp)
    s4 = np.zeros((m.N, 2), dtype=np.float32)
    s3 = np.zeros((m.N, 2), dtype=np.float32)
    s4[0], s3[0] = (1.0, 0.0), (1.0, 1.0)      # class 0: wins everything once, loses only to the BB once
    mc = dict(o1=zeros, o2=zeros, o3=zeros, s4=s4, s3=s3)
    one = np.ones(m.N)
    q = sv.contract4(g, mc, one, [one, one, one], {ij: one for ij in f.PAIRS}, one)
    main4, side4, main3 = sv.pots4(g)
    assert (main4, side4, main3) == (17.0, 3.0, 17.0)
    # deal 1: 17 + 3 instead of 17 -> +3. deal 2: side pot 3 instead of the 17 pot -> -14.
    assert abs(q['open'][0] - (3 - 14) / 2) < 1e-6
    assert abs(q['bb_den'][0] - 1) < 1e-6 and abs(q['f4'][0] - 1) < 1e-6
    # as the big blind: wins 17 once for 4 risked, loses 4 once
    assert abs(q['bb_num'][0] - ((17 - 4) + (0 - 4)) / 2) < 1e-6
    assert abs(q['open'][1] - 0.0) < 1e-6
    return True


if __name__ == '__main__':
    ran = skipped = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            if fn() is False:
                skipped += 1
            else:
                ran += 1
                print('ok', name)
    print(f'{ran} passed, {skipped} skipped')
