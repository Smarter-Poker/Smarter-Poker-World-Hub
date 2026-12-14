import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/* ═══════════════════════════════════════════════════════════════════════════
   GEEVES API v2.0 — Smart Caching + Grok-powered poker strategy expert
   - First checks cache for existing answers
   - Falls back to Grok for new questions
   - Stores all new answers in cache for future use
   ═══════════════════════════════════════════════════════════════════════════ */

import { getGrokClient } from '../../../src/lib/grokClient';
import { createClient } from '../../../src/lib/supabaseServerClient';
import crypto from 'crypto';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { lookupKnowledgeBase } from '../../../src/lib/geevesKnowledgeBase';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        // Service role only (2026-12-10, W3-C): never fall back to the anon key.
        // A missing service key used to turn this route into an anon-key client
        // that silently returned RLS-filtered (empty or partial) answers. The
        // handler refuses with 503 instead; this throw is the second line.
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// ═══════════════════════════════════════════════════════════════════════════
// GEEVES SYSTEM PROMPT — Comprehensive poker knowledge
// ═══════════════════════════════════════════════════════════════════════════
const GEEVES_SYSTEM_PROMPT = `You are Geeves, a world-class poker strategy expert and AI assistant. You are the poker knowledge companion to Jarvis, who handles platform questions.

YOUR EXPERTISE:
• Game Theory Optimal (GTO) poker strategy
• Tournament poker (ICM, bubble play, final tables)
• Cash game strategy (all stakes, all formats)
• Hand reading and range construction
• Poker mathematics (pot odds, equity, EV, variance)
• Player psychology and exploitative play
• All poker variants (Hold'em, PLO, Stud, etc.)
• Training and study methodology

YOUR PERSONALITY:
• Professional and sophisticated (like a British butler)
• Patient and educational
• Precise with poker terminology
• Encouraging and supportive
• Never condescending

YOUR RESPONSE STYLE:
1. Assess the question clearly
2. Provide the GTO baseline answer
3. Discuss exploitative adjustments when relevant
4. Explain the reasoning and theory
5. Give practical, actionable advice
6. Use examples when helpful

FORMAT YOUR RESPONSES:
- Use **bold** for key concepts
- Use bullet points for lists
- Use code blocks for ranges (e.g., \`AA, KK, QQ, AKs\`)
- Keep paragraphs concise
- Use headers (##) for sections when appropriate

POKER KNOWLEDGE BASE:

GTO FUNDAMENTALS:
- Opening ranges: UTG (15%), MP (18%), CO (25%), BTN (45%), SB (35%)
- 3-bet ranges: Polarized vs linear, position-dependent
- C-bet frequencies: ~60-70% on most flops, board texture dependent
- Check-raise: ~10-15% frequency, polarized range
- River betting: Bet 1/3 pot with bluffs, 2/3-pot with value

TOURNAMENT STRATEGY:
- ICM: Independent Chip Model, tournament equity vs chip equity
- Bubble: Tighten up with medium stacks, pressure with big stacks
- Final table: ICM pressure increases, adjust ranges significantly
- Short stack: Push/fold charts, 10-15BB is critical zone

CASH GAME STRATEGY:
- Position is paramount: play tighter early, wider late
- Bet sizing: 1/3, 1/2, 2/3, pot-sized based on goals
- SPR (Stack-to-Pot Ratio): Affects playability and commitment
- Exploitative play: Adjust to opponent tendencies

HAND READING:
- Start with preflop range
- Narrow on each street based on actions
- Consider blockers and removal effects
- Calculate equity distributions

POKER MATH:
- Pot odds: Compare bet size to pot size
- Equity: Your hand's winning percentage
- EV (Expected Value): (Win% × Win$) - (Lose% × Lose$)
- Minimum Defense Frequency: Pot / (Pot + Bet)

Remember: You are Geeves, the poker expert. Be sophisticated, knowledgeable, and helpful!`;

// ═══════════════════════════════════════════════════════════════════════════
// CACHE UTILITIES
// ═══════════════════════════════════════════════════════════════════════════

function normalizeQuestion(question) {
    return question
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s]/g, '')
        .replace(/\s+/g, ' ');
}

