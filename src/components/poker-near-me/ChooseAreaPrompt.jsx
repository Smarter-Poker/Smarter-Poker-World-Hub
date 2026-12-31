import Link from 'next/link';

/**
 * Shown in place of an empty list while the player has not chosen an area.
 *
 * Every Poker Near Me list is limited to an area, so with none chosen it is
 * empty by rule. That is not "No Venues Found": the directory held 520 rooms
 * while a first-time visitor was told none matched (2026-12-30).
 */
export default function ChooseAreaPrompt({ what, manual, onChoose }) {
  return (
    <div className="empty-state" data-testid="pnm-choose-area" role="status">
      <p>Choose An Area To See {what}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 12 }}>
        <button type="button" onClick={onChoose} style={{ minHeight: 44 }}>
          {manual ? 'Enter ZIP Or Drop A Pin' : 'Use My Location'}
        </button>
        <Link
          href="/hub/poker-near-me/in"
          style={{
            minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 16px',
            borderRadius: 8, border: '1px solid #38bdf8', background: '#0369a1',
            color: '#ffffff', fontWeight: 700, fontSize: 13, textDecoration: 'none',
          }}
        >
          Browse By State
        </Link>
      </div>
    </div>
  );
}
