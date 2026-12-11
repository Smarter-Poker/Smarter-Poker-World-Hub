/**
 * REAL E2E SIGNUP — Preview-Deploy Gate
 * ─────────────────────────────────────────────────────────────────────────
 * Runs against the URL in PREVIEW_URL (set by .github/workflows/
 * preview-signup-gate.yml). Exercises the full signup flow with a real
 * browser, real Supabase, real triggers, real cleanup.
 *
 * What this catches that unit tests can't:
 *   - Edge middleware geo-blocking /auth/* (the 2026-04-24 → 2026-05-03
 *     outage — invisible to local tests because Vercel's request.geo
 *     wasn't populated)
 *   - JS bundle errors that break the form before submit
 *   - HIBP API outages that hang signup indefinitely
 *   - CSP / CORS issues that block supabase.auth.signUp
 *   - Trigger row visibility races
 *   - Any change that breaks the form's button text/disabled state
 *
 * Cleanup: every test creates a unique e2e-gate-{ts}@probe.smarter.poker
 * user and deletes it via the service role after the account-creating test.
 * The scheduled probe sweep is a backstop if a response never arrives.
 */
import { test, expect } from '@playwright/test';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { trustedSignupPreviewOrigin } from '../scripts/preview-signup-origin.mjs';

const PROBE_DOMAIN = 'probe.smarter.poker';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let admin: SupabaseClient | null = null;
if (supabaseUrl && serviceKey) {
    admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
}

// Random, strong, NOT-in-HIBP password (24 random chars from a 62-pool)
function randomPassword(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%^&*';
    let p = '';
    for (let i = 0; i < 24; i++) p += chars[Math.floor(Math.random() * chars.length)];
    return p;
}

