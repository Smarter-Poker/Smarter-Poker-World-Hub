import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isBlockedVoipCarrier,
  checkTwilioVoipLineType,
  checkGeoCountryMismatch,
} from '../smsSendGuard.mjs';

test('isBlockedVoipCarrier blocks wholesale VoIP/burner carriers and allows real mobile carriers', () => {
  for (const blocked of [
    'Onvoy Spectrum, LLC',
    'TextNow Wireless - SVR',
    'Google (Grand Central) - SVR',
    'Iristel Inc.',
    'Fongo Inc.',
    'Fibernetics Corporation',
    'Bandwidth.com CLEC',
    'Inteliquent / Neutral Tandem',
    'Pinger Inc.',
    'Telnyx LLC',
  ]) {
    assert.equal(isBlockedVoipCarrier(blocked), true, `expected blocked: ${blocked}`);
  }
  for (const allowed of [
    'Verizon Wireless',
    'AT&T Wireless',
    'T-Mobile USA, Inc.',
    'Rogers Wireless',
    'Bell Mobility',
    'Telus Mobility',
  ]) {
    assert.equal(isBlockedVoipCarrier(allowed), false, `expected allowed: ${allowed}`);
  }
});

test('checkTwilioVoipLineType blocks cached Onvoy Spectrum mobile masquerade', async () => {
  const supabase = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          return {
            data: { line_type: 'mobile', carrier_name: 'Onvoy Spectrum, LLC', is_voip: false },
            error: null,
          };
        },
      };
    },
  };
  const res = await checkTwilioVoipLineType(supabase, '+15551234567');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'voip_not_allowed');
  assert.equal(res.cached, true);
});

test('checkTwilioVoipLineType blocks Canadian VoIP when LTI type is null and carrier is Iristel', async () => {
  const upserts = [];
  const supabase = {
    from(table) {
      if (table === 'phone_line_type_cache') {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: null, error: null }; },
          async upsert(row) { upserts.push(row); return { error: null }; },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  const fetchImpl = async () => ({
    ok: true,
    async json() {
      return { line_type_intelligence: { type: null, carrier_name: 'Iristel Inc.' } };
    },
  });
  const res = await checkTwilioVoipLineType(supabase, '+12267740529', {
    creds: { accountSid: 'AC123', authToken: 'secret' },
    fetchImpl,
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'voip_not_allowed');
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].is_voip, true);
});

test('checkTwilioVoipLineType blocks NANP 7-digit burner prefix burst when LTI type is null', async () => {
  const supabase = {
    from(table) {
      if (table === 'phone_line_type_cache') {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: null, error: null }; },
          async upsert() { return { error: null }; },
        };
      }
      if (table === 'profiles') {
        return {
          select() { return this; },
          eq() { return this; },
          like() { return this; },
          async gte() { return { count: 4, error: null }; },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  const fetchImpl = async () => ({
    ok: true,
    async json() {
      return { line_type_intelligence: { type: null, carrier_name: null } };
    },
  });
  const res = await checkTwilioVoipLineType(supabase, '+12267749999', {
    creds: { accountSid: 'AC123', authToken: 'secret' },
    fetchImpl,
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'voip_prefix_burst');
});

test('verify-otp.js checks ca_signup_bonus_reviews before minting 500 welcome Diamonds', () => {
  const verifyOtpPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../../../pages/api/sms/verify-otp.js'
  );
  const src = fs.readFileSync(verifyOtpPath, 'utf8');
  assert.match(src, /from\('ca_signup_bonus_reviews'\)/);
  assert.match(src, /packageStatus\s*=\s*'withheld_abuse'/);
  assert.match(src, /if\s*\(!isDisposable\s*&&\s*!isAbuseDenied\s*&&\s*firstVerification\)/);
});

test('checkGeoCountryMismatch blocks non-allowed countries (e.g. ID) using +1 numbers and allows US/CA/EU travelers', () => {
  const blockedId = checkGeoCountryMismatch({ 'x-vercel-ip-country': 'ID' }, 'CA');
  assert.equal(blockedId.ok, false);
  assert.equal(blockedId.reason, 'geo_country_mismatch');

  const blockedNg = checkGeoCountryMismatch({ 'x-vercel-ip-country': 'NG' }, 'US');
  assert.equal(blockedNg.ok, false);

  const allowedUs = checkGeoCountryMismatch({ 'x-vercel-ip-country': 'US' }, 'US');
  assert.equal(allowedUs.ok, true);

  const allowedGb = checkGeoCountryMismatch({ 'x-vercel-ip-country': 'GB' }, 'US');
  assert.equal(allowedGb.ok, true);

  const noHeader = checkGeoCountryMismatch({}, 'US');
  assert.equal(noHeader.ok, true);
});

test('send-otp.js runs pre-Twilio abuse-denied check and geo-mismatch check before Twilio Lookup/Verify', () => {
  const sendOtpPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../../../pages/api/sms/send-otp.js'
  );
  const src = fs.readFileSync(sendOtpPath, 'utf8');
  const reviewIdx = src.indexOf("from('ca_signup_bonus_reviews')");
  const geoIdx = src.indexOf('checkGeoCountryMismatch(');
  const voipIdx = src.indexOf('checkTwilioVoipLineType(');
  assert.ok(reviewIdx > 0, 'send-otp.js must check ca_signup_bonus_reviews');
  assert.ok(geoIdx > 0, 'send-otp.js must check checkGeoCountryMismatch');
  assert.ok(reviewIdx < voipIdx && geoIdx < voipIdx, 'abuse-denied and geo checks must run BEFORE Twilio Lookup');
  assert.match(src, /vipOffRamp:\s*true/);
});
