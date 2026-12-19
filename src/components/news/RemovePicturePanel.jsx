import { useState } from 'react';

/** Admin form behind /api/news/remove-picture. `styles` comes from the page. */
export default function RemovePicturePanel({ token, styles }) {
    const [story, setStory] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/news/remove-picture', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ story, reason }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body.success) throw new Error(body.error || 'The Picture Could Not Be Removed');
            setMessage(`Removed From ${body.stories} ${body.stories === 1 ? 'Story' : 'Stories'} And ${body.feedPosts} Feed ${body.feedPosts === 1 ? 'Post' : 'Posts'}. It Cannot Be Copied Again.`);
            setStory('');
            setReason('');
        } catch (error) {
            setMessage(error.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className={styles.panel} aria-label="Remove A News Picture">
            <div className={styles.sectionHeading}>
                <div><p className={styles.eyebrow}>Photo Requests</p><h2>Remove A News Picture</h2></div>
            </div>
            <form className={styles.controls} onSubmit={submit}>
                <label>
                    Story Link
                    <input value={story} onChange={(e) => setStory(e.target.value)} placeholder="https://smarter.poker/hub/article?id=..." required />
                </label>
                <label>
                    Who Asked And Why
                    <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
                </label>
                <button type="submit" disabled={busy || !token}>{busy ? 'Removing...' : 'Remove Picture Everywhere'}</button>
                <p role="status" aria-live="polite">{message || 'The Picture Is Replaced With Our Own Artwork On Every Story That Uses It.'}</p>
            </form>
        </section>
    );
}
