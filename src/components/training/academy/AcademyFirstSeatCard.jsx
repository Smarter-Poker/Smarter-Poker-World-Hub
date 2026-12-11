import { useEffect } from 'react';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import { FIRST_SEAT_PRESSED_EVENT, FIRST_SEAT_SEEN_EVENT, isPlainClick, pause, recordFirstSeatStep } from '../../../lib/academy/firstSeatTracking.mjs';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import { buildClubArenaFirstTwentyHref, prepareClubArenaGraduationHandoff } from '../../../lib/academy/graduationHandoff.mjs';
import desk from './AcademyCourseDesk.module.css';
import styles from './AcademyFirstSeatCard.module.css';
import AcademyPlayLimitsCard from './AcademyPlayLimitsCard';
import { playLimitsLabel } from '../../../content/academy/playWithinLimits.mjs';

/** What a graduate is told the first seat is. Plain, and true for every graduate. */
export const FIRST_SEAT_FACTS = Object.freeze([
  { value: 'Lowest', label: 'Stakes' },
  { value: 'Your Own', label: 'Chips' },
  { value: 'On', label: 'Academy Coach' },
]);

export const FIRST_SEAT_STEPS = Object.freeze([
  'Club Arena Seats You At The Lowest-Stakes Open Table For Your Game.',
  'The Academy Coach Shows Whose Turn It Is And What Each Button Does For Your First Twenty Hands.',
  'Leave Whenever You Like. Your Chips Stay Yours.',
]);

/**
 * "Take Your First Seat": the first thing a Course 1 graduate sees on the
 * Academy home. It uses the existing Club Arena graduation handoff
 * (graduationHandoff.mjs), whose First Twenty Hands guide in Club Arena picks
 * the lowest-stakes open table and coaches the first twenty hands. Nothing here
 * moves chips or pays anything: the graduate plays with their own chips.
 *
 * The card is offered only after Play Within Your Limits (the required page
 * at the end of Course 1): until the graduate has saved a time limit and a
 * stop-loss (`limits`, from progress.playLimits) it shows that page instead.
 */
export default function AcademyFirstSeatCard({ graduated = false, limits = null, goalTrack = 'live_cash', certificate = null }) {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme('NLH');
  // The admin graduate funnel (academyGraduateFunnel.server.mjs) counts the
  // graduate browsers that saw and pressed this card (anonymous telemetry);
  // Club Arena seats and hands are read on the server from shared tables.
  // "Seen" means the seat card itself was shown, so it waits for saved limits.
  const offered = Boolean(graduated && limits);
  useEffect(() => {
    if (offered) recordFirstSeatStep(FIRST_SEAT_SEEN_EVENT, { record: recordAcademyFunnelEvent });
  }, [offered]);
  if (!graduated) return null;
  if (!limits) return <AcademyPlayLimitsCard />;
  const href = buildClubArenaFirstTwentyHref({ goalTrack, certificateCode: certificate?.code || '' });
  const takeSeat = async (event) => {
    prepareClubArenaGraduationHandoff({ certificate: certificate || { goalTrack }, prefs, arenaTheme });
    const sent = recordFirstSeatStep(FIRST_SEAT_PRESSED_EVENT, { record: recordAcademyFunnelEvent });
    if (!sent || !isPlainClick(event)) return;
    event.preventDefault();
    await pause();
    window.location.assign(href);
  };
  return (
    <section className={`sd-panel ${desk.resume} ${styles.card}`} aria-labelledby="academy-first-seat" data-academy-first-seat="">
      <div className={desk.kicker}>Course 1 Complete</div>
      <h2 id="academy-first-seat">Take Your First Seat</h2>
      <p className={desk.location}>You Know The Button, The Blinds, Your Turn And The Winning Hand. Now Play A Real Hand At A Real Table.</p>
      <dl className={styles.facts}>
        {FIRST_SEAT_FACTS.map((fact) => (
          <div key={fact.label} className={styles.fact}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
        ))}
      </dl>
      <p className={desk.location} data-first-seat-limits="">Your Limits: {playLimitsLabel(limits)}. Leave When Either One Is Reached.</p>
      <ol className={styles.steps}>
        {FIRST_SEAT_STEPS.map((step) => <li key={step}>{step}</li>)}
      </ol>
      <div className={styles.actions}>
        <a href={href} onClick={takeSeat} className={`sd-button sd-primary ${desk.start}`}>Take My Seat</a>
        <a href="/hub/training/academy/felt-lab?path=first-table&mode=free" className="sd-button">Practice In Felt Lab First</a>
      </div>
    </section>
  );
}
