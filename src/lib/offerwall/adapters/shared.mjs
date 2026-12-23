import { getProvider } from '../providers.mjs';

export function flagOn(value) {
  return /^(1|true|yes|on)$/i.test(String(value || '').trim());
}

export function envReady(env, names) {
  return names.every((name) => typeof env?.[name] === 'string' && env[name].trim() !== '');
}

export function adapterEnabled(adapter, env = process.env) {
  if (!envReady(env, adapter.requiredEnv)) return false;
  const flag = env[`${adapter.id.toUpperCase().replace(/-/g, '_')}_ENABLED`];
  if (flag !== undefined && String(flag).trim() !== '' && !flagOn(flag)) return false;
  if (adapter.id === 'rapidoreach' && !flagOn(env.RAPIDOREACH_ENABLED)) return false;
  return true;
}

export async function fetchJson(url, { headers, timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers, signal: controller.signal });
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export function wallTile({ adapter, wallUrl, diamonds = 50 }) {
  if (!wallUrl) return null;
  return {
    provider: adapter.id,
    providerName: adapter.name,
    id: `wall-${adapter.id}`,
    title: `${adapter.category === 'surveys' ? 'Surveys' : 'Offers'} From ${adapter.name}`,
    description: `Open The ${adapter.name} Wall And Complete An Offer To Earn Diamonds.`,
    image: '',
    categoryText: adapter.category === 'surveys' ? 'survey' : 'offer',
    diamonds,
    estimatedMinutes: adapter.category === 'surveys' ? 8 : 6,
    requirements: ['Open The Wall', 'Complete An Offer', 'Diamonds Credit After The Provider Confirms'],
    clickUrl: wallUrl,
    repeatable: true,
    kind: 'wall',
  };
}

export function verifyWithProvider(providerId, input) {
  const provider = getProvider(providerId);
  if (!provider) return { verified: false };
  return provider.parse(input);
}
