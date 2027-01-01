/**
 * JarvisBeginnerTutor.jsx
 * ===========================================================================
 * Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor embedded inside
 * Academy lessons and post-quiz reviews. Calls /api/training/academy/tutor.
 * Includes 10 Quick Topics covering all 10 server-engine coaching domains,
 * 1-tap Copy Answer on every Jarvis bubble, and Clear Chat controls.
 * ===========================================================================
 */

import styles from './AcademyCourse.module.css';
import pageStyles from './AskAboutThisPage.module.css';
import TutorMath from './TutorMath';
import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import { authedFetch } from '../../../lib/authUtils';

const MAX_THREAD_TURNS = 12;
const MAX_THREAD_MESSAGES = MAX_THREAD_TURNS * 2;

const FOLLOW_UP_CHIPS = Object.freeze([
  {
    id: 'example-hand',
    label: 'Show Me An Example Hand',
    buildPrompt: (topic) => `Show me an example hand for: ${topic}`,
  },
  {
    id: 'quiz-me',
    label: 'Quiz Me On This',
    buildPrompt: (topic) => `Quiz me on this concept: ${topic}`,
  },
  {
    id: 'one-sentence',
    label: 'Explain In 1 Sentence',
    buildPrompt: (topic) => `Explain in 1 sentence: ${topic}`,
  },
]);

function stripFollowUpPrefix(text) {
  return String(text || '')
    .replace(/^(Show me an example hand for|Quiz me on this concept|Explain in 1 sentence):\s*/i, '')
    .trim();
}

function formatMessageTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function inferDomainLabel(promptText, phaseGuard, fallbackTitle) {
  const q = String(promptText || '').toLowerCase();
  if (/pot odd|rule of 4|outs|equity|flush draw|straight draw/.test(q)) return 'Pot Odds & Equity';
  if (/one[- ]?chip|string bet|etiquette|floor|verbal|muck/.test(q)) return 'Casino Etiquette';
  if (/multi[- ]?way|limped pot|isolat/.test(q)) return 'Multiway Pots';
  if (/\bspr\b|stack[- ]?to[- ]?pot/.test(q)) return 'SPR Math';
  if (/\bplo\b|omaha|two hole cards/.test(q)) return 'PLO 2-Card Rule';
  if (/bankroll|variance|tilt|buy[- ]?in|stop[- ]?loss/.test(q)) return 'Bankroll & Tilt';
  if (/bluff|semi[- ]?bluff|value bet|c[- ]?bet|calling station/.test(q)) return 'Postflop Blueprint';
  if (/flush|straight|kicker|split|wheel|counterfeit/.test(q)) return 'Hand Rankings';
  if (/limp|position|button|utg|open|raise first/.test(q)) return 'Position & Preflop';
  if (phaseGuard) return String(phaseGuard).split('·')[0].trim();
  return fallbackTitle || 'Jarvis Coach';
}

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
    'When can open-limping cost me chips?',
    'Explain pot odds and Rule of 4 and 2 simply',
    'What makes a hand dominated?',
  ],
  4: [
    'When should I C-bet small vs. large?',
    'How do value bets, bluffs and equity denial work?',
    'How can I evaluate a turn raise at low stakes?',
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
    prompt: 'Why must I use exactly two hole cards and three board cards in pot-limit Omaha?',
  },
  {
    id: 'lesson-trap',
    label: 'Lesson Trap',
    prompt: 'Show me the #1 beginner mistake and trap to avoid in this lesson',
  },
]);

const GOAL_TRACK_TUTOR_LABELS = Object.freeze({
  live_cash: 'Live Casino Cash',
  online_cash: 'Club Arena Online Cash',
  home_game: 'Home Games',
  mtt: 'Tournament / MTT',
});

