"""Jam/fold Nash equilibrium, version 2 (2026-11-29 training answer audit).

Version 1 (solver.py) solved one table: 6-max, no ante. Training then served
those charts under 9-max, 3-max and heads-up tournament tables that display a
1 BB big-blind ante, so the chart no longer matched the hand on screen.

Version 2 solves the table the player is actually shown:
  * table sizes 2, 3, 6 and 9
  * a big-blind ante (dead money, posted by the BB before the blind)
  * the same chip-EV, single-overcall model as version 1 (the first caller
    closes the action), fictitious play over the 169x169 all-in equity matrix
  * every chart records the hands closest to the threshold on the fold side,
    so a drill can ask real decisions instead of 72o

Stacks are quoted before blinds and ante are posted. The BB posts the ante
first, so a pot contested with the BB is played for min(S, S - ante).

Usage:
  python3 eqmatrix.py                      # writes eq169.npy, w169.npy, classes.json
  python3 solver_v2.py <dir-with-matrix> <out.json>
"""
import json
import sys

import numpy as np

N = 169
TOTAL_COMBOS = 1225.0  # C(50,2) hands available to one opponent

OPENERS = {
    9: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB'],
    6: ['UTG', 'MP', 'CO', 'BTN', 'SB'],
    3: ['BTN', 'SB'],
    2: ['SB'],
}
DEPTHS = list(range(2, 21)) + [25]
BLIND = {'SB': 0.5, 'BB': 1.0}


def blind(pos):
    return BLIND.get(pos, 0.0)


class Solver:
    def __init__(self, matrix_dir):
        self.eq = np.load(f'{matrix_dir}/eq169.npy')
        self.w = np.load(f'{matrix_dir}/w169.npy')
        self.classes = json.load(open(f'{matrix_dir}/classes.json'))
        self.idx = {c: k for k, c in enumerate(self.classes)}
        self.combos = np.array(
            [6 if len(c) == 2 else (4 if c.endswith('s') else 12) for c in self.classes]
        )

    def vs_range(self, strat):
        """Per hero class: equity against `strat`, and P(opponent holds a hand in it)."""
        weighted = self.w * strat[None, :]
        mass = weighted.sum(axis=1)
        with np.errstate(invalid='ignore', divide='ignore'):
            e = (weighted * self.eq).sum(axis=1) / np.where(mass > 0, mass, 1)
        return np.where(mass > 0, e, 0.5), mass / TOTAL_COMBOS

    def evs(self, pusher, behind, S, ante, J, C):
        """Jam-minus-fold margin for the pusher, call-minus-fold margin per caller."""
        dead_total = 1.5 + ante
        caller_margin = []
        e_vs_j, _ = self.vs_range(np.clip(J, 0, 1))
        for cpos in behind:
            eff = min(S, S - ante) if cpos == 'BB' else S
            dead = dead_total - blind(pusher) - blind(cpos)
            ev_call = e_vs_j * (2 * eff + dead) - eff
            caller_margin.append(ev_call - (-blind(cpos)))
        ev_push = np.zeros(N)
        p_nofold = np.ones(N)
        for i, cpos in enumerate(behind):
            e_i, p_call = self.vs_range(np.clip(C[i], 0, 1))
            eff = min(S, S - ante) if cpos == 'BB' else S
            dead = dead_total - blind(pusher) - blind(cpos)
            ev_push += p_nofold * p_call * (e_i * (2 * eff + dead) - eff)
            p_nofold = p_nofold * (1 - p_call)
        ev_push += p_nofold * (dead_total - blind(pusher))
        return ev_push - (-blind(pusher)), caller_margin

    def solve(self, table, pusher, S, ante, iters=3000):
        order = OPENERS[table] + ['BB']
        behind = order[order.index(pusher) + 1:]
        J = np.zeros(N)
        J[[self.idx['AA'], self.idx['KK'], self.idx['QQ'], self.idx['AKs']]] = 1.0
        C = [np.zeros(N) for _ in behind]
        for c in C:
            c[[self.idx['AA'], self.idx['KK']]] = 1.0
        for t in range(1, iters + 1):
            jm, cm = self.evs(pusher, behind, S, ante, J, C)
            a = 2.0 / (t + 2.0)
            J = (1 - a) * J + a * (jm > 0)
            for i in range(len(behind)):
                C[i] = (1 - a) * C[i] + a * (cm[i] > 0)
        jm, cm = self.evs(pusher, behind, S, ante, J, C)
        # How much a player could still gain by deviating from the averaged
        # strategy, in big blinds per hand dealt. Zero is an exact equilibrium.
        gap_j = float((np.maximum(jm, 0) * (1 - J) + np.maximum(-jm, 0) * J) @ self.combos / 1326)
        gap_c = max(
            float((np.maximum(m, 0) * (1 - c) + np.maximum(-m, 0) * c) @ self.combos / 1326)
            for m, c in zip(cm, C)
        )
        return J, C, jm, cm, behind, max(gap_j, gap_c)

    def pct(self, strat):
        return float((strat * self.combos).sum() / 1326 * 100)

    def matrix(self, strat, margin, key):
        """Sparse matrix: every hand played, plus the nearest hands on the fold side."""
        out = {}
        played = 0
        for i, c in enumerate(self.classes):
            f = round(float(strat[i]), 3)
            if f >= 0.02:
                f = 1.0 if f > 0.98 else f
                out[c] = {key: f, 'fold': round(1 - f, 3)}
                played += 1
        folds = [i for i in range(N) if strat[i] < 0.02]
        folds.sort(key=lambda i: -margin[i])  # closest to the threshold first
        for i in folds[:max(12, min(40, round(played * 0.6)))]:
            out[self.classes[i]] = {key: 0.0, 'fold': 1.0}
        return out


def main():
    matrix_dir, out_path = sys.argv[1], sys.argv[2]
    solver = Solver(matrix_dir)
    charts = []
    worst_gap = 0.0
    for table in (2, 3, 6, 9):
        for ante in (0.0, 1.0):
            for S in DEPTHS:
                line = []
                for pusher in OPENERS[table]:
                    J, C, jm, cm, behind, gap = solver.solve(table, pusher, S, ante)
                    worst_gap = max(worst_gap, gap)
                    charts.append({
                        'table_size': table, 'ante_bb': ante, 'stack_depth': S,
                        'hero_position': pusher, 'villain_action': 'fold_to_hero',
                        'pct': round(solver.pct(J), 1), 'gap_bb': round(gap, 5),
                        'hand_matrix': solver.matrix(J, jm, 'push'),
                    })
                    line.append(f'{pusher} {charts[-1]["pct"]}%')
                    if pusher == 'SB':
                        bb = C[behind.index('BB')]
                        charts.append({
                            'table_size': table, 'ante_bb': ante, 'stack_depth': S,
                            'hero_position': 'BB', 'villain_action': 'sb_push',
                            'pct': round(solver.pct(bb), 1), 'gap_bb': round(gap, 5),
                            'hand_matrix': solver.matrix(bb, cm[behind.index('BB')], 'call'),
                        })
                        line.append(f'BB call {charts[-1]["pct"]}%')
                print(f'{table}-max ante={ante} S={S}: ' + ', '.join(line), flush=True)
    json.dump({'model': 'jam_fold_nash_chip_ev_single_overcall_v2',
               'worst_gap_bb': round(worst_gap, 5), 'charts': charts},
              open(out_path, 'w'), separators=(',', ':'))
    print(f'saved {len(charts)} charts, worst gap {worst_gap:.5f} bb')


if __name__ == '__main__':
    main()
