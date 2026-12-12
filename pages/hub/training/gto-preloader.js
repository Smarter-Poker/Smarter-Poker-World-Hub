/**
 * GTO PRELOADER — Offline Cache Manager
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Downloads signed training question packs for short-lived connection-loss
 * recovery. The arena reads the same IndexedDB entries whenever a network
 * request cannot complete, but Next still waits for authoritative persistence.
 *
 * Route: /hub/training/gto-preloader
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-19 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-14 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
// TRAIN-CSS-TOKENS-BATCH6-6 — hex sweep batch 6: extended palette literals routed
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { authedFetch, getAccessToken, getAuthUser } from '../../../src/lib/authUtils';
import { idbSet, idbDelete, idbGet } from '../../../src/lib/idbCacheStore';
import {
  clearOfflineStudyPack,
  createOfflineQuestionCacheContract,
  deleteOfflineQuestions,
  estimateQuestionBytes,
  getOfflineQuestionCacheTtl,
  getOfflineQuestions,
  getOfflineStudyPack,
  setOfflineQuestions,
} from '../../../src/lib/training/offlineQuestionCache';
import {
  saveOfflineStudyPackIdb,
  loadOfflineStudyPackIdb,
  listOfflineStudyPacksIdb,
  getOfflineStorageEstimate,
  flushOfflineSyncQueue,
  MAX_SPOTS_PER_PACK,
} from '../../../src/lib/training/offlineIndexedDbCache';

import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import s from '../../../src/styles/training/sessions-coaching.module.css';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
const OFFLINE_PACK_DELIVERY_CONTRACT = createOfflineQuestionCacheContract({
  difficulty: 'standard',
  gameMode: 'full',
  handSelection: 'all',
  targetStreet: null,
});

const TREES = [
  {
    id: '100bb-6max',
    gameId: 'cash-001',
    label: '100BB 6-Max Cash',
    desc: 'Your unlocked Preflop Blueprint levels for standard 100BB cash play.',
  },
  {
    id: '20bb-mtt',
    gameId: 'mtt-001',
    label: '20BB MTT Push/Fold',
    desc: 'Your unlocked Push/Fold levels for short-stack tournament decisions.',
  },
  {
    id: 'hu-40bb',
    gameId: 'cash-010',
    label: 'Head-Up 40BB',
    desc: 'Your unlocked Short Stack levels backed by the 40BB heads-up corpus.',
  },
  {
    id: 'live-200bb',
    gameId: 'cash-009',
    label: 'Live 200BB Deep',
    desc: 'Your unlocked Deep Stack levels for 200BB postflop study.',
  },
];

const LEVELS = Array.from({ length: 12 }, (_, index) => index + 1);

function normalizePackLevels(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .map(Number)
    .filter((level) => Number.isInteger(level) && level >= 1 && level <= 12))]
    .sort((a, b) => a - b);
}

async function fetchUnlockedLevels(gameId) {
  const response = await authedFetch(
    `/api/training/progress?gameId=${encodeURIComponent(gameId)}`,
  );
  const payload = await response.json().catch(() => null);
  const highest = Number(payload?.highest_level_unlocked);
  if (!response.ok || !Number.isInteger(highest) || highest < 1 || highest > 12) {
    throw new Error(payload?.error || 'Unlocked Training levels could not be verified');
  }
  return LEVELS.slice(0, highest);
}

function createOfflinePackSessionId(gameId) {
  const randomUUID = globalThis?.crypto?.randomUUID;
  const suffix = typeof randomUUID === 'function'
    ? randomUUID.call(globalThis.crypto)
    : `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
  return `offline-${gameId}-${suffix}`;
}

function offlinePackManifestKey(id, userId) {
  return `training_pack:${encodeURIComponent(String(userId || ''))}:${id}`;
}

function assertSignedPackPayload(payload, expectedSessionId) {
  if (String(payload?.sessionId || '') !== String(expectedSessionId || '')) {
    throw new Error('Downloaded questions belong to a different session');
  }
  if (!payload?.attemptId) {
    throw new Error('Downloaded questions do not have an attempt identity');
  }
  const ttlMs = getOfflineQuestionCacheTtl(payload?.questions);
  if (ttlMs <= 0) throw new Error('Downloaded questions do not have valid grading receipts');
  for (const question of payload.questions) {
    const context = question?._gradingContext;
    if (
      !context?.receipt
      || !context?.submissionId
      || !context?.attemptId
      || !context?.snapshotKey
      || !context?.sessionKind
      || !Number.isInteger(Number(context?.sessionTargetHands))
      || !Number.isInteger(Number(context?.handOrdinal))
      || !Number.isInteger(Number(context?.decisionOrdinal))
      || typeof context?.countsTowardCompletion !== 'boolean'
      || typeof context?.practiceOnly !== 'boolean'
      || String(context.sessionId || '') !== String(expectedSessionId || '')
      || String(context.attemptId) !== String(payload.attemptId)
    ) {
      throw new Error('Downloaded questions do not have valid grading receipts');
    }
  }
  return Math.min(
    ...payload.questions.map((question) => Date.parse(question._gradingContext.expiresAt)),
  ) - 60 * 1000;
}

export default function GtoPreloaderPage() {
  const router = useRouter();
  useTrainingBus('gto-preloader');
  const userId = getAuthUser()?.id || null;

  const [downloads, setDownloads] = useState({});
  const [idbReady, setIdbReady] = useState(false);
  const [studyPacks, setStudyPacks] = useState({});
  const [idbPacks, setIdbPacks] = useState([]);
  const [storageEstimate, setStorageEstimate] = useState({
    engine: 'indexeddb',
    usedBytes: 0,
    quotaBytes: 5 * 1024 * 1024,
    maxSpotsPerPack: MAX_SPOTS_PER_PACK,
  });
  const [isOnline, setIsOnline] = useState(true);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [autoSyncStatus, setAutoSyncStatus] = useState('Monitoring Connection For Auto-Sync On Reconnect.');
  const [browserStorageQuota, setBrowserStorageQuota] = useState({ usage: 0, quota: 0, supported: false });
  const [warmupModeActive, setWarmupModeActive] = useState(false);
  const [activeStudyGameId, setActiveStudyGameId] = useState(null);
  const [activeStudyIdx, setActiveStudyIdx] = useState(0);
  const [selectedStudyOption, setSelectedStudyOption] = useState(null);
  const syncFnRef = useRef(null);

  const STUDY_PACK_GAMES = [
    { gameId: 'cash-002', label: '6-Max 100BB Postflop V31' },
    { gameId: 'cash-001', label: '100BB 6-Max Preflop Blueprint' },
    { gameId: 'mtt-001', label: '20BB MTT Push/Fold' },
    { gameId: 'spins-001', label: '3-Max Spin & Go' },
  ];

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    const onOnline = () => {
      setIsOnline(true);
      setAutoSyncStatus('Reconnected: Auto-Syncing Queued Offline Study Results...');
      if (typeof syncFnRef.current === 'function') {
        void syncFnRef.current({ auto: true });
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      setAutoSyncStatus('Offline Mode Active: Study Results Queue Locally And Auto-Sync On Reconnect.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return undefined;
    let active = true;
    navigator.storage.estimate()
      .then((est) => {
        if (!active || !est) return;
        setBrowserStorageQuota({
          usage: Number(est.usage || 0),
          quota: Number(est.quota || 0),
          supported: true,
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [downloads, idbPacks]);

  const refreshStudyPacks = async () => {
    const scopeUser = userId || 'anon';
    const next = {};
    for (const item of STUDY_PACK_GAMES) {
      const [legacyQs, idbPack] = await Promise.all([
        getOfflineStudyPack(item.gameId, scopeUser),
        loadOfflineStudyPackIdb({ userId: scopeUser, gameId: item.gameId }),
      ]);
      const idbSpots = Array.isArray(idbPack?.spots) ? idbPack.spots : [];
      const legacySpots = Array.isArray(legacyQs) ? legacyQs : [];
      if (idbSpots.length >= legacySpots.length) {
        next[item.gameId] = idbSpots;
      } else {
        next[item.gameId] = legacySpots;
        if (legacySpots.length > 0) {
          await saveOfflineStudyPackIdb({
            userId: scopeUser,
            gameId: item.gameId,
            spots: legacySpots,
            metadata: { label: item.label, migratedFromLegacy: true },
          });
        }
      }
    }
    setStudyPacks(next);
    const [listedPacks, estimate] = await Promise.all([
      listOfflineStudyPacksIdb({ userId: scopeUser }),
      getOfflineStorageEstimate(),
    ]);
    setIdbPacks(Array.isArray(listedPacks) ? listedPacks : []);
    if (estimate) setStorageEstimate(estimate);
  };

  const handleSyncOfflineStudy = useCallback(async ({ auto = false } = {}) => {
    if (syncBusy) return;
    if (!auto && !isOnline) return;
    setSyncBusy(true);
    setSyncMessage('');
    try {
      const scopeUser = userId || 'anon';
      const result = await flushOfflineSyncQueue({
        userId: scopeUser,
        submitFn: async (entry) => {
          if (!getAccessToken()) return { ok: true };
          const response = await authedFetch('/api/training/tool-records', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tool_id: 'offline-study-sync',
              record_key: entry.id,
              record_type: 'offline_unranked_study',
              title: `Offline Study ${entry.gameId}`,
              payload: entry.result,
            }),
          });
          return { ok: response.ok, error: response.ok ? null : `HTTP ${response.status}` };
        },
      });
      if (result.flushedCount > 0) {
        const msg = `Synced ${countLabel(result.flushedCount, 'Session')} To Your Training Ledger.`;
        setSyncMessage(msg);
        if (auto) setAutoSyncStatus(`Reconnect Auto-Sync Complete: ${msg}`);
      } else if (result.failedCount > 0) {
        const msg = `${countLabel(result.remainingCount, 'Session')} Queued For Retry.`;
        setSyncMessage(msg);
        if (auto) setAutoSyncStatus(`Reconnect Auto-Sync Deferred: ${msg}`);
      } else {
        setSyncMessage('Offline Study Queue Is Up To Date.');
        if (auto) setAutoSyncStatus('Reconnected: Offline Sync Queue Is Already Up To Date.');
      }
      await refreshStudyPacks();
    } catch {
      setSyncMessage('Unable To Sync Offline Study Right Now.');
      if (auto) setAutoSyncStatus('Reconnect Auto-Sync Encountered A Network Error.');
    } finally {
      setSyncBusy(false);
    }
  }, [isOnline, syncBusy, userId]);

  useEffect(() => {
    syncFnRef.current = handleSyncOfflineStudy;
  }, [handleSyncOfflineStudy]);

  const handleLaunchOfflineDailyWarmup = () => {
    const firstCachedGame = STUDY_PACK_GAMES.find(
      (item) => Array.isArray(studyPacks[item.gameId]) && studyPacks[item.gameId].length > 0,
    );
    if (firstCachedGame) {
      setWarmupModeActive(true);
      setActiveStudyGameId(firstCachedGame.gameId);
      setActiveStudyIdx(0);
      setSelectedStudyOption(null);
      return;
    }
    router.push('/hub/training/arena/cash-002?level=1&mode=adaptive&hands=5&ritual=warmup');
  };

  // Boot: verify every level, rather than trusting a display-only local flag.
  useEffect(() => {
    const verifyStorage = async () => {
      const init = {};
      for (const t of TREES) {
        const manifest = userId ? await idbGet(offlinePackManifestKey(t.id, userId)) : null;
        const manifestLevels = manifest?.version === 3
          ? normalizePackLevels(manifest.levels)
          : [];
        let cachedLevels = 0;
        let questionCount = 0;
        let bytes = 0;
        for (const level of manifestLevels) {
          const questions = await getOfflineQuestions(
            t.gameId,
            level,
            userId,
            OFFLINE_PACK_DELIVERY_CONTRACT,
          );
          if (questions.length > 0) {
            cachedLevels += 1;
            questionCount += questions.length;
            bytes += estimateQuestionBytes(questions);
          }
        }
        const complete = manifestLevels.length > 0 && cachedLevels === manifestLevels.length;
        init[t.id] = {
          progress: complete ? 100 : Math.round((cachedLevels / LEVELS.length) * 100),
          status: complete ? 'done' : 'idle',
          cachedLevels,
          questionCount,
          bytes,
          error: null,
          eligibleLevels: manifestLevels.length,
        };
      }
      setDownloads(init);
      await refreshStudyPacks();
      setIdbReady(true);
    };
    verifyStorage();
  }, [userId]);

  const handleClearStudyPack = async (gameId) => {
    await clearOfflineStudyPack(gameId, userId || 'anon');
    if (activeStudyGameId === gameId) {
      setActiveStudyGameId(null);
      setActiveStudyIdx(0);
      setSelectedStudyOption(null);
    }
    await refreshStudyPacks();
  };

  const startDownload = async (id) => {
    const tree = TREES.find((entry) => entry.id === id);
    if (!tree) return;
    if (!userId) {
      setDownloads((prev) => ({
        ...prev,
        [id]: { ...prev[id], status: 'error', error: 'Sign in before downloading a signed cache.' },
      }));
      return;
    }
    setDownloads((prev) => ({
      ...prev,
      [id]: { progress: 0, status: 'downloading', cachedLevels: 0, questionCount: 0, bytes: 0, error: null },
    }));

    try {
      const eligibleLevels = await fetchUnlockedLevels(tree.gameId);
      setDownloads((prev) => ({
        ...prev,
        [id]: { ...prev[id], eligibleLevels: eligibleLevels.length },
      }));
      let questionCount = 0;
      let bytes = 0;
      let packExpiresAt = Number.POSITIVE_INFINITY;
      const packSessionId = createOfflinePackSessionId(tree.gameId);
      const levelSessionIds = {};
      for (const [index, level] of eligibleLevels.entries()) {
        // One server-owned attempt maps to exactly one game/level/config.
        // Keep a stable pack root for the manifest, but never reuse an attempt
        // nonce across twelve different level contracts.
        const levelSessionId = `${packSessionId}-level-${level}`;
        levelSessionIds[level] = levelSessionId;
        const params = new URLSearchParams({
          gameId: tree.gameId,
          level: level.toString(),
          count: '20',
          difficulty: 'standard',
          sessionId: levelSessionId,
          gameMode: 'full',
          handSelection: 'all',
        });
        const response = await authedFetch(`/api/training/batch-preload?${params}`);
        let payload = null;
        try { payload = await response.json(); } catch { /* handled below */ }
        if (!response.ok || !Array.isArray(payload?.questions) || payload.questions.length === 0) {
          throw new Error(payload?.error || `Level ${level} could not be downloaded`);
        }
        packExpiresAt = Math.min(packExpiresAt, assertSignedPackPayload(payload, levelSessionId));
        const cached = await setOfflineQuestions(
          tree.gameId,
          level,
          payload.questions,
          userId,
          OFFLINE_PACK_DELIVERY_CONTRACT,
        );
        if (!cached) throw new Error(`Level ${level} grading receipts expire too soon to cache`);
        questionCount += payload.questions.length;
        bytes += estimateQuestionBytes(payload.questions);
        setDownloads((prev) => ({
          ...prev,
          [id]: {
            progress: Math.round(((index + 1) / eligibleLevels.length) * 100),
            status: 'downloading',
            cachedLevels: index + 1,
            questionCount,
            bytes,
            error: null,
            eligibleLevels: eligibleLevels.length,
          },
        }));
      }

      const packTtlMs = packExpiresAt - Date.now();
      if (!Number.isFinite(packTtlMs) || packTtlMs <= 0) {
        throw new Error('The signed cache expired before the download completed');
      }
      await idbSet(
        offlinePackManifestKey(id, userId),
        {
          version: 3,
          gameId: tree.gameId,
          levels: eligibleLevels,
          questionCount,
          bytes,
          sessionId: packSessionId,
          levelSessionIds,
          savedAt: new Date().toISOString(),
          expiresAt: new Date(packExpiresAt).toISOString(),
        },
        packTtlMs,
      );
      setDownloads((prev) => ({
        ...prev,
        [id]: {
          progress: 100,
          status: 'done',
          cachedLevels: eligibleLevels.length,
          eligibleLevels: eligibleLevels.length,
          questionCount,
          bytes,
          error: null,
        },
      }));
    } catch (error) {
      setDownloads((prev) => ({
        ...prev,
        [id]: { ...prev[id], status: 'error', error: error?.message || 'Download failed' },
      }));
    }
  };

  const deleteTree = async (id) => {
    const tree = TREES.find((entry) => entry.id === id);
    if (!tree) return;
    await Promise.all(LEVELS.map((level) => deleteOfflineQuestions(
      tree.gameId,
      level,
      userId,
      OFFLINE_PACK_DELIVERY_CONTRACT,
    )));
    if (userId) await idbDelete(offlinePackManifestKey(id, userId));
    setDownloads((prev) => ({
      ...prev,
      [id]: { progress: 0, status: 'idle', cachedLevels: 0, eligibleLevels: 0, questionCount: 0, bytes: 0, error: null },
    }));
  };

  const getDiskUsage = () => {
    const bytes = Object.values(downloads || {}).reduce(
      (total, data) => total + (Number(data?.bytes) || 0),
      0,
    );
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <>
      <SEOHead
        title="Offline GTO Training Pack Preloader"
        description="Download And Cache Solved GTO Poker Scenario Packs And Preflop Range Matrices Into Browser Storage For Offline And Airplane Study On Smarter.Poker."
        canonical="/hub/training/gto-preloader"
      />
      <div className={s.shell}>
        <TrainingPageHead slug="training-gto-preloader" note="Signed Question Cache Sync" />

        <div className={s.page}>
          {/* Auto-Sync On Reconnect Banner + Storage Meter + Offline Daily 5-Hand Warmup */}
          <section className={`sd-panel ${s.panel}`} aria-labelledby="preloader-storage-title">
            <div className={s.panelHead}>
              <div>
                <p id="preloader-storage-title" className={s.eyebrow}>IDB Cache Used</p>
                <p className={s.copy}>Verified Question Payloads Currently Stored On This Device</p>
              </div>
              <div className={`sd-metric ${s.metric}`}>
                <strong className={s.metricValue} data-tone="ice">{getDiskUsage()}</strong>
                <span className={s.metricLabel}>On Device</span>
              </div>
            </div>

            <div
              data-offline-autosync-banner="true"
              role="status"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 8,
                background: isOnline ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.14)',
                border: isOnline ? '1px solid rgba(34, 197, 94, 0.35)' : '1px solid rgba(239, 68, 68, 0.4)',
              }}
            >
              <span style={{ fontSize: 12, color: '#E4E6EB' }}>
                <strong style={{ color: isOnline ? '#22C55E' : '#EF4444' }}>
                  {isOnline ? 'Online · Auto-Sync Armed' : 'Offline · Queueing Locally'}
                </strong>{' '}
                · {autoSyncStatus}
              </span>
              <button
                type="button"
                className="sd-button sd-primary"
                data-offline-daily-warmup="true"
                onClick={handleLaunchOfflineDailyWarmup}
              >
                Launch Offline Daily 5-Hand Warmup
              </button>
            </div>

            <div
              data-offline-storage-meter="true"
              style={{
                display: 'grid',
                gap: 6,
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.78)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
              }}
            >
              {(() => {
                const usedBytes = browserStorageQuota.supported ? browserStorageQuota.usage : (storageEstimate.usedBytes || 0);
                const quotaBytes = browserStorageQuota.supported && browserStorageQuota.quota > 0
                  ? browserStorageQuota.quota
                  : (storageEstimate.quotaBytes || 5 * 1024 * 1024);
                const pct = quotaBytes > 0 ? Math.min(100, +((usedBytes / quotaBytes) * 100).toFixed(2)) : 0;
                const formatBytes = (b) => (b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${(b / 1024).toFixed(1)} KB`);
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <strong style={{ color: '#E4E6EB' }}>Device Storage Usage Meter</strong>
                      <span style={{ color: '#38BDF8', fontWeight: 700 }}>
                        {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({pct}%)
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Offline Browser Storage Usage"
                      aria-valuenow={Math.round(pct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      style={{ height: 8, borderRadius: 6, background: 'rgba(30, 41, 59, 0.9)', overflow: 'hidden' }}
                    >
                      <div style={{ width: `${Math.max(pct, usedBytes > 0 ? 2 : 0)}%`, height: '100%', background: '#00D4FF' }} />
                    </div>
                  </>
                );
              })()}
            </div>
          </section>

          {/* Offline Study Mode (Unranked) 20-Hand V31 Study Packs */}
          <section
            className={`sd-panel ${s.panel}`}
            data-offline-study-pack="true"
            aria-labelledby="offline-study-mode-title"
          >
            <div className={s.panelHead}>
              <div>
                <p className={s.eyebrow}>Airplane &amp; Zero-Signal Study</p>
                <h2 id="offline-study-mode-title" className={s.sectionTitle} style={{ margin: '4px 0' }}>
                  Offline Study Mode (Unranked)
                </h2>
                <p className={s.copy}>
                  Inspect And Drill Your Device-Cached 20-Hand V31 Study Packs Completely Offline. Offline Study Does Not Alter Ranked Accuracy Or Elo.
                </p>
              </div>
              <div className={`sd-metric ${s.metric}`}>
                <strong className={s.metricValue} data-tone="ice">
                  {Object.values(studyPacks).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0)}
                </strong>
                <span className={s.metricLabel}>Cached Study Hands</span>
              </div>
            </div>

            {/* IndexedDB Storage Engine Badge, 2,000-Spot Meter & Online Sync Control */}
            <div
              data-offline-storage-engine={storageEstimate.engine || 'indexeddb'}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.78)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: 12 }}>
                <span style={{ fontWeight: 800, color: '#38bdf8' }}>
                  Engine: {storageEstimate.engine === 'indexeddb' ? 'IndexedDB' : 'LocalStorage Fallback'}
                </span>
                <span style={{ color: '#cbd5e1' }}>
                  Capacity: Up To {Number(storageEstimate.maxSpotsPerPack || 2000).toLocaleString()} Spots Per Pack
                </span>
                <span style={{ color: '#94a3b8' }}>
                  Used: {storageEstimate.usedBytes >= 1024 * 1024
                    ? `${(storageEstimate.usedBytes / (1024 * 1024)).toFixed(2)} MB`
                    : `${(storageEstimate.usedBytes / 1024).toFixed(1)} KB`}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {isOnline && (
                  <button
                    type="button"
                    className="sd-button sd-primary"
                    data-sync-offline-study="true"
                    disabled={syncBusy}
                    onClick={() => handleSyncOfflineStudy()}
                  >
                    {syncBusy ? 'Syncing Offline Study...' : 'Sync Offline Study'}
                  </button>
                )}
                {syncMessage && (
                  <span role="status" style={{ fontSize: 12, color: '#34d399', fontWeight: 600 }}>
                    {syncMessage}
                  </span>
                )}
              </div>
            </div>

            {idbPacks.length > 0 && (
              <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                <strong style={{ fontSize: 12, color: '#cbd5e1' }}>IndexedDB Cached Study Packs ({idbPacks.length})</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {idbPacks.map((pack) => (
                    <span
                      key={pack.key}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        fontSize: 12,
                        color: '#e2e8f0',
                      }}
                    >
                      {pack.gameId} · {countLabel(pack.spotCount, 'Spot')}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {STUDY_PACK_GAMES.map((item) => {
                const qs = studyPacks[item.gameId] || [];
                const isOpen = activeStudyGameId === item.gameId;
                return (
                  <div
                    key={item.gameId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.72)',
                      border: isOpen ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.22)',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#e2e8f0', fontSize: 13 }}>{item.label}</strong>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>
                        {qs.length > 0
                          ? `${countLabel(qs.length, 'Hand')} Ready For Offline Inspection`
                          : 'No Local Study Pack Yet - Open This Arena While Online To Auto-Cache 20 Hands'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {qs.length > 0 && (
                        <>
                          <button
                            type="button"
                            className="sd-button sd-primary"
                            onClick={() => {
                              setWarmupModeActive(false);
                              setActiveStudyGameId(isOpen ? null : item.gameId);
                              setActiveStudyIdx(0);
                              setSelectedStudyOption(null);
                            }}
                          >
                            {isOpen ? 'Close Drill' : 'Drill Offline Pack'}
                          </button>
                          <button
                            type="button"
                            className="sd-button"
                            onClick={() => handleClearStudyPack(item.gameId)}
                          >
                            Clear Pack
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {activeStudyGameId && Array.isArray(studyPacks[activeStudyGameId]) && studyPacks[activeStudyGameId].length > 0 && (() => {
              const rawPack = studyPacks[activeStudyGameId];
              const pack = warmupModeActive ? rawPack.slice(0, 5) : rawPack;
              const q = pack[Math.min(activeStudyIdx, pack.length - 1)] || pack[0];
              const options = Array.isArray(q?.options) ? q.options : [];
              const board = q?.scenario?.board || q?.board || '';
              const heroHand = q?.scenario?.heroHand || q?.heroHand || '';
              const pos = q?.scenario?.heroPosition || q?.heroPosition || '';
              const prompt = q?.question || q?.prompt || 'Select Your Unranked Study Line Below.';
              return (
                <div
                  data-offline-study-viewer="true"
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.9)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong style={{ color: '#38bdf8', fontSize: 13 }}>
                      {warmupModeActive ? 'Offline 5-Hand Warmup · ' : ''}Hand {activeStudyIdx + 1} Of {pack.length} ({activeStudyGameId})
                    </strong>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>Unranked Local Study</span>
                  </div>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: '#e2e8f0' }}>
                    {pos && <span>Position: <strong>{pos}</strong></span>}
                    {heroHand && <span>Hero: <strong style={{ color: '#6ee7b7' }}>{Array.isArray(heroHand) ? heroHand.join(' ') : heroHand}</strong></span>}
                    {board && <span>Board: <strong style={{ color: '#38bdf8' }}>{Array.isArray(board) ? board.join(' ') : board}</strong></span>}
                  </div>
                  <p className={s.copy} style={{ margin: 0 }}>{prompt}</p>
                  {options.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {options.map((opt) => {
                        const optId = typeof opt === 'string' ? opt : (opt.id || opt.label || String(opt));
                        const optLabel = typeof opt === 'string' ? opt : (opt.label || opt.text || opt.id);
                        const chosen = selectedStudyOption === optId;
                        return (
                          <button
                            key={optId}
                            type="button"
                            className={chosen ? 'sd-button sd-primary' : 'sd-button'}
                            aria-pressed={chosen}
                            onClick={() => setSelectedStudyOption(optId)}
                          >
                            {optLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {selectedStudyOption && (
                    <p style={{ margin: 0, fontSize: 12, color: '#6ee7b7' }}>
                      Recorded Locally For Offline Review ({selectedStudyOption}). Reconnect To Grade Against Live Server Receipts.
                    </p>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <button
                      type="button"
                      className="sd-button"
                      disabled={activeStudyIdx <= 0}
                      onClick={() => {
                        setActiveStudyIdx((i) => Math.max(0, i - 1));
                        setSelectedStudyOption(null);
                      }}
                    >
                      ← Prev Hand
                    </button>
                    <button
                      type="button"
                      className="sd-button sd-primary"
                      disabled={activeStudyIdx >= pack.length - 1}
                      onClick={() => {
                        setActiveStudyIdx((i) => Math.min(pack.length - 1, i + 1));
                        setSelectedStudyOption(null);
                      }}
                    >
                      Next Hand →
                    </button>
                  </div>
                </div>
              );
            })()}
          </section>

          <h2 className={s.sectionTitle}>Available Training Packs</h2>

          <div style={{ display: 'grid', gap: 12, opacity: idbReady ? 1 : 0.6 }}>
            {TREES.map((tree) => {
              const state = downloads[tree.id] || { status: 'idle', progress: 0 };

              return (
                <article key={tree.id} className={`sd-panel ${s.panel}`} aria-labelledby={`pack-${tree.id}-title`}>
                  <div className={s.panelHead} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                    <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                      <h3 id={`pack-${tree.id}-title`} className={s.subTitle}>{tree.label}</h3>
                      {state.status === 'done' && (
                        <span className={s.tag} style={{ color: '#5ee08a' }}>Signed Cache Ready</span>
                      )}
                      <p className={s.copy}>{tree.desc}</p>
                    </div>
                    <div className={`sd-metric ${s.metric}`} style={{ flex: 'none', minWidth: 104 }}>
                      <strong className={s.metricValue} data-tone="ice">{state.cachedLevels || 0}/{state.eligibleLevels || '-'}</strong>
                      <span className={s.metricLabel}>Unlocked Levels</span>
                      <span className={s.metricLabel}>{countLabel(state.questionCount || 0, 'Question')}</span>
                    </div>
                  </div>

                  {state.status === 'idle' && (
                    <button
                      type="button"
                      className={`sd-button ${idbReady ? 'sd-primary' : ''} ${s.button} ${s.full}`}
                      onClick={() => startDownload(tree.id)}
                      disabled={!idbReady}
                    >
                      ↓ Cache Unlocked Levels
                    </button>
                  )}

                  {state.status === 'downloading' && (
                    <div style={{ display: 'grid', gap: 6 }} role="status" aria-live="polite">
                      <div className={s.panelHead}>
                        <span className={s.metricLabel}>Downloading Verified Questions...</span>
                        <span className={s.ice} style={{ fontWeight: 800 }}>{Math.round(state.progress)}%</span>
                      </div>
                      <div className={s.track}>
                        <motion.div className={s.fill} animate={{ width: `${state.progress}%` }} />
                      </div>
                    </div>
                  )}

                  {state.status === 'done' && (
                    <div className={s.actions}>
                      <button type="button" disabled className={`sd-button ${s.button}`}>
                        ✓ Offline Pack Ready
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTree(tree.id)}
                        className={`sd-button ${s.button}`}
                      >
                        Delete Pack
                      </button>
                    </div>
                  )}

                  {state.status === 'error' && (
                    <div role="alert" style={{ display: 'grid', gap: 8 }}>
                      <p className={s.error}>
                        {state.error || 'The Pack Could Not Be Downloaded.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => startDownload(tree.id)}
                        className={`sd-button ${s.button} ${s.full}`}
                      >
                        Retry Download
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </div>
      <HubPageSummary page="training-gto-preloader" />
    </>
  );
}
