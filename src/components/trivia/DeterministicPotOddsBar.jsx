import { useMemo } from 'react';
import { parseStructuredTriviaQuestion } from '../../lib/trivia/pokerCardText.mjs';
import styles from './DeterministicPotOddsBar.module.css';

function parseNum(raw) {
    const cleaned = String(raw || '').replace(/,/g, '').trim();
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
}

function roundPct(value) {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    const rounded1 = Math.round(clamped * 10) / 10;
    return Math.abs(rounded1 - Math.round(rounded1)) < 0.05
        ? Math.round(rounded1)
        : rounded1;
}

function roundSigned(value) {
    const rounded1 = Math.round(Number(value) * 10) / 10;
    return Math.abs(rounded1 - Math.round(rounded1)) < 0.05
        ? Math.round(rounded1)
        : rounded1;
}

function formatAmount(raw, unit) {
    const clean = String(raw || '').trim().replace(/\.0+$/, '');
    if (unit === '$') return `$${clean}`;
    if (unit === 'bb') return `${clean}BB`;
    return clean;
}

function detectStreet(questionText, explanation) {
    const qRaw = String(questionText || '');
    const parsed = parseStructuredTriviaQuestion(qRaw);
    if (parsed.boardCards.length === 5) return 'river';
    if (parsed.boardCards.length === 4) return 'turn';

    const combined = `${qRaw} ${String(explanation || '')}`;
    if (/\b(?:on\s+the\s+river|river\s+card|the\s+river\s+is)\b/i.test(qRaw)) return 'river';
    if (/\b(?:on\s+the\s+turn|turn\s+card|the\s+turn\s+is|1\s+card\s+to\s+come|one\s+card\s+to\s+come)\b/i.test(combined)) {
        return 'turn';
    }
    if (parsed.boardCards.length === 3) return 'flop';
    if (/\b(?:on\s+the\s+flop|flop\s+is|2\s+cards?\s+to\s+come|two\s+cards?\s+to\s+come)\b/i.test(combined)) {
        return 'flop';
    }
    return 'flop';
}

