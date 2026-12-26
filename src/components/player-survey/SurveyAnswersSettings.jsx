import { useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';

export default function SurveyAnswersSettings() {
  const [answers, setAnswers] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const token = await getFreshAccessToken();
        if (!token) return;
        const response = await fetch('/api/player-survey/profile', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const payload = await response.json();
        setAnswers(payload.answers || {});
        setQuestions(payload.questions || []);
      } catch {
        return;
      }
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

  function toggleMulti(questionId, optionId) {
    const current = Array.isArray(answers?.[questionId]) ? answers[questionId] : [];
    const next = current.includes(optionId)
      ? current.filter((item) => item !== optionId)
      : [...current, optionId];
    setAnswers({ ...answers, [questionId]: next });
  }

  function setGridCell(questionId, rowId, colId) {
    const current = answers?.[questionId] && typeof answers[questionId] === 'object' && !Array.isArray(answers[questionId])
      ? answers[questionId]
      : {};
    const next = { ...current };
    if (colId) next[rowId] = colId;
    else delete next[rowId];
    setAnswers({ ...answers, [questionId]: next });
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
      {questions.map((question) => {
        if (question.type === 'multi') {
          const selected = Array.isArray(answers[question.id]) ? answers[question.id] : [];
          return (
            <fieldset key={question.id} style={{ display: 'grid', gap: 6, border: 'none', padding: 0, margin: 0 }}>
              <legend style={{ marginBottom: 4 }}>{question.prompt}</legend>
              {(question.options || []).map((option) => (
                <label key={option.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
                  <input
                    type="checkbox"
                    checked={selected.includes(option.id)}
                    onChange={() => toggleMulti(question.id, option.id)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </fieldset>
          );
        }
        if (question.type === 'grid') {
          const gridValue = answers[question.id] && typeof answers[question.id] === 'object' && !Array.isArray(answers[question.id])
            ? answers[question.id]
            : {};
          return (
            <fieldset key={question.id} style={{ display: 'grid', gap: 8, border: 'none', padding: 0, margin: 0 }}>
              <legend style={{ marginBottom: 4 }}>{question.prompt}</legend>
              {(question.rows || []).map((row) => (
                <label key={row.id} style={{ display: 'grid', gap: 4 }}>
                  <span>{row.label}</span>
                  <select
                    value={gridValue[row.id] ?? ''}
                    onChange={(event) => setGridCell(question.id, row.id, event.target.value)}
                    style={{ minHeight: 44, fontSize: 16 }}
                  >
                    <option value="">Select An Option</option>
                    {(question.columns || []).map((col) => (
                      <option key={col.id} value={col.id}>{col.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
          );
        }
        return (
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
                value={typeof answers[question.id] === 'string' ? answers[question.id] : ''}
                onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })}
                rows={2}
                style={{ fontSize: 16 }}
              />
            )}
          </label>
        );
      })}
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
