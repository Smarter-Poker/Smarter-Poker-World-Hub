// Server-only artwork. The enamel, rim and engraving are paths, including the
// lettering, so the same design rasterizes without external fonts on every host.
const letters = {
  A: 'M0 28L10 0 20 28M4 19H16',
  B: 'M0 28V0H12C22 0 22 14 12 14H0M12 14C23 14 23 28 12 28H0',
  C: 'M20 5C13 -4 0 -1 0 14S13 32 20 23',
  D: 'M0 0H7Q20 0 20 14T7 28H0Z',
  E: 'M20 0H0V28H20M0 14H15',
  F: 'M20 0H0V28M0 14H15',
  G: 'M20 5C13 -4 0 -1 0 14S13 32 20 23V15H12',
  H: 'M0 0V28M0 14H20M20 0V28',
  I: 'M2 0H18M10 0V28M2 28H18',
  J: 'M4 0H18V19C18 31 1 31 1 20',
  K: 'M0 0V28M20 0L0 17M8 11L20 28',
  L: 'M0 0V28H20',
  M: 'M0 28V0L10 17 20 0V28',
  N: 'M0 28V0L20 28V0',
  O: 'M10 0C-4 0 -4 28 10 28S24 0 10 0Z',
  P: 'M0 28V0H12C23 0 23 16 12 16H0',
  Q: 'M10 0C-4 0 -4 28 10 28S24 0 10 0ZM12 20L21 29',
  R: 'M0 28V0H12C23 0 23 16 12 16H0M10 16L20 28',
  S: 'M19 4C10 -5 -5 2 3 11C8 16 22 12 19 23C18 30 5 30 0 24',
  T: 'M0 0H20M10 0V28',
  U: 'M0 0V18C0 32 20 32 20 18V0',
  V: 'M0 0L10 28 20 0',
  W: 'M0 0L4 28 10 12 16 28 20 0',
  X: 'M0 0L20 28M20 0L0 28',
  Y: 'M0 0L10 15 20 0M10 15V28',
  Z: 'M0 0H20L0 28H20',
  0: 'M10 0C-4 0 -4 28 10 28S24 0 10 0ZM3 24L17 4',
  1: 'M3 7L10 0V28M2 28H18',
  2: 'M0 7C2 -3 20 -2 19 8Q19 12 12 18L0 28H20',
  3: 'M0 3Q19 -5 19 7Q19 14 9 14Q19 14 19 21Q19 32 0 26',
  4: 'M16 28V0L0 19H20',
  5: 'M19 0H3L1 13C26 4 25 35 1 26',
  6: 'M18 1C2 -5 -8 28 9 28C25 28 22 4 1 14',
  7: 'M0 0H20L5 28',
  8: 'M10 14C-2 14 -2 0 10 0S22 14 10 14C-3 14 -3 28 10 28S23 14 10 14',
  9: 'M2 27C18 33 28 0 11 0C-5 0 -2 24 19 14',
};
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const blue = ['#efffff', '#8bdbff', '#106cd9', '#01184d', '#063c99', '#68ceff', '#073380'];
const steel = [
  '#829dbd',
  '#ffffff',
  '#879cb4',
  '#304362',
  '#effbff',
  '#a4bed3',
  '#344a63',
  '#e4f7ff',
];
const ramp = (name, colors, x = 0) =>
  `<linearGradient id="${name}" x1="0" x2="${x}" y1="0" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const spade =
  'M0 -130C-38 -82 -126 -38 -126 24C-126 82 -64 110 -17 67Q-20 104 -57 127H57Q20 104 17 67C64 110 126 82 126 24C126 -38 38 -82 0 -130Z';
const crown =
  'M-146 -59L-79 0 -58 -92 -30 -34 0 -126 30 -34 58 -92 79 0 146 -59 116 77Q0 47 -116 77Z';
const die = (d, material, offset = 0) =>
  `<path d="${d}" fill="url(#${material})" stroke="#021128" stroke-width="16" transform="translate(0 ${offset + 8})"/><path d="${d}" fill="url(#${material})" stroke="url(#edge)" stroke-width="9" transform="translate(0 ${offset})"/>`;
const jewel = (x, y, size) =>
  `<g transform="translate(${x} ${y}) scale(${size})"><path d="M0 -30L24 0 0 30 -24 0Z" fill="url(#blue)" stroke="url(#steel)" stroke-width="4"/><path d="M0 -30L24 0H0L-24 0 0 30Z" fill="#73ddff" opacity=".7"/></g>`;
const designs = {
  'ace-of-ice': () =>
    die(spade, 'blue') + `<g transform="scale(.77)">${die(spade, 'steel')}</g>` + jewel(0, 0, 1.8),
  'royal-crest': () =>
    die(crown, 'steel') +
    `<path d="M-111 94Q0 68 111 94" fill="none" stroke="url(#edge)" stroke-width="19"/>` +
    [-2, -1, 0, 1, 2].map((i) => jewel(i * 46, 23 + i * i * 3, i === 0 ? 1.08 : 0.6)).join('') +
    jewel(0, -111, 0.6),
  'high-roller': () =>
    `<circle r="127" fill="url(#blue)" stroke="url(#edge)" stroke-width="9"/>${repeat(12, (i) => `<path transform="rotate(${i * 30})" d="M-14 -121H14L9 -88H-9Z" fill="url(#steel)"/>`)}<circle r="89" stroke="url(#edge)" stroke-width="7" fill="url(#ground)"/><g transform="scale(.52)">${die(spade, 'steel')}</g>`,
};

export function signatureArt(sku, engraving, size) {
  if (
    !Object.hasOwn(designs, sku) ||
    !/^[A-Z0-9]{1,4}$/.test(engraving) ||
    ![240, 1200].includes(size)
  )
    throw Error('Invalid artwork');
  const scale = engraving.length === 4 ? 1.75 : 2.1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-300 -300 600 600">
 <defs>
 ${ramp('steel', steel)}${ramp('edge', steel, 1)}${ramp('blue', blue, 0.3)}
 <radialGradient id="ground" cx=".45" cy=".36" r=".65"><stop stop-color="#14589b"/><stop offset=".66" stop-color="#041934"/><stop offset=".94" stop-color="#000915"/><stop offset="1" stop-color="#113e70"/></radialGradient>
 <radialGradient id="glow"><stop stop-color="#7edbff"/><stop offset=".38" stop-color="#038eff" stop-opacity=".7"/><stop offset="1" stop-color="#047fff" stop-opacity="0"/></radialGradient>
 </defs>
 <rect x="-300" y="-300" width="600" height="600" fill="url(#ground)"/>
 <circle r="282" stroke="url(#edge)" stroke-width="16" fill="url(#ground)"/>
 ${repeat(120, (i) => `<path transform="rotate(${3 * i})" d="M0 -266V-${i % 5 === 0 ? 244 : 255}" stroke="${i % 5 === 0 ? '#e1faff' : '#5196c4'}" stroke-width="${i % 5 === 0 ? 6 : 2}"/>`)}
 <circle r="236" stroke="#4bacfb" stroke-width="2" fill="none"/>
 ${repeat(72, (i) => `<ellipse transform="rotate(${5 * i})" cy="-124" rx="46" ry="104" fill="none" stroke="#81cbff" opacity=".14"/>`)}
 <ellipse cy="-53" rx="216" ry="167" fill="url(#glow)"/>
 <g transform="translate(0 -53)">${designs[sku]()}</g>
 <path d="M-199 80Q0 126 199 80L156 177Q0 221 -156 177Z" fill="#041020" stroke="url(#edge)" stroke-width="5"/>
 ${jewel(-135, 134, 0.54)}${jewel(135, 134, 0.54)}
 <g transform="translate(0 ${139 - scale * 14}) scale(${scale})" stroke="#eaf8ff" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round" fill="none">
 ${[...engraving].map((letter, i) => `<path transform="translate(${(i - (engraving.length - 1) / 2) * 29 - 10} 0)" d="${letters[letter]}" />`).join('')}
 </g>
 <ellipse cy="239" rx="164" ry="24" fill="url(#glow)"/>
 </svg>`;
}