function parseRequiredEquity(text) {
    // 1. Explicit "bet X into Y pot" (BB / chips)
    const betIntoBbRe = /\b(?:bets?|betting|jams?|shoves?|c-bets?|fires?|faces?\s+(?:a\s+)?)\s*(\d+(?:\.\d+)?)\s*(bb|chips?)?\s*(?:bet|shove|jam|all-in|c-bet)?\s+into\s+(?:a\s+)?(\d+(?:\.\d+)?)\s*(bb|chips?)?\s*(?:pot)?\b/i;
    const betIntoBb = betIntoBbRe.exec(text);
    if (betIntoBb) {
        const bet = parseNum(betIntoBb[1]);
        const pot = parseNum(betIntoBb[3]);
        const unitRaw = (betIntoBb[2] || betIntoBb[4] || '').toLowerCase();
        const unit = unitRaw.startsWith('bb') ? 'bb' : '';
        if (bet > 0 && pot > 0) {
            return {
                pct: roundPct((bet / (pot + 2 * bet)) * 100),
                source: `${formatAmount(betIntoBb[1], unit)} Into ${formatAmount(betIntoBb[3], unit)} Pot`,
            };
        }
    }

    // 2. Explicit "$X bet into $Y pot"
    const betIntoDollarRe = /\b(?:bets?|betting|jams?|shoves?|faces?\s+(?:a\s+)?)\s*\$(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:bet|shove|jam|all-in)?\s+into\s+(?:a\s+)?\$(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:pot)?\b/i;
    const betIntoDollar = betIntoDollarRe.exec(text);
    if (betIntoDollar) {
        const bet = parseNum(betIntoDollar[1]);
        const pot = parseNum(betIntoDollar[2]);
        if (bet > 0 && pot > 0) {
            return {
                pct: roundPct((bet / (pot + 2 * bet)) * 100),
                source: `${formatAmount(betIntoDollar[1], '$')} Into ${formatAmount(betIntoDollar[2], '$')} Pot`,
            };
        }
    }

    // 3. Explicit pot odds ratio ("3:1", "3 to 1", "2.5:1")
    const potOddsPatterns = [
        /\bpot\s+odds\s*(?:of|are|is|:)?\s*(\d+(?:\.\d+)?)\s*(?::|\s+to\s+)\s*(\d+(?:\.\d+)?)\b/i,
        /\b(\d+(?:\.\d+)?)\s*(?::|\s+to\s+)\s*(\d+(?:\.\d+)?)\s*(?:pot\s+odds|on\s+a\s+call|to\s+call)\b/i,
        /\bgetting\s+(\d+(?:\.\d+)?)\s*(?::|\s+to\s+)\s*(\d+(?:\.\d+)?)\b/i,
    ];
    for (const re of potOddsPatterns) {
        const m = re.exec(text);
        if (m) {
            const left = parseNum(m[1]);
            const right = parseNum(m[2]);
            if (left > 0 && right > 0) {
                return {
                    pct: roundPct((right / (left + right)) * 100),
                    source: `Pot Odds ${m[1]}:${m[2]}`,
                };
            }
        }
    }

    // 4. Separate explicit pot + explicit bet in matching units (BB or $)
    const potBb = /\bpot(?:\s+(?:is|of))?\s*:?\s*(\d+(?:\.\d+)?)\s*bb\b/i.exec(text)
        || /\b(\d+(?:\.\d+)?)\s*bb\s+pot\b/i.exec(text);
    const betBb = /\b(?:villain|opponent|btn|button|co|cutoff|hj|hijack|sb|bb|utg|mp|he|she|they)?\s*(?:bets?|c-bets?|fires?|jams?|shoves?)\s+(\d+(?:\.\d+)?)\s*bb\b/i.exec(text)
        || /\bfac(?:e|es|ing)\s+(?:a\s+)?(\d+(?:\.\d+)?)\s*bb\s*(?:bet|shove|jam|c-bet)\b/i.exec(text);
    if (potBb && betBb) {
        const pot = parseNum(potBb[1]);
        const bet = parseNum(betBb[1]);
        if (pot > 0 && bet > 0) {
            return {
                pct: roundPct((bet / (pot + 2 * bet)) * 100),
                source: `${formatAmount(betBb[1], 'bb')} Into ${formatAmount(potBb[1], 'bb')} Pot`,
            };
        }
    }

    const potDollar = /\bpot(?:\s+(?:is|of))?\s*:?\s*\$(\d+(?:,\d{3})*(?:\.\d+)?)\b/i.exec(text)
        || /\$(\d+(?:,\d{3})*(?:\.\d+)?)\s+pot\b/i.exec(text);
    const betDollar = /\b(?:villain|opponent|btn|button|co|cutoff|hj|hijack|sb|bb|utg|mp|he|she|they)?\s*(?:bets?|c-bets?|fires?|jams?|shoves?)\s+\$(\d+(?:,\d{3})*(?:\.\d+)?)\b/i.exec(text)
        || /\bfac(?:e|es|ing)\s+(?:a\s+)?\$(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:bet|shove|jam|c-bet)\b/i.exec(text);
    if (potDollar && betDollar) {
        const pot = parseNum(potDollar[1]);
        const bet = parseNum(betDollar[1]);
        if (pot > 0 && bet > 0) {
            return {
                pct: roundPct((bet / (pot + 2 * bet)) * 100),
                source: `${formatAmount(betDollar[1], '$')} Into ${formatAmount(potDollar[1], '$')} Pot`,
            };
        }
    }

    // 5. Fractional pot bet sizing ("half-pot", "2/3 pot", "75% pot", "pot-sized bet")
    const pctPotMatch = /\b(\d+(?:\.\d+)?)\s*%\s*(?:of\s+(?:the\s+)?)?pot\s*(?:bet|c-bet|sizing|shove|jam)?\b/i.exec(text);
    if (pctPotMatch) {
        const pctVal = parseNum(pctPotMatch[1]);
        if (pctVal >= 10 && pctVal <= 300) {
            const frac = pctVal / 100;
            return {
                pct: roundPct((frac / (1 + 2 * frac)) * 100),
                source: `${pctPotMatch[1]}% Pot Bet`,
            };
        }
    }

    const namedFractions = [
        { re: /\b(?:1\/3|one[\s-]third)\s*(?:of\s+(?:the\s+)?)?pot\b/i, frac: 1 / 3, label: '1/3 Pot Bet' },
        { re: /\b(?:1\/2|half)[\s-]pot\b/i, frac: 0.5, label: 'Half Pot Bet' },
        { re: /\b(?:2\/3|two[\s-]thirds?)\s*(?:of\s+(?:the\s+)?)?pot\b/i, frac: 2 / 3, label: '2/3 Pot Bet' },
        { re: /\b(?:3\/4|three[\s-]quarters?)\s*(?:of\s+(?:the\s+)?)?pot\b/i, frac: 0.75, label: '3/4 Pot Bet' },
        { re: /\b(?:full\s+pot|pot[\s-]sized\s+bet|1x\s+pot)\b/i, frac: 1, label: 'Full Pot Bet' },
    ];
    for (const item of namedFractions) {
        if (item.re.test(text)) {
            return {
                pct: roundPct((item.frac / (1 + 2 * item.frac)) * 100),
                source: item.label,
            };
        }
    }

    // 6. Explicit required equity statement
    const explicitReqPatterns = [
        /\b(?:need(?:s|ed)?|require(?:s|d)?|break[\s-]?even)\s+(?:at\s+least\s+)?(\d+(?:\.\d+)?)\s*%\s*(?:equity)?\b/i,
        /\brequired\s+equity\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\s*%/i,
        /\b(\d+(?:\.\d+)?)\s*%\s+required\s+equity\b/i,
    ];
    for (const re of explicitReqPatterns) {
        const m = re.exec(text);
        if (m) {
            const val = parseNum(m[1]);
            if (val > 0 && val < 100) {
                return {
                    pct: roundPct(val),
                    source: 'Break-Even Threshold',
                };
            }
        }
    }

    return null;
}

