import { useMemo } from 'react';
import styles from './TriviaSpotContextBar.module.css';

const POSITION_PATTERNS = [
    { re: /\bunder[\s-]the[\s-]gun(?:\s*\+[12])?\b/i, label: 'Under The Gun' },
    { re: /\butg(?:\+[12])?\b/i, label: 'Under The Gun' },
    { re: /\bmiddle\s+position(?:\s*\+1)?\b/i, label: 'Middle Position' },
    { re: /\bmp(?:\+1)?\b/i, label: 'Middle Position' },
    { re: /\bhijack\b/i, label: 'Hijack' },
    { re: /\bhj\b/i, label: 'Hijack' },
    { re: /\bcut[\s-]?off\b/i, label: 'Cutoff' },
    { re: /\bco\b/i, label: 'Cutoff' },
    { re: /\bbutton\b/i, label: 'Button' },
    { re: /\bbtn\b/i, label: 'Button' },
    { re: /\bsmall\s+blind\b/i, label: 'Small Blind' },
    { re: /\bsb\b/i, label: 'Small Blind' },
    { re: /\bbig\s+blind\b/i, label: 'Big Blind' },
    { re: /(?<![\d.])\bbb\b/i, label: 'Big Blind' },
];

function findFirstPosition(segment) {
    if (!segment) return null;
    let earliest = null;
    for (const entry of POSITION_PATTERNS) {
        const match = entry.re.exec(segment);
        if (!match) continue;
        // Guard against matching "BB" immediately after a digit or decimal.
        if (entry.label === 'Big Blind' && match.index > 0 && /[\d.]/.test(segment[match.index - 1])) {
            continue;
        }
        if (!earliest || match.index < earliest.index) {
            earliest = { index: match.index, label: entry.label };
        }
    }
    return earliest ? earliest.label : null;
}

function extractHeroPosition(raw) {
    // Prefer the clause before "vs" / "against" so hero's seat wins over villain's seat.
    const beforeVs = raw.split(/\b(?:vs\.?|versus|against)\b/i)[0] || raw;
    const heroCueRe = /\b(?:you(?:\s+are|\s+hold|\s+have)?|hero(?:\s+is|\s+holds|\s+has)?|in\s+the|on\s+the|in|from\s+the|from)\s+([^.,;!?]{1,42})/gi;
    let match;
    while ((match = heroCueRe.exec(beforeVs)) !== null) {
        const found = findFirstPosition(match[1]);
        if (found) return found;
    }
    const beforeVsPos = findFirstPosition(beforeVs);
    if (beforeVsPos) return beforeVsPos;
    return findFirstPosition(raw);
}

function formatNumericValue(numStr) {
    return String(numStr || '').trim().replace(/\.0+$/, '');
}

function extractEffectiveStack(raw) {
    const bbStackPatterns = [
        /\b(\d+(?:\.\d+)?)\s*bb\s+effective\b/i,
        /\beffective(?:\s+stacks?)?(?:\s+(?:of|are|is))?\s*:?\s*(\d+(?:\.\d+)?)\s*bb\b/i,
        /\b(\d+(?:\.\d+)?)\s*bb\s+(?:deep|effective\s+stacks?|stacks?)\b/i,
        /\bstacks?\s+(?:are|is|of|:)?\s*(\d+(?:\.\d+)?)\s*bb\b/i,
    ];
    for (const re of bbStackPatterns) {
        const m = re.exec(raw);
        if (m) {
            const val = Number(m[1]);
            if (Number.isFinite(val) && val > 0 && val <= 2000) {
                return `${formatNumericValue(m[1])}BB Effective`;
            }
        }
    }

    const dollarStackPatterns = [
        /\$(\d+(?:,\d{3})*(?:\.\d+)?)\s+effective\b/i,
        /\beffective(?:\s+stacks?)?(?:\s+(?:of|are|is))?\s*:?\s*\$(\d+(?:,\d{3})*(?:\.\d+)?)\b/i,
    ];
    for (const re of dollarStackPatterns) {
        const m = re.exec(raw);
        if (m) {
            return `$${formatNumericValue(m[1])} Effective`;
        }
    }

    return null;
}

