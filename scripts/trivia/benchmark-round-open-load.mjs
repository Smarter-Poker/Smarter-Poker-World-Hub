#!/usr/bin/env node
/**
 * Repeatable 8 PM CT Nightly Trivia Round-Open Thundering-Herd Benchmark CLI.
 *
 * Strictly read-only GET load benchmark (defaults to /api/trivia/nightly/schedule)
 * measuring HTTP status distribution and p50/p95/p99 latency under configurable
 * burst concurrency. Never mutates tournament state or wallets.
 *
 * Usage:
 *   node scripts/trivia/benchmark-round-open-load.mjs \
 *     --base-url=https://smarter.poker \
 *     --endpoint=/api/trivia/nightly/schedule \
 *     --concurrency=25 \
 *     --requests=100
 */

const ALLOWED_READ_ENDPOINTS = new Set([
    '/api/trivia/nightly/schedule',
    '/api/trivia/pvp/ratings',
    '/api/trivia/championship',
    '/hub/trivia/tournaments',
    '/api/health',
]);

export const EIGHT_PM_SUITE_ENDPOINTS = Object.freeze([
    '/api/trivia/nightly/schedule',
    '/api/trivia/pvp/ratings',
    '/api/trivia/championship',
    '/hub/trivia/tournaments',
]);

export function parseBenchmarkArgs(argv = process.argv.slice(2)) {
    const opts = {
        baseUrl: 'https://smarter.poker',
        endpoint: '/api/trivia/nightly/schedule',
        suite: null,
        concurrency: 20,
        requests: 60,
        timeoutMs: 15000,
    };

    for (const raw of argv) {
        if (!raw.startsWith('--')) continue;
        const [flag, ...rest] = raw.slice(2).split('=');
        const value = rest.join('=');
        if ((flag === 'base-url' || flag === 'base') && value) opts.baseUrl = value.replace(/\/+$/, '');
        else if (flag === 'endpoint' && value) opts.endpoint = value.startsWith('/') ? value : `/${value}`;
        else if (flag === 'suite' && value) opts.suite = value.trim().toLowerCase();
        else if (flag === 'concurrency') opts.concurrency = Math.max(1, Math.min(256, Number.parseInt(value, 10) || 20));
        else if (flag === 'requests') opts.requests = Math.max(1, Math.min(1000, Number.parseInt(value, 10) || 60));
        else if (flag === 'timeout-ms') opts.timeoutMs = Math.max(1000, Math.min(60000, Number.parseInt(value, 10) || 15000));
    }

    if (opts.suite && opts.suite !== '8pm') {
        throw new Error(`Unsupported benchmark suite: ${opts.suite}`);
    }
    if (!opts.suite && !ALLOWED_READ_ENDPOINTS.has(opts.endpoint)) {
        throw new Error(`Unsupported read-only benchmark endpoint: ${opts.endpoint}`);
    }
    return opts;
}

export function percentile(sortedValues, p) {
    if (!Array.isArray(sortedValues) || sortedValues.length === 0) return 0;
    const clamped = Math.max(0, Math.min(100, Number(p) || 0));
    const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((clamped / 100) * sortedValues.length) - 1));
    return Math.round(sortedValues[idx] * 10) / 10;
}

export function summarizeLatencySamples(samples) {
    const latencies = samples
        .map((s) => Number(s.ms))
        .filter((v) => Number.isFinite(v) && v >= 0)
        .sort((a, b) => a - b);
    const statuses = {};
    let errors = 0;

    for (const sample of samples) {
        const key = String(sample.status ?? 'network_error');
        statuses[key] = (statuses[key] || 0) + 1;
        if (!Number.isInteger(sample.status) || sample.status >= 500) {
            errors += 1;
        }
    }

    const total = samples.length;
    return {
        total,
        errors,
        errorRatePct: total > 0 ? Math.round((errors / total) * 10000) / 100 : 0,
        statuses,
        minMs: latencies[0] ?? 0,
        p50Ms: percentile(latencies, 50),
        p95Ms: percentile(latencies, 95),
        p99Ms: percentile(latencies, 99),
        maxMs: latencies[latencies.length - 1] ?? 0,
    };
}

async function runSingleEndpointBenchmark(opts, fetchImpl = fetch) {
    const url = `${opts.baseUrl}${opts.endpoint}`;
    const samples = [];
    let cursor = 0;
    const startedAt = Date.now();

    async function worker() {
        while (true) {
            const index = cursor;
            cursor += 1;
            if (index >= opts.requests) return;
            const reqStart = performance.now();
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
            try {
                const response = await fetchImpl(url, {
                    method: 'GET',
                    headers: { Accept: 'application/json, text/html;q=0.9' },
                    signal: controller.signal,
                });
                await response.text();
                samples.push({ status: response.status, ms: performance.now() - reqStart });
            } catch (_err) {
                samples.push({ status: 'network_error', ms: performance.now() - reqStart });
            } finally {
                clearTimeout(timer);
            }
        }
    }

    const workerCount = Math.min(opts.concurrency, opts.requests);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    const elapsedMs = Date.now() - startedAt;

    return {
        url,
        endpoint: opts.endpoint,
        concurrency: workerCount,
        elapsedMs,
        ...summarizeLatencySamples(samples),
    };
}

export async function runBenchmark(opts, { fetchImpl = fetch } = {}) {
    if (opts.suite === '8pm') {
        const suiteStartedAt = Date.now();
        const endpoints = [];
        let total = 0;
        let errors = 0;
        let worstP95Ms = 0;

        for (const endpoint of EIGHT_PM_SUITE_ENDPOINTS) {
            const report = await runSingleEndpointBenchmark({ ...opts, suite: null, endpoint }, fetchImpl);
            endpoints.push(report);
            total += report.total;
            errors += report.errors;
            if (report.p95Ms > worstP95Ms) worstP95Ms = report.p95Ms;
        }

        return {
            suite: '8pm',
            baseUrl: opts.baseUrl,
            concurrency: Math.min(opts.concurrency, opts.requests),
            elapsedMs: Date.now() - suiteStartedAt,
            total,
            errors,
            errorRatePct: total > 0 ? Math.round((errors / total) * 10000) / 100 : 0,
            worstP95Ms,
            endpoints,
        };
    }

    return runSingleEndpointBenchmark(opts, fetchImpl);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    try {
        const opts = parseBenchmarkArgs();
        const report = await runBenchmark(opts);
        console.log(JSON.stringify(report, null, 2));
        if (report.errors > 0) process.exitCode = 1;
    } catch (err) {
        console.error(err?.message || String(err));
        process.exitCode = 1;
    }
}
