import { useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';

export default function SurveyAnswersSettings() {
  const [answers, setAnswers] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function load() {
      const token = await getFreshAccessToken();
      if (!token) return;
      const response = await fetch('/api/player-survey/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      setAnswers(payload.answers || {});
      setQuestions(payload.questions || []);
    }
    load();
  }, []);

  async function save() {
    const token = await getFreshAccessToken();
    const response = await fetch('/api/player-survey/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
    setMessage(response.ok ? 'Answers Saved.' : 'Answers Could Not Be Saved.');
  }

  if (!answers) return null;
  if (Object.keys(answers).length === 0) {
    return (
      <div>
        <p>No Player Survey Answers Yet.</p>
        <a href="/hub/player-survey" style={{ color: '#86daff' }}>Take The Player Survey</a>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <h3 style={{ margin: 0 }}>Player Survey Answers</h3>
      <p style={{ color: '#bdd0e2' }}>These answers stay on your profile. We never sell them. Editing does not pay Diamonds again.</p>
      {questions.map((question) => (
        <label key={question.id} style={{ display: 'grid', gap: 4 }}>
          <span>{question.prompt}</span>
          {question.type === 'single' || question.type === 'slider' ? (
            <input
              value={answers[question.id] ?? ''}
              onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })}
              style={{ minHeight: 44, fontSize: 16 }}
            />
          ) : (
            <textarea
              value={typeof answers[question.id] === 'string' ? answers[question.id] : JSON.stringify(answers[question.id] ?? '')}
              onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })}
              rows={2}
              style={{ fontSize: 16 }}
            />
          )}
        </label>
      ))}
      <button type="button" onClick={save} style={{ minHeight: 44 }}>Save Answers</button>
      {message && <p>{message}</p>}
      <p>
        <a href="/hub/verify-phone?choice=phone" style={{ color: '#86daff' }}>Verify Phone</a>
        {' · '}
        <a href="/hub/player-survey" style={{ color: '#86daff' }}>Open Survey</a>
      </p>
    </div>
  );
}
