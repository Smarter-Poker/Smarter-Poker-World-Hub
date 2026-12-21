/**
 * Persistent Home Market & One-Tap Travel Mode Presets for Poker Near Me.
 * Allows players to save their home city/radius and jump into major US poker
 * corridors with one tap without fighting browser geolocation prompts.
 */

import { toLeafletLatLng } from './mapPoint.mjs';

export const HOME_MARKET_STORAGE_KEY = 'sp_pnm_home_market_v1';

export const TRAVEL_HUB_PRESETS = Object.freeze([
  { id: 'las-vegas', label: 'Las Vegas', city: 'Las Vegas', state: 'NV', lat: 36.1147, lng: -115.1728, radius: 25 },
  { id: 'south-florida', label: 'South Florida', city: 'Hollywood', state: 'FL', lat: 26.0512, lng: -80.2104, radius: 50 },
  { id: 'austin', label: 'Austin', city: 'Austin', state: 'TX', lat: 30.2672, lng: -97.7431, radius: 50 },
  { id: 'houston', label: 'Houston', city: 'Houston', state: 'TX', lat: 29.7604, lng: -95.3698, radius: 50 },
  { id: 'dallas', label: 'Dallas / DFW', city: 'Dallas', state: 'TX', lat: 32.7767, lng: -96.797, radius: 50 },
  { id: 'los-angeles', label: 'Los Angeles', city: 'Commerce', state: 'CA', lat: 34.0006, lng: -118.1598, radius: 50 },
  { id: 'atlantic-city', label: 'Atlantic City', city: 'Atlantic City', state: 'NJ', lat: 39.3643, lng: -74.4229, radius: 50, country: 'US', currency: 'USD', defaultUnit: 'mi' },
  { id: 'phoenix', label: 'Phoenix', city: 'Scottsdale', state: 'AZ', lat: 33.5419, lng: -111.8898, radius: 50, country: 'US', currency: 'USD', defaultUnit: 'mi' },
  { id: 'montreal', label: 'Montreal (Playground)', city: 'Kahnawake', state: 'QC', lat: 45.3947, lng: -73.6819, radius: 50, country: 'CA', currency: 'CAD', defaultUnit: 'km' },
  { id: 'london', label: 'London', city: 'London', state: 'UK', lat: 51.5112, lng: -0.1303, radius: 50, country: 'GB', currency: 'GBP', defaultUnit: 'km' },
]);

export function readSavedHomeMarket() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(HOME_MARKET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const coords = toLeafletLatLng(parsed.lat, parsed.lng);
    if (!coords) return null;
    const [lat, lng] = coords;
    return {
      label: String(parsed.label || [parsed.city, parsed.state].filter(Boolean).join(', ') || 'Saved Home'),
      city: String(parsed.city || ''),
      state: String(parsed.state || '').toUpperCase(),
      lat,
      lng,
      radius: Number.isFinite(Number(parsed.radius)) ? Math.min(150, Math.max(10, Number(parsed.radius))) : 50,
    };
  } catch {
    return null;
  }
}

export function saveHomeMarket(market) {
  if (typeof window === 'undefined' || !window.localStorage || !market) return false;
  const coords = toLeafletLatLng(market.lat, market.lng);
  if (!coords) return false;
  const [lat, lng] = coords;
  const record = {
    label: String(market.label || [market.city, market.state].filter(Boolean).join(', ') || 'Home Market').slice(0, 80),
    city: String(market.city || '').slice(0, 60),
    state: String(market.state || '').toUpperCase().slice(0, 2),
    lat,
    lng,
    radius: Number.isFinite(Number(market.radius)) ? Math.min(150, Math.max(10, Number(market.radius))) : 50,
    savedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(HOME_MARKET_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedHomeMarket() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(HOME_MARKET_STORAGE_KEY);
  } catch { /* non-fatal */ }
}
