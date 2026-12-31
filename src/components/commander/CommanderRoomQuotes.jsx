/** Quotes from rooms that agreed to be quoted. Renders nothing while there are none. */
import { approvedRoomQuotes } from '../../content/commander/roomQuotes.mjs';
import styles from './CommanderDemo.module.css';

export default function CommanderRoomQuotes() {
  const quotes = approvedRoomQuotes();
  if (quotes.length === 0) return null;
  return (
    <section className={styles.panel} aria-labelledby="room-quotes-title">
      <h2 id="room-quotes-title">What Rooms Say</h2>
      <ul className={styles.quotes}>
        {quotes.map((q) => (
          <li key={`${q.room}-${q.person}`}>
            <figure>
              <blockquote>{q.quote}</blockquote>
              <figcaption>{q.person}, {q.role}, {q.room}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
