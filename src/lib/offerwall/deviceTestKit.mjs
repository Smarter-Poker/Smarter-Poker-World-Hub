/**
 * Owner real-device test kit for Micro Tasks.
 *
 * Certification stays off until a real phone records both:
 *   1. one no-spend free game offer completed with no purchase
 *   2. one survey completed
 *
 * A simulated, unit, or browser-automation row never certifies. Cross-account
 * enforcement still applies: the designated account is one person, and a
 * linked account that already finished a one-time task cannot finish it again.
 */

export const DEVICE_TEST_EMAIL = 'micro-tasks-device@probe.smarter.poker';
export const DEVICE_TEST_PURPOSE = 'micro-task-real-device-kit';
export const DEVICE_TEST_ALIAS = 'MicroTasksDeviceQA';
export const DEVICE_TEST_TABLE = 'micro_task_device_test_evidence';

export const DEVICE_TEST_KINDS = Object.freeze(['no_spend_game', 'survey']);

export const DEVICE_TEST_CHECKLIST = Object.freeze([
  { id: 'phone', title: 'Use A Real Phone', detail: 'Open Earn Diamonds In Safari Or Chrome On The Phone. A Simulator Does Not Count.' },
  { id: 'account', title: 'Sign In As The Designated Test Account', detail: 'Use The Isolated Micro Tasks Device Account. Do Not Use A Personal Or Owner Account.' },
  { id: 'no-spend', title: 'Finish One No-Spend Free Game Offer', detail: 'Install And Play Only. Spend Nothing. Stop If The Offer Asks For A Purchase, Deposit, Or Card.' },
  { id: 'survey', title: 'Finish One Survey', detail: 'Complete One Survey From The List. A Screen-Out Is Recorded As A Screen-Out, Not As A Pass.' },
  { id: 'record', title: 'Save The Result', detail: 'Record What Happened. Certification Stays Off Until Both Real-Phone Results Exist.' },
]);

export function isDeviceTestAccount(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  if (email !== DEVICE_TEST_EMAIL) return false;
  return user?.app_metadata?.micro_task_device_test_fixture === true
    && user?.app_metadata?.purpose === DEVICE_TEST_PURPOSE;
}

/** Session JWTs do not carry the fixture marker. The service role reads it. */
export async function confirmDeviceTestAccount(supabase, user) {
  if (isDeviceTestAccount(user)) return true;
  const email = String(user?.email || '').trim().toLowerCase();
  if (email !== DEVICE_TEST_EMAIL || !user?.id || typeof supabase?.auth?.admin?.getUserById !== 'function') {
    return false;
  }
  try {
    const { data, error } = await supabase.auth.admin.getUserById(user.id);
    if (error) return false;
    return isDeviceTestAccount(data?.user);
  } catch {
    return false;
  }
}

function phoneClass(raw) {
  const value = String(raw || '').trim().toLowerCase();
  return value === 'ios' || value === 'android' ? value : '';
}

/**
 * A row certifies only when it is a real-phone completion, no spend, and the
 * partner or survey actually finished. Anything else is evidence, not a pass.
 */
export function rowCertifies(row, kind) {
  if (!row || typeof row !== 'object') return false;
  if (String(row.kind || '') !== kind) return false;
  if (row.real_device !== true) return false;
  if (row.simulated === true) return false;
  if (!phoneClass(row.device_class)) return false;
  if (String(row.outcome || '') !== 'completed') return false;
  if (kind === 'no_spend_game' && row.spent !== false) return false;
  return true;
}

export function certificationFromEvidence(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const game = list.find((row) => rowCertifies(row, 'no_spend_game')) || null;
  const survey = list.find((row) => rowCertifies(row, 'survey')) || null;
  return {
    gameCertified: Boolean(game),
    surveyCertified: Boolean(survey),
    certified: Boolean(game && survey),
    gameEvidenceId: game?.id || null,
    surveyEvidenceId: survey?.id || null,
  };
}

export function publicDeviceTestKit({ visible = false, evidence = [], country = '', device = '' } = {}) {
  const certification = certificationFromEvidence(evidence);
  return {
    visible: visible === true,
    checklist: DEVICE_TEST_CHECKLIST,
    designatedEmail: DEVICE_TEST_EMAIL,
    country: String(country || ''),
    device: String(device || ''),
    evidenceCount: Array.isArray(evidence) ? evidence.length : 0,
    ...certification,
    certifiedNote: certification.certified
      ? 'Real-Phone Evidence Is On File For One No-Spend Game And One Survey.'
      : 'Not Certified. Real-Phone Evidence Is Still Missing.',
  };
}

export function normalizeEvidenceInput(body = {}) {
  const kind = String(body.kind || '').trim();
  if (!DEVICE_TEST_KINDS.includes(kind)) return { ok: false, error: 'Kind Must Be no_spend_game Or survey.' };
  const outcome = String(body.outcome || '').trim().toLowerCase();
  if (!['completed', 'screened_out', 'abandoned', 'blocked'].includes(outcome)) {
    return { ok: false, error: 'Outcome Must Be completed, screened_out, abandoned, Or blocked.' };
  }
  const deviceClass = phoneClass(body.deviceClass || body.device_class);
  if (!deviceClass) return { ok: false, error: 'Device Must Be A Real iPhone, iPad, Or Android Phone.' };
  const spent = body.spent === true;
  if (kind === 'no_spend_game' && spent) {
    return { ok: false, error: 'A No-Spend Game Offer Cannot Be Recorded As Spent.' };
  }
  const simulated = body.simulated === true;
  const realDevice = body.realDevice === true || body.real_device === true;
  if (simulated && realDevice) {
    return { ok: false, error: 'A Simulated Run Is Not Real-Phone Evidence.' };
  }
  return {
    ok: true,
    row: {
      kind,
      outcome,
      device_class: deviceClass,
      spent: kind === 'no_spend_game' ? false : spent,
      real_device: realDevice && !simulated,
      simulated,
      offer_id: String(body.offerId || body.offer_id || '').trim().slice(0, 120),
      provider: String(body.provider || '').trim().toLowerCase().slice(0, 40),
      notes: String(body.notes || '').trim().slice(0, 500),
      user_agent: String(body.userAgent || body.user_agent || '').trim().slice(0, 240),
    },
  };
}
