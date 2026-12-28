/**
 * Pure Zero-Dependency ISO/IEC 18004 QR Code SVG Generator (Byte Mode, ECC Level L).
 * Supports versions 1 through 8 (up to 192 UTF-8 bytes) so TV Tournament Clocks,
 * Physical Table-Tents, and Charity Event Posters render real smartphone-scannable
 * SVG QR codes inline with zero external network requests or CSP leakage.
 */

// Capacities in bytes for Byte Mode at Error Correction Level L (Versions 1..8)
// Format: [version, totalCodewords, ecCodewordsPerBlock, numBlocks, dataBytesCapacity, alignmentCenters]
const VERSION_TABLE = [
  null,
  { v: 1, total: 26, ecPerBlock: 7, blocks: 1, cap: 17, align: [] },
  { v: 2, total: 44, ecPerBlock: 10, blocks: 1, cap: 32, align: [6, 18] },
  { v: 3, total: 70, ecPerBlock: 15, blocks: 1, cap: 53, align: [6, 22] },
  { v: 4, total: 100, ecPerBlock: 20, blocks: 1, cap: 78, align: [6, 26] },
  { v: 5, total: 134, ecPerBlock: 26, blocks: 1, cap: 106, align: [6, 30] },
  { v: 6, total: 172, ecPerBlock: 18, blocks: 2, cap: 134, align: [6, 34] },
  { v: 7, total: 196, ecPerBlock: 20, blocks: 2, cap: 154, align: [6, 22, 38] },
  { v: 8, total: 242, ecPerBlock: 24, blocks: 2, cap: 192, align: [6, 24, 42] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, degree) {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < degree - 1; j += 1) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[degree - 1] = gfMul(gen[degree], factor);
  }
  return rem;
}

function encodeDataCodewords(utf8Bytes, spec) {
  const dataCodewordsTotal = spec.total - spec.ecPerBlock * spec.blocks;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode indicator for Byte Mode = 0100
  pushBits(0b0100, 4);
  // Character count indicator for Version 1..9 Byte Mode = 8 bits
  pushBits(utf8Bytes.length, 8);
  for (let i = 0; i < utf8Bytes.length; i += 1) {
    pushBits(utf8Bytes[i], 8);
  }

  const maxBits = dataCodewordsTotal * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
    codewords.push(byte);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < dataCodewordsTotal) {
    codewords.push(pads[padIdx % 2]);
    padIdx += 1;
  }

  // Split into blocks & compute Reed-Solomon EC
  const blockSize = Math.floor(dataCodewordsTotal / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b += 1) {
    const extra = b >= spec.blocks - (dataCodewordsTotal % spec.blocks) ? 1 : 0;
    const slice = Uint8Array.from(codewords.slice(offset, offset + blockSize + extra));
    offset += slice.length;
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = Math.max(...dataBlocks.map((bl) => bl.length));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      interleaved.push(ecBlocks[b][i]);
    }
  }
  return interleaved;
}

function formatBits(eccBits, maskPattern) {
  const data = (eccBits << 3) | maskPattern;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version) {
  let rem = version << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

export function buildQrMatrix(text) {
  const clean = String(text || '').trim();
  if (!clean) throw new Error('QR text is required');
  const utf8 = new TextEncoder().encode(clean);
  const spec = VERSION_TABLE.find((entry) => entry && utf8.length <= entry.cap);
  if (!spec) {
    throw new Error(`QR payload exceeds 192 bytes (${utf8.length} bytes)`);
  }

  const size = spec.v * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  const placeFinder = (topR, topC) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(topR + dr, topC + dc, inOuter && (onBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
    if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.align;
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const cr = centers[i];
      const cc = centers[j];
      const overlapsFinder =
        (cr <= 8 && cc <= 8) ||
        (cr <= 8 && cc >= size - 9) ||
        (cr >= size - 9 && cc <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Dark module
  setFunc(4 * spec.v + 9, 8, true);

  // Reserve format information areas
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
    if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
  }

  // Version info for Version >= 7
  if (spec.v >= 7) {
    const vBits = versionBits(spec.v);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, bit);
      setFunc(a, b, bit);
    }
  }

  // Place data bits in upward/downward 2-column zig-zag
  const codewords = encodeDataCodewords(utf8, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        modules[r][c] = dark ? 1 : 0;
      }
    }
    upward = !upward;
  }

  // Apply Mask Pattern 0: (r + c) % 2 === 0
  const mask = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!isFunc[r][c] && (r + c) % 2 === 0) {
        modules[r][c] ^= 1;
      }
    }
  }

  // Write Format Information (ECC Level L = 01, Mask 0 = 000)
  const fBits = formatBits(0b01, mask);
  for (let i = 0; i <= 5; i += 1) modules[8][i] = (fBits >>> (14 - i)) & 1;
  modules[8][7] = (fBits >>> 8) & 1;
  modules[8][8] = (fBits >>> 7) & 1;
  modules[7][8] = (fBits >>> 6) & 1;
  for (let i = 9; i < 15; i += 1) modules[14 - i][8] = (fBits >>> (14 - i)) & 1;

  for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = (fBits >>> i) & 1;
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = (fBits >>> i) & 1;

  return { size, modules, version: spec.v };
}

export function renderQrSvgString(text, { margin = 4, darkColor = '#0b1020', lightColor = '#ffffff', pixelSize = 220 } = {}) {
  const { size, modules } = buildQrMatrix(text);
  const viewSize = size + margin * 2;
  const parts = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${viewSize}" height="${viewSize}" fill="${lightColor}"/><path d="${parts.join('')}" fill="${darkColor}"/></svg>`;
}
