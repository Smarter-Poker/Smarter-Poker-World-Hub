// TRAIN-CSS-TOKENS-BATCH5-57 — hex sweep batch 5: literals routed to --sp-* tokens
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
import TrainingSignInPrompt from '../../../src/components/training/TrainingSignInPrompt';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import { authedFetch, getAccessToken } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import st from '../../../src/styles/training/study-tools.module.css';
// TRAIN-WIRE-EMPTY-5f — adoption: shared empty-state primitive


// BUG FIX (TRAIN-STUDYGROUP-A11Y-1): SVG icon components replacing the
// study-group emoji set: crown admin marker, upload empty hand viewer, close,
// send arrow, back. Card-suit glyphs in hand strings remain
// (semantic). Same surface-specific a11y pattern as PR #320/#322/#324/
// #327-#356.
const ICON_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};
function _Svg({ size=16, vb='0 0 24 24', children }) {
  return <svg {...ICON_PROPS} width={size} height={size} viewBox={vb}>{children}</svg>;
}
function CrownIcon({ size=12 })    { return <_Svg size={size}><path d="M2 7l5 5 5-9 5 9 5-5-2 12H4L2 7z"/><path d="M4 19h16"/></_Svg>; }
function SendIcon({ size=16 })     { return <_Svg size={size}><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></_Svg>; }
function BackArrowIcon({ size=14 }){ return <_Svg size={size}><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></_Svg>; }

export const STUDY_GROUP_ICONS = Object.freeze({
  CrownIcon,
  SendIcon,
  BackArrowIcon,
});

function neutralizeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/[\r\n]+/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export default function StudyGroupRoom() {
  const router = useRouter();
  const { roomId } = router.query;
  const mountedRef = useRef(true);
  const roomRequestRef = useRef(null);
  const roomRequestInFlightRef = useRef(false);

  useTrainingBus('study-group');

  const [group, setGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMsg, setInputMsg] = useState('');
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [inviteStatus, setInviteStatus] = useState(null);
  const [isOnline, setIsOnline] = useState(true);
  const [practiceCopyStatus, setPracticeCopyStatus] = useState(null);
  const shareSpotHref = '/hub/training/arena/cash-002?start=1&source=study-group-share';

  // Coach & Group Drill Assignments state
  const [assignments, setAssignments] = useState([]);
  const [assignTitle, setAssignTitle] = useState('Flop C-Bet & Turn Barrel Assignment');
  const [assignGameId, setAssignGameId] = useState('cash-002');
  const [assignStreet, setAssignStreet] = useState('flop');
  const [assignPosition, setAssignPosition] = useState('BTN');
  const [assignHands, setAssignHands] = useState(15);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignNotice, setAssignNotice] = useState('');
  const assignAbortRef = useRef(null);

  // Coach Homework Assignments (server-verified progress via /api/training/coach-assignments)
  const [homeworkList, setHomeworkList] = useState([]);
  const [homeworkLoading, setHomeworkLoading] = useState(false);
  const [homeworkSignedOut, setHomeworkSignedOut] = useState(false);
  const [homeworkTitle, setHomeworkTitle] = useState('Turn C-Bet Homework Quota');
  const [homeworkTargetHands, setHomeworkTargetHands] = useState(20);
  const [homeworkBusy, setHomeworkBusy] = useState(false);
  const [homeworkNotice, setHomeworkNotice] = useState('');

  // Live Shared Spot Pin
  const [spotPinInput, setSpotPinInput] = useState('');
  const [pinnedSpot, setPinnedSpot] = useState(null);
  const [spotPinNotice, setSpotPinNotice] = useState('');

  useEffect(() => {
    if (!router.isReady) return;
    const rawPin = typeof router.query.pinSpot === 'string' ? router.query.pinSpot.trim() : '';
    if (!rawPin) return;
    setSpotPinInput(rawPin);
    const isUrl = rawPin.startsWith('/hub/') || /^https?:\/\//i.test(rawPin);
    setPinnedSpot({
      label: rawPin,
      href: isUrl ? rawPin : `/hub/training/spot-lab?scenarioHash=${encodeURIComponent(rawPin)}`,
      pinnedAt: new Date().toLocaleTimeString(),
    });
    setSpotPinNotice('Loaded Pinned Spot From Deep Link.');
  }, [router.isReady, router.query.pinSpot]);

  const loadCoachHomework = useCallback(async () => {
    if (!getAccessToken()) {
      setHomeworkSignedOut(true);
      setHomeworkList([]);
      return;
    }
    setHomeworkSignedOut(false);
    setHomeworkLoading(true);
    try {
      const qs = roomId ? `?groupId=${encodeURIComponent(String(roomId))}` : '';
      const res = await authedFetch(`/api/training/coach-assignments${qs}`);
      const json = await res.json().catch(() => null);
      if (res.status === 401) {
        setHomeworkSignedOut(true);
        setHomeworkList([]);
      } else if (res.ok && json?.success) {
        const list = Array.isArray(json.assignments)
          ? json.assignments
          : Array.isArray(json.homework)
            ? json.homework
            : Array.isArray(json.records)
              ? json.records
              : [];
        setHomeworkList(list);
      }
    } catch {
      /* non-blocking homework fetch */
    } finally {
      setHomeworkLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    loadCoachHomework();
  }, [loadCoachHomework]);

  const handleCreateCoachHomework = async (e) => {
    e.preventDefault();
    if (!getAccessToken()) {
      setHomeworkSignedOut(true);
      setHomeworkNotice('Sign In Required To Create Coach Homework Assignments.');
      return;
    }
    setHomeworkBusy(true);
    setHomeworkNotice('');
    try {
      const res = await authedFetch('/api/training/coach-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId: roomId ? String(roomId) : 'open-study-room',
          title: homeworkTitle.trim() || 'Coach Homework Drill Quota',
          gameId: assignGameId,
          targetHands: Math.max(5, Math.min(500, Math.round(Number(homeworkTargetHands) || 20))),
          targetAccuracyPct: 75,
          notes: `${assignPosition} ${assignStreet.toUpperCase()} Study Focus`,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setHomeworkNotice('Coach Homework Assignment Saved With Server Progress Tracking.');
        await loadCoachHomework();
      } else {
        setHomeworkNotice(json?.error || 'Could Not Create Coach Homework Right Now.');
      }
    } catch {
      setHomeworkNotice('Unable To Reach Coach Homework Service Right Now.');
    } finally {
      setHomeworkBusy(false);
    }
  };

  const handleSyncHomeworkProgress = async (hw) => {
    if (!getAccessToken()) return;
    const recordKey = hw?.recordKey || hw?.record_key || '';
    if (!recordKey) {
      await loadCoachHomework();
      return;
    }
    setHomeworkNotice('');
    const nextStatus = hw?.progress?.verifiedComplete ? 'completed' : (hw?.status === 'archived' ? 'active' : 'active');
    try {
      const res = await authedFetch('/api/training/coach-assignments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordKey,
          status: nextStatus,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setHomeworkNotice('Synced Verified Homework Progress From Server Ledger.');
        await loadCoachHomework();
      } else {
        setHomeworkNotice(json?.error || 'Could Not Sync Homework Progress.');
      }
    } catch {
      setHomeworkNotice('Unable To Sync Homework Progress Right Now.');
    }
  };

  const handlePinSharedSpot = async (e) => {
    e.preventDefault();
    const cleaned = spotPinInput.trim();
    if (!cleaned) return;
    const isUrl = cleaned.startsWith('/hub/') || /^https?:\/\//i.test(cleaned);
    const isScenarioHash = !isUrl && /^[a-zA-Z0-9_+\-.:]{8,256}$/.test(cleaned);
    const nextPin = {
      label: cleaned,
      href: isUrl
        ? cleaned
        : isScenarioHash
          ? `/hub/training/spot-lab?scenarioHash=${encodeURIComponent(cleaned)}`
          : `/hub/training/spot-lab?q=${encodeURIComponent(cleaned)}`,
      pinnedAt: new Date().toLocaleTimeString(),
    };
    setPinnedSpot(nextPin);
    setSpotPinInput('');
    setSpotPinNotice('Pinned Shared Spot For This Study Room.');
    if (roomId && getAccessToken()) {
      try {
        await authedFetch(`/api/training/study-groups/${roomId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: `[Pinned Spot] ${cleaned}` }),
        });
      } catch {
        /* local pin remains visible */
      }
    }
  };

  const loadAssignments = useCallback(async () => {
    if (!getAccessToken()) return;
    if (assignAbortRef.current) assignAbortRef.current.abort();
    const ctrl = new AbortController();
    assignAbortRef.current = ctrl;
    try {
      const res = await authedFetch('/api/training/tool-records?toolId=study-group-assignments', { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      const json = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (res.ok && json?.success && Array.isArray(json.records)) {
        const roomKey = roomId ? String(roomId) : 'open-study-room';
        const filtered = json.records
          .map((r) => r?.data || r)
          .filter((item) => item && item.arenaHref && (!item.roomId || item.roomId === roomKey));
        setAssignments(filtered);
      }
    } catch { /* non-blocking for signed-out visitors */ }
  }, [roomId]);

  useEffect(() => {
    loadAssignments();
    return () => {
      if (assignAbortRef.current) assignAbortRef.current.abort();
    };
  }, [loadAssignments]);

  const handleAssignDrillPack = async (e) => {
    e.preventDefault();
    setAssignBusy(true);
    setAssignNotice('');
    try {
      const packRes = await authedFetch('/api/training/drill-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: assignTitle.trim() || 'Coach Assigned Drill Pack',
          gameId: assignGameId,
          street: assignStreet,
          position: assignPosition,
          handCount: Number(assignHands) || 15,
          mode: 'adaptive',
        }),
      });
      const packJson = await packRes.json().catch(() => null);
      if (!packRes.ok || !packJson?.success || !packJson?.arenaHref) {
        setAssignNotice(packJson?.error || 'Could Not Mint Signed Drill Pack.');
        setAssignBusy(false);
        return;
      }

      const newAssignment = {
        id: `assign_${Date.now().toString(36)}`,
        roomId: roomId ? String(roomId) : 'open-study-room',
        title: assignTitle.trim() || 'Coach Assigned Drill Pack',
        gameId: assignGameId,
        street: assignStreet,
        position: assignPosition,
        handCount: Number(assignHands) || 15,
        arenaHref: packJson.arenaHref,
        shareUrl: packJson.shareUrl || `${typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker'}${packJson.arenaHref}`,
        token: packJson.token,
        createdAt: new Date().toISOString(),
        memberStatuses: (participants || []).slice(0, 8).map((p) => ({
          userId: p.user_id,
          name: p.profile?.display_name || p.profile?.username || 'Member',
          completed: false,
          accuracyPct: null,
        })),
      };

      setAssignments((prev) => [newAssignment, ...prev]);
      setAssignNotice('Signed Drill Pack Assigned To Study Group.');

      try {
        await authedFetch('/api/training/tool-records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            toolId: 'study-group-assignments',
            recordKey: newAssignment.id,
            data: newAssignment,
          }),
        });
      } catch { /* local state still shows the signed assignment */ }
    } catch {
      setAssignNotice('Unable To Create Signed Drill Pack Assignment Right Now.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleShareSpotToGroup = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${shareSpotHref}`);
      setPracticeCopyStatus('copied');
    } catch {
      setPracticeCopyStatus('failed');
    }
  };

  const handleExportWeeklyCoachReport = () => {
    const header = [
      'Room',
      'Assignment Title',
      'Game ID',
      'Street',
      'Position',
      'Target Hands',
      'Member',
      'Completion Status',
      'Accuracy Pct',
      'EV Burn-Down (BB/100)',
      'Created At',
    ];
    const rows = [header.map(neutralizeCsvCell).join(',')];
    const roomName = group?.name || (roomId ? String(roomId) : 'Open Study Room');
    if (assignments.length === 0) {
      rows.push([
        roomName,
        assignTitle || 'Coach Assigned Drill Pack',
        assignGameId,
        assignStreet,
        assignPosition,
        assignHands,
        'Group Summary',
        'No Assignments Yet',
        '',
        '',
        new Date().toISOString(),
      ].map(neutralizeCsvCell).join(','));
    } else {
      for (const item of assignments) {
        const statuses = Array.isArray(item.memberStatuses) && item.memberStatuses.length > 0
          ? item.memberStatuses
          : [{ name: 'All Group Members', completed: false, accuracyPct: null, evBurnDownBb100: null }];
        for (const ms of statuses) {
          rows.push([
            roomName,
            item.title || 'Coach Assigned Drill Pack',
            item.gameId || '',
            item.street || '',
            item.position || '',
            item.handCount || 15,
            ms.name || 'Member',
            ms.completed ? 'Completed' : 'Pending',
            ms.accuracyPct !== null && ms.accuracyPct !== undefined ? ms.accuracyPct : '',
            ms.evBurnDownBb100 !== null && ms.evBurnDownBb100 !== undefined ? ms.evBurnDownBb100 : '',
            item.createdAt || '',
          ].map(neutralizeCsvCell).join(','));
        }
      }
    }
    const csvContent = `${rows.join('\n')}\n`;
    if (typeof window !== 'undefined') {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smarter-poker-weekly-coach-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    setAssignNotice('Exported Weekly Coach Report (.csv) With Formula Protection.');
  };

  useEffect(() => {
    if (typeof navigator !== 'undefined') setIsOnline(navigator.onLine !== false);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadRoom = useCallback(async ({ quiet = false } = {}) => {
    if (!roomId || roomRequestInFlightRef.current) return;
    if (!getAccessToken()) {
      if (mountedRef.current) {
        setNeedsSignIn(true);
        setLoading(false);
      }
      return;
    }
    const controller = new AbortController();
    roomRequestRef.current = controller;
    roomRequestInFlightRef.current = true;
    let timedOut = false;
    const deadline = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 10_000);
    if (!quiet && mountedRef.current) setLoading(true);
    try {
      const [roomResponse, messageResponse] = await Promise.all([
        authedFetch(`/api/training/study-groups/${roomId}`, { signal: controller.signal }),
        authedFetch(`/api/training/study-groups/${roomId}/messages`, { signal: controller.signal }),
      ]);
      if (roomResponse.status === 401 || messageResponse.status === 401) {
        if (mountedRef.current && !controller.signal.aborted) {
          setNeedsSignIn(true);
          setError(null);
        }
        return;
      }
      const roomPayload = await roomResponse.json().catch(() => null);
      const messagePayload = await messageResponse.json().catch(() => null);
      if (!roomResponse.ok || !roomPayload?.group) throw new Error(roomPayload?.error || 'Study room could not be loaded');
      if (!messageResponse.ok || !messagePayload?.success) throw new Error(messagePayload?.error || 'Study room discussion could not be loaded');
      if (mountedRef.current && !controller.signal.aborted) {
        setNeedsSignIn(false);
        setGroup(roomPayload.group);
        setParticipants(roomPayload.members || []);
        setMessages(messagePayload.messages || []);
        setError(null);
      }
    } catch (loadError) {
      if (controller.signal.aborted && !timedOut) return;
      if (mountedRef.current) {
        setError(timedOut
          ? 'Study room verification timed out. Please try again.'
          : loadError?.message || 'Study room could not be loaded');
      }
    } finally {
      window.clearTimeout(deadline);
      if (roomRequestRef.current === controller) {
        roomRequestRef.current = null;
        roomRequestInFlightRef.current = false;
        if (!quiet && mountedRef.current) setLoading(false);
      }
    }
  }, [roomId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      roomRequestRef.current?.abort();
      roomRequestRef.current = null;
      roomRequestInFlightRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!roomId) return undefined;
    if (!getAccessToken()) {
      setNeedsSignIn(true);
      setLoading(false);
      return undefined;
    }
    if (needsSignIn) return undefined;
    loadRoom();
    const refreshIfVisible = () => {
      if (!getAccessToken()) {
        setNeedsSignIn(true);
        return;
      }
      if (typeof document === 'undefined' || !document.hidden) loadRoom({ quiet: true });
    };
    const timer = window.setInterval(refreshIfVisible, 5000);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      const activeRequest = roomRequestRef.current;
      roomRequestRef.current = null;
      roomRequestInFlightRef.current = false;
      activeRequest?.abort();
    };
  }, [roomId, needsSignIn, loadRoom]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const body = inputMsg.trim();
    if (!body || sending || !roomId) return;
    setSending(true);
    try {
      const response = await authedFetch(`/api/training/study-groups/${roomId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.message) throw new Error(payload?.error || 'Message could not be sent');
      setMessages((current) => [...current, payload.message]);
      setInputMsg('');
      setError(null);
    } catch (sendError) {
      setError(sendError?.message || 'Message could not be sent');
    } finally {
      setSending(false);
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/hub/training/study-group-finder?join=${roomId}`);
      setInviteStatus('Invite Link Copied');
    } catch {
      setInviteStatus('Copy Failed');
    }
  };

  return (
    <PageTransition>
      <Head>
        <title>Study Group | Smarter.Poker</title>
              <meta name="robots" content="noindex, nofollow" />
      </Head>
      <UniversalHeader pageDepth={2} hideLeftIcon />

      <div className={st.shell}>
        <TrainingPageHead slug="training-study-group" title="Study Group Room" note="Persistent Member Room · Live Discussion Sync" />

        <div className={st.page}>
        <ErrorBanner message={error} onRetry={() => loadRoom()} />

        {!isOnline && (
          <p role="status" data-offline-banner="true" className={st.notice}>
            Offline Mode Detected: Local Horse Brain Spot Evaluation Remains Active While Live Study Room Sync Waits For Reconnection.
          </p>
        )}

        <section data-study-group-spot-share="true" data-share-spot-href={shareSpotHref} aria-labelledby="group-practice-title" className={`sd-panel ${st.panel}`}>
          <h2 id="group-practice-title" className={st.title}>Practice With Your Group</h2>
          <p className={st.copy}>Open The Shared Study Drill Or Copy Its Link For Your Group.</p>
          <div className={st.actions}>
            <a className="sd-button sd-primary" href={shareSpotHref}>Play Study Drill</a>
            <button type="button" data-share-training-spot="true" onClick={handleShareSpotToGroup} className="sd-button">
              Copy Practice Link
            </button>
          </div>
          {practiceCopyStatus === 'copied' && <p data-share-spot-confirmed="true" role="status" className={st.notice}>Link Copied.</p>}
          {practiceCopyStatus === 'failed' && (
            <label className={st.field}>
              <span className={st.label}>Copy This Link</span>
              <input readOnly value={`${window.location.origin}${shareSpotHref}`} onFocus={(event) => event.target.select()} className={st.input} />
            </label>
          )}
          <div
            data-study-group-spot-pin="true"
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.78)',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              display: 'grid',
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 13, color: '#E4E6EB' }}>Live Shared Spot Pin</strong>
            <form onSubmit={handlePinSharedSpot} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="text"
                value={spotPinInput}
                onChange={(e) => setSpotPinInput(e.target.value)}
                placeholder="Pin A Spot Lab URL Or Board (e.g. BTN Vs BB Ks 8d 3c)..."
                aria-label="Pin Shared Spot Input"
                className={st.input}
                style={{ flex: '1 1 220px' }}
              />
              <button type="submit" className="sd-button sd-primary" disabled={!spotPinInput.trim()}>
                Pin Spot To Room
              </button>
            </form>
            {spotPinNotice && (
              <span role="status" className={st.small} style={{ color: '#22C55E' }}>{spotPinNotice}</span>
            )}
            {pinnedSpot && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 6, background: 'rgba(0, 212, 255, 0.1)', border: '1px solid rgba(0, 212, 255, 0.35)' }}>
                <span style={{ fontSize: 12, color: '#E4E6EB' }}>
                  <strong style={{ color: '#00D4FF' }}>Pinned ({pinnedSpot.pinnedAt}):</strong> {pinnedSpot.label}
                </span>
                <a href={pinnedSpot.href} className="sd-button" style={{ textDecoration: 'none', fontSize: 12 }}>
                  Open Pinned Spot →
                </a>
              </div>
            )}
          </div>
        </section>

        {/* Coach Homework Assignments Panel (Server-Verified Progress) */}
        <section
          data-coach-homework-panel="true"
          aria-labelledby="coach-homework-title"
          className={`sd-panel ${st.panel}`}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <h2 id="coach-homework-title" className={st.title}>Coach Homework Assignments</h2>
              <p className={st.copy}>
                Assign Verified Drill Quotas And Track Real Server-Verified Hand Progress Across Your Group.
              </p>
            </div>
            {!homeworkSignedOut && (
              <button type="button" className="sd-button" onClick={loadCoachHomework}>
                Refresh Quotas
              </button>
            )}
          </div>
          {homeworkSignedOut ? (
            <p className={st.small} style={{ marginTop: 8 }}>
              Sign In To View Coach Homework Quotas And Server-Verified Completion Progress.
            </p>
          ) : (
            <>
              <form onSubmit={handleCreateCoachHomework} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
                <label className={st.field} style={{ flex: '1 1 200px' }}>
                  <span className={st.label}>Homework Quota Title</span>
                  <input
                    type="text"
                    value={homeworkTitle}
                    onChange={(e) => setHomeworkTitle(e.target.value)}
                    className={st.input}
                    aria-label="Homework Quota Title"
                  />
                </label>
                <label className={st.field} style={{ width: 130 }}>
                  <span className={st.label}>Target Hands</span>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={homeworkTargetHands}
                    onChange={(e) => setHomeworkTargetHands(Number(e.target.value) || 20)}
                    className={st.input}
                    aria-label="Homework Target Hands"
                  />
                </label>
                <button type="submit" className="sd-button sd-primary" disabled={homeworkBusy}>
                  {homeworkBusy ? 'Assigning...' : 'Assign Homework Quota'}
                </button>
              </form>
              {homeworkNotice && (
                <p role="status" className={st.small} style={{ color: '#22C55E', marginTop: 8 }}>
                  {homeworkNotice}
                </p>
              )}
              {homeworkLoading ? (
                <p className={st.small} style={{ marginTop: 10 }}>Loading Coach Homework Assignments...</p>
              ) : homeworkList.length === 0 ? (
                <p className={st.small} style={{ marginTop: 10 }}>
                  No Server-Tracked Homework Quotas Yet. Assign A Drill Quota Above To Start Tracking Verified Hands.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                  {homeworkList.map((hw, idx) => {
                    const data = hw?.data || hw || {};
                    const prog = hw?.progress || {};
                    const completedHands = Math.max(0, Number(prog.handsCompleted ?? data.completedHands ?? data.completed_hands ?? 0));
                    const targetHands = Math.max(1, Number(data.targetHands ?? data.target_hands ?? 20));
                    const pct = Number.isFinite(Number(prog.progressPct))
                      ? Math.min(100, Math.max(0, Math.round(Number(prog.progressPct))))
                      : Math.min(100, Math.round((completedHands / targetHands) * 100));
                    const hwGameId = data.gameId || data.game_id || 'cash-002';
                    const hwHref = `/hub/training/arena/${encodeURIComponent(hwGameId)}?level=1&mode=adaptive&hands=${targetHands}&source=coach-homework`;
                    return (
                      <article
                        key={hw?.recordKey || hw?.id || hw?.record_key || `hw-${idx}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 8,
                          background: 'rgba(15, 23, 42, 0.78)',
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          display: 'grid',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div>
                            <strong style={{ fontSize: 13, color: '#E4E6EB' }}>{data.title || 'Coach Homework'}</strong>
                            <div className={st.small}>
                              {hwGameId} · {completedHands} / {countLabel(targetHands, 'Hand')} Verified ({pct}%)
                              {completedHands > 0 && Number.isFinite(Number(prog.accuracyPct)) ? ` · ${prog.accuracyPct}% Acc` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <a href={hwHref} className="sd-button sd-primary" style={{ textDecoration: 'none', fontSize: 12 }}>
                              Drill Quota →
                            </a>
                            <button
                              type="button"
                              className="sd-button"
                              onClick={() => handleSyncHomeworkProgress(hw)}
                            >
                              Sync Progress
                            </button>
                          </div>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`Homework Progress For ${data.title || 'Assignment'}`}
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          style={{ height: 8, borderRadius: 6, background: 'rgba(30, 41, 59, 0.9)', overflow: 'hidden' }}
                        >
                          <div style={{ width: `${pct}%`, height: '100%', background: pct >= 100 ? '#22C55E' : '#00D4FF' }} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Coach & Group Drill Assignments */}
        <section
          data-coach-assignments="true"
          aria-labelledby="coach-assignments-title"
          className={`sd-panel ${st.panel}`}
        >
          <h2 id="coach-assignments-title" className={st.title}>Coach &amp; Group Drill Assignments</h2>
          <p className={st.copy}>
            Attach A Signed V31 Drill Pack Link For Your Study Group And Track Member Completion Status.
          </p>
          <form onSubmit={handleAssignDrillPack} style={{ display: 'grid', gap: 10, marginTop: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              <label className={st.field}>
                <span className={st.label}>Assignment Title</span>
                <input
                  type="text"
                  value={assignTitle}
                  onChange={(e) => setAssignTitle(e.target.value)}
                  className={st.input}
                  aria-label="Assignment Title"
                />
              </label>
              <label className={st.field}>
                <span className={st.label}>Arena Format</span>
                <select
                  value={assignGameId}
                  onChange={(e) => setAssignGameId(e.target.value)}
                  className={st.input}
                  aria-label="Arena Format"
                >
                  <option value="cash-002">6-Max 100BB Cash Postflop</option>
                  <option value="cash-001">6-Max Preflop Blueprint</option>
                  <option value="mtt-001">MTT Short-Stack Push/Fold</option>
                  <option value="spins-001">3-Max Spin &amp; Go</option>
                </select>
              </label>
              <label className={st.field}>
                <span className={st.label}>Street Focus</span>
                <select
                  value={assignStreet}
                  onChange={(e) => setAssignStreet(e.target.value)}
                  className={st.input}
                  aria-label="Street Focus"
                >
                  <option value="preflop">Preflop</option>
                  <option value="flop">Flop</option>
                  <option value="turn">Turn</option>
                  <option value="river">River</option>
                </select>
              </label>
              <label className={st.field}>
                <span className={st.label}>Position</span>
                <select
                  value={assignPosition}
                  onChange={(e) => setAssignPosition(e.target.value)}
                  className={st.input}
                  aria-label="Position Focus"
                >
                  <option value="BTN">BTN</option>
                  <option value="CO">CO</option>
                  <option value="HJ">HJ</option>
                  <option value="UTG">UTG</option>
                  <option value="SB">SB</option>
                  <option value="BB">BB</option>
                </select>
              </label>
              <label className={st.field}>
                <span className={st.label}>Target Hands</span>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={assignHands}
                  onChange={(e) => setAssignHands(Number(e.target.value) || 15)}
                  className={st.input}
                  aria-label="Target Hands"
                />
              </label>
            </div>
            <div className={st.actions}>
              <button
                type="submit"
                className="sd-button sd-primary"
                disabled={assignBusy}
                data-assign-drill-pack-btn="true"
              >
                {assignBusy ? 'Minting Signed Pack...' : 'Assign Signed Drill Pack'}
              </button>
              <button
                type="button"
                className="sd-button"
                data-coach-weekly-report="true"
                onClick={handleExportWeeklyCoachReport}
              >
                Export Weekly Coach Report (CSV)
              </button>
              {assignNotice && (
                <span role="status" className={st.small} style={{ color: '#6ee7b7' }}>
                  {assignNotice}
                </span>
              )}
            </div>
          </form>

          {assignments.length > 0 ? (
            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {assignments.map((item) => (
                <article
                  key={item.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.72)',
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong style={{ color: '#e2e8f0', fontSize: 13 }}>{item.title}</strong>
                      <div className={st.small}>
                        {item.gameId} · {String(item.position || 'BTN').toUpperCase()} {String(item.street || 'flop').toUpperCase()} · {countLabel(item.handCount || 15, 'Hand')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <a
                        href={item.arenaHref}
                        className="sd-button sd-primary"
                        style={{ textDecoration: 'none' }}
                      >
                        Start Assigned Drill →
                      </a>
                      <button
                        type="button"
                        className="sd-button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                            navigator.clipboard.writeText(item.shareUrl || item.arenaHref).catch(() => {});
                            setAssignNotice(`Copied Signed Link For "${item.title}".`);
                          }
                        }}
                      >
                        Copy Signed Link
                      </button>
                    </div>
                  </div>
                  {Array.isArray(item.memberStatuses) && item.memberStatuses.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                      {item.memberStatuses.map((ms) => (
                        <span
                          key={ms.userId}
                          style={{
                            padding: '2px 8px',
                            borderRadius: 4,
                            background: ms.completed ? 'rgba(34, 197, 94, 0.2)' : 'rgba(30, 41, 59, 0.85)',
                            color: ms.completed ? '#6ee7b7' : '#94a3b8',
                            border: '1px solid rgba(148, 163, 184, 0.22)',
                          }}
                        >
                          {ms.name}: {ms.completed ? `${ms.accuracyPct ?? '--'}% Done` : 'Pending'}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className={st.small} style={{ marginTop: 10 }}>
              No Coach Drill Assignments Yet. Mint A Signed Drill Pack Above To Assign Targeted Practice To Your Group.
            </p>
          )}
        </section>

        {!roomId ? (
          <motion.section
            className={`sd-panel ${st.panel} ${st.state}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            aria-labelledby="choose-group-title"
          >
            <h2 id="choose-group-title" className={st.title}>Choose A Study Group</h2>
            <p className={st.copy}>
              Join An Existing Room Or Create A New Persistent Study Group From The Finder.
            </p>
            <button type="button" aria-label="Open study group finder" onClick={() => router.push('/hub/training/study-group-finder')} className={`sd-button sd-primary ${st.block}`}>
              Open Study Group Finder
            </button>
          </motion.section>
        ) : needsSignIn ? (
          <TrainingSignInPrompt
            returnPath={router.asPath}
            message="Sign In To Join This Study Group Room And View Live Discussions."
          />
        ) : loading && !group ? (
          <section className={`sd-panel ${st.panel}`} role="status" aria-label="Loading Study Room">
            <div className={st.skeleton} aria-hidden><span /><span /><span /></div>
            <p className={st.small}>Loading Study Room...</p>
          </section>
        ) : (
          <div className={st.roomLayout}>
            {/* Left: Participants & Hand Viewer */}
            <div className={st.list}>
              <section className={`sd-panel ${st.panel}`} aria-labelledby="room-members-title">
                <div className={st.panelHead}>
                  <h2 id="room-members-title" className={st.title}>Members ({participants.length})</h2>
                  <button
                    type="button"
                    onClick={copyInvite}
                    aria-label="Copy study group invite link"
                    className="sd-button"
                  >
                    {inviteStatus || 'Copy Invite Link'}
                  </button>
                </div>
                <div className={st.chips}>
                  {participants.map((p) => (
                    <span key={p.user_id} className={st.tag}>
                      {p.profile?.display_name || p.profile?.username || 'Member'}{' '}
                      {/* TRAIN-STUDYGROUP-A11Y-1: SVG crown replaces emoji — ternary form (SWC parser in next 16.2.4 chokes on JSX-inside-&&-paren here, even with comment outside; see PR #362, #364, and build logs from dpl_HJeXm). */}
                      {p.role === 'owner' ? (
                        <span className={st.white} style={{ display: 'inline-flex' }} role="img" aria-label="Admin">
                          <CrownIcon size={12} />
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              </section>

              <TrainerEmptyState
                  variant="no-data"
                  title="Verified Hand Review"
                  message="Import and validate a real hand before discussing it with the group. This room never inserts a demo hand or fabricated solver result."
                  cta={{
                    label: 'Open Hand History Upload',
                    onClick: () => router.push('/hub/training/hand-history-upload'),
                  }}
                />
            </div>

            {/* Right: Chat & Log */}
            <section className={`sd-panel ${st.chatPanel}`} aria-labelledby="room-chat-title">
              <h2 id="room-chat-title" className={`${st.title} ${st.chatHead}`}>Room Chat & Event Log</h2>
              <div className={st.chatMessages} aria-live="polite">
                {messages.length === 0 && <p className={st.small}>No Messages Yet. Start The Discussion.</p>}
                {messages.map((m) => (
                  <div key={m.id} className={st.messageWrap} data-mine={m.mine ? 'true' : undefined}>
                    {m.isSystem ? (
                      <div className={st.systemMsg}>{m.body}</div>
                    ) : (
                      <div className={st.bubble} data-mine={m.mine ? 'true' : undefined}>
                        <div className={st.bubbleMeta}>
                          <span>{m.mine ? 'You' : m.profile?.display_name || m.profile?.username || 'Member'}</span>
                          <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                        </div>
                        <div className={`${st.bubbleBody} no-capitalize`}>{m.body}</div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={handleSendMessage} className={st.chatForm}>
                <input
                  type="text"
                  value={inputMsg}
                  onChange={(e) => setInputMsg(e.target.value)}
                  placeholder="Type your strategic thoughts..."
                  aria-label="Chat message"
                  disabled={sending}
                  className={st.input}
                />
                <button type="submit" aria-label="Send chat message" disabled={sending || !inputMsg.trim()} className={`sd-button sd-primary ${st.close}`}>
                  {/* TRAIN-STUDYGROUP-A11Y-1: SVG send replaces glyph */}
                  <SendIcon size={16} />
                </button>
              </form>
            </section>
          </div>
        )}
        </div>
      </div>
      <ConnectionToast />
    </PageTransition>
  );
}

StudyGroupRoom.displayName = 'StudyGroupRoom';
