/**
 * JarvisBeginnerTutor.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor embedded inside
 * Academy lessons and post-quiz reviews. Calls /api/training/academy/tutor.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useState } from 'react';
import { Bot, Send, Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import { authedFetch } from '../../../lib/authUtils';

function renderFormattedText(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} style={{ color: '#F8FAFC', fontWeight: 800 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const DEFAULT_PROMPTS_BY_PHASE = {
  1: [
    'Why does a Flush beat a Straight?',
    'What is a kicker and how do split pots work?',
    'What is the #1 beginner mistake to avoid here?',
  ],
  2: [
    'Explain the One-Chip Rule in 10 seconds',
    'How do I prevent an accidental String Bet?',
    'What should I do if someone tries an angle-shoot?',
  ],
  3: [
    'Why is open-limping bad before the flop?',
    'Explain pot odds and Rule of 4 and 2 simply',
    'What makes a hand dominated?',
  ],
  4: [
    'When should I C-bet small vs. large?',
    'What are the only two reasons to bet?',
    'Why should I believe low-stakes turn raises?',
  ],
  5: [
    'How do I exploit a Calling Station vs. a Nit?',
    'Why is 15BB tournament play different from cash?',
    'Summarize this lesson in 3 simple bullets',
  ],
};

export default function JarvisBeginnerTutor({ lessonId = null, phaseNumber = 1, lessonTitle = '' }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [suggested, setSuggested] = useState(
    DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]
  );

  // Sync suggested prompts & clear stale messages when navigating across lessons or phases
  useEffect(() => {
    setSuggested(DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]);
    setMessages([]);
    setQuestion('');
  }, [lessonId, phaseNumber]);

  async function askJarvis(promptText) {
    const text = String(promptText || question).trim();
    if (!text || loading) return;
    setLoading(true);
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    try {
      const res = await authedFetch('/api/training/academy/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, lessonId, phaseNumber }),
      });
      const data = await res.json();
      if (data?.success && data.reply) {
        setMessages((prev) => [
          ...prev,
          { role: 'jarvis', text: data.reply, meta: data.phaseGuard },
        ]);
        if (Array.isArray(data.suggestedPrompts) && data.suggestedPrompts.length > 0) {
          setSuggested(data.suggestedPrompts);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          { role: 'jarvis', text: 'I could not load that explanation right now. Please try another question.' },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'jarvis', text: 'Connection hiccup - try asking again in a moment.' },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        marginTop: 20,
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.85)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width: '100%',
          minHeight: 52,
          padding: '12px 16px',
          background: 'rgba(0, 212, 255, 0.08)',
          border: 'none',
          color: '#F8FAFC',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Bot size={18} color="#00D4FF" aria-hidden="true" />
          <span>
            <strong style={{ fontSize: 14, display: 'block' }}>
              Ask Jarvis - Explain Like I&apos;M Brand New
            </strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              Phase {phaseNumber} Zero-Jargon Tutor{lessonTitle ? ` · ${lessonTitle}` : ''}
            </span>
          </span>
        </span>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>

      {open && (
        <div style={{ padding: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {suggested.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => askJarvis(prompt)}
                style={{
                  minHeight: 38,
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.3)',
                  background: 'rgba(0, 212, 255, 0.08)',
                  color: '#E0F2FE',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Sparkles size={12} color="#00D4FF" aria-hidden="true" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>

          {messages.length > 0 && (
            <div style={{ display: 'grid', gap: 10, marginBottom: 12, maxHeight: 300, overflowY: 'auto' }}>
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background:
                      m.role === 'user' ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255, 255, 255, 0.04)',
                    border:
                      m.role === 'user'
                        ? '1px solid rgba(0, 212, 255, 0.3)'
                        : '1px solid rgba(148, 163, 184, 0.16)',
                    fontSize: 13,
                    lineHeight: 1.55,
                    color: '#E2E8F0',
                    whiteSpace: 'pre-line',
                  }}
                >
                  {renderFormattedText(m.text)}
                  {m.meta && (
                    <div style={{ marginTop: 6, fontSize: 12, color: '#94A3B8' }}>{m.meta}</div>
                  )}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askJarvis(question);
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask any beginner question about this lesson..."
              aria-label="Ask Jarvis a poker question"
              style={{
                flex: 1,
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 10,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: '#060C18',
                color: '#F8FAFC',
                fontSize: 13,
              }}
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              style={{
                minWidth: 48,
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 10,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                cursor: loading ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label="Send question to Jarvis"
            >
              <Send size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
