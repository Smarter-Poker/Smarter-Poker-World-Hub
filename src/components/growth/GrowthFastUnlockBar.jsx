import React, { useEffect, useRef, useState } from 'react';
import { getAccessToken, getAuthUser } from '../../lib/authUtils';

const GEO_CACHE_KEY = 'sp_growth_geo_ip_v1';

export default function GrowthFastUnlockBar({
  vertical = 'home_games',
  roleType = 'host',
  lang = 'en',
  captureEndpoint = '/api/growth/capture',
  buildExtraPayload = null,
  onGeoDetected = null,
  onFastUnlocked = null,
}) {
  const [geoInfo, setGeoInfo] = useState(null);
  const [sessionUser, setSessionUser] = useState(null);
  const [fastBusy, setFastBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [barError, setBarError] = useState('');
  const geoCallbackRef = useRef(onGeoDetected);
  geoCallbackRef.current = onGeoDetected;

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let active = true;
    let authSubscription = null;

    const currentUser = getAuthUser();
    if (currentUser && (currentUser.email || currentUser.id)) {
      setSessionUser(currentUser);
    }

    const handleStorage = () => {
      const refreshed = getAuthUser();
      setSessionUser(refreshed && (refreshed.email || refreshed.id) ? refreshed : null);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleStorage);

    import('../../lib/supabase')
      .then((mod) => {
        if (!active || !mod?.supabase?.auth) return;
        if (typeof mod.supabase.auth.onAuthStateChange === 'function') {
          const subRes = mod.supabase.auth.onAuthStateChange((_event, session) => {
            if (!active) return;
            if (session?.user && (session.user.email || session.user.id)) {
              setSessionUser(session.user);
            } else {
              const fallback = getAuthUser();
              setSessionUser(fallback && (fallback.email || fallback.id) ? fallback : null);
            }
          });
          authSubscription = subRes?.data?.subscription || subRes?.subscription || null;
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleStorage);
      if (authSubscription && typeof authSubscription.unsubscribe === 'function') {
        try {
          authSubscription.unsubscribe();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let cancelled = false;

    const applyGeo = (payload) => {
      if (cancelled || !payload) return;
      const city = typeof payload.city === 'string' ? payload.city.trim() : '';
      const state = typeof payload.state === 'string' ? payload.state.trim() : '';
      const stateVenueCount = Number(payload.stateVenueCount || 0) || 0;
      if (!city && !state) return;
      const clean = { city, state, stateVenueCount };
      setGeoInfo(clean);
      if (typeof geoCallbackRef.current === 'function') {
        geoCallbackRef.current(clean);
      }
    };

    try {
      const cachedRaw = window.sessionStorage.getItem(GEO_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && typeof parsed === 'object') {
          applyGeo(parsed);
          return undefined;
        }
      }
    } catch {
      /* ignore restricted sessionStorage */
    }

    (async () => {
      try {
        const res = await fetch('/api/growth/venue-demand?geo=1');
        const data = await res.json().catch(() => ({}));
        if (cancelled || !res.ok || !data) return;
        const rawGeo = data.geo && typeof data.geo === 'object' ? data.geo : data;
        const detectedCity =
          typeof rawGeo.city === 'string' && rawGeo.city.trim()
            ? rawGeo.city.trim()
            : Array.isArray(data.venues) && data.venues[0]?.city
              ? String(data.venues[0].city).trim()
              : '';
        const detectedState =
          typeof rawGeo.state === 'string' && rawGeo.state.trim()
            ? rawGeo.state.trim()
            : Array.isArray(data.venues) && data.venues[0]?.state
              ? String(data.venues[0].state).trim()
              : '';
        const detectedCount =
          Number(
            rawGeo.stateVenueCount ??
              data.stateVenueCount ??
              (Array.isArray(data.venues) ? data.venues.length : 0)
          ) || 0;

        const nextGeo = {
          city: detectedCity,
          state: detectedState,
          stateVenueCount: detectedCount,
        };
        try {
          window.sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(nextGeo));
        } catch {
          /* ignore sessionStorage quota */
        }
        applyGeo(nextGeo);
      } catch {
        /* graceful offline fallback */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSessionFastUnlock = async () => {
    if (!sessionUser || fastBusy) return;
    setFastBusy(true);
    setBarError('');
    try {
      const accessToken = getAccessToken();
      const userEmail = String(sessionUser.email || '').trim();
      const userName = String(
        sessionUser.user_metadata?.full_name ||
          sessionUser.user_metadata?.name ||
          sessionUser.display_name ||
          ''
      ).trim();

      const extra =
        typeof buildExtraPayload === 'function' ? buildExtraPayload(sessionUser, geoInfo) : {};
      let urlRef;
      let urlDealer;
      let urlCreator;
      let urlRefPlayer;
      let urlRefHandle;
      if (typeof window !== 'undefined') {
        try {
          const sp = new URLSearchParams(window.location.search || '');
          const rawRef = (sp.get('ref') || '').trim();
          const rawDealer = (sp.get('dealer') || '').trim().toUpperCase();
          const rawCreator = (sp.get('creator') || '').trim().toUpperCase();
          const rawRefPlayer = (sp.get('ref_player') || '').trim();
          const rawRefHandle = (sp.get('ref_handle') || '').trim();
          if (rawRef) urlRef = rawRef;
          if (rawDealer) urlDealer = rawDealer;
          if (rawCreator) urlCreator = rawCreator;
          if (rawRefPlayer) urlRefPlayer = rawRefPlayer;
          if (rawRefHandle) urlRefHandle = rawRefHandle;
        } catch {
          /* ignore URL search parse errors */
        }
      }
      const resolvedRef = extra?.ref || urlRef || undefined;
      const resolvedDealer =
        extra?.dealerReferralCode || urlDealer || urlCreator || undefined;
      const resolvedCreator = extra?.creatorReferralCode || urlCreator || undefined;
      const resolvedRefPlayer = extra?.refPlayer || extra?.ref_player || urlRefPlayer || undefined;
      const resolvedRefHandle = extra?.refHandle || extra?.ref_handle || urlRefHandle || undefined;
      const bodyPayload = {
        step: 1,
        vertical,
        roleType,
        email: userEmail || extra?.email || undefined,
        displayName: userName || extra?.displayName || undefined,
        city: extra?.city || geoInfo?.city || undefined,
        state: extra?.state || geoInfo?.state || undefined,
        smsOptIn: true,
        onlineOptIn: true,
        language: lang,
        fastSessionUnlock: true,
        elapsedMs: 1200,
        ...extra,
        ...(resolvedRef ? { ref: resolvedRef } : {}),
        ...(resolvedDealer ? { dealerReferralCode: resolvedDealer } : {}),
        ...(resolvedCreator ? { creatorReferralCode: resolvedCreator } : {}),
        ...(resolvedRefPlayer ? { refPlayer: resolvedRefPlayer } : {}),
        ...(resolvedRefHandle ? { refHandle: resolvedRefHandle } : {}),
      };

      const headers = { 'Content-Type': 'application/json' };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(captureEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setBarError(
          data.error ||
            tr(
              'Unable To Complete 1-Tap Session Unlock. Use The Form Below.',
              'No Se Pudo Completar El Desbloqueo En 1 Toque. Usa El Formulario Abajo.',
              'Nao Foi Possivel Desbloquear Em 1 Toque. Use O Formulario Abaixo.'
            )
        );
        return;
      }
      if (typeof onFastUnlocked === 'function') {
        onFastUnlocked(data, {
          email: userEmail,
          displayName: userName,
          city: geoInfo?.city || '',
          state: geoInfo?.state || '',
        });
      }
    } catch {
      setBarError(
        tr(
          'Network Error During 1-Tap Session Unlock.',
          'Error De Red Durante El Desbloqueo Rapido.',
          'Erro De Rede Durante O Desbloqueio Rapido.'
        )
      );
    } finally {
      setFastBusy(false);
    }
  };

  const handleGoogleFastUnlock = async () => {
    if (oauthBusy || typeof window === 'undefined') return;
    setOauthBusy(true);
    setBarError('');
    try {
      const mod = await import('../../lib/supabase');
      const sb = mod?.supabase;
      if (!sb?.auth?.signInWithOAuth) {
        throw new Error('OAuth Unavailable');
      }
      const callbackUrl = `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(
        `${window.location.pathname}${window.location.search || ''}`
      )}`;
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl,
        },
      });
      if (error) {
        setBarError(
          error.message ||
            tr(
              'Google Sign-In Unavailable Right Now. Continue With Email Or Mobile Below.',
              'Inicio Con Google No Disponible. Continua Con Correo O Celular Abajo.',
              'Login Com Google Indisponivel. Continue Com Email Ou Celular Abaixo.'
            )
        );
        setOauthBusy(false);
      }
    } catch {
      setBarError(
        tr(
          'Unable To Open Google Sign-In. Continue With Email Or Mobile Below.',
          'No Se Pudo Abrir Google. Continua Con Correo O Celular Abajo.',
          'Nao Foi Possivel Abrir O Google. Continue Com Email Ou Celular Abaixo.'
        )
      );
      setOauthBusy(false);
    }
  };

  const userBadgeLabel =
    sessionUser?.user_metadata?.full_name ||
    sessionUser?.user_metadata?.name ||
    sessionUser?.email ||
    'Verified Member';

  const locationDisplay = [geoInfo?.city, geoInfo?.state].filter(Boolean).join(', ');

  return (
    <div
      style={{
        background: '#081121',
        border: '1px solid rgba(148, 184, 224, 0.28)',
        borderRadius: '14px',
        padding: '12px 14px',
        marginBottom: '16px',
        display: 'grid',
        gap: '10px',
      }}
    >
      {locationDisplay ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '12.5px',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.32)',
              color: '#38bdf8',
              fontWeight: 800,
            }}
          >
            {`${tr('Detected Location', 'Ubicacion Detectada', 'Local Detectado')}: ${locationDisplay}`}
          </span>
          {geoInfo?.stateVenueCount > 0 ? (
            <span style={{ color: '#10b981', fontWeight: 700, fontSize: '12px' }}>
              {`${geoInfo.stateVenueCount} ${tr('Listed Local Rooms', 'Salas Locales', 'Salas Locais')}`}
            </span>
          ) : null}
        </div>
      ) : null}

      {sessionUser?.email ? (
        <button
          type="button"
          onClick={handleSessionFastUnlock}
          disabled={fastBusy}
          style={{
            width: '100%',
            minHeight: '48px',
            borderRadius: '12px',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            background: '#1d4ed8',
            color: '#f8fafc',
            fontWeight: 900,
            fontSize: '14.5px',
            padding: '0 14px',
            cursor: fastBusy ? 'wait' : 'pointer',
          }}
        >
          {fastBusy
            ? tr('Unlocking Session...', 'Desbloqueando Sesion...', 'Desbloqueando Sessao...')
            : `${tr('Instant 1-Tap Unlock As', 'Desbloqueo En 1 Toque Como', 'Desbloqueio Em 1 Toque Como')} ${userBadgeLabel}`}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleGoogleFastUnlock}
          disabled={oauthBusy}
          style={{
            width: '100%',
            minHeight: '46px',
            borderRadius: '12px',
            border: '1px solid rgba(148, 184, 224, 0.34)',
            background: '#0c192e',
            color: '#f8fafc',
            fontWeight: 800,
            fontSize: '13.5px',
            padding: '0 14px',
            cursor: oauthBusy ? 'wait' : 'pointer',
          }}
        >
          {oauthBusy
            ? tr('Connecting To Google...', 'Conectando Con Google...', 'Conectando Ao Google...')
            : tr(
                '1-Tap Unlock With Google',
                'Desbloqueo En 1 Toque Con Google',
                'Desbloqueio Em 1 Toque Com Google'
              )}
        </button>
      )}

      {barError ? (
        <div
          role="alert"
          style={{
            fontSize: '12.5px',
            color: '#fca5a5',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            borderRadius: '10px',
            padding: '8px 10px',
          }}
        >
          {barError}
        </div>
      ) : null}
    </div>
  );
}
