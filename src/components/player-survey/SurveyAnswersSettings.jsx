import { useCallback, useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';

const field = { minHeight: 44, fontSize: 16, width: '100%', boxSizing: 'border-box' };

function Choice({ options, value, label, onChange }) {
  return (
    <select aria-label={label} style={field} value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
      <option value="" disabled>Not Answered</option>
      {(options || []).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  );
}

/** The question as it was asked, so an answer can only be one the survey knows. */
function Answer({ question, value, onChange }) {
  const { type, prompt } = question;
  if (type === 'multi') {
    const chosen = Array.isArray(value) ? value : [];
    return (question.options || []).map((option) => (
      <label key={option.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <input
          type="checkbox"
          checked={chosen.includes(option.id)}
          onChange={(event) => onChange(event.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id))}
        />
        {option.label}
      </label>
    ));
  }
  if (type === 'grid') {
    return (question.rows || []).map((row) => (
      <div key={row.id} style={{ display: 'grid', gap: 4 }}>
        <span>{row.label}</span>
        <Choice options={question.columns} label={row.label} value={value?.[row.id]} onChange={(id) => onChange({ ...value, [row.id]: id })} />
      </div>
    ));
  }
  if (type === 'single') return <Choice options={question.options} label={prompt} value={value} onChange={onChange} />;
  if (type === 'slider') {
    return (
      <input type="number" aria-label={prompt} style={field} min={question.min} max={question.max} step={1} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
    );
  }
  return (
    <textarea aria-label={prompt} style={field} rows={type === 'open' ? 2 : 1} maxLength={question.maxLength || 280} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
  );
}

export default function SurveyAnswersSettings() {
  const [answers, setAnswers] = useState(null);
  const [changed, setChanged] = useState({});
  const [questions, setQuestions] = useState([]);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const token = await getFreshAccessToken();
      if (!token) return;
      const response = await fetch('/api/player-survey/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('answers_not_read');
      const payload = await response.json();
      setAnswers(payload.answers || {});
      setQuestions(payload.questions || []);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage('');
    try {
      const token = await getFreshAccessToken();
      const response = await fetch('/api/player-survey/profile', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: changed }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        setAnswers(payload.answers || { ...answers, ...changed });
        setChanged({});
      }
      setMessage(response.ok ? 'Answers Saved.' : (response.status === 400 && payload.error) || 'Answers Could Not Be Saved.');
    } catch {
      setMessage('Answers Could Not Be Saved.');
    } finally {
      setSaving(false);
    }
  }

  if (failed) {
    return (
      <div>
        <p role="alert">Your Survey Answers Could Not Be Loaded.</p>
        <button type="button" onClick={load} style={{ minHeight: 44 }}>Try Again</button>
      </div>
    );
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
      <p style={{ color: '#bdd0e2' }}>These Answers Stay On Your Profile. We Never Sell Them. Editing Does Not Pay Diamonds Again.</p>
      {questions.map((question) => (
        <div key={question.id} role="group" aria-label={question.prompt} style={{ display: 'grid', gap: 4 }}>
          <span>{question.prompt}</span>
          <Answer
            question={question}
            value={Object.hasOwn(changed, question.id) ? changed[question.id] : answers[question.id]}
            onChange={(value) => {
              setMessage('');
              setChanged((current) => ({ ...current, [question.id]: value }));
            }}
          />
        </div>
      ))}
      <button type="button" disabled={saving || Object.keys(changed).length === 0} onClick={save} style={{ minHeight: 44 }}>
        {saving ? 'Saving...' : 'Save Answers'}
      </button>
      {message && <p role="status">{message}</p>}
      <p>
        <a href="/hub/verify-phone?choice=phone" style={{ color: '#86daff' }}>Verify Phone</a>
        {' · '}
        <a href="/hub/player-survey" style={{ color: '#86daff' }}>Open Survey</a>
      </p>
    </div>
  );
}
