// Game Health in ONE place: GameDesk Insights. Until 2026-12-17 the same
// questions were answered in three panels (GameDesk Insights, HomeTrust
// "Recruiting And Retention" and HomePlanner "Attendance And Feedback"), each
// with its own wording and only some with percentages. This builds every
// line from the three existing data sources: hg_game_desk (metrics, recent),
// hg_trust (indicators) and hg_planner (summary, feedback).
import { percent } from './gamePhase.mjs';

const pct = (part, total) => {
  const p = percent(part, total);
  return p == null ? '' : ' (' + p + '%)';
};

export function gameHealthSections({ metrics, recent, indicators, summary, feedback } = {}) {
  const sections = [];
  if (metrics && recent) {
    const m = metrics, r = recent;
    sections.push({ title: 'Games · Last 90 Days', lines: [
      m.completed + ' Completed · ' + m.cancelled + ' Cancelled' + pct(m.cancelled, Number(m.completed) + Number(m.cancelled)) + ' · ' + (m.average ?? 'N/A') + ' Average Check-Ins',
      (m.attendanceByCapacity == null ? 'Capacity Not Recorded' : m.attendanceByCapacity + '% Check-Ins Versus Capacity') + ' · ' + m.promoted + ' Of ' + m.queue + ' Waitlist Entries Claimed' + pct(m.promoted, m.queue),
    ] });
    sections.push({ title: 'Members', lines: [
      r.members + ' Members · ' + r.returning + ' Repeat Players' + pct(r.returning, r.members) + ' · ' + r.new + ' Joined In 30 Days' + pct(r.new, r.members),
      'Inactive For At Least 30 / 60 / 90 Days · ' + r.inactive30 + ' / ' + r.inactive60 + ' / ' + r.inactive90,
    ] });
  }
  if (summary) {
    const s = summary;
    sections.push({ title: 'Attendance', lines: [
      s.games + ' Scheduled Or Played · ' + s.completed + ' Completed · ' + s.cancelled + ' Cancelled' + pct(s.cancelled, s.games),
      s.confirmed + ' Confirmations · ' + s.checked + ' Check-Ins' + pct(s.checked, s.confirmed) + ' · ' + s.repeat + ' Returning Players',
    ] });
  }
  if (feedback) {
    const f = feedback;
    sections.push({ title: 'Feedback · Selected Game', lines: [
      f.responses + ' Responses · ' + f.organized + ' Organized' + pct(f.organized, f.responses) + ' · ' + f.accurate + ' Accurate Listing' + pct(f.accurate, f.responses) + ' · ' + f.returning + ' Would Play Again' + pct(f.returning, f.responses),
    ] });
  } else if (summary) {
    sections.push({ title: 'Feedback · Selected Game', lines: ['Feedback Totals Appear After Five Checked-In Players Respond To The Selected Game.'] });
  }
  if (indicators) {
    const t = indicators;
    const lines = [
      t.minutes == null ? 'No Recorded Full Games' : t.minutes + ' Minutes On Average From Scheduling To Full',
      t.responses + ' Replies After ' + t.invitations + ' Targeted Invitations' + pct(t.responses, t.invitations),
      t.never + ' Current Players Have No Recorded Visit.',
    ];
    if (t.never >= 5) lines.push('Consider A Welcome Night For First-Time Players.');
    sections.push({ title: 'Recruiting And Retention · Last 90 Days', lines });
  }
  return sections;
}

export const GAME_HEALTH_ANCHOR = 'game-health';
