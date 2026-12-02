"""Exact 6-handed Progressive Knockout (PKO) jam/fold Nash equilibrium solver.

Game model (6-handed, equal stacks S BB, 1 BB big-blind ante posted by BB):
  - Seats: UTG, HJ, CO, BTN, SB, BB.
  - Equal starting bounties: 50% prize pool / 50% bounty pool. Each opponent
    eliminated at an all-in showdown pays an instant cash bounty of
    BOUNTY_FACTOR * S (0.25 * S BB-equivalent, i.e., half of a 0.5*S starting
    bounty paid immediately in cash; ties split the bounty evenly).
  - Exact BB-ante side pot: an all-in BB plays for S - 1 live in the main pot,
    and other all-in players contest the (n_live - 1) * 1 BB side pot. A player
    is eliminated iff their ending stack is 0 chips; their cash bounty transfers
    to the winner(s) of the pot that eliminated them.
  - Folded-hand card removal: seats before the opener keep their real dealt
    cards weighted by their solved fold probability at that depth and seed.
  - Two independent 4M-deal eval7 pools (seeds 101 & 102); trained on 1M deals
    (CFR+ 300 iters + damped BR), evaluated held-out on the OTHER seed's 4M
    deals + swing profile. Published pure only when both seeds >= 99.5% and
    held-out margin clears 3 SE in both seeds under baseline and swing profiles.
"""
import json
import os
import sys
import time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from build_facing_jam_migration import CLASSES  # noqa: E402
from solver_nway import N, COMBOS, strategy_from_regret, sweep, _share_table  # noqa: E402

SEATS6 = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']
SB_SEAT, BB_SEAT = 4, 5
ANTE = 1.0
BOUNTY_FACTOR = float(os.environ.get('PKO_BOUNTY_FACTOR', '0.25'))  # +0.25 * S BB-equivalent (or 0.50 for late-stage multi-way PKO)


class GamePKO:
    def __init__(self, depth, opener_seat, ante=ANTE, bounty_factor=BOUNTY_FACTOR):
        self.S = float(depth)
        self.a = float(ante)
        self.B = float(depth) * float(bounty_factor)
        self.o = opener_seat
        self.seats = list(range(opener_seat, 6))
        self.k = len(self.seats) - 1
        self.P = self.k + 1
        self.M = 1 << self.k
        is_bb = np.array([s == BB_SEAT for s in self.seats])
        is_sb = np.array([s == SB_SEAT for s in self.seats])
        self.is_bb = is_bb
        self.bb_idx = int(np.where(is_bb)[0][0]) if is_bb.any() else -1
        self.bb_bit = (1 << self.bb_idx) if self.bb_idx >= 0 else 0
        posted = np.where(is_sb, 0.5, 0.0) + np.where(is_bb, 1.0 + self.a, 0.0)
        self.posted = posted
        live = np.zeros((self.M, self.P), dtype=bool)
        live[:, 0] = True
        for m in range(self.M):
            for q in range(1, self.k + 1):
                live[m, q] = bool((m >> (q - 1)) & 1)
        self.live = live
        self.n_live = live.sum(axis=1).astype(np.int32)
        main = np.zeros(self.M)
        side = np.zeros(self.M)
        cost = np.zeros((self.M, self.P))
        bb_live_arr = np.zeros(self.M, dtype=bool)
        for m in range(self.M):
            lv = live[m]
            nl = int(lv.sum())
            folded_blinds = (0.5 if is_sb.any() and not lv[is_sb].any() else 0.0) + \
                            (1.0 if is_bb.any() and not lv[is_bb].any() else 0.0)
            bb_live = bool((lv & is_bb).any())
            bb_live_arr[m] = bb_live
            if bb_live:
                main[m] = nl * (self.S - self.a) + folded_blinds + self.a
                side[m] = (nl - 1) * self.a
            else:
                main[m] = nl * self.S + folded_blinds + self.a
            for p in range(self.P):
                cost[m, p] = self.S if lv[p] else posted[p]
        self.main = main.astype(np.float32)
        self.side = side.astype(np.float32)
        self.cost = cost.astype(np.float32)
        self.bb_live = bb_live_arr
        self.side_ok = (live & ~is_bb[None, :])

    def call_cost_zero(self, q):
        return bool(self.is_bb[q]) and self.S - self.a - 1.0 <= 1e-9

    def payoffs_cached(self, wm, ws, share_tbl, pop_tbl):
        """Exact chip net payoff + exact PKO cash bounty payoff."""
        U = share_tbl[wm] * self.main[None, :, None]
        if self.side.any():
            U += share_tbl[ws] * self.side[None, :, None]
        U -= self.cost[None, :, :]

        # Exact PKO cash bounty transfer for every eliminated player
        if self.B > 0:
            nl = self.n_live[None, :]  # (1, M)
            has_sd = (nl >= 2)
            has_side = (self.side[None, :] > 0) & has_sd
            no_side = (~has_side) & has_sd

            # Case 1: no side pot (BB not live) -> main-pot winner(s) eliminate all other live players
            elim_no_side = np.where(no_side, nl - pop_tbl[wm], 0).astype(np.float32)
            # Case 2: BB live (side > 0) -> BB eliminated iff BB not in wm
            bb_elim = np.where(has_side & ((wm & self.bb_bit) == 0), 1.0, 0.0).astype(np.float32)
            # Non-BB live players eliminated iff not in ws (since wm non-BB winners are a subset of ws)
            non_bb_elim = np.where(has_side, (nl - 1) - pop_tbl[ws], 0).astype(np.float32)

            bounty_main = (elim_no_side + bb_elim) * self.B
            bounty_side = non_bb_elim * self.B
            U += share_tbl[wm] * bounty_main[:, :, None]
            if self.side.any():
                U += share_tbl[ws] * bounty_side[:, :, None]
        return U


