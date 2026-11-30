"""Independent check of solver_fourway.py: deal real cards to four players,
let them play the solved strategies, pay the pots from first principles
(contributions and side pots, nothing borrowed from the solver's pot
formulas), and compare the simulated jam/call margins with the solver's.

  python3 simcheck_fourway.py <matrix_dir> <work_dir> <seed> <depth> [deals_per_hand] [sol_9_seedN.npz]

With the last argument the table is nine-handed: UTG to HJ are dealt hands they
FOLD (their first-in ranges from that solver_multiway solution, which is only a
proxy at these depths because that model truncates there), so the deck the
last four players draw from is the deck five folds leave behind.

A real deal also carries the card removal of the players who folded, which the
solver ignores, so this measures that approximation too. Prints one line per
hand with z = (simulated - solver) / standard error.
"""
import random
import sys

import numpy as np

import solver_multiway as m
import solver_fourway as f


def settle(hero, values, stacks, dead):
    """Hero's winnings. values/stacks: {seat: hand value / chips put in} for the
    players all-in; dead money goes to the first pot."""
    won, prev, first = 0.0, 0.0, True
    for level in sorted(set(stacks.values())):
        inpot = [p for p in stacks if stacks[p] >= level]
        pot = (level - prev) * len(inpot) + (dead if first else 0.0)
        best = max(values[p] for p in inpot)
        winners = [p for p in inpot if values[p] == best]
        if hero in winners:
            won += pot / len(winners)
        prev, first = level, False
    return won


def main():
    matrix_dir, work_dir, seed, S = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    deals = int(sys.argv[5]) if len(sys.argv) > 5 else 150000
    early = []
    if len(sys.argv) > 6:
        nine = np.load(sys.argv[6])
        early = [nine[f'{S}|{seat}|J'] for seat in ('UTG', 'UTG+1', 'MP', 'MP+1', 'HJ')]
    import eval7
    sv = f.Solver4(matrix_dir)
    sol = np.load(f'{work_dir}/sol4_seed{seed}.npz')
    J, C0 = sol[f'{S}|J'], list(sol[f'{S}|C0'])
    C1 = {ij: sol[f'{S}|C1'][n] for n, ij in enumerate(f.PAIRS)}
    C2 = sol[f'{S}|C2']
    g = m.Game(f.TABLE, f.OPENER, S, 1.0)
    tabs, mc = m.load_tables(work_dir, [seed]), f.load_mc4(work_dir, seed)
    mg = sv.margins4(g, J, C0, C1, C2, sv.contract(tabs, J, C0), sv.contract4(g, mc, J, C0, C1, C2))
    I = sv.idx
    deck, ev, rng = m.make_deck(), eval7.evaluate, random.Random(77 + S)
    cc = m.card_combos(sv.classes)
    put = {'CO': float(S), 'BTN': float(S), 'SB': float(S), 'BB': S - 1.0}
    posted = {'CO': 0.0, 'BTN': 0.0, 'SB': 0.5, 'BB': 1.0}

    def cls(a, b):
        a, b = str(a), str(b)
        i, j = m.RANKS.index(a[0]), m.RANKS.index(b[0])
        if i == j:
            return I[a[0] + b[0]]
        if i > j:
            a, b = b, a
        return I[a[0] + b[0] + ('s' if a[1] == b[1] else 'o')]

    def play(hero, hand, need):
        """need: seats that must have folded before the hero acts (the hero
        faces the opener's jam with nobody in). Returns mean margin and its SE."""
        x = I[hand]
        tot = tot2 = 0.0
        n = 0
        others = [p for p in ('CO', 'BTN', 'SB', 'BB') if p != hero]
        while n < deals:
            h = rng.choice(cc[x])
            rest = [c for c in deck if c not in h]
            for jam in early:            # each early seat holds a hand it folds
                while True:
                    a, b = rng.sample(rest, 2)
                    if rng.random() >= jam[cls(a, b)]:
                        break
                rest.remove(a)
                rest.remove(b)
            d = rng.sample(rest, 11)
            hands = {hero: h}
            for k, p in enumerate(others):
                hands[p] = d[2 * k:2 * k + 2]
            board = d[6:]
            u = rng.random
            c = {p: cls(*hands[p]) for p in others}
            if hero != 'CO' and u() >= J[c['CO']]:
                continue
            called = []
            ok = True
            for p in ('BTN', 'SB', 'BB'):
                if p == hero:
                    called.append(p)
                    continue
                if p == 'BTN':
                    rng_p = C0[0]
                elif p == 'SB':
                    rng_p = C1[(0, 1)] if 'BTN' in called else C0[1]
                else:
                    rng_p = (C2 if len(called) == 2 else C0[2] if not called
                             else C1[(0, 2)] if called[0] == 'BTN' else C1[(1, 2)])
                if u() < rng_p[c[p]]:
                    if p in need:
                        ok = False
                        break
                    called.append(p)
            if not ok:
                continue
            live = ['CO'] + called
            dead = 1.0 + sum(posted[p] for p in ('SB', 'BB') if p not in live)
            stacks = {p: put[p] for p in live}
            if len(live) == 1:
                v = dead                     # everybody folded: the opener takes the dead money
            else:
                values = {p: ev(hands[p] + board) for p in live}
                top = sorted(stacks.values())[-2]          # an uncalled excess goes back
                stacks = {p: min(s, top) for p, s in stacks.items()}
                v = settle(hero, values, stacks, dead) - stacks[hero]
            v += posted[hero]                # margin against folding, which loses the blind
            tot += v
            tot2 += v * v
            n += 1
        mean = tot / n
        return mean, ((tot2 / n - mean * mean) / n) ** 0.5

    worst = 0.0
    for hero, need, key, hands in [
        ('CO', (), 'jm', ['A2o', 'K7o', 'T8s', '72o', 'QQ', 'Q5s', 'J7o', '33', '65s']),
        ('SB', ('BTN',), 1, ['A5o', 'K9s', '44', 'J8o', 'Q6o', '22', '87s', 'T5o']),
        ('BB', ('BTN', 'SB'), 2, ['K4o', 'T7s', '32o', 'Q2s', '22', '85o']),
    ]:
        for hand in hands:
            mean, se = play(hero, hand, need)
            model = mg['jm'][I[hand]] if key == 'jm' else mg['cm0'][key][I[hand]]
            z = (mean - model) / se
            worst = max(worst, abs(mean - model))
            print(f'S={S} {hero:3s} {hand:4s} sim {mean:+.4f} +-{se:.4f} | solver {model:+.4f} | '
                  f'diff {mean - model:+.4f} z={z:+.1f}', flush=True)
    print(f'S={S}: largest |sim - solver| {worst:.4f} BB')


if __name__ == '__main__':
    main()
