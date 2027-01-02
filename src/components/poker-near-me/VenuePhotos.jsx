import { useEffect, useRef, useState } from 'react';
import { getSessionToken } from '../../lib/authUtils';
import { compressImage } from '../../lib/socialHelpers';
import styles from './VenuePhotos.module.css';

/** What a room looks like, from players. A new photo is checked by staff before anybody sees it. */
export default function VenuePhotos({ venueId, listingId, venueName }) {
  const field = listingId ? 'listing_id' : 'venue_id';
  const place = listingId || venueId;
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [open, setOpen] = useState(null);
  const input = useRef(null);
  const closer = useRef(null);

  useEffect(() => {
    let live = true;
    setPhotos([]); setNote(null);
    fetch(`/api/poker/venue-photos?${field}=${encodeURIComponent(place)}`)
      .then((r) => r.json()).then((j) => { if (live && Array.isArray(j?.photos)) setPhotos(j.photos); }).catch(() => {});
    return () => { live = false; };
  }, [field, place]);

  useEffect(() => {
    if (!open) return undefined;
    closer.current?.focus();
    const key = (e) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  async function add(event) {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked || busy) return;
    const token = getSessionToken();
    if (!token) { setNote({ bad: true, text: 'Sign In To Add A Photo' }); return; }
    setBusy(true); setNote(null);
    try {
      const photo = await compressImage(picked, 1600, 0.85);
      const body = new FormData();
      body.append(field, String(place)); body.append('photo', photo);
      const answer = await fetch('/api/poker/venue-photos', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
      const json = await answer.json().catch(() => null);
      if (!answer.ok || !json?.success) throw new Error(json?.error || 'Your Photo Was Not Saved. Try Again.');
      setNote({ text: 'Thank You. We Check Every Photo Before It Is Shown.' });
    } catch (error) {
      setNote({ bad: true, text: error.message || 'Your Photo Was Not Saved. Try Again.' });
    } finally { setBusy(false); }
  }

  return (
    <section className={styles.photos} id="photos-section" aria-label={listingId ? 'Poker Night Photos' : 'Room Photos'}>
      <div className={styles.head}>
        <h2>{listingId ? 'Poker Night Photos' : 'Room Photos'}</h2>
        <button type="button" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Saving…' : 'Add A Photo'}</button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={add} aria-label="Choose A Room Photo" />
      </div>
      {photos.length > 0 && (
        <div className={styles.grid}>
          {photos.map((p, i) => (
            <button type="button" key={p.id} onClick={() => setOpen(p)} aria-label={`Open Photo ${i + 1} Of ${venueName || 'This Room'}`}>
              <img src={p.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <p className={styles.small}>{photos.length ? '' : 'No Photos Yet. Been Here? Show Other Players What It Looks Like. '}Use Your Own Photo, Ask Before You Show A Face, And Follow The House Camera Rules.</p>
      <p role="status" className={note ? (note.bad ? styles.bad : styles.good) : styles.none}>{note?.text}</p>
      {open && (
        <div className={styles.viewer} role="dialog" aria-modal="true" aria-label="Room Photo" onClick={() => setOpen(null)}>
          <button ref={closer} type="button" aria-label="Close Photo" onClick={() => setOpen(null)}>{'×'}</button>
          <img src={open.url} alt={`${venueName || 'Poker Room'}, Photo From A Player`} />
        </div>
      )}
    </section>
  );
}