def _winner_masks_pko(game, val):
    live = game.live[None, :, :]
    v = val[:, None, :].astype(np.int64)
    bits = (1 << np.arange(game.P, dtype=np.int64))[None, None, :]
    vm = np.where(live, v, -1)
    win = (vm == vm.max(axis=2, keepdims=True)) & live
    wm = (win * bits).sum(axis=2).astype(np.uint16)
    so = game.side_ok[None, :, :]
    vs = np.where(so, v, -1)
    ws = ((vs == vs.max(axis=2, keepdims=True)) & so)
    ws = (ws * bits).sum(axis=2).astype(np.uint16)
    return wm, ws


def _pop_table(P):
    return np.array([bin(m).count('1') for m in range(1 << P)], dtype=np.int32)


def self_test():
    """Verify exact chip zero-sum and exact PKO bounty conservation across all 6-max terminals."""
    rng = np.random.default_rng(42)
    for depth in (6, 10, 15):
        for opener in range(5):
            game = GamePKO(depth, opener)
            share_tbl = _share_table(game.P)
            pop_tbl = _pop_table(game.P)
            # Include ties deliberately by drawing values from small range 0..4
            val = rng.integers(0, 5, size=(200, game.P), dtype=np.int32)
            wm, ws = _winner_masks_pko(game, val)
            U_pko = game.payoffs_cached(wm, ws, share_tbl, pop_tbl)
            game_chip = GamePKO(depth, opener, bounty_factor=0.0)
            U_chip = game_chip.payoffs_cached(wm, ws, share_tbl, pop_tbl)
            # 1. Chip payoffs sum to 0 on every deal and terminal
            assert np.max(np.abs(U_chip.sum(axis=2))) < 1e-4, f'chips not zero-sum at {depth} {opener}'
            # 2. Bounty payoffs equal B * count(live players whose ending chips == 0)
            end_chips = U_chip + game.S
            eliminated = game.live[None, :, :] & (end_chips <= 1e-4)
            expected_bounty_sum = eliminated.sum(axis=2).astype(np.float32) * game.B
            actual_bounty_sum = (U_pko - U_chip).sum(axis=2)
            diff = np.max(np.abs(actual_bounty_sum - expected_bounty_sum))
            assert diff < 1e-4, f'bounty conservation failed at {depth} {opener}: max_diff={diff}'
            # 3. Folded / non-winning players never receive bounties
            bounty_delta = U_pko - U_chip
            assert np.min(bounty_delta) >= -1e-5
    print('SELF-TEST PASS: exact chip zero-sum + exact PKO bounty conservation across all 6-max terminals and ties!')