function parseHandEquity(questionText, explanation) {
    const combined = `${String(questionText || '')} ${String(explanation || '')}`.trim();
    if (!combined) return null;

    // Remove required-equity clauses so we never confuse break-even % with hand equity %.
    const scrubbed = combined
        .replace(/\b(?:need(?:s|ed)?|require(?:s|d)?|break[\s-]?even)\s+(?:at\s+least\s+)?\d+(?:\.\d+)?\s*%\s*(?:equity)?\b/gi, ' ')
        .replace(/\brequired\s+equity\s*(?:is|of|:)?\s*\d+(?:\.\d+)?\s*%/gi, ' ')
        .replace(/\b\d+(?:\.\d+)?\s*%\s+required\s+equity\b/gi, ' ');

    // 1. Explicit hand equity percentage
    const explicitEquityPatterns = [
        /\b(?:hand|draw|your|hero'?s?)\s+equity\s*(?:is|of|:)?\s*(?:about\s+)?(\d+(?:\.\d+)?)\s*%/i,
        /\b(?:have|has|holds?|holding|gives?|yields?|around|roughly|at)\s+(?:about\s+)?(\d+(?:\.\d+)?)\s*%\s+(?:hand\s+|draw\s+)?equity\b/i,
        /\b(\d+(?:\.\d+)?)\s*%\s+(?:hand|draw|raw|realized)?\s*equity\b/i,
    ];
    for (const re of explicitEquityPatterns) {
        const m = re.exec(scrubbed);
        if (m) {
            const val = parseNum(m[1]);
            if (val > 0 && val <= 100) {
                return {
                    pct: roundPct(val),
                    source: 'Explicit Hand Equity',
                };
            }
        }
    }

    // 2. Deterministic Rule of 4 (flop, capped at 60%) / Rule of 2 (turn) from draw outs
    const street = detectStreet(questionText, explanation);
    if (street === 'river') return null;

    const multiplier = street === 'turn' ? 2 : 4;
    const streetLabel = street === 'turn' ? 'Turn' : 'Flop';

    const outsMatch = /\b(\d{1,2})\s+(?:clean\s+)?outs?\b/i.exec(combined);
    if (outsMatch) {
        const outs = Number.parseInt(outsMatch[1], 10);
        if (outs >= 1 && outs <= 20) {
            const equity = Math.min(60, outs * multiplier);
            return {
                pct: roundPct(equity),
                source: `${outs} ${outs === 1 ? 'Out' : 'Outs'} (${streetLabel})`,
            };
        }
    }

    const namedDraws = [
        {
            re: /\b(?:combo\s+draw|flush\s+and\s+straight\s+draw|straight\s+flush\s+draw)\b/i,
            outs: 15,
            name: 'Combo Draw',
        },
        {
            re: /(?<!backdoor\s)\b(?:nut\s+)?flush\s+draw\b/i,
            outs: 9,
            name: 'Flush Draw',
        },
        {
            re: /\b(?:open[\s-]ended\s+straight\s+draw|oesd)\b/i,
            outs: 8,
            name: 'OESD',
        },
        {
            re: /\bdouble\s+(?:gutshot|belly\s+buster)\b/i,
            outs: 8,
            name: 'Double Gutshot',
        },
        {
            re: /\btwo\s+overcards?\b/i,
            outs: 6,
            name: 'Two Overcards',
        },
        {
            re: /\b(?:gutshot(?:\s+straight\s+draw)?|inside\s+straight\s+draw)\b/i,
            outs: 4,
            name: 'Gutshot',
        },
    ];
    for (const draw of namedDraws) {
        if (draw.re.test(combined)) {
            const equity = Math.min(60, draw.outs * multiplier);
            return {
                pct: roundPct(equity),
                source: `${draw.name} (${draw.outs} Outs, ${streetLabel})`,
            };
        }
    }

    return null;
}

/**
 * 100% deterministic parser extracting pot-odds required equity and hand/draw equity
 * from poker question + solver explanation text at zero runtime cost.
 */
export function extractPotOddsAndEquity(questionText, explanation) {
    const q = String(questionText ?? '');
    const exp = String(explanation ?? '');
    const combined = `${q} ${exp}`.trim();
    if (!combined) {
        return {
            requiredEquityPct: null,
            handEquityPct: null,
            requiredSource: null,
            handSource: null,
            verdict: null,
            edgePct: null,
        };
    }

    const req = parseRequiredEquity(q) || parseRequiredEquity(combined);
    const hand = parseHandEquity(q, exp);

    const requiredEquityPct = req ? req.pct : null;
    const handEquityPct = hand ? hand.pct : null;
    let verdict = null;
    let edgePct = null;

    if (requiredEquityPct !== null && handEquityPct !== null) {
        edgePct = roundSigned(handEquityPct - requiredEquityPct);
        verdict = handEquityPct >= requiredEquityPct ? '+EV Call' : 'Fold Or Bluff';
    }

    return {
        requiredEquityPct,
        handEquityPct,
        requiredSource: req ? req.source : null,
        handSource: hand ? hand.source : null,
        verdict,
        edgePct,
    };
}

/**
 * Crisp #SMARTERDESIGN side-by-side comparison bar showing Required Equity vs
 * Hand Equity plus a clear +EV Call / Fold Or Bluff verdict chip.
 */
export default function DeterministicPotOddsBar({ questionText = '', explanation = '' }) {
    const data = useMemo(
        () => extractPotOddsAndEquity(questionText, explanation),
        [questionText, explanation],
    );

    if (data.requiredEquityPct === null && data.handEquityPct === null) {
        return null;
    }

    const isPositiveEv = data.verdict === '+EV Call';
    const edgeLabel = data.edgePct !== null
        ? (data.edgePct >= 0 ? `+${data.edgePct}% Edge` : `${data.edgePct}% Short`)
        : null;

    return (
        <section
            className={styles.panel}
            data-pot-odds-bar="true"
            aria-label="Pot Odds Vs Hand Equity"
        >
            <div className={styles.header}>
                <span className={styles.title}>Pot Odds Vs Hand Equity</span>
                {data.verdict ? (
                    <span
                        className={`${styles.verdict} ${isPositiveEv ? styles.verdictCall : styles.verdictFold}`}
                        data-pot-odds-verdict={isPositiveEv ? 'call' : 'fold'}
                    >
                        {data.verdict}{edgeLabel ? ` (${edgeLabel})` : ''}
                    </span>
                ) : null}
            </div>

            <div className={styles.grid}>
                {data.requiredEquityPct !== null ? (
                    <div className={styles.metric} data-pot-odds-metric="required">
                        <div className={styles.metricHead}>
                            <span className={styles.metricLabel}>Required Equity</span>
                            <span className={styles.metricValueBlue}>{data.requiredEquityPct}%</span>
                        </div>
                        <div className={styles.track} aria-hidden="true">
                            <div
                                className={`${styles.fill} ${styles.fillBlue}`}
                                style={{ width: `${Math.max(4, Math.min(100, data.requiredEquityPct))}%` }}
                            />
                        </div>
                        {data.requiredSource ? (
                            <span className={styles.source}>{data.requiredSource}</span>
                        ) : null}
                    </div>
                ) : null}

                {data.handEquityPct !== null ? (
                    <div className={styles.metric} data-pot-odds-metric="hand">
                        <div className={styles.metricHead}>
                            <span className={styles.metricLabel}>Hand Equity</span>
                            <span
                                className={
                                    data.verdict
                                        ? (isPositiveEv ? styles.metricValueGreen : styles.metricValueRed)
                                        : styles.metricValueGreen
                                }
                            >
                                {data.handEquityPct}%
                            </span>
                        </div>
                        <div className={styles.track} aria-hidden="true">
                            <div
                                className={`${styles.fill} ${
                                    data.verdict && !isPositiveEv ? styles.fillRed : styles.fillGreen
                                }`}
                                style={{ width: `${Math.max(4, Math.min(100, data.handEquityPct))}%` }}
                            />
                        </div>
                        {data.handSource ? (
                            <span className={styles.source}>{data.handSource}</span>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </section>
    );
}
