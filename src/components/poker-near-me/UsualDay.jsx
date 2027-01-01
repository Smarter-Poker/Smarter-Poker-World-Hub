/**
 * One room's usual day, hour by hour, and when it is busiest. Drawn from the same estimate as
 * the count above it, so the two never disagree.
 */
const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
const roomHour = (timeZone) => {
  try { return Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date())); } catch { return null; }
};

export default function UsualDay({ hours, timeZone }) {
  if (!Array.isArray(hours) || hours.length !== 24) return null;
  const most = Math.max(0, ...hours.map((count) => Number(count) || 0));
  if (!most) return null;
  // The poker day starts in the morning, so a night reads as one piece.
  const order = Array.from({ length: 24 }, (_, step) => (step + 6) % 24);
  const busiest = order.find((hour) => hours[hour] === most);
  const now = timeZone ? roomHour(timeZone) : null;
  return (
    <figure className="pnm-usual-day">
      <figcaption>{`Usually Busiest From About ${hourName(busiest)}: ${most} ${most === 1 ? 'Table' : 'Tables'}`}</figcaption>
      <div className="pnm-usual-day__bars" aria-hidden="true">
        {order.map((hour) => (
          <i key={hour} data-now={hour === now ? 'true' : undefined} style={{ height: `${Math.max(4, Math.round(((Number(hours[hour]) || 0) / most) * 100))}%` }} />
        ))}
      </div>
      <div className="pnm-usual-day__hours" aria-hidden="true">{[6, 12, 18, 0].map((hour) => <span key={hour}>{hourName(hour)}</span>)}<span>6 AM</span></div>
    </figure>
  );
}