function extractPotOrBlinds(raw) {
    const potBbPatterns = [
        /\bpot(?:\s+(?:is|of|size))?\s*:?\s*(\d+(?:\.\d+)?)\s*bb\b/i,
        /\b(\d+(?:\.\d+)?)\s*bb\s+pot\b/i,
    ];
    for (const re of potBbPatterns) {
        const m = re.exec(raw);
        if (m) {
            const val = Number(m[1]);
            if (Number.isFinite(val) && val > 0 && val <= 5000) {
                return { key: 'pot', label: 'Pot', value: `Pot ${formatNumericValue(m[1])}BB` };
            }
        }
    }

    const potDollarPatterns = [
        /\bpot(?:\s+(?:is|of|size))?\s*:?\s*\$(\d+(?:,\d{3})*(?:\.\d+)?)\b/i,
        /\$(\d+(?:,\d{3})*(?:\.\d+)?)\s+pot\b/i,
    ];
    for (const re of potDollarPatterns) {
        const m = re.exec(raw);
        if (m) {
            return { key: 'pot', label: 'Pot', value: `Pot $${formatNumericValue(m[1])}` };
        }
    }

    const potChipMatch = /\bpot(?:\s+(?:is|of|size))?\s*:?\s*(\d{1,3}(?:,\d{3})+|\d{2,7})\s*(?:chips?)?\b/i.exec(raw);
    if (potChipMatch) {
        const trailing = raw.slice(potChipMatch.index + potChipMatch[0].length, potChipMatch.index + potChipMatch[0].length + 4);
        if (!/^%/.test(trailing)) {
            return { key: 'pot', label: 'Pot', value: `Pot ${potChipMatch[1]}` };
        }
    }

    const blindsPatterns = [
        /\bblinds?\s*(?:are|at|of|:)?\s*(\$?\d+(?:,\d{3})*(?:\.\d+)?)\s*\/\s*(\$?\d+(?:,\d{3})*(?:\.\d+)?)\b/i,
        /(\$\d+(?:\.\d+)?)\s*\/\s*(\$\d+(?:\.\d+)?)\s+(?:nlh?|nlhe|plo\d?|cash|no[\s-]limit|live|game|table)\b/i,
    ];
    for (const re of blindsPatterns) {
        const m = re.exec(raw);
        if (m) {
            return { key: 'blinds', label: 'Blinds', value: `Blinds ${m[1]}/${m[2]}` };
        }
    }

    return null;
}

function extractStreetOrFormatChip(raw) {
    if (/\bfinal\s+table\b/i.test(raw)) return { key: 'street', label: 'Stage', value: 'Final Table' };
    if (/\b(?:money\s+|stone\s+|icm\s+)bubble\b/i.test(raw)) return { key: 'street', label: 'Stage', value: 'ICM Bubble' };
    if (/\b4[\s-]?bet\s+pot\b/i.test(raw)) return { key: 'street', label: 'Pot Type', value: '4-Bet Pot' };
    if (/\b3[\s-]?bet\s+pot\b/i.test(raw)) return { key: 'street', label: 'Pot Type', value: '3-Bet Pot' };
    if (/\bon\s+the\s+river\b|\briver\s+(?:card|bet|shove|check|decision)\b/i.test(raw)) return { key: 'street', label: 'Street', value: 'River' };
    if (/\bon\s+the\s+turn\b|\bturn\s+(?:card|bet|shove|check|decision)\b/i.test(raw)) return { key: 'street', label: 'Street', value: 'Turn' };
    if (/\bon\s+the\s+flop\b|\bflop\s+(?:comes|is|texture|c-?bet|bet)\b/i.test(raw)) return { key: 'street', label: 'Street', value: 'Flop' };
    return null;
}

/**
 * Pure parser extracting up to 3 crisp context chips from structured poker scenarios:
 *   1. Hero Position (Button, Cutoff, Hijack, Big Blind, Small Blind, Under The Gun, Middle Position)
 *   2. Effective Stack (e.g. 80BB Effective, 20BB Effective)
 *   3. Pot Size Or Blinds (e.g. Pot 12BB, Blinds 500/1000)
 *   4. Street / Format fallback (Flop, Turn, River, 3-Bet Pot, Final Table, ICM Bubble) when < 3 chips found
 */
export function extractSpotContextChips(text) {
    const raw = String(text ?? '').trim();
    if (!raw) return [];

    const chips = [];
    const position = extractHeroPosition(raw);
    if (position) {
        chips.push({ key: 'position', label: 'Position', value: position });
    }

    const stack = extractEffectiveStack(raw);
    if (stack) {
        chips.push({ key: 'stack', label: 'Stack', value: stack });
    }

    const potOrBlinds = extractPotOrBlinds(raw);
    if (potOrBlinds) {
        chips.push(potOrBlinds);
    }

    if (chips.length > 0 && chips.length < 3) {
        const streetChip = extractStreetOrFormatChip(raw);
        if (streetChip) chips.push(streetChip);
    }

    return chips.slice(0, 3);
}

/**
 * Ultra-clean 1-line metallic spot context chip bar rendered above structured
 * poker questions whenever at least 2 scenario attributes are parsed.
 * Uses phrasing elements (<span>) so it stays valid inside <h2> or <p> wrappers.
 */
export default function TriviaSpotContextBar({ text }) {
    const chips = useMemo(() => extractSpotContextChips(text), [text]);
    if (chips.length < 2) return null;

    return (
        <span className={styles.bar} data-spot-context-bar="true">
            {chips.map((chip) => (
                <span
                    key={chip.key}
                    className={`${styles.chip} ${styles[`chip_${chip.key}`] || ''}`}
                    data-spot-chip={chip.key}
                >
                    <span className={styles.value}>{chip.value}</span>
                </span>
            ))}
        </span>
    );
}
