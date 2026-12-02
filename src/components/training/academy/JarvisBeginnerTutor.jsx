/**
 * JarvisBeginnerTutor.jsx
 * ===========================================================================
 * Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor embedded inside
 * Academy lessons and post-quiz reviews. Calls /api/training/academy/tutor.
 * Includes 10 Quick Topics covering all 10 server-engine coaching domains,
 * 1-tap Copy Answer on every Jarvis bubble, and Clear Chat controls.
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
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

const QUICK_TOPIC_DOMAINS = Object.freeze([
  {
    id: 'hand-rankings',
    label: 'Hand Rankings',
    prompt: 'Why does a Flush beat a Straight and how do kickers work?',
  },
  {
    id: 'one-chip-rule',
    label: 'One-Chip Rule',
    prompt: 'Explain the One-Chip Rule and verbal binding casino etiquette',
  },
  {
    id: 'pot-odds',
    label: 'Pot Odds',
    prompt: 'Explain pot odds and the Rule of 4 and 2 simply',
  },
  {
    id: 'position',
    label: 'Position',
    prompt: 'Why is Button position so profitable and why avoid open-limping?',
  },
  {
    id: 'multiway-pots',
    label: 'Multiway Pots',
    prompt: 'How should I play multiway limped pots and isolation raises?',
  },
  {
    id: 'spr-math',
    label: 'SPR Math',
    prompt: 'Explain SPR stack-to-pot ratio and hand commitment simply',
  },
  {
    id: 'cbet-bluffs',
    label: 'C-Bet & Bluffs',
    prompt: 'When should I value bet, semi-bluff, or c-bet on the flop?',
  },
  {
    id: 'bankroll-tilt',
    label: 'Bankroll & Tilt',
    prompt: 'How many buy-ins do I need for variance, stop-loss, and tilt control?',
  },
  {
    id: 'plo-2-card',
    label: 'PLO 2-Card Rule',
    prompt: 'Explain the mandatory two hole cards rule of PLO Omaha',
  },
  {
    id: 'lesson-trap',
    label: 'Lesson Trap',
    prompt: 'Show me the #1 beginner mistake and trap to avoid in this lesson',
  },
]);

export default function JarvisBeginnerTutor({ lessonId = null, phaseNumber = 1, lessonTitle = '' }) {
  const [open, setOpen] = useState(false);
  const [showQuickTopics, setShowQuickTopics] = useState(true);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [suggested, setSuggested] = useState(
    DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]
  );
  const copyTimerRef = useRef(null);

  // Sync suggested prompts & clear stale messages when navigating across lessons or phases
  useEffect(() => {
    setSuggested(DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]);
    setMessages([]);
    setQuestion('');
    setCopiedIdx(null);
  }, [lessonId, phaseNumber]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyAnswer(rawText, idx) {
    const cleanText = String(rawText || '').replace(/\*\*/g, '');
    if (!cleanText) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanText);
      }
      setCopiedIdx(idx);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedIdx(null);
      }, 1800);
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  }

  function handleClearChat() {
    setMessages([]);
    setCopiedIdx(null);
    setSuggested(DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]);
  }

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
        background: 'rgba(11, 18, 32, 0.92)',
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
        <div style={{ padding: 16, display: 'grid', gap: 12 }}>
          {/* 10 Quick Topics Bar */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                type="button"
                onClick={() => setShowQuickTopics((prev) => !prev)}
                aria-expanded={showQuickTopics}
                style={{
                  minHeight: 30,
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Sparkles size={12} color="#00D4FF" aria-hidden="true" />
                <span>10 Quick Topics</span>
                {showQuickTopics ? (
                  <ChevronUp size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  style={{
                    minHeight: 30,
                    padding: '2px 10px',
                    borderRadius: 4,
                    border: '1px solid rgba(248, 113, 113, 0.36)',
                    background: 'rgba(248, 113, 113, 0.12)',
                    color: '#FCA5A5',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Clear Chat</span>
                </button>
              )}
            </div>

            {showQuickTopics && (
              <div
                role="group"
                aria-label="10 Quick Topics"
                style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
              >
                {QUICK_TOPIC_DOMAINS.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    disabled={loading}
                    onClick={() => askJarvis(topic.prompt)}
                    style={{
                      minHeight: 34,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      background: '#0B1220',
                      color: '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: loading ? 'wait' : 'pointer',
                    }}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Contextual Suggested Prompts */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: loading ? 'wait' : 'pointer',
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
            <div style={{ display: 'grid', gap: 10, maxHeight: 320, overflowY: 'auto' }}>
              {messages.map((m, idx) => {
                const isJarvis = m.role === 'jarvis';
                const isCopied = copiedIdx === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background:
                        m.role === 'user' ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255, 255, 255, 0.04)',
                      border:
                        m.role === 'user'
                          ? '1px solid rgba(0, 212, 255, 0.3)'
                          : '1px solid rgba(148, 163, 184, 0.2)',
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: '#E2E8F0',
                      whiteSpace: 'pre-line',
                    }}
                  >
                    <div>{renderFormattedText(m.text)}</div>
                    {(m.meta || isJarvis) && (
                      <div
                        style={{
                          marginTop: 8,
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 12, color: '#94A3B8' }}>
                          {m.meta || 'Jarvis Beginner Coach'}
                        </span>
                        {isJarvis && (
                          <button
                            type="button"
                            onClick={() => handleCopyAnswer(m.text, idx)}
                            style={{
                              minHeight: 30,
                              padding: '2px 9px',
                              borderRadius: 4,
                              border: isCopied
                                ? '1px solid rgba(74, 222, 128, 0.44)'
                                : '1px solid rgba(56, 189, 248, 0.32)',
                              background: isCopied
                                ? 'rgba(74, 222, 128, 0.14)'
                                : 'rgba(6, 16, 31, 0.9)',
                              color: isCopied ? '#86EFAC' : '#BAE6FD',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            {isCopied ? (
                              <Check size={12} color="#4ADE80" aria-hidden="true" />
                            ) : (
                              <Copy size={12} color="#38BDF8" aria-hidden="true" />
                            )}
                            <span>{isCopied ? 'Copied!' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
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
                borderRadius: 8,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: '#06101F',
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
                borderRadius: 8,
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
