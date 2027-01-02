import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { adminFetch, buildAdminMfaHref } from '../../lib/admin/adminClientFetch';
import styles from './VenuePhotoReview.module.css';

const back = '/admin/venue-reports#photos';
async function ask(body) {
  const { response, redirected } = await adminFetch('/api/admin/venue-photos', {
    redirectPath: back, ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response || redirected) throw new Error('Sign In To Continue.');
  const json = await response.json().catch(() => null);
  if (response.status === 403 && (json?.requiresMfa || json?.code === 'mfa_required')) throw Object.assign(new Error('Verify Your Staff Account To Continue.'), { mfa: buildAdminMfaHref(json.requiresEnrollment, back) });
  if (!response.ok || !json?.success) throw new Error(json?.error || 'Photos Could Not Be Read Or Saved. Refresh And Check.');
  return json;
}

/** Each photo a player added to a room, waiting for a yes or a no. */
export default function VenuePhotoReview() {
  const [photos, setPhotos] = useState(null);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => ask().then((j) => { setPhotos(Array.isArray(j.photos) ? j.photos : []); setProblem(null); }, setProblem), []);
  useEffect(() => { load(); }, [load]);
  async function decide({ id, url, listingId }, decision) {
    setBusy(true); setProblem(null);
    try { await ask({ id, decision, ...(listingId && { game: true, url }) }); setPhotos((list) => list.filter((p) => p.id !== id)); } catch (error) { setProblem(error); } finally { setBusy(false); }
  }
  return (
    <section id="photos" className={styles.panel}>
      <h2>Room Photos Waiting{photos ? ` (${photos.length})` : ''}</h2>
      {problem && <p role="alert" className={styles.bad}>{problem.message} {problem.mfa && <Link href={problem.mfa}>Complete Verification</Link>}</p>}
      {photos?.length === 0 && <p>Nothing Is Waiting.</p>}
      <div className={styles.grid}>
        {photos?.map((p) => (
          <article key={p.id}>
            <a href={p.url} target="_blank" rel="noopener noreferrer"><img src={p.url} alt={`Waiting Photo Of ${p.room}`} loading="lazy" /></a>
            <p><Link href={p.listingId ? `/hub/home-games/imported/${p.listingId}` : `/hub/venues/${p.venueId}`}>{p.room}</Link>{p.by && ` · @${p.by}`}</p>
            <div><button type="button" className={styles.yes} disabled={busy} onClick={() => decide(p, 'approved')}>Show It</button>
              <button type="button" disabled={busy} onClick={() => decide(p, 'rejected')}>Turn It Down</button></div>
          </article>
        ))}
      </div>
    </section>
  );
}
