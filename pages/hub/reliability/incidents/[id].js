/**
 * Reliability incident, read only. Opened from the Open Incident control on a
 * Reliability Controller message in Messenger.
 *
 * The incident is read in the browser with the signed-in account's own session
 * through fn_reliability_incident_for_owner, which decides who may read it.
 * There is no server route and no service credential on this path, and the URL
 * carries the incident id and nothing else.
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import ReliabilityIncidentView from '../../../../src/components/reliability/ReliabilityIncidentView';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth } from '../../../../src/lib/authUtils';
import {
    getReliabilityIncidentTriageOverride,
    readReliabilityIncident,
    reliabilityIncidentBadge,
    subscribeReliabilityIncidentUpdates,
} from '../../../../src/lib/messenger/reliabilityIncident.mjs';
import {
    readStoredIncidentOrigin,
    submitOwnerIncidentTriage,
} from '../../../../src/lib/messenger/incidentTriageClient';

function ReliabilityIncidentBody() {
    const router = useRouter();
    const { user, checking } = useRequireAuth(typeof window === 'undefined' ? undefined : window.location.pathname);
    const [result, setResult] = useState({ state: 'loading', incident: null });
    const [attempt, setAttempt] = useState(0);
    const [origin, setOrigin] = useState(null);
    const [triageState, setTriageState] = useState(null);
    const [triageBusy, setTriageBusy] = useState('');
    const [triageError, setTriageError] = useState('');
    const incidentId = typeof router.query.id === 'string' ? router.query.id : null;

    useEffect(() => {
        if (!router.isReady || !incidentId) return undefined;
        setOrigin(readStoredIncidentOrigin(incidentId, router.query));
        const existingOverride = getReliabilityIncidentTriageOverride(incidentId);
        if (existingOverride?.triageState) setTriageState(existingOverride.triageState);
        return subscribeReliabilityIncidentUpdates((update) => {
            if (update.incidentId === incidentId.toLowerCase()) {
                setTriageState(update.triageState);
            }
        });
    }, [router.isReady, incidentId, router.query]);

    useEffect(() => {
        if (!router.isReady || checking || !user?.id) return undefined;
        let current = true;
        setResult({ state: 'loading', incident: null });
        readReliabilityIncident(supabase, incidentId).then((next) => {
            if (!current) return;
            setResult(next);
            const badge = reliabilityIncidentBadge(next, incidentId ? { incident_id: incidentId } : null);
            if (badge?.state) setTriageState(badge.state);
        });
        return () => { current = false; };
    }, [router.isReady, checking, user?.id, incidentId, attempt]);

    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    const runTriage = useCallback(async (nextState) => {
        if (!incidentId || triageBusy) return;
        setTriageBusy(nextState);
        setTriageError('');
        const outcome = await submitOwnerIncidentTriage({
            incidentId,
            triageState: nextState,
            messageId: origin?.messageId || null,
        });
        setTriageBusy('');
        if (outcome.ok) setTriageState(nextState);
        else setTriageError(outcome.error || 'Could Not Update Incident Status');
    }, [incidentId, origin?.messageId, triageBusy]);

    const authorizedReady = result.state === 'ready' && Boolean(result.incident);
    return (
        <ReliabilityIncidentView
            state={result.state}
            incident={result.incident}
            onRetry={retry}
            backHref={origin?.href || '/hub/messenger'}
            backLabel={origin?.href ? 'Back To Alert' : 'Back To Messenger'}
            triageState={triageState}
            triageBusy={triageBusy}
            triageError={triageError}
            onClaim={authorizedReady ? () => void runTriage('claimed') : null}
            onResolve={authorizedReady ? () => void runTriage('resolved') : null}
        />
    );
}

export default function ReliabilityIncidentPage() {
    return (
        <>
            <SEOHead
                title="Reliability Incident"
                description="The Signed In, Read Only Record Of One Smarter.Poker Reliability Incident For The Platform Alert Recipient."
                noindex
            />
            <ReliabilityIncidentBody />
        </>
    );
}
