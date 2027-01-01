/* The Rule Violation Alert / Goal Reached popup raised after an entry is logged.

   Moved verbatim out of pages/hub/bankroll-manager.js in the 2026-11-28 page
   split. The page still owns every piece of state and every handler and
   passes in exactly the ones this view reads, so its behaviour, text,
   accessible names and test ids are unchanged. */

import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { formatCentsCurrency } from '../../../lib/bankroll/currencyUtils';
import { Z_INDEX } from '../../../lib/zIndexAuthority';

// An alert that carries its amounts in cents (limitCents / actualCents, the
// shape #3306 and the live session's warnings use) follows Display EUR; one
// that carries only text shows that text.
const amount = (cents, text, displayEUR, signed) =>
  (cents != null && Number.isFinite(Number(cents)) ? formatCentsCurrency(Number(cents), displayEUR, { signed: Boolean(signed) }) : text);

export default function RuleViolationsPopup({
  displayEUR = false, ruleViolations, setRuleViolations, violationsScrim
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setRuleViolations([]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setRuleViolations]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.75)',
        backdropFilter: 'blur(6px)',
        zIndex: Z_INDEX.ABOVE_GLOBAL_HEADER,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
      {...violationsScrim}
    >
      <motion.div
        className="sd-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bankroll-rule-violations-title"
        initial={{ scale: 0.9, y: 30 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 30 }}
        transition={{ type: 'spring', damping: 20, stiffness: 250 }}
        style={{
          padding: '24px 28px',
          maxWidth: 420,
          width: '100%',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div aria-hidden="true" style={{
            width: 42, height: 42, borderRadius: '50%',
            background: ruleViolations.some(v => v.severity === 'high') ? 'rgba(239,68,68,0.2)' : ruleViolations.some(v => v.severity === 'info') ? 'rgba(244,248,255,0.2)' : 'rgba(86, 200, 221,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20,
          }}>
            {ruleViolations.some(v => v.severity === 'high') ? '!' : ruleViolations.some(v => v.severity === 'info') ? '!' : '!'}
          </div>
          <div>
            <h3 id="bankroll-rule-violations-title" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>
              {ruleViolations.some(v => v.severity === 'info') ? 'Goal Reached!' : 'Rule Violation Alert'}
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: 14, color: 'rgba(255,255,255,0.5)' }}>
              {ruleViolations.length} Rule{ruleViolations.length > 1 ? 's' : ''} Triggered
            </p>
          </div>
        </div>

        {/* Violations List */}
        <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          {ruleViolations.map((v, i) => (
            <div key={i} style={{
              background: v.severity === 'high' ? 'rgba(239,68,68,0.08)' : v.severity === 'info' ? 'rgba(244,248,255,0.08)' : 'rgba(86, 200, 221,0.08)',
              border: `2px solid ${v.severity === 'high' ? 'rgba(239,68,68,0.25)' : v.severity === 'info' ? 'rgba(244,248,255,0.25)' : 'rgba(86, 200, 221,0.25)'}`,
              borderRadius: 10,
              padding: '12px 14px',
            }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: v.severity === 'high' ? '#f87171' : v.severity === 'info' ? '#f4f8ff' : '#94e7ff', marginBottom: 4 }}>
                {v.rule}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'rgba(255,255,255,0.6)' }}>
                <span>Limit: {amount(v.limitCents, v.limit, displayEUR)}</span>
                <span style={{ fontWeight: 600, color: v.severity === 'high' ? '#ef4444' : v.severity === 'info' ? '#f4f8ff' : '#56c8dd' }}>
                  Actual: {amount(v.actualCents, v.actual, displayEUR, v.signedActual)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Dismiss */}
        <button
          type="button"
          onClick={() => setRuleViolations([])}
          style={{
            width: '100%',
            minHeight: 44,
            touchAction: 'manipulation',
            padding: '12px',
            background: 'rgba(255,255,255,0.08)',
            border: '2px solid rgba(255,255,255,0.15)',
            borderRadius: 10,
            color: '#fff',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Got It
        </button>
      </motion.div>
    </motion.div>
  );
}
