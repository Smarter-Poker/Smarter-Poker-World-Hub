import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { REPORT_TOPICS, REPORT_NOTE_MAX, trustErrorMessage } from '../../lib/home-games/trustMessages.mjs';

// "Report This Listing" (target 'listing') and "Report Host" (target 'host').
// Reports go to public.hg_reports through hg_report_group, which checks the
// reporter, the group and the daily limit, and reach staff on the Home Game
// Operations page.
export default function ReportHomeGame({ groupId, target = 'listing', label }) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  if (!groupId) return null;
  const title = label || (target === 'host' ? 'Report Host' : 'Report This Listing');

  async function submit(event) {
    event.preventDefault();
    if (busy || !topic) return;
    setBusy(true);
    setResult(null);
    try {
      const { data, error } = await supabase.rpc('hg_report_group', {
        p_group: groupId, p_target: target, p_topic: topic, p_note: note.trim() || null,
      });
      if (error) throw error;
      setResult({ ok: true, text: data?.duplicate ? 'You Already Reported This. Our Team Has It.' : 'Thank You. Our Team Will Review This Report.' });
      setNote('');
    } catch (error) {
      const text = /AUTH_REQUIRED/.test(String(error?.message)) ? 'Sign In To Send A Report.' : trustErrorMessage(error);
      setResult({ ok: false, text: text || 'The Report Could Not Be Sent. Try Again.' });
    } finally {
      setBusy(false);
    }
  }

  const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, borderRadius: 10, border: '1px solid rgba(148,163,184,.35)',
    background: 'rgba(15,23,42,.6)', color: '#E2E8F0', padding: '10px 12px', fontSize: 15 };

  return (
    <div data-hg-report={target} style={{ width: '100%', maxWidth: '100%' }}>
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}
        style={{ minHeight: 44, padding: '0 4px', background: 'none', border: 'none', color: '#94A3B8', fontSize: 14, textDecoration: 'underline', cursor: 'pointer' }}>
        {title}
      </button>
      {open && (
        <form onSubmit={submit} style={{ display: 'grid', gap: 10, marginTop: 8, padding: 12, borderRadius: 12,
          border: '1px solid rgba(148,163,184,.25)', background: 'rgba(15,23,42,.45)' }}>
          <label style={{ display: 'grid', gap: 6, color: '#CBD5E1', fontSize: 14 }}>
            What Is Wrong
            <select value={topic} onChange={event => setTopic(event.target.value)} required style={field}>
              <option value="">Choose A Reason</option>
              {REPORT_TOPICS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 6, color: '#CBD5E1', fontSize: 14 }}>
            Details (Optional)
            <textarea value={note} maxLength={REPORT_NOTE_MAX} rows={3} onChange={event => setNote(event.target.value)}
              style={{ ...field, resize: 'vertical' }} />
            <span style={{ fontSize: 12, color: '#94A3B8' }}>{note.length} / {REPORT_NOTE_MAX}</span>
          </label>
          <button type="submit" disabled={busy || !topic}
            style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#1877F2', color: '#fff', fontWeight: 600, fontSize: 15, opacity: busy || !topic ? 0.6 : 1 }}>
            {busy ? 'Sending...' : 'Send Report'}
          </button>
          {result && <p role="status" style={{ margin: 0, fontSize: 14, color: result.ok ? '#86DAFF' : '#F87171' }}>{result.text}</p>}
        </form>
      )}
    </div>
  );
}
