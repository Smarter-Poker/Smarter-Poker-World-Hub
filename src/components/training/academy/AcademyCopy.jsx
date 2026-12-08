import React from 'react';
import { normalizeAcademyCopy } from '../../../lib/world-copy-policy.mjs';

// Quoted letters are literal poker notation, e.g. the lowercase "s" in AKs.
// Keep their spelling and public addresses intact when displaying authored copy.
const VERBATIM = /(["“][a-z]["”]|https?:\/\/[^\s()]+|\/hub\/[^\s()]+|\.(?:es\.)?vtt\b)/u;

export default function AcademyCopy({ text }) {
  if (typeof text !== 'string') return text ?? null;
  return text.split(VERBATIM).map((part, index) =>
    index % 2
      ? <span data-preserve-case="true" key={index}>{part}</span>
      : normalizeAcademyCopy(part)
  );
}