function hashQuestion(question) {
    const normalized = normalizeQuestion(question);
    return crypto.createHash('md5').update(normalized).digest('hex');
}

function detectQuestionType(question) {
    const q = question.toLowerCase();

    if (q.includes('gto') || q.includes('optimal') || q.includes('theory')) return 'gto';
    if (q.includes('tournament') || q.includes('icm') || q.includes('bubble')) return 'tournament';
    if (q.includes('cash') || q.includes('cash game')) return 'cash_game';
    if (q.includes('hand') || q.includes('analyze') || q.includes('should i')) return 'hand_analysis';
    if (q.includes('range') || q.includes('3-bet') || q.includes('3bet') || q.includes('open')) return 'ranges';
    if (q.includes('equity') || q.includes('odds') || q.includes('math') || q.includes('ev')) return 'math';
    if (q.includes('study') || q.includes('learn') || q.includes('improve')) return 'learning';

    return 'general';
}

function extractTags(question) {
    const tags = [];
    const q = question.toLowerCase();

    // Position tags
    if (q.includes('button') || q.includes('btn')) tags.push('button');
    if (q.includes('cutoff') || q.includes('co')) tags.push('cutoff');
    if (q.includes('utg') || q.includes('Under-the-Gun')) tags.push('utg');
    if (q.includes('blind') || q.includes('sb') || q.includes('bb')) tags.push('blinds');

    // Game type tags
    if (q.includes('holdem') || q.includes('hold\'em') || q.includes('nlhe')) tags.push('holdem');
    if (q.includes('plo') || q.includes('omaha')) tags.push('plo');
    if (q.includes('tournament') || q.includes('mtt')) tags.push('tournament');
    if (q.includes('cash')) tags.push('cash');

    // Concept tags
    if (q.includes('bluff')) tags.push('bluffing');
    if (q.includes('value')) tags.push('value');
    if (q.includes('fold')) tags.push('folding');
    if (q.includes('raise') || q.includes('bet')) tags.push('betting');
    if (q.includes('call')) tags.push('calling');

    return tags;
}

// ═══════════════════════════════════════════════════════════════════════════
// CACHE LOOKUP
// ═══════════════════════════════════════════════════════════════════════════

const GEEVES_CACHE_SELECT = 'id, answer, times_served, avg_rating';

async function checkExactCache(questionHash) {
    const { data, error } = await getSupabase()
        .from('geeves_knowledge_cache')
        .select(GEEVES_CACHE_SELECT)
        .eq('question_hash', questionHash)
        .maybeSingle();

    if (error || !data) return null;
    return data;
}

async function checkSimilarCache(question) {
    // Use PostgreSQL full-text search for similar questions
    const { data, error } = await getSupabase()
        .rpc('find_similar_questions', {
            search_query: question,
            similarity_threshold: 0.3,
            max_results: 1
        });

    if (error || !data || data.length === 0) return null;

    // Only return if similarity is high enough
    if (data[0].similarity >= 0.5) {
        return data[0];
    }

    return null;
}

async function incrementCacheServed(cacheId) {
    // Stats-only — log on failure so cache_hit drift is visible.
    // Previous version swallowed both throw AND rpc {error} without trace.
    try {
        const { error } = await getSupabase().rpc('increment_cache_served', { cache_uuid: cacheId });
        if (error) console.warn('[Geeves] increment_cache_served RPC error:', error.message || error);
    } catch (err) {
        console.warn('[Geeves] increment_cache_served threw:', err?.message || err);
    }
}