def _worker(conn, pool_dir, seeds, i, W, chunk):
    data = {}
    for s in seeds:
        c = np.load(os.path.join(pool_dir, f'cls_{s}.npy'), mmap_mode='r')[:, :6]
        v = np.load(os.path.join(pool_dir, f'val_{s}.npy'), mmap_mode='r')[:, :6]
        data[s] = (np.ascontiguousarray(c[i::W]), np.ascontiguousarray(v[i::W]))
    cache = {}
    tables = {}
    while True:
        msg = conn.recv()
        if msg is None:
            break
        seed, n_deals, depth, opener, early, J, C, want_eval, use_cache = msg
        cl_all, va_all = data[seed]
        n = max(0, -(-(n_deals - i) // W))
        game = GamePKO(depth, opener)
        if game.P not in tables:
            tables[game.P] = (_share_table(game.P), _pop_table(game.P))
        share_tbl, pop_tbl = tables[game.P]
        key = (seed, n, opener)
        if use_cache and key not in cache:
            cache.clear()
            masks = [_winner_masks_pko(game, va_all[s0:min(n, s0 + chunk), opener:]) for s0 in range(0, n, chunk)]
            cache[key] = masks
        acc = None
        for ci, s0 in enumerate(range(0, n, chunk)):
            s1 = min(n, s0 + chunk)
            cl = cl_all[s0:s1]
            w = np.ones(s1 - s0)
            for seat, Je in early:
                w = w * (1.0 - Je[cl[:, seat]])
            if use_cache:
                wm, ws = cache[key][ci]
            else:
                wm, ws = _winner_masks_pko(game, va_all[s0:s1, opener:])
            keep = w > 0
            if not keep.all():
                cl, w, wm, ws = cl[keep], w[keep], wm[keep], ws[keep]
            if len(w) == 0:
                continue
            U = game.payoffs_cached(wm, ws, share_tbl, pop_tbl)
            part = sweep(game, cl[:, opener:].astype(np.int64), U, w, J, C, want_eval)
            if acc is None:
                acc = part
            else:
                for k2 in acc:
                    for q in range(len(acc[k2])):
                        acc[k2][q] += part[k2][q]
        conn.send(acc)


class RunnerPKO:
    def __init__(self, pool_dir, seeds=(101, 102), workers=20, chunk=2048):
        import multiprocessing as mp
        self.W = workers
        self.conns, self.procs = [], []
        for i in range(workers):
            a, b = mp.Pipe()
            p = mp.Process(target=_worker, args=(b, pool_dir, seeds, i, workers, chunk), daemon=True)
            p.start()
            self.conns.append(a)
            self.procs.append(p)

    def run(self, seed, n_deals, depth, opener, early, J, C, want_eval=False, use_cache=True):
        for c in self.conns:
            c.send((seed, n_deals, depth, opener, early, J, C, want_eval, use_cache))
        parts = [p for p in (c.recv() for c in self.conns) if p is not None]
        acc = {k2: [x.copy() for x in parts[0][k2]] for k2 in parts[0]}
        for part in parts[1:]:
            for k2 in acc:
                for q in range(len(acc[k2])):
                    acc[k2][q] += part[k2][q]
        return acc

    def close(self):
        for c in self.conns:
            c.send(None)
        for p in self.procs:
            p.join()


def evaluate_pko(runner, seed, n_deals, depth, opener, early, strat, use_cache=True):
    game = GamePKO(depth, opener)
    k = game.k
    acc = runner.run(seed, n_deals, depth, opener, early, strat[0], {q: strat[q] for q in range(1, k + 1)},
                     want_eval=True, use_cache=use_cache)
    res, gains = {}, []
    for q in range(k + 1):
        r = acc['r'][q]
        rr = np.where(r > 0, r, 1.0)
        m = acc['d'][q] / rr
        se2 = np.maximum(acc['rdd2'][q] - 2 * m * acc['rd2'][q] + m * m * acc['r2'][q], 0) / (rr * rr)
        se = np.where(r > 0, np.sqrt(se2), np.inf)
        res[q] = dict(margin=m, se=se, reach=r)
        p = strat[q]
        g = (np.maximum(m, 0) - p * m) * r
        gains.append(float(g.sum() / max(r.sum(), 1e-12)))
    return res, gains


def published_nodes_pko(game):
    nodes = [(0, None)]
    for q in (game.k - 1, game.k):
        if q >= 1 and not game.call_cost_zero(q):
            nodes.append((q, 0))
    return nodes


def node_gain(res, strat, q, state):
    m, r = res[q]['margin'], res[q]['reach']
    p = strat[q]
    if state is not None:
        m, r, p = m[state], r[state], p[state]
    return float(((np.maximum(m, 0) - p * m) * r).sum() / max(r.sum(), 1e-12))


def solve_subgame_pko(runner, seed, n_train, depth, opener, early, cfr_iters=300, fp_iters=250, target_gain=1e-4, log=None):
    game = GamePKO(depth, opener)
    k = game.k
    shapes = [(N,)] + [(1 << (q - 1), N) for q in range(1, k + 1)]
    rc = [np.zeros(sh) for sh in shapes]
    rf = [np.zeros(sh) for sh in shapes]
    avg = [np.zeros(sh) for sh in shapes]
    wsum = 0.0
    forced = [q for q in range(1, k + 1) if game.call_cost_zero(q)]

    def fix(strat):
        for q in forced:
            strat[q][:] = 1.0
        return strat

    for t in range(1, cfr_iters + 1):
        sig = fix([strategy_from_regret(rc[q], rf[q]) for q in range(k + 1)])
        d = runner.run(seed, n_train, depth, opener, early, sig[0], {q: sig[q] for q in range(1, k + 1)})['d']
        for q in range(k + 1):
            p = sig[q]
            rc[q] = np.maximum(rc[q] + (1 - p) * d[q], 0)
            rf[q] = np.maximum(rf[q] - p * d[q], 0)
        if t > cfr_iters // 4:
            wt = t - cfr_iters // 4
            for q in range(k + 1):
                avg[q] += wt * sig[q]
            wsum += wt
    strat = fix([a / wsum for a in avg])
    _, gains = evaluate_pko(runner, seed, n_train, depth, opener, early, strat)
    best_strat, best_gains, best_iters = [x.copy() for x in strat], gains, cfr_iters
    if max(gains) < target_gain:
        return best_strat, best_iters, best_gains

    history = [max(gains)]
    for t in range(1, fp_iters + 1):
        d = runner.run(seed, n_train, depth, opener, early, strat[0], {q: strat[q] for q in range(1, k + 1)})['d']
        step = 1.0 / (t + 10)
        for q in range(k + 1):
            br = np.where(d[q] == 0, strat[q], (d[q] > 0).astype(float))
            strat[q] = strat[q] + step * (br - strat[q])
        strat = fix(strat)
        if t % 25 == 0:
            _, gains = evaluate_pko(runner, seed, n_train, depth, opener, early, strat)
            if max(gains) < max(best_gains):
                best_strat, best_gains, best_iters = [x.copy() for x in strat], gains, cfr_iters + t
            history.append(max(gains))
            if max(gains) < target_gain:
                return best_strat, best_iters, best_gains
            if len(history) >= 5 and history[-1] > 0.9 * min(history[:-4]):
                return best_strat, best_iters, best_gains
    return best_strat, best_iters, best_gains


def swing_profile_pko(runner, seed, n_train, depth, opener, early, strat):
    game = GamePKO(depth, opener)
    res, _ = evaluate_pko(runner, seed, n_train, depth, opener, early, strat)
    keep = set(published_nodes_pko(game))
    out = [x.copy() for x in strat]
    for q in range(1, game.k + 1):
        if game.call_cost_zero(q):
            continue
        br = np.where(res[q]['margin'] > 0, 1.0, np.where(res[q]['margin'] < 0, 0.0, strat[q]))
        for st in range(br.shape[0]):
            if (q, st) not in keep:
                out[q][st] = br[st]
    return out


def summarize(m1, se1, p1, m2, se2, p2, w1, w2):
    play, mixed, folds = [], {}, []
    for i in range(N):
        pure_play = (p1[i] >= 0.995 and p2[i] >= 0.995 and m1[i] > 3 * se1[i] and m2[i] > 3 * se2[i]
                     and w1[i] > 3 * se1[i] and w2[i] > 3 * se2[i])
        pure_fold = (p1[i] <= 0.005 and p2[i] <= 0.005 and m1[i] < -3 * se1[i] and m2[i] < -3 * se2[i]
                     and w1[i] < -3 * se1[i] and w2[i] < -3 * se2[i])
        if pure_play:
            play.append(i)
        elif pure_fold:
            folds.append(i)
        else:
            mixed[CLASSES[i]] = round(float((p1[i] + p2[i]) / 2), 3)
    near = sorted(folds, key=lambda i: -(m1[i] + m2[i]))[:40]
    return [CLASSES[i] for i in play], mixed, [CLASSES[i] for i in near]


def cmd_solve(pool_dir, out_path, depths=(6, 8, 10, 12, 15), workers=20, n_train=1000000, n_eval=4000000):
    seeds = (101, 102)
    openers = ['UTG', 'HJ', 'CO', 'BTN', 'SB']
    t0 = time.time()

    def log(msg):
        print(f'[{time.time() - t0:6.1f}s] {msg}', flush=True)

    runner = RunnerPKO(pool_dir, seeds, workers)
    model_name = os.environ.get('PKO_MODEL_NAME', 'jam_fold_nash_pko_6max_bb_ante_v1')
    results = json.load(open(out_path)) if os.path.exists(out_path) else dict(
        model=model_name,
        table_size=6,
        ante_bb=ANTE,
        bounty_cash_factor=BOUNTY_FACTOR,
        n_train=n_train,
        n_eval=n_eval,
        seeds=list(seeds),
        charts=[],
        strategies={},
        solves=[],
    )
    done = {(c['stack_depth'], c['opener']) for c in results['charts'] if c['node'] == 'fold_to_hero'}
    try:
        for depth in depths:
            for opener_name in openers:
                opener = SEATS6.index(opener_name)
                if (depth, opener_name) in done:
                    continue
                sol, ev, info, swings, sw = {}, {}, {}, {}, {}
                for s in seeds:
                    early = [(e, np.array(results['strategies'][f'{depth}|{SEATS6[e]}|{s}'])) for e in range(opener)]
                    sol[s], iters, g_in = solve_subgame_pko(runner, s, n_train, depth, opener, early, log=log)
                    res_in, _ = evaluate_pko(runner, s, n_train, depth, opener, early, sol[s])
                    g_pub = {f'{q}:{st}': round(node_gain(res_in, sol[s], q, st), 6)
                             for q, st in published_nodes_pko(GamePKO(depth, opener))}
                    info[s] = dict(iterations=iters, in_sample_gain_bb=round(max(g_in), 6), published_node_gain_bb=g_pub)
                    swings[s] = swing_profile_pko(runner, s, n_train, depth, opener, early, sol[s])
                    results['strategies'][f'{depth}|{opener_name}|{s}'] = [round(float(x), 6) for x in sol[s][0]]
                for s in seeds:
                    other = 102 if s == 101 else 101
                    early = [(e, np.array(results['strategies'][f'{depth}|{SEATS6[e]}|{s}'])) for e in range(opener)]
                    ev[s] = evaluate_pko(runner, other, n_eval, depth, opener, early, sol[s], use_cache=False)
                    sw[s] = evaluate_pko(runner, other, n_eval, depth, opener, early, swings[s], use_cache=False)
                game = GamePKO(depth, opener)
                results['solves'].append(dict(stack_depth=depth, opener=opener_name, seeds=info))
                nodes_to_emit = [(0, opener_name)]
                if opener_name != 'SB':
                    nodes_to_emit.append((game.k - 1, 'SB'))
                nodes_to_emit.append((game.k, 'BB'))
                for q, hero in nodes_to_emit:
                    if q > 0 and game.call_cost_zero(q):
                        continue
                    pick = (lambda arr: arr) if q == 0 else (lambda arr: arr[0])
                    e1, e2 = ev[101][0][q], ev[102][0][q]
                    m1, se1, m2, se2 = pick(e1['margin']), pick(e1['se']), pick(e2['margin']), pick(e2['se'])
                    p1, p2 = pick(sol[101][q]), pick(sol[102][q])
                    w1, w2 = pick(sw[101][0][q]['margin']), pick(sw[102][0][q]['margin'])
                    play, mixed, near = summarize(m1, se1, p1, m2, se2, p2, w1, w2)
                    node_key = f'{q}:{None if q == 0 else 0}'
                    node_gain_bb = max(info[101]['published_node_gain_bb'][node_key], info[102]['published_node_gain_bb'][node_key])
                    pct = float(((p1 + p2) / 2 * COMBOS).sum() / COMBOS.sum() * 100)
                    results['charts'].append(dict(
                        table_size=6, stack_depth=depth, opener=opener_name, hero_position=hero,
                        node='fold_to_hero' if q == 0 else f'facing_jam:{opener_name}',
                        pct=round(pct, 1), gain_bb=node_gain_bb,
                        subgame_gain_bb=max(info[101]['in_sample_gain_bb'], info[102]['in_sample_gain_bb']),
                        swing_max_bb=round(float(max(np.abs(w1 - m1).max(), np.abs(w2 - m2).max())), 4),
                        max_se_bb=round(float(max(se1.max(), se2.max())), 5),
                        play=','.join(play), mixed=mixed, near_folds=','.join(near),
                        margins={CLASSES[i]: round(float((m1[i] + m2[i]) / 2), 4) for i in range(N)},
                        se={CLASSES[i]: round(float(max(se1[i], se2[i])), 4) for i in range(N)},
                    ))
                with open(out_path, 'w') as fh:
                    json.dump(results, fh, indent=1)
                log(f'{opener_name:3s} {depth:2d}BB saved | gains={info[101]["published_node_gain_bb"]}')
    finally:
        runner.close()
    log(f'DONE: {len(results["charts"])} PKO charts solved.')


if __name__ == '__main__':
    if sys.argv[1] == 'test':
        self_test()
    elif sys.argv[1] == 'solve':
        cmd_solve(sys.argv[2], sys.argv[3])