function probeEmail(prefix: string): string {
    const ts = Date.now();
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}-${ts}-${rand}@${PROBE_DOMAIN}`;
}

// Set a host-scoped cookie once. A global context header would also reach
// Auth, analytics and other third-party destinations loaded by the browser.
test.beforeEach(async ({ context, baseURL }) => {
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!bypass) return;
    const origin = trustedSignupPreviewOrigin(baseURL);
    const response = await context.request.get(new URL('/auth/signup', origin).href, {
        headers: { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' },
        maxRedirects: 0,
    });
    expect(response.status()).toBeLessThan(400);
});

test('legacy player and crew links open signup with the original attribution', async ({ context }) => {
    for (const entry of ['/?ref=1&utm_source=club', '/?ref=KingFish', '/start/signup?ref=SP-56737B', '/start?invite=ZG9YGMZ']) {
        const response = await context.request.get(entry, { maxRedirects: 0 });
        expect(response.status()).toBe(307);
        const signup = new URL(response.headers().location, response.url());
        expect(signup.origin).toBe(new URL(response.url()).origin);
        expect(signup.pathname).toBe('/auth/signup');
        expect(signup.search).toBe(new URL(response.url()).search);
    }
});

test.describe('Real signup — preview-deploy gate', () => {
    let createdUserId: string | null = null;

    test.afterEach(async () => {
        // Cleanup — service role deleteUser cascades through public tables via FK
        if (admin && createdUserId) {
            const { error } = await admin.auth.admin.deleteUser(createdUserId);
            expect(error, 'synthetic signup must be cleaned up').toBeNull();
            createdUserId = null;
        }
    });

    test('GET /auth/signup returns 200 (not redirected to /jurisdiction-blocked)', async ({ page }) => {
        const resp = await page.goto('/auth/signup');
        expect(resp?.status(), 'Signup page must return 200').toBe(200);
        // The geo-block middleware redirects to /jurisdiction-blocked. If
        // we land there, /auth/* was wrongly geo-gated.
        expect(page.url(), 'Must NOT be on jurisdiction-blocked').not.toContain('/jurisdiction-blocked');
        // Signup form must render at least the email input
        await expect(page.locator('input[type=email]').first()).toBeVisible({ timeout: 10000 });
    });

    test('GET /auth/login returns 200', async ({ page }) => {
        const resp = await page.goto('/auth/login');
        expect(resp?.status()).toBe(200);
        expect(page.url()).not.toContain('/jurisdiction-blocked');
    });

    test('GET /auth/callback returns 200 (target of OAuth + email verification)', async ({ page }) => {
        // No code/token — should still render (will show error, not 404)
        const resp = await page.goto('/auth/callback');
        expect(resp?.status(), '/auth/callback must NOT be 404 — Google + email both redirect here').toBe(200);
    });

    test('POST /api/health/signup returns ok or warn (NOT degraded)', async ({ context }) => {
        const r = await context.request.get('/api/health/signup');
        expect(r.status()).toBe(200);
        const body = await r.json();
        expect(['ok', 'warn'], `health endpoint returned ${body.status} — reasons: ${JSON.stringify(body.reasons)}`).toContain(body.status);
    });

    test('REAL signup via the form creates an auth.users row + profile + wallet + diamonds', async ({ page }) => {
        test.skip(!admin, 'Full signup needs a service role for provisioning checks and cleanup');
        const alias = 'Gate' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
        const email = probeEmail('e2e-gate');
        const password = randomPassword();

        // 1. Hit /auth/signup directly (not via login.js redirect)
        await page.goto('/auth/signup');

        // Use the same form and Auth transport a visitor uses.
        await page.getByLabel('First Name', { exact: true }).fill('Gate');
        await page.getByLabel('Last Name', { exact: true }).fill('Probe');
        await page.getByLabel('Email Address', { exact: true }).fill(email);
        await page.getByLabel('Password', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Continue', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Profile Details' })).toBeVisible();
        await page.getByLabel('Birth Month', { exact: true }).selectOption('03');
        await page.getByLabel('Birth Year', { exact: true }).selectOption('1990');
        await page.getByLabel('City', { exact: true }).fill('New York');
        await page.getByLabel('State', { exact: true }).selectOption('NY');
        await expect(page.getByRole('button', { name: 'Create Free Account' })).toBeDisabled();
        await page.getByLabel('Poker Alias', { exact: true }).fill(alias);
        await expect(page.getByText('Available', { exact: true })).toBeVisible();
        await page.getByRole('checkbox').check();
        await expect(page.getByRole('button', { name: 'Create Free Account' })).toBeEnabled();
        await expect(page.locator('[autocomplete="bday-day"]')).toHaveCount(0);

        const appOrigin = new URL(page.url()).origin;
        const authOrigin = new URL(supabaseUrl!).origin;
        const signup = page.waitForResponse(response => {
            const url = new URL(response.url());
            const isAuthSignup = url.origin === authOrigin && url.pathname === '/auth/v1/signup';
            const isBoundSignup = url.origin === appOrigin && url.pathname === '/api/auth/signup-email';
            return (isAuthSignup || isBoundSignup) && response.request().method() === 'POST'
                && response.request().postDataJSON()?.email === email;
        });
        await page.getByRole('button', { name: 'Create Free Account', exact: true }).click();
        const response = await signup;
        expect(response.ok(), 'The signup form must receive a successful Auth response').toBeTruthy();
        const result = await response.json();
        const account = result.user || result;
        expect(account.email).toBe(email);
        expect(account.id).toBeTruthy();
        createdUserId = account.id;

        if (result.access_token) {
            await expect(page).toHaveURL(/\/hub\/verify-phone(?:\?|$)/);
        } else {
            await expect(page.getByRole('heading', { name: 'Verify Your Email' })).toBeVisible();
        }

        const profile = await admin!
            .from('profiles')
            .select('id, username, player_number, access_tier, is_vip')
            .eq('id', createdUserId!)
            .maybeSingle();
        expect(profile.error, `profile fetch error: ${profile.error?.message}`).toBeFalsy();
        expect(profile.data, 'handle_new_user trigger must populate profiles').toBeTruthy();
        expect(profile.data!.username, 'The chosen alias must reach the actual profile').toBe(alias);
        expect(profile.data!.player_number, 'profile must have a player_number').toBeTruthy();

        const wallet = await admin!
            .from('wallets')
            .select('user_id, wallet_type, balance')
            .eq('user_id', createdUserId!)
            .eq('wallet_type', 'PLAYER')
            .maybeSingle();
        expect(wallet.data, 'handle_new_user_v2_create_wallet trigger must populate wallets').toBeTruthy();

        const diamonds = await admin!
            .from('user_diamonds')
            .select('user_id, balance')
            .eq('user_id', createdUserId!)
            .maybeSingle();
        expect(diamonds.data, 'initialize_user_diamonds trigger must populate user_diamonds').toBeTruthy();
    });
});
