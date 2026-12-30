import { reliabilityLabel } from '../../lib/home-games/hostReliability.mjs';

const chip = { display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: 999, fontWeight: 700,
  fontSize: '.8rem', color: '#cfeaff', background: '#10233c', border: '1px solid #456582' };

// Real history only. Too few games to judge, or history that could not be read, shows nothing.
export default function HostReliabilityChip({ reliability }) {
  const label = reliabilityLabel(reliability);
  return label ? <span style={chip} title="Games In The Past Year With A Checked-In Player Or A Started Table, Against Those The Host Cancelled">{label}</span> : null;
}
