/**
 * ZERO-TO-HERO POKER ACADEMY - PRINTABLE FIRST SESSION CARD
 * ===========================================================================
 * Route: /hub/training/academy/first-session-card
 *
 * One printable page for the graduation lesson (5-4-5, Play Your First Real
 * Session): the session plan to fill in by hand, the hand checklist from
 * lesson 5-4-1 and the pot-odds quick numbers from src/lib/learn/pokerMath.js.
 * The content is built on the server by src/lib/academy/firstSessionCard.mjs,
 * so the card always matches the lessons. Prints black on white on one A4 or
 * Letter sheet.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import { lessonHrefForTopic } from '../../../../src/content/academy/lessonRegistry.mjs';

// A4 is 210 x 297 mm and Letter is 8.5 x 11 in. Size the sheet by the printer's
// paper and keep margins that fit both, so the same card prints on either.
const PRINT_CSS = [
  '@page { size: auto; margin: 12mm; }',
  '@media print {',
  '  html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; color: #000000 !important; }',
  '  .approved-global-header, .approved-global-header__clearance, .sp-world-command-trigger, .messenger-dock, .messenger-previews, [data-global-footer], [data-global-bottom-nav], [data-bottom-nav-clearance], [data-offline-bar], [data-startup-prompt], .sp-pwa-install-bar, [data-first-session-screen-only] { display: none !important; }',
  '  [data-first-session-page], [data-first-session-page] * { background: #ffffff !important; color: #000000 !important; box-shadow: none !important; }',
  '  [data-first-session-card] { padding: 0 !important; border: 0 !important; max-width: none !important; font-size: 10.5pt !important; line-height: 1.35 !important; }',
  '  [data-first-session-card] section { break-inside: avoid; page-break-inside: avoid; }',
  '  [data-first-session-card] [data-fill-line] { border-bottom: 1px solid #000000 !important; }',
  '  [data-first-session-card] table, [data-first-session-card] th, [data-first-session-card] td { border-color: #000000 !important; }',
  '}',
].join('\n');

const sheet = {
  display: 'grid',
  gap: 14,
  maxWidth: 760,
  margin: '0 auto',
  padding: 18,
  borderRadius: 8,
  border: '1px solid #c8d3dd',
  background: '#ffffff',
  color: '#0b1520',
  fontSize: 15,
  lineHeight: 1.45,
};
const heading = { margin: '0 0 6px', fontSize: 17, color: '#0b1520' };
const cell = { border: '1px solid #8a9aa8', padding: '5px 8px', textAlign: 'left' };

export default function FirstSessionCardPage({ card }) {
  const plan = card?.plan || [];
  const checklist = card?.checklist || [];
  const potOdds = card?.potOdds || [];
  return (
    <>
      <SEOHead
        title="Printable First Session Card | Poker Academy"
        description="Print One Page For Your First Real Poker Session: A Plan For Budget, Stakes, Stop Time, Stop-Loss And One Focus, The Hand Checklist And Pot Odds Quick Numbers."
        canonical="/hub/training/academy/first-session-card"
      />
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <HubPageShell className="training" maxWidth={820} header={<UniversalHeader />}>
        <main id="main" className="smarterdesign" data-first-session-page=""
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{ display: 'grid', gap: 14, padding: '12px 12px max(80px, env(safe-area-inset-bottom))' }}>
          <div data-first-session-screen-only="" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <Link href={lessonHrefForTopic('first-real-session')} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
              Back To Your First Real Session
            </Link>
            <button type="button" className="sd-button sd-primary" style={{ minHeight: 48 }}
              onClick={() => { if (typeof window !== 'undefined') window.print(); }}>
              Print This Card
            </button>
          </div>

          <article data-first-session-card="" style={sheet}>
            <header>
              <h1 style={{ margin: 0, fontSize: 22, color: '#0b1520' }}>My First Session Card</h1>
              <p style={{ margin: '4px 0 0' }}>Fill In The Plan At Home, Before Anything Is At Stake. Keep This Card With You.</p>
            </header>

            <section aria-labelledby="first-session-plan">
              <h2 id="first-session-plan" style={heading}>Session Plan</h2>
              <div style={{ display: 'grid', gap: 10 }}>
                {plan.map((field) => (
                  <div key={field.id} data-plan-field={field.id}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                      <strong style={{ whiteSpace: 'nowrap' }}>{field.label}</strong>
                      <span data-fill-line="" aria-hidden="true" style={{ flex: 1, minWidth: 80, borderBottom: '1px solid #0b1520', height: 18 }} />
                    </div>
                    <small style={{ display: 'block', color: '#3d4b58' }}>{field.hint}</small>
                  </div>
                ))}
              </div>
            </section>

            <section aria-labelledby="first-session-checklist">
              <h2 id="first-session-checklist" style={heading}>Hand Checklist</h2>
              {checklist.map((group) => (
                <div key={group.heading} style={{ marginBottom: 6 }}>
                  <h3 style={{ margin: '4px 0', fontSize: 15, color: '#0b1520' }}>{group.heading}</h3>
                  <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 3 }}>
                    {group.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              ))}
            </section>

            <section aria-labelledby="first-session-pot-odds">
              <h2 id="first-session-pot-odds" style={heading}>Pot Odds Quick Numbers</h2>
              <p style={{ margin: '0 0 6px' }}>How Often A Call Must Win To Break Even When No More Betting Follows.</p>
              <table data-pot-odds-table="" style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <th style={cell} scope="col">Opponent Bets</th>
                    <th style={cell} scope="col">You Need To Win</th>
                  </tr>
                </thead>
                <tbody>
                  {potOdds.map((row) => (
                    <tr key={row.label}>
                      <td style={cell}>{row.label}</td>
                      <td style={{ ...cell, fontWeight: 700 }}>{row.need}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section aria-labelledby="first-session-stop">
              <h2 id="first-session-stop" style={heading}>When To Stop</h2>
              <p style={{ margin: 0 }}>
                Stop At Your Stop Time Or Your Stop-Loss, Whatever Just Happened. Stop Early If You Feel Tilt.
                One Session Tells You Almost Nothing About Your Skill.
              </p>
            </section>
          </article>
        </main>
      </HubPageShell>
    </>
  );
}

export async function getStaticProps() {
  const { buildFirstSessionCard } = await import('../../../../src/lib/academy/firstSessionCard.mjs');
  return { props: { card: buildFirstSessionCard() } };
}
