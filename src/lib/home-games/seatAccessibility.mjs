// Accessible names and non-color cues for the Home Game seating table, and
// the Game Night Mode low-light palette with its WCAG contrast check.
//
// The visual table drew each seat as a coloured chair: a screen reader heard
// only the seat number for disabled chairs, keyboard users could not reach a
// taken seat at all (disabled buttons leave the tab order), and "open",
// "reserved" and "playing" differed mainly by colour.

// One text glyph per state, so the state reads without colour.
export const SEAT_STATE_MARK = Object.freeze({
  Open: '+', Held: '~', Empty: '-', Reserved: 'R', 'En Route': '>', Late: '!', Here: 'H', Playing: 'P', Break: 'B',
});

export function seatAccessibleName({ seat, state, name = '', dealer = false, accessible = false, friend = false, mine = false, actionable = false,
  actionName = 'Select To Reserve' }) {
  const parts = ['Seat ' + seat];
  if (mine) parts.push('Your Seat');
  else if (name) parts.push(name);
  parts.push(state || 'Unknown');
  if (dealer) parts.push('Dealer');
  if (accessible) parts.push('Accessible');
  if (friend) parts.push('Friend');
  parts.push(actionable ? actionName : 'Not Available To Reserve');
  return parts.join(', ');
}

// WCAG 2.x relative luminance and contrast ratio.
function channel(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
export function hexToRgb(hex) {
  const h = String(hex).replace('#', '').toLowerCase();
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  if (!/^[0-9a-f]{6}$/.test(full)) throw new Error('Not a hex colour: ' + hex);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// Game Night Mode with Low Light on (.night.dim in HomeCommunity.module.css).
// Every text colour is listed with the background it sits on. Disabled
// controls use their own colour instead of opacity, which used to fade text
// below 4.5:1 in low light.
export const LOW_LIGHT_PALETTE = Object.freeze({
  background: '#030a13',
  control: '#091522',
  pairs: Object.freeze([
    { use: 'Body Text', text: '#ffffff', on: '#030a13' },
    { use: 'Paragraphs And Labels', text: '#c5e3fa', on: '#030a13' },
    { use: 'Section Summaries', text: '#b9e5ff', on: '#030a13' },
    { use: 'Buttons', text: '#cee3f7', on: '#091522' },
    { use: 'Disabled Buttons', text: '#9fb8cf', on: '#091522' },
    { use: 'Scoreboard Labels', text: '#cee3f7', on: '#091522' },
    { use: 'Scoreboard Figures', text: '#ffffff', on: '#091522' },
    { use: 'Fields', text: '#ffffff', on: '#0b2037' },
  ]),
});

export function lowLightFailures(palette = LOW_LIGHT_PALETTE, minimum = 4.5) {
  return palette.pairs.map((p) => ({ ...p, ratio: contrastRatio(p.text, p.on) })).filter((p) => p.ratio < minimum);
}
