import { useEffect, useState } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import { getFreshAccessToken } from '../../../src/lib/authUtils';

export default function AdminPlayerSurveyPage() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const token = await getFreshAccessToken();
        const response = await fetch('/api/admin/player-survey-flags', {
          headers: { Authorization: `Bearer ${token || ''}` },
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load flagged surveys');
        setRows(payload.rows || []);
      } catch (err) {
        setError(err.message);
      }
    }
    load();
  }, []);

  return (
    <>
      <SEOHead title="Flagged Player Surveys" description="Admin review of flagged player survey responses." canonical="/hub/admin/player-survey" noindex />
      <main style={{ padding: 16, color: '#f2f7ff' }}>
        <h1>Flagged Player Surveys</h1>
        {error && <p style={{ color: '#ff8a93' }}>{error}</p>}
        {rows.length === 0 && !error && <p>No Flagged Surveys.</p>}
        {rows.map((row) => (
          <article key={row.user_id} style={{ border: '1px solid rgba(134,218,255,0.3)', padding: 12, marginBottom: 8 }}>
            <div>Score {row.quality_score} · Attempts {row.attempt_count} · {row.status}</div>
            <div style={{ color: '#bdd0e2' }}>{(row.quality_flags || []).join(', ')}</div>
          </article>
        ))}
      </main>
    </>
  );
}