export default function JarvisBeginnerTutor({
  lessonId = null,
  phaseNumber = 1,
  lessonTitle = '',
  goalTrack = 'live_cash',
  initialPrompt = '',
  autoSubmitKey = null,
  defaultOpen = false,
  // Asked from one reader page: the server explains that page.
  pageIndex = null,
  pagePrompts = null,
  lang = 'en',
}) {
  // Asked from one reader page: a focused sheet with no lesson header or topic bar.
  const compact = Number.isInteger(pageIndex);
  const es = compact && lang === 'es';
  const pageFollowUps = es
    ? ['Más sencillo', 'Otro ejemplo', 'Explica el razonamiento', 'Ponme a prueba', 'Ver las cuentas']
    : ['Explain more simply', 'Another example', 'Explain the reasoning', 'Quiz me', 'Show me the math'];
  const [open, setOpen] = useState(Boolean(defaultOpen || autoSubmitKey || compact));
  const [showQuickTopics, setShowQuickTopics] = useState(false);
  const toggleRef = useRef(null);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [suggested, setSuggested] = useState(
    pagePrompts || DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]
  );
  const copyTimerRef = useRef(null);
  const threadRef = useRef(null);
  const msgCounterRef = useRef(0);
  const reqSeqRef = useRef(0);
  const prevContextRef = useRef({ lessonId, phaseNumber, pageIndex });
  const lastAutoSubmitKeyRef = useRef(null);

  // Sync suggested prompts & clear stale messages when navigating across lessons or phases
  useEffect(() => {
    setSuggested(DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]);
    const changed =
      prevContextRef.current.lessonId !== lessonId ||
      prevContextRef.current.phaseNumber !== phaseNumber;
    prevContextRef.current = { ...prevContextRef.current, lessonId, phaseNumber };
    if (changed && !autoSubmitKey) {
      reqSeqRef.current += 1;
      setLoading(false);
      setMessages([]);
      setQuestion('');
      setCopiedId(null);
    }
  }, [lessonId, phaseNumber, autoSubmitKey]);

  // A page sheet starts on its own page prompts and a fresh thread when the page changes.
  useEffect(() => {
    if (!compact) return;
    if (Array.isArray(pagePrompts) && pagePrompts.length) setSuggested(pagePrompts);
    if (prevContextRef.current.pageIndex !== pageIndex) {
      reqSeqRef.current += 1;
      setLoading(false);
      prevContextRef.current = { ...prevContextRef.current, pageIndex };
      setMessages([]);
      setQuestion('');
      setCopiedId(null);
    }
  }, [compact, pageIndex, pagePrompts, lessonId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Auto-scroll chat thread smoothly when new turns appear
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    // A page answer is read from its first line; a running chat follows its end.
    const last = compact && !loading ? thread.lastElementChild : null;
    if (last) thread.scrollTop = Math.max(0, last.offsetTop - thread.offsetTop);
    else thread.scrollTop = thread.scrollHeight;
  }, [messages.length, loading, compact]);

  async function handleCopyAnswer(rawText, messageId) {
    const cleanText = String(rawText || '').replace(/\*\*/g, '');
    if (!cleanText) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanText);
      }
      setCopiedId(messageId);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId(null);
      }, 1800);
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  }

  function handleClearThread() {
    setMessages([]);
    setCopiedId(null);
    setSuggested(DEFAULT_PROMPTS_BY_PHASE[phaseNumber] || DEFAULT_PROMPTS_BY_PHASE[1]);
  }

  function nextMsgId(prefix) {
    msgCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${msgCounterRef.current}`;
  }

  async function askJarvis(promptText, { force = false, practiceChoice } = {}) {
    const text = String(promptText !== undefined ? promptText : question).trim();
    if (!text || (loading && !force)) return;
    const seq = ++reqSeqRef.current;
    const userDomain = inferDomainLabel(text, null, lessonTitle);
    const userEntry = {
      id: nextMsgId('user'),
      role: 'user',
      text,
      domain: userDomain,
      timestamp: new Date().toISOString(),
    };
    setLoading(true);
    setQuestion('');
    setMessages((prev) => [...prev, userEntry].slice(-MAX_THREAD_MESSAGES));

    try {
      const res = await authedFetch('/api/training/academy/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, lessonId, phaseNumber, goalTrack, lang, practiceChoice, ...(Number.isInteger(pageIndex) ? { pageIndex } : {}) }),
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (seq !== reqSeqRef.current) return;
      if (res.ok && data?.success && data.reply) {
        const replyEntry = {
          id: nextMsgId('jarvis'),
          role: 'jarvis',
          text: data.reply,
          domain: data.domain || inferDomainLabel(text, data.phaseGuard, lessonTitle),
          meta: data.phaseGuard,
          practiceOptions: data.practiceOptions,
          calculator: data.calculator,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, replyEntry].slice(-MAX_THREAD_MESSAGES));
        if (!compact && Array.isArray(data.suggestedPrompts) && data.suggestedPrompts.length > 0) {
          setSuggested(data.suggestedPrompts);
        }
      } else {
        const fallbackError =
          es ? 'No pude cargar la explicación. Vuelve a intentarlo en unos segundos.' : res.status === 429
            ? 'Jarvis Coach Is Catching Up On Requests. Please Wait A Few Seconds And Try Again.'
            : data?.error || 'I Could Not Load That Explanation Right Now. Please Try Another Question.';
        setMessages((prev) =>
          [
            ...prev,
            {
              id: nextMsgId('jarvis'),
              role: 'jarvis',
              text: fallbackError,
              domain: 'Jarvis Coach',
              timestamp: new Date().toISOString(),
            },
          ].slice(-MAX_THREAD_MESSAGES)
        );
      }
    } catch {
      if (seq !== reqSeqRef.current) return;
      setMessages((prev) =>
        [
          ...prev,
          {
            id: nextMsgId('jarvis'),
            role: 'jarvis',
            text: es ? 'Comprueba tu conexión y vuelve a intentarlo.' : 'Connection Hiccup - Try Asking Again In A Moment.',
            domain: 'Jarvis Coach',
            timestamp: new Date().toISOString(),
          },
        ].slice(-MAX_THREAD_MESSAGES)
      );
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }

  // Support parent-driven initialPrompt & autoSubmitKey (e.g., Exam Missed-Question Coach)
  useEffect(() => {
    const trimmed = String(initialPrompt || '').trim();
    if (!trimmed) return;
    if (autoSubmitKey) {
      if (lastAutoSubmitKeyRef.current === autoSubmitKey) return;
      lastAutoSubmitKeyRef.current = autoSubmitKey;
      setOpen(true);
      askJarvis(trimmed, { force: true });
    } else {
      setQuestion(trimmed);
    }
  }, [initialPrompt, autoSubmitKey]);

  const latestJarvisIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'jarvis') return i;
    }
    return -1;
  })();

  function getContextualFollowUpTopic() {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        const cleaned = stripFollowUpPrefix(messages[i].text);
        if (cleaned) return cleaned.slice(0, 140);
      }
    }
    return String(lessonTitle || 'this poker concept').slice(0, 140);
  }

  function handleFollowUpChip(chip) {
    if (loading) return;
    const topic = getContextualFollowUpTopic();
    askJarvis(chip.buildPrompt(topic));
  }

  const turnCount = messages.filter((m) => m.role === 'user').length;

  return (
    <div
      className={`smarterdesign sd-panel ${styles.tutor}`}
      onKeyDown={event => {
        if (event.key === 'Escape' && open && !compact) {
          event.stopPropagation();
          setOpen(false);
          toggleRef.current?.focus();
        }
      }}
      style={{
        marginTop: compact ? 4 : 20,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.92)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        overflow: 'hidden',
      }}
    >
      {!compact && (
      <button
        type="button"
        ref={toggleRef}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="jarvis-beginner-tutor-panel"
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
              Ask Jarvis About This Lesson
            </strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              Phase {phaseNumber} Poker Tutor{lessonTitle ? ` · ${lessonTitle}` : ''}
              {phaseNumber === 5 && GOAL_TRACK_TUTOR_LABELS[goalTrack]
                ? ` · ${GOAL_TRACK_TUTOR_LABELS[goalTrack]} Track`
                : ''}
              {turnCount > 0 ? ` · ${turnCount}/${MAX_THREAD_TURNS} Turns` : ''}
            </span>
          </span>
        </span>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      )}

      {open && (
        <div id={compact ? 'jarvis-page-tutor-panel' : 'jarvis-beginner-tutor-panel'} style={{ padding: compact ? 10 : 16, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, overflowWrap: 'anywhere' }}>
          {!compact && (<>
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
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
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
                  onClick={handleClearThread}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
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
                      minHeight: 44,
                      padding: '4px 12px',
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
          </>)}

          {/* Contextual Suggested Prompts */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(compact ? [...suggested, ...pageFollowUps.slice(3)] : suggested).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => askJarvis(prompt)}
                style={{
                  minHeight: 44,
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

          {/* Multi-Turn Scrollable Conversational Thread */}
          {messages.length > 0 && (
            <div
              ref={threadRef}
              role="log"
              aria-label={es ? 'Conversación Con Jarvis' : 'Jarvis coaching conversation thread'}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                maxHeight: 360,
                overflowY: 'auto',
                padding: '10px',
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(148, 163, 184, 0.18)',
              }}
            >
              {messages.map((m, idx) => {
                const isJarvis = m.role === 'jarvis';
                const isCopied = copiedId === m.id;
                const isLatestJarvis = isJarvis && idx === latestJarvisIdx;
                const timeLabel = formatMessageTime(m.timestamp);
                return (
                  <div
                    key={m.id || idx}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isJarvis ? 'flex-start' : 'flex-end',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        maxWidth: isJarvis ? '94%' : '86%',
                        width: isJarvis ? '100%' : 'auto',
                        padding: '10px 12px',
                        borderRadius: isJarvis ? '8px 8px 8px 3px' : '8px 8px 3px 8px',
                        background: isJarvis
                          ? 'rgba(15, 23, 42, 0.92)'
                          : 'rgba(0, 212, 255, 0.16)',
                        border: isJarvis
                          ? '1px solid rgba(56, 189, 248, 0.28)'
                          : '1px solid rgba(0, 212, 255, 0.42)',
                        fontSize: 13,
                        lineHeight: 1.55,
                        color: '#E2E8F0',
                        whiteSpace: 'pre-line',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          marginBottom: 6,
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            color: isJarvis ? '#00D4FF' : '#BAE6FD',
                          }}
                        >
                          {isJarvis ? (
                            <Bot size={13} color="#00D4FF" aria-hidden="true" />
                          ) : (
                            <User size={13} color="#BAE6FD" aria-hidden="true" />
                          )}
                          <span>{isJarvis ? 'Jarvis Coach' : es ? 'Tú' : 'You'}</span>
                          {isJarvis && m.domain && (
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 4,
                                background: 'rgba(56, 189, 248, 0.14)',
                                border: '1px solid rgba(56, 189, 248, 0.3)',
                                color: '#BAE6FD',
                              }}
                            >
                              {m.domain}
                            </span>
                          )}
                        </span>
                        {timeLabel && (
                          <span style={{ color: '#94A3B8', fontWeight: 600 }}>{timeLabel}</span>
                        )}
                      </div>

                      <div data-user-content={isJarvis ? undefined : true}>{renderFormattedText(m.text)}</div>

                      {m.calculator && <TutorMath initialMode={m.calculator} es={es} />}
                      {isLatestJarvis && m.practiceOptions && (
                        <div className={pageStyles.practice} role="group" aria-label={es ? 'Elige Una Respuesta' : 'Choose An Answer'}>
                          {m.practiceOptions.map((option, optionIndex) => (
                            <button type="button" key={optionIndex} disabled={loading}
                              onClick={() => askJarvis((es ? 'Mi respuesta es ' : 'My answer is ') + option, { practiceChoice: optionIndex })}>
                              {option}
                            </button>
                          ))}
                        </div>
                      )}
                      {isJarvis && (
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
                          <button
                            type="button"
                            onClick={() => handleCopyAnswer(m.text, m.id)}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              padding: '4px 10px',
                              borderRadius: 6,
                              border: isCopied
                                ? '1px solid rgba(125, 211, 252, 0.44)'
                                : '1px solid rgba(56, 189, 248, 0.32)',
                              background: isCopied
                                ? 'rgba(125, 211, 252, 0.14)'
                                : 'rgba(6, 16, 31, 0.9)',
                              color: isCopied ? '#F4F8FF' : '#BAE6FD',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            {isCopied ? (
                              <Check size={12} color="#7DD3FC" aria-hidden="true" />
                            ) : (
                              <Copy size={12} color="#38BDF8" aria-hidden="true" />
                            )}
                            <span>{es ? (isCopied ? '¡Copiado!' : 'Copiar') : (isCopied ? 'Copied!' : 'Copy')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Contextual One-Tap Follow-Up Chips Right Beneath Latest Jarvis Reply */}
                    {isLatestJarvis && (
                      <div
                        role="group"
                        aria-label={es ? 'Preguntas De Seguimiento' : 'Contextual follow-up actions'}
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 6,
                          paddingTop: 2,
                        }}
                      >
                        {(compact ? pageFollowUps.slice(0, 3).map(label => ({ id: label, label })) : FOLLOW_UP_CHIPS).map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            disabled={loading}
                            onClick={() => compact ? askJarvis(chip.label) : handleFollowUpChip(chip)}
                            style={{
                              minHeight: 44,
                              padding: '4px 12px',
                              borderRadius: 6,
                              border: '1px solid rgba(125, 211, 252, 0.4)',
                              background: 'rgba(125, 211, 252, 0.1)',
                              color: '#F4F8FF',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: loading ? 'wait' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <MessageSquare size={12} color="#7DD3FC" aria-hidden="true" />
                            <span>{chip.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div
                  role="status"
                  style={{
                    alignSelf: 'flex-start',
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid rgba(56, 189, 248, 0.24)',
                    color: '#94A3B8',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {es ? 'Jarvis Está Pensando...' : 'Jarvis Coach Is Thinking...'}
                </div>
              )}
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
              maxLength={400}
              placeholder={es ? 'Pregunta Sobre Esta Página...' : 'Ask Any Beginner Question About This Lesson...'}
              aria-label={es ? 'Hazle Una Pregunta A Jarvis' : 'Ask Jarvis A Poker Question'}
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: '#06101F',
                color: '#F8FAFC',
                fontSize: 16,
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
              aria-label={es ? 'Enviar Pregunta A Jarvis' : 'Send question to Jarvis'}
            >
              <Send size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