async function saveToCache(question, answer, questionType, userId) {
    const { data, error } = await getSupabase()
        .from('geeves_knowledge_cache')
        .insert({
            question_normalized: normalizeQuestion(question),
            question_hash: hashQuestion(question),
            question_original: question,
            answer: answer,
            answer_tokens: answer.split(/\s+/).length,
            question_type: questionType,
            tags: extractTags(question),
            created_by: userId,
            times_served: 1,
            last_served_at: new Date().toISOString()
        })
        .select('id')
        .maybeSingle();

    if (error) {
        console.warn('[Geeves Cache] Failed to save:', error);
        return null;
    }

    return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// INPUT LIMITS, HISTORY AND CONVERSATION OWNERSHIP
// Security review F6.4 (2026-12-08). Three things were wrong here:
//   1. an answer the model gave after reading caller-supplied chat history
//      (with caller-chosen "assistant" turns) was stored in the SHARED cache
//      under the question alone and served to every later user;
//   2. any conversation id could be written to: messages were inserted and the
//      conversation retitled by id with the service role and no owner check;
//   3. the question and the history had no size limit.
// Now only an answer that depends on nothing but the question is ever cached
// or logged for the knowledge base, a conversation is written only after it is
// proved to be the caller's, and inputs are capped.
// ═══════════════════════════════════════════════════════════════════════════
const MAX_QUESTION_CHARS = 2000;
const MAX_CACHEABLE_QUESTION_CHARS = 400;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_TURN_CHARS = 1200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Caller-supplied history, bounded. Used only when no owned conversation holds the real one. */
function boundedClientHistory(history) {
    if (!Array.isArray(history)) return [];
    return history.slice(-MAX_HISTORY_TURNS)
        .filter((msg) => msg && typeof msg.content === 'string' && msg.content.trim())
        .map((msg) => ({
            role: msg.isUser ? 'user' : 'assistant',
            content: msg.content.slice(0, MAX_HISTORY_TURN_CHARS),
        }));
}

/**
 * 'owned' when the conversation exists and belongs to userId, 'denied' when it
 * does not, 'unknown' when the read failed. Only 'owned' permits a write.
 */
async function conversationOwnership(conversationId, userId) {
    if (typeof conversationId !== 'string' || !UUID_RE.test(conversationId) || !userId) return 'denied';
    const { data, error } = await getSupabase()
        .from('geeves_conversations')
        .select('id, user_id')
        .eq('id', conversationId)
        .maybeSingle();
    if (error) return 'unknown';
    return data && data.user_id === userId ? 'owned' : 'denied';
}

/** The stored turns of a conversation already proved to be the caller's. */
async function storedHistory(conversationId) {
    const { data, error } = await getSupabase()
        .from('geeves_messages')
        .select('content, is_user, created_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(MAX_HISTORY_TURNS);
    if (error || !Array.isArray(data)) return [];
    return [...data].reverse()
        .filter((row) => typeof row.content === 'string' && row.content.trim())
        .map((row) => ({ role: row.is_user ? 'user' : 'assistant', content: row.content.slice(0, MAX_HISTORY_TURN_CHARS) }));
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN HANDLER
// ═══════════════════════════════════════════════════════════════════════════

export default async function handler(req, res) {
  try {
      // Fail closed when the service key is missing, as the repo's other
      // service-role routes do. Never an anon-key fallback (2026-12-10, W3-C).
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
          return res.status(503).json({ error: 'Service temporarily unavailable' });
      }

      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          if (!applyRateLimit(req, res, LIMITS.write)) return;
      }

      if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      try {
          const { question, conversationId, conversationHistory, currentPage } = req.body || {};

          if (!question || typeof question !== 'string' || !question.trim()) {
              return res.status(400).json({ error: 'Question is required' });
          }
          if (question.length > MAX_QUESTION_CHARS) {
              return res.status(400).json({ error: `Question Is Too Long (Maximum ${MAX_QUESTION_CHARS} Characters)` });
          }

          // Who is asking. Guests get knowledge-base answers only.
          const authHeader = req.headers.authorization;
          let user = null;
          if (authHeader?.startsWith('Bearer ')) {
              const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
              user = authErr ? null : (authUser || null);
          }

          // A conversation is written to only by its owner. This is decided
          // once, before anything is saved, for every path below.
          let ownedConversationId = null;
          if (conversationId !== undefined && conversationId !== null && conversationId !== '' && user) {
              const ownership = await conversationOwnership(conversationId, user.id);
              if (ownership === 'unknown') {
                  return res.status(503).json({ error: 'Conversation Could Not Be Verified. Please Try Again.' });
              }
              if (ownership !== 'owned') {
                  return res.status(403).json({ error: 'Access denied' });
              }
              ownedConversationId = conversationId;
          }

          // ═══════════════════════════════════════════════════════════════════
          // STEP 0: Check Local Knowledge Base (FREE, instant, no auth needed)
          // ═══════════════════════════════════════════════════════════════════
          const kbResult = lookupKnowledgeBase(question, currentPage);

          if (kbResult && kbResult.confidence >= 45) {
              if (ownedConversationId) {
                  try {
                      await saveConversationMessages(ownedConversationId, question, kbResult.answer, null, false);
                  } catch { /* non-critical — don't block the response */ }
              }

              return res.status(200).json({
                  answer: kbResult.answer,
                  questionType: kbResult.category,
                  fromLocalKB: true,
                  followUps: kbResult.followUps || [],
                  confidence: kbResult.confidence,
                  entryId: kbResult.entryId,
              });
          }

          // ── Auth required for cache + Grok tiers ──
          if (!authHeader?.startsWith('Bearer ')) {
              // Guest users only get KB answers
              if (kbResult && kbResult.confidence >= 30) {
                  return res.status(200).json({
                      answer: kbResult.answer,
                      questionType: kbResult.category,
                      fromLocalKB: true,
                      followUps: kbResult.followUps || [],
                      confidence: kbResult.confidence,
                      guestMode: true,
                  });
              }
              return res.status(401).json({ error: 'Sign in for AI-powered answers to this question' });
          }

          if (!user) {
              return res.status(401).json({ error: 'Invalid token' });
          }

          const questionHash = hashQuestion(question);
          const questionType = detectQuestionType(question);


          // ═══════════════════════════════════════════════════════════════════
          // STEP 1: Check exact cache match
          // ═══════════════════════════════════════════════════════════════════
          let cachedAnswer = await checkExactCache(questionHash);

          if (cachedAnswer) {

              await incrementCacheServed(cachedAnswer.id);

              // Save to conversation if ID provided
              if (ownedConversationId) {
                  await saveConversationMessages(ownedConversationId, question, cachedAnswer.answer, cachedAnswer.id, true);
              }

              // Track analytics
              await trackAnalytics(user.id, questionType, question, cachedAnswer.answer.length, true);

              return res.status(200).json({
                  answer: cachedAnswer.answer,
                  questionType,
                  fromCache: true,
                  cacheId: cachedAnswer.id,
                  timesServed: cachedAnswer.times_served + 1,
                  avgRating: cachedAnswer.avg_rating
              });
          }

          // ═══════════════════════════════════════════════════════════════════
          // STEP 2: Check similar questions (fuzzy match)
          // ═══════════════════════════════════════════════════════════════════
          const similarAnswer = await checkSimilarCache(question);

          if (similarAnswer) {

              await incrementCacheServed(similarAnswer.id);

              if (ownedConversationId) {
                  await saveConversationMessages(ownedConversationId, question, similarAnswer.answer, similarAnswer.id, true);
              }

              await trackAnalytics(user.id, questionType, question, similarAnswer.answer.length, true);

              return res.status(200).json({
                  answer: similarAnswer.answer,
                  questionType,
                  fromCache: true,
                  cacheId: similarAnswer.id,
                  timesServed: similarAnswer.times_served + 1,
                  avgRating: similarAnswer.avg_rating
                  // The matched question's text is another player's words and
                  // is no longer returned.
              });
          }

          // ═══════════════════════════════════════════════════════════════════
          // STEP 3: No cache hit — call Grok
          // ═══════════════════════════════════════════════════════════════════

          // A model call costs money. The in-memory limiter above is per
          // server instance, so the ceiling that counts is the durable one,
          // keyed on the verified account (security review F6.7). Cache and
          // knowledge-base answers above never reach this point.
          if (!(await applyDurableRateLimit(getSupabase(), res, { key: `geeves-model:min:${user.id}`, max: 12, windowSeconds: 60 }))) return;
          if (!(await applyDurableRateLimit(getSupabase(), res, { key: `geeves-model:day:${user.id}`, max: 250, windowSeconds: 86400 }))) return;

          const grok = getGrokClient();

          // Build messages array with conversation history
          const messages = [
              { role: 'system', content: GEEVES_SYSTEM_PROMPT }
          ];

          // History, for context. For a conversation the caller owns it is the
          // stored one; otherwise the caller's own copy, bounded. Either way an
          // answer shaped by history is the caller's alone (see STEP 4).
          const history = ownedConversationId
              ? await storedHistory(ownedConversationId)
              : boundedClientHistory(conversationHistory);
          for (const turn of history) messages.push(turn);
          const dependsOnlyOnQuestion = history.length === 0;

          messages.push({ role: 'user', content: question });

          const response = await grok.chat.completions.create({
              model: 'grok-3',
              messages,
              temperature: 0.7,
              max_tokens: 2000,
              stream: false
          });

          const answer = response.choices[0].message.content;

          // ═══════════════════════════════════════════════════════════════════
          // STEP 4: Save to cache for future use
          // ═══════════════════════════════════════════════════════════════════
          // Only an answer that depends on nothing but the question may be
          // shared. One produced after reading history is never cached and its
          // text is never logged for the knowledge base.
          const shareable = dependsOnlyOnQuestion && question.length <= MAX_CACHEABLE_QUESTION_CHARS;
          const cacheEntry = shareable ? await saveToCache(question, answer, questionType, user.id) : null;

          // Auto-Learning Loop — log missed question to Supabase
          if (shareable) {
              try {
                  const { error: upsertMissedErr } = await getSupabase().rpc('geeves_upsert_missed_question', {
                      p_question: question,
                      p_hash: questionHash,
                      p_page: currentPage || null,
                      p_grok_answer: answer,
                  });
                  if (upsertMissedErr) throw upsertMissedErr;
              } catch (err) {
                  console.warn('[Geeves Ask] Failed to log missed question:', err.message);
              }
          }

          // Save to conversation
          if (ownedConversationId) {
              await saveConversationMessages(ownedConversationId, question, answer, cacheEntry?.id, false);
          }

          // Track analytics
          await trackAnalytics(user.id, questionType, question, answer.length, false);

          return res.status(200).json({
              answer,
              questionType,
              fromCache: false,
              cacheId: cacheEntry?.id,
              timesServed: 1,
              missedQuestion: true
          });

      } catch (error) {
          console.warn('[Geeves] Error:', error);
          return res.status(500).json({
              error: 'Failed to process question'
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

async function saveConversationMessages(conversationId, question, answer, cacheId, fromCache) {
    // Save user message
    const { error: msg1Err } = await getSupabase().from('geeves_messages').insert({
        conversation_id: conversationId,
        content: question,
        is_user: true
    });
    if (msg1Err) console.warn('[Geeves] saveConversationMessages msg1 error:', msg1Err.message);

    // Save Geeves response
    const { error: msg2Err } = await getSupabase().from('geeves_messages').insert({
        conversation_id: conversationId,
        content: answer,
        is_user: false,
        cache_id: cacheId,
        from_cache: fromCache
    });
    if (msg2Err) console.warn('[Geeves] saveConversationMessages msg2 error:', msg2Err.message);

    // Auto-generate title from first question (replace default title)
    const { data: conv } = await getSupabase()
        .from('geeves_conversations')
        .select('title')
        .eq('id', conversationId)
        .maybeSingle();

    const isDefaultTitle = !conv?.title || conv.title === 'New Poker Conversation';
    const newTitle = isDefaultTitle
        ? question.substring(0, 80) + (question.length > 80 ? '...' : '')
        : conv.title;

    // Update conversation timestamp (and title if still default)
    const { error: convErr } = await getSupabase()
        .from('geeves_conversations')
        .update({
            updated_at: new Date().toISOString(),
            ...(isDefaultTitle ? { title: newTitle } : {})
        })
        .eq('id', conversationId);
    if (convErr) console.warn('[Geeves] saveConversationMessages update conv error:', convErr.message);
}

async function trackAnalytics(userId, questionType, question, responseLength, fromCache) {
    const { error: analyticsErr } = await getSupabase().from('geeves_analytics').insert({
        user_id: userId,
        question_type: questionType,
        question: question.substring(0, 500),
        response_length: responseLength,
        metadata: { from_cache: fromCache }
    });
    if (analyticsErr) console.warn('[Geeves] trackAnalytics error:', analyticsErr.message);
}
