#!/usr/bin/env node
/**
 * One-Command Post-Deploy Live Release Proof Runner for Smarter.Poker Trivia (Wave K).
 *
 * Strictly read-only GET checks:
 *  1. Runs all 20 HTTP preflight canaries via `runPreflightChecks`
 *     (`scripts/trivia/verify-nightly-preflight-http.mjs`).
 *  2. Runs Wave K live checks:
 *     - GET /api/trivia/oembed?url=https://smarter.poker/embed/trivia-quiz/pot-odds-and-equity (200 + type === 'rich')
 *     - GET /embed/trivia-live/latest?compact=1&hidePool=1 (200 + no XFO + data-trivia-live-embed)
 *     - GET /hub/trivia/embeds (200 + data-trivia-embed-builder)
 *     - GET /es/poker-trivia (200 + hreflang)
 *     - GET /pt/poker-trivia (200 + hreflang)
 *     - Optional --expectedSha match against GET /api/health
 *
 * Usage:
 *   node scripts/trivia/verify-trivia-live-release.mjs --base=https://smarter.poker --expectedSha=<sha>
 */

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    DEFAULT_PREFLIGHT_BASE,
    parsePreflightArgs,
    runPreflightChecks,
} from './verify-nightly-preflight-http.mjs';

export function parseReleaseArgs(argv = []) {
    const baseOpts = parsePreflightArgs(argv);
    let expectedSha = '';
    for (const arg of argv) {
        if (typeof arg !== 'string') continue;
        if (arg.startsWith('--expectedSha=')) {
            expectedSha = arg.slice('--expectedSha='.length).trim();
        }
    }
    return {
        ...baseOpts,
        expectedSha,
    };
}

export function buildWaveKReleaseChecks(base = DEFAULT_PREFLIGHT_BASE, { expectedSha = '' } = {}) {
    const root = String(base || DEFAULT_PREFLIGHT_BASE).replace(/\/+$/, '');
    const normalizedSha = String(expectedSha || '').trim().toLowerCase();
    const oembedTarget = `${root}/embed/trivia-quiz/pot-odds-and-equity`;

    const checks = [
        {
            id: 'wave_k_oembed_quiz_widget',
            url: `${root}/api/trivia/oembed?url=${encodeURIComponent(oembedTarget)}`,
            validate: async (res) => {
                const body = await res.json().catch(() => null);
                const ok = res.status === 200 && body?.type === 'rich' && typeof body?.html === 'string' && body.html.includes('<iframe');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | type=${body?.type ?? 'missing'} | hasHtml=${Boolean(body?.html)}`,
                };
            },
        },
        {
            id: 'wave_k_embed_live_compact_no_xfo',
            url: `${root}/embed/trivia-live/latest?compact=1&hidePool=1`,
            validate: async (res) => {
                const xfo = res.headers.get('x-frame-options');
                const text = await res.text();
                const hasMarker = text.includes('data-trivia-live-embed');
                const ok = res.status === 200 && xfo === null && hasMarker;
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | XFO=${xfo ?? 'none'} | Marker=${hasMarker}`,
                };
            },
        },
        {
            id: 'wave_k_embed_builder_page',
            url: `${root}/hub/trivia/embeds`,
            validate: async (res) => {
                const text = await res.text();
                const hasMarker = text.includes('data-trivia-embed-builder');
                const ok = res.status === 200 && hasMarker;
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | BuilderMarker=${hasMarker}`,
                };
            },
        },
        {
            id: 'wave_k_es_poker_trivia_hub',
            url: `${root}/es/poker-trivia`,
            validate: async (res) => {
                const text = await res.text();
                const hasHreflang = /hreflang/i.test(text);
                const ok = res.status === 200 && hasHreflang;
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Hreflang=${hasHreflang}`,
                };
            },
        },
        {
            id: 'wave_k_pt_poker_trivia_hub',
            url: `${root}/pt/poker-trivia`,
            validate: async (res) => {
                const text = await res.text();
                const hasHreflang = /hreflang/i.test(text);
                const ok = res.status === 200 && hasHreflang;
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Hreflang=${hasHreflang}`,
                };
            },
        },
    ];

    if (normalizedSha) {
        checks.push({
            id: 'wave_k_expected_live_sha',
            url: `${root}/api/health`,
            validate: async (res) => {
                const body = await res.json().catch(() => null);
                const liveSha = String(body?.commitSha || body?.version?.sha || body?.sha || '').trim().toLowerCase();
                const matched = Boolean(
                    liveSha
                    && (liveSha === normalizedSha || liveSha.startsWith(normalizedSha) || normalizedSha.startsWith(liveSha)),
                );
                return {
                    passed: res.status === 200 && matched,
                    detail: `HTTP ${res.status} | LiveSHA=${liveSha || 'missing'} | Expected=${normalizedSha}`,
                };
            },
        });
    }

    return checks;
}

export async function runLiveReleaseProof({
    base = DEFAULT_PREFLIGHT_BASE,
    expectedSha = '',
    timeoutMs = 15000,
    fetchImpl = fetch,
} = {}) {
    const preflight = await runPreflightChecks({ base, timeoutMs, fetchImpl });
    const waveKChecks = buildWaveKReleaseChecks(base, { expectedSha });
    const waveKResults = [];

    for (const spec of waveKChecks) {
        const startedAt = Date.now();
        const method = String(spec.method || 'GET').toUpperCase();
        try {
            const res = await fetchImpl(spec.url, {
                method,
                headers: {
                    Accept: 'application/json, text/html;q=0.9',
                    ...(spec.headers || {}),
                },
                signal: AbortSignal.timeout(timeoutMs),
            });
            const outcome = await spec.validate(res);
            waveKResults.push({
                id: spec.id,
                method,
                url: spec.url,
                passed: Boolean(outcome.passed),
                durationMs: Date.now() - startedAt,
                detail: outcome.detail,
            });
        } catch (err) {
            waveKResults.push({
                id: spec.id,
                method,
                url: spec.url,
                passed: false,
                durationMs: Date.now() - startedAt,
                detail: `Request Failed: ${err?.message || String(err)}`,
            });
        }
    }

    const waveKPassedCount = waveKResults.filter((r) => r.passed).length;
    const combinedResults = [...preflight.results, ...waveKResults];
    const totalPassed = combinedResults.filter((r) => r.passed).length;

    return {
        ok: preflight.ok && waveKPassedCount === waveKResults.length,
        base,
        expectedSha: expectedSha || null,
        passedCount: totalPassed,
        totalCount: combinedResults.length,
        preflight: {
            ok: preflight.ok,
            passedCount: preflight.passedCount,
            totalCount: preflight.totalCount,
        },
        waveK: {
            ok: waveKPassedCount === waveKResults.length,
            passedCount: waveKPassedCount,
            totalCount: waveKResults.length,
        },
        checkedAt: new Date().toISOString(),
        results: combinedResults,
    };
}

async function main() {
    const opts = parseReleaseArgs(process.argv.slice(2));
    const report = await runLiveReleaseProof(opts);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
        process.exitCode = 1;
    }
}

const isMain = Boolean(
    process.argv[1]
    && import.meta.url === pathToFileURL(resolve(process.argv[1])).href,
);

if (isMain) {
    main().catch((err) => {
        console.error(err?.message || err);
        process.exit(1);
    });
}
