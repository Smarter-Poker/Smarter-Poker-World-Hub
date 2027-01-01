// A Reliability Controller message in Messenger shows Open Incident and Copy
// Agent Handoff. These tests render the real MessageBubble and the real
// incident view, and drive the real reader and clipboard helper.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as reliability from '../src/lib/messenger/reliabilityIncident.mjs';
import * as accounting from '../src/lib/accountingMessage.mjs';
import * as messageMedia from '../src/lib/messenger/messageMedia.mjs';
import * as liveInvite from '../src/lib/messenger/liveInvite.mjs';
import * as callReceipt from '../src/lib/messenger/callReceipt.mjs';
import * as unionEco from '../src/lib/unionEco.mjs';
import * as invoiceDisplay from '../src/lib/invoiceDisplay.mjs';
import * as messengerReactions from '../src/lib/messengerReactions.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const {
    RELIABILITY_PLATFORM_SENDER_ID: PLATFORM, reliabilityIncidentControls, readReliabilityIncident,
    readReliabilityIncidentOnce, resetReliabilityIncidentReads, reliabilityHandoffText, formatChicagoTime,
} = reliability;
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const INCIDENT = 'a0000000-0000-4000-8000-00000000000a';
const BODY = `AI AGENT NEEDED\nIncident ID: ${INCIDENT}\nSeverity: CRITICAL\nTitle: Engine Tick Stalled`;
const theme = { card: '#fff', text: '#111', border: '#ccc', textSec: '#555', blue: '#07f', otherBubble: '#eee', ownBubble: '#07f', hoverBg: '#ddd', red: '#c00' };

const source = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
function compiled(path, load) {
    const code = ts.transpileModule(source(path), { fileName: 'component.jsx', compilerOptions: {
        jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(load, module, module.exports);
    return module.exports;
}

const Anchor = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
const rpcCalls = [];
const supabase = { rpc: async (name, args) => { rpcCalls.push([name, args]); return { data: null, error: null }; } };
const clipboard = compiled('../src/lib/clipboard.js', require);
const copyButton = compiled('../src/components/reliability/CopyAgentHandoffButton.jsx',
    name => name === '../../lib/clipboard' ? clipboard : require(name));
const shared = (name) => ({
    'next/link': { __esModule: true, default: Anchor },
    '../../lib/supabase': { supabase },
    '../../lib/messenger/reliabilityIncident.mjs': reliability,
    '../reliability/CopyAgentHandoffButton': copyButton,
    './CopyAgentHandoffButton': copyButton,
})[name];
const controls = compiled('../src/components/messenger/ReliabilityIncidentControls.jsx', name => shared(name) || require(name));
const Nothing = () => null;
const MessageBubble = compiled('../src/components/messenger/MessageBubble.js', name => shared(name) || ({
    './ReliabilityIncidentControls': controls,
    './MediaViewer': { __esModule: true, default: Nothing, ATTACHMENT_ATTRIBUTE: 'data-attachment' },
    './MessengerTheme': { defaultTheme: theme },
    './Avatar': { Avatar: Nothing },
    './InvoicePaymentStatus': { __esModule: true, default: Nothing },
    './AccountingInvoiceCard': { __esModule: true, default: Nothing },
    './AgentStatementCard': { __esModule: true, default: Nothing },
    './CashoutRequestActions': { __esModule: true, default: Nothing, formatChips: String },
    '../../lib/authUtils': { getAccessToken: () => null, authedFetch: async () => ({}) },
    '../../lib/accountingMessage.mjs': accounting,
    '../../lib/messenger/messageMedia.mjs': messageMedia,
    '../../lib/messenger/useMessageAttachmentSrc': { useMessageAttachmentSrc: u => ({ src: u || null, status: u ? 'ready' : 'unavailable' }) },
    '../../lib/messenger/liveInvite.mjs': liveInvite,
    '../../lib/messenger/callReceipt.mjs': callReceipt,
    '../../lib/unionEco.mjs': unionEco,
    '../../lib/invoiceDisplay.mjs': invoiceDisplay,
    '../../lib/messengerReactions.mjs': messengerReactions,
    './InvoiceReminderCard': { __esModule: true, default: Nothing },
    './VipOfferCard': { __esModule: true, default: Nothing, isVipOfferMessage: () => false },
})[name] || require(name)).MessageBubble;
const IncidentView = compiled('../src/components/reliability/ReliabilityIncidentView.jsx', name => shared(name) || require(name)).default;

function message(extra = {}) {
    return {
        id: '11111111-0000-4000-8000-000000000000', conversation_id: 'dddddddd-0000-4000-8000-000000000004',
        sender_id: PLATFORM, message_type: 'text', content: BODY, created_at: '2026-11-09T18:00:00Z',
        media_metadata: { kind: 'reliability_incident', incident_id: INCIDENT, notification_kind: 'escalation', handoff_version: 1 },
        ...extra,
    };
}
const bubble = (msg, isOwn = false, extra = {}) => renderToStaticMarkup(React.createElement(MessageBubble, {
    message: msg, isOwn, showAvatar: false, isLastInGroup: true, sender: { username: 'smarterpoker' }, currentUserId: OTHER, theme, ...extra,
}));

test('the platform sender with the reliability kind gets both controls and the text unchanged', () => {
    const html = bubble(message());
    assert.match(html, /data-testid="reliability-incident-controls"/);
    assert.match(html, new RegExp(`<a[^>]*href="/hub/reliability/incidents/${INCIDENT}"[^>]*>Open Incident</a>`));
    assert.match(html, /<button[^>]*data-testid="copy-agent-handoff"[^>]*>Copy Agent Handoff<\/button>/);
    assert.match(html, /AI AGENT NEEDED/);
    assert.match(html, /Engine Tick Stalled/);
    // Nothing about the incident beyond its id is placed in the link.
    assert.doesNotMatch(html, /href="[^"]*(\?|severity|CRITICAL)/i);
});

test('a validation message with no incident id gets Copy Agent Handoff only', () => {
    const html = bubble(message({
        content: 'RELIABILITY CONTROLLER VALIDATION\nDelivery check.',
        media_metadata: { kind: 'reliability_incident', incident_id: null, notification_kind: 'validation', handoff_version: 1 },
    }));
    assert.match(html, /Copy Agent Handoff/);
    assert.doesNotMatch(html, /Open Incident/);
    assert.deepEqual(reliabilityIncidentControls(message({ media_metadata: { kind: 'reliability_incident', incident_id: 'not-a-uuid' } })),
        { incidentId: null, href: null });
});

test('a controller message keeps its line breaks and wraps; no other message changes', () => {
    const html = bubble(message());
    const block = html.match(/<div data-testid="reliability-incident-text" style="([^"]*)">([\s\S]*?)<\/div>/);
    assert.ok(block);
    assert.match(block[1], /white-space:pre-wrap/);
    assert.match(block[1], /overflow-wrap:anywhere/);
    // The first line moves into the heading; the body keeps every other line.
    assert.ok(block[2].includes(`Incident ID: ${INCIDENT}\nSeverity: CRITICAL\nTitle: Engine Tick Stalled`));
    assert.doesNotMatch(block[2], /AI AGENT NEEDED/);
    assert.match(html, /<span data-testid="reliability-incident-label"[^>]*>AI AGENT NEEDED<\/span>/);
    for (const other of [message({ sender_id: OTHER }), message({ media_metadata: null }), message({ media_metadata: { kind: 'bug_report' } })]) {
        const plain = bubble(other);
        assert.match(plain, /AI AGENT NEEDED/);
        assert.doesNotMatch(plain, /reliability-incident-text|pre-wrap/);
    }
});

test('the heading shows the sent time, actions precede the body, and Delete follows it', () => {
    const deletes = [];
    const html = bubble(message(), false, { onDelete: (id, type) => { deletes.push([id, type]); return Promise.resolve(true); } });
    assert.match(html, /data-testid="reliability-incident-header"/);
    assert.match(html, /<span data-testid="reliability-incident-label"[^>]*>AI AGENT NEEDED<\/span>/);
    // created_at 2026-11-09T18:00:00Z is noon in Chicago.
    assert.match(html, /<span data-testid="reliability-incident-sent-at"[^>]*>Sent Nov 9, 2026, 12:00:00 PM CST<\/span>/);
    assert.match(html, /<button[^>]*data-testid="delete-reliability-message"[^>]*aria-label="Delete Message"[^>]*>/);
    assert.match(html, />Delete<\/button>/);
    const positions = ['reliability-incident-header', 'open-incident', 'copy-agent-handoff', 'reliability-incident-text', 'delete-reliability-message']
        .map(id => html.indexOf(`data-testid="${id}"`));
    assert.ok(positions.every((position, i) => position >= 0 && (i === 0 || position > positions[i - 1])),
        'heading, handoff actions, body, and Delete must render in that order');

    // The validation message gets its own heading, its time and Delete too.
    const validation = bubble(message({ content: 'RELIABILITY CONTROLLER VALIDATION\nDelivery check.',
        media_metadata: { kind: 'reliability_incident', incident_id: null, notification_kind: 'validation' } }), false, { onDelete() {} });
    assert.match(validation, /reliability-incident-label"[^>]*>RELIABILITY CONTROLLER VALIDATION</);
    assert.match(validation, /delete-reliability-message/);
    // A missing time says so instead of inventing one.
    assert.match(bubble(message({ created_at: null }), false, { onDelete() {} }), /Sent Not Recorded/);
    // Without a delete handler (another surface), there is no Delete control.
    assert.doesNotMatch(bubble(message()), /delete-reliability-message/);
    // An unsent optimistic row cannot be deleted from the heading.
    assert.doesNotMatch(bubble(message({ id: 'temp-1' }), false, { onDelete() {} }), /delete-reliability-message/);
    // A message that is not entitled to the controls never gets the heading or Delete.
    for (const msg of [message({ sender_id: OTHER }), message({ media_metadata: { kind: 'bug_report' } })]) {
        const plain = bubble(msg, false, { onDelete() {} });
        assert.doesNotMatch(plain, /reliability-incident-header|delete-reliability-message/);
    }
    assert.deepEqual(deletes, []); // rendering never deletes
});

test('received critical pages and chip reviews have just one account-only Delete, without incident actions', () => {
    for (const kind of ['critical_page', 'chip_dump_review']) {
        const alert = message({ media_metadata: { kind }, content: kind === 'critical_page' ? 'CRITICAL ALERT\nRefresh' : 'CRITICAL: Possible Chip Dump' });
        const render = (change = {}) => bubble({ ...alert, ...change }, false, { onDelete: () => assert.fail('render must never delete') });
        const html = render();
        assert.equal(html.match(/data-testid="delete-reliability-message"/g)?.length, 1);
        assert.doesNotMatch(html, /open-incident|copy-agent-handoff/);
        for (const change of [{ sender_id: OTHER }, { is_deleted: true }, { id: 'temp-1' }, { media_metadata: null }]) {
            assert.doesNotMatch(render(change), /delete-reliability-message/);
        }
    }
});

test('Delete hides the message for this account only, through the acknowledged route', () => {
    const bubbleSource = source('../src/components/messenger/MessageBubble.js');
    assert.match(bubbleSource, /onDelete=\{typeof onDelete === 'function' && !String\(message\.id\)\.startsWith\('temp-'\)\s*\? \(\) => onDelete\(message\.id, 'for_me'\) : null\}/);
    const header = source('../src/components/messenger/ReliabilityIncidentControls.jsx');
    assert.match(header, /await onDelete\(\)/);
    assert.match(header, /disabled=\{deleting\}/);
    // The page removes a row only after the server acknowledges the hide.
    const page = source('../pages/hub/messenger.js');
    assert.match(page, /if \(!response\.ok \|\| result\.success !== true\) throw new Error\('Deletion Unavailable'\);\s*hiddenIds\.add\(messageId\);/);
});

test('the message parts split the heading from the body and never lose a line', () => {
    const { reliabilityMessageParts } = reliability;
    assert.deepEqual(reliabilityMessageParts(BODY), { label: 'AI AGENT NEEDED', body: `Incident ID: ${INCIDENT}\nSeverity: CRITICAL\nTitle: Engine Tick Stalled` });
    assert.deepEqual(reliabilityMessageParts('AI AGENT NEEDED'), { label: 'AI AGENT NEEDED', body: '' });
    assert.deepEqual(reliabilityMessageParts(''), { label: 'AI AGENT NEEDED', body: '' });
    assert.deepEqual(reliabilityMessageParts(null), { label: 'AI AGENT NEEDED', body: '' });
    assert.equal(reliabilityMessageParts('x'.repeat(200)).label.length, 80);
});

test('forged metadata from any other sender renders no controls', () => {
    for (const forged of [
        message({ sender_id: OTHER }),
        message({ sender_id: OTHER, media_metadata: { ...message().media_metadata, sender_id: PLATFORM, platform: true } }),
        message({ sender_id: null }),
        message({ sender_id: undefined }),
        message({ sender_id: `${PLATFORM} ` }),
    ]) {
        assert.equal(reliabilityIncidentControls(forged), null);
        for (const own of [false, true]) {
            const html = bubble(forged, own);
            assert.match(html, /AI AGENT NEEDED/);
            assert.doesNotMatch(html, /Open Incident|Copy Agent Handoff|reliability-incident-controls|\/hub\/reliability\//);
        }
    }
});

test('the controls never come from the text or from another kind', () => {
    for (const msg of [
        message({ media_metadata: null }),
        message({ media_metadata: {} }),
        message({ media_metadata: { kind: 'bug_report', incident_id: INCIDENT } }),
        message({ media_metadata: 'reliability_incident' }),
        message({ media_metadata: [{ kind: 'reliability_incident' }] }),
        message({ is_deleted: true }),
    ]) {
        assert.equal(reliabilityIncidentControls(msg), null);
        assert.doesNotMatch(bubble(msg), /Open Incident|Copy Agent Handoff/);
    }
    // The kind and the sender are sufficient: the text is not consulted.
    assert.ok(reliabilityIncidentControls(message({ content: 'hello' })));
});

function fakeDom({ execResult = true } = {}) {
    const state = { appended: 0, removed: 0, copiedValue: null, range: null };
    const textarea = {
        value: '', style: {}, setAttribute() {}, focus() {}, select() {},
        setSelectionRange(start, end) { state.range = [start, end]; },
    };
    const document = {
        createElement: () => textarea,
        body: { appendChild() { state.appended += 1; }, removeChild() { state.removed += 1; } },
        execCommand(command) { if (command === 'copy' && execResult) state.copiedValue = textarea.value; return execResult; },
    };
    return { state, document };
}
async function withGlobals(globals, run) {
    const before = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    try { return await run(); } finally {
        for (const [key, descriptor] of Object.entries(before)) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
        }
    }
}

test('copy falls back to a selected textarea where navigator.clipboard is unavailable', async () => {
    const { safeCopyToClipboard } = clipboard;
    const absent = fakeDom();
    assert.equal(await withGlobals({ navigator: {}, document: absent.document }, () => safeCopyToClipboard(BODY)), true);
    assert.equal(absent.state.copiedValue, BODY);
    assert.deepEqual(absent.state.range, [0, BODY.length]); // iOS needs the explicit range
    assert.equal(absent.state.appended, 1);
    assert.equal(absent.state.removed, 1);

    const refused = fakeDom();
    const rejecting = { clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } } };
    assert.equal(await withGlobals({ navigator: rejecting, document: refused.document }, () => safeCopyToClipboard(BODY)), true);
    assert.equal(refused.state.copiedValue, BODY);

    const written = [];
    const working = { clipboard: { writeText: async (value) => { written.push(value); } } };
    const unused = fakeDom();
    assert.equal(await withGlobals({ navigator: working, document: unused.document }, () => safeCopyToClipboard(BODY)), true);
    assert.deepEqual(written, [BODY]);
    assert.equal(unused.state.appended, 0);

    // Both paths exhausted is reported as a failure, never as copied.
    const dead = fakeDom({ execResult: false });
    assert.equal(await withGlobals({ navigator: {}, document: dead.document }, () => safeCopyToClipboard(BODY)), false);

    const button = source('../src/components/reliability/CopyAgentHandoffButton.jsx');
    assert.match(button, /await safeCopyToClipboard\(getText\(\)\)/);
    assert.match(button, /copied \? 'copied' : 'failed'/);
    assert.match(button, /Handoff Copied/);
    assert.match(button, /Copy Failed\./);
});

test('the copied text is the authorized handoff when there is one, else the message', () => {
    assert.equal(reliabilityHandoffText({ state: 'ready', incident: { handoff: 'Agent Handoff\nAlert name: X' } }, BODY), 'Agent Handoff\nAlert name: X');
    for (const result of [null, { state: 'ready', incident: { handoff: null } }, { state: 'not_authorized', incident: null },
        { state: 'function_missing', incident: null }, { state: 'error', incident: { handoff: 'stale' } }]) {
        assert.equal(reliabilityHandoffText(result, BODY), BODY);
    }
});

// The returned object of fn_reliability_incident_for_owner, key for key.
const RELATED = 'c0000000-0000-4000-8000-00000000000c';
const RPC_ROW = {
    incident_id: INCIDENT, incident_class: 'table_liveness', title: 'Engine Tick Stalled (table_liveness)',
    severity: 'critical', status: 'escalated', resolution_state: 'uncertain', closure_basis: null,
    source: 'alertmanager', alertname: 'EngineTickStalled', environment: 'production',
    scope: { table_id: 'T-42', instance: 'engine-1' },
    labels: { table_id: 'T-42', instance: 'engine-1', alertname: 'EngineTickStalled', severity: 'critical', component: 'dealer' },
    first_observed_at: '2026-11-09T18:00:00+00:00', last_observed_at: '2026-11-10T03:30:15+00:00',
    last_firing_at: '2026-11-10T03:30:15+00:00', last_resolved_at: null,
    first_inbox_event_id: 100, latest_inbox_event_id: 200, occurrence_count: 7, recurrence_count: 2,
    escalation_state: 'escalated', escalation_reason: 'no eligible recovery', engine_release: null,
    related_incident_id: RELATED,
    events: [
        { at: '2026-11-09T18:01:00+00:00', kind: 'status_change', from_status: 'investigating', to_status: 'escalated', reason: 'no enabled runbook' },
        { at: '2026-11-09T18:00:00+00:00', kind: 'opened', from_status: null, to_status: 'investigating', reason: null },
    ],
    handoff: 'AI AGENT NEEDED\nAgent Handoff\nAlert name: EngineTickStalled', handoff_version: 1,
};
const client = (answer) => {
    const calls = [];
    return { calls, rpc: async (name, args) => { calls.push([name, args]); if (answer instanceof Error) throw answer; return answer; } };
};
const view = (result) => renderToStaticMarkup(React.createElement(IncidentView, { ...result, onRetry() {} }));
const INCIDENT_DATA = /Engine Tick Stalled|EngineTickStalled|T-42|no eligible recovery|a0000000-|c0000000-/;

test('authorized: one call with the caller session, rendered read only in America/Chicago', async () => {
    const db = client({ data: RPC_ROW, error: null });
    const result = await readReliabilityIncident(db, INCIDENT);
    assert.deepEqual(db.calls, [['fn_reliability_incident_for_owner', { p_incident_id: INCIDENT }]]);
    assert.equal(result.state, 'ready');
    const html = view(result);
    for (const expected of ['Engine Tick Stalled (table_liveness)', INCIDENT, 'table_liveness', 'Critical', 'Escalated', 'Uncertain',
        'T-42', 'engine-1', 'dealer', 'Nov 9, 2026, 12:00:00 PM CST', 'Nov 9, 2026, 9:30:15 PM CST', '>7<', '>2<',
        'no eligible recovery', `href="/hub/reliability/incidents/${RELATED}"`,
        'Status Change · Investigating To Escalated', 'no enabled runbook', 'Opened · Investigating',
        'Alert name: EngineTickStalled', 'Copy Agent Handoff']) {
        assert.ok(html.includes(expected), `missing ${expected}`);
    }
    // Nullable fields that are null are left out instead of being invented.
    assert.doesNotMatch(html, /Closure Basis|Last Resolved Signal|Engine Release/);
    // An object that is not the contract's shape is not presented as an incident.
    assert.deepEqual(await readReliabilityIncident(client({ data: { incident: RPC_ROW }, error: null }), INCIDENT), { state: 'error', incident: null });
    assert.match(html, /data-state="ready"/);
    // Read only: the only actions are navigation back and copying.
    assert.deepEqual([...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1]), ['Copy Agent Handoff']);
    assert.doesNotMatch(html, /<(input|textarea|select|form)\b/);
    assert.equal(formatChicagoTime('2026-07-04T17:00:00Z'), 'Jul 4, 2026, 12:00:00 PM CDT');
    assert.equal(formatChicagoTime('nonsense'), 'Not Recorded');
});

test('not authorized is its own plain state and shows no incident data', async () => {
    // Raised by the function for a signed-in non-recipient, and by Postgres for a role with no EXECUTE.
    for (const message of ['Not Authorized', 'permission denied for function fn_reliability_incident_for_owner']) {
        assert.deepEqual(await readReliabilityIncident(client({ data: null, error: { code: '42501', message } }), INCIDENT),
            { state: 'not_authorized', incident: null });
    }
    const result = await readReliabilityIncident(client({ data: RPC_ROW, error: { code: '42501', message: 'Not Authorized' } }), INCIDENT);
    assert.deepEqual(result, { state: 'not_authorized', incident: null });
    const html = view(result);
    assert.match(html, /Not Authorized/);
    assert.doesNotMatch(html, INCIDENT_DATA);
    assert.doesNotMatch(html, /Copy Agent Handoff|Try Again/);
    // Even if a caller handed the view an incident, a non-ready state shows none of it.
    assert.doesNotMatch(view({ state: 'not_authorized', incident: reliability.normalizeReliabilityIncident(RPC_ROW) }), INCIDENT_DATA);
});

test('a missing function is distinct from a refusal', async () => {
    for (const error of [
        { code: 'PGRST202', message: 'Could not find the function public.fn_reliability_incident_for_owner(p_incident_id) in the schema cache' },
        { code: '42883', message: 'function public.fn_reliability_incident_for_owner(uuid) does not exist' },
    ]) {
        const result = await readReliabilityIncident(client({ data: null, error }), INCIDENT);
        assert.deepEqual(result, { state: 'function_missing', incident: null });
        const html = view(result);
        assert.match(html, /Incident Details Are Not Available Yet/);
        assert.doesNotMatch(html, /Not Authorized/);
        assert.doesNotMatch(html, INCIDENT_DATA);
    }
});

test('not found, an invalid id and a failed request are each stated plainly', async () => {
    // An authorized caller and no such incident is SQL NULL.
    const missing = await readReliabilityIncident(client({ data: null, error: null }), INCIDENT);
    assert.deepEqual(missing, { state: 'not_found', incident: null });
    assert.match(view(missing), /Incident Not Found/);
    assert.deepEqual(await readReliabilityIncident(client({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } }), INCIDENT),
        { state: 'invalid_id', incident: null });
    const untouched = client({ data: RPC_ROW, error: null });
    assert.deepEqual(await readReliabilityIncident(untouched, 'not-a-uuid'), { state: 'invalid_id', incident: null });
    assert.deepEqual(await readReliabilityIncident(untouched, undefined), { state: 'invalid_id', incident: null });
    assert.equal(untouched.calls.length, 0);
    assert.match(view({ state: 'invalid_id', incident: null }), /This Incident Link Is Not Valid/);

    for (const answer of [{ data: null, error: { code: '57014', message: 'statement timeout' } }, new Error('Failed to fetch')]) {
        const result = await readReliabilityIncident(client(answer), INCIDENT);
        assert.deepEqual(result, { state: 'error', incident: null });
        const html = view(result);
        assert.match(html, /Could Not Load The Incident/);
        assert.match(html, /Try Again/);
        assert.doesNotMatch(html, /Not Authorized|Not Found/);
    }
});

test('the Messenger read is shared per incident and a refusal is asked once', async () => {
    resetReliabilityIncidentReads();
    const ok = client({ data: RPC_ROW, error: null });
    const [first, second] = await Promise.all([readReliabilityIncidentOnce(ok, INCIDENT), readReliabilityIncidentOnce(ok, INCIDENT.toUpperCase())]);
    assert.equal(first, second);
    assert.equal(ok.calls.length, 1);

    resetReliabilityIncidentReads();
    const missing = client({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    assert.equal((await readReliabilityIncidentOnce(missing, INCIDENT)).state, 'function_missing');
    assert.equal((await readReliabilityIncidentOnce(missing, 'c0000000-0000-4000-8000-00000000000c')).state, 'function_missing');
    assert.equal(missing.calls.length, 1);

    resetReliabilityIncidentReads();
    const flaky = client({ data: null, error: { code: '57014', message: 'timeout' } });
    await readReliabilityIncidentOnce(flaky, INCIDENT);
    await readReliabilityIncidentOnce(flaky, INCIDENT);
    assert.equal(flaky.calls.length, 2); // a transient failure is not kept
    resetReliabilityIncidentReads();
});

test('the page reads with the browser session only and names itself before anything else', () => {
    const page = source('../pages/hub/reliability/incidents/[id].js');
    assert.match(page, /import \{ supabase \} from '..\/..\/..\/..\/src\/lib\/supabase'/);
    assert.match(page, /useRequireAuth\(/);
    assert.match(page, /readReliabilityIncident\(supabase, incidentId\)/);
    assert.match(page, /<SEOHead[\s\S]*?noindex[\s\S]*?\/>\s*<ReliabilityIncidentBody \/>/);
    const reachable = [page, source('../src/lib/messenger/reliabilityIncident.mjs'),
        source('../src/components/reliability/ReliabilityIncidentView.jsx'),
        source('../src/components/messenger/ReliabilityIncidentControls.jsx'),
        source('../src/components/reliability/CopyAgentHandoffButton.jsx')].join('\n');
    assert.doesNotMatch(reachable, /SERVICE_ROLE|service_role|supabaseAdmin|\/api\/|fetch\(/);
    assert.equal(fs.existsSync(new URL('../pages/api/reliability', import.meta.url)), false);

    const bubbleSource = source('../src/components/messenger/MessageBubble.js');
    assert.match(bubbleSource, /const controls = reliabilityIncidentControls\(message\);\s*if \(!controls && !critical\) return null;/);
    assert.equal(bubbleSource.match(/<ReliabilityIncidentControls/g).length, 1);

    // Product copy in the new surfaces carries no em dash.
    assert.doesNotMatch(reachable, /—/);
});

// Exercise the same real MessageBubble and platform sender as the incident tests.
test('weekly summaries keep sections, individual entries and totals in the conversation', () => {
    const cases = [
        ['weekly_settlement_summary', 'Weekly Settlement Summary: River Union\nWeek Of Dec 14 To Dec 20\n\nStill Open\n- North Club Owes River Union 1,234.56 (RIVER-2026-000066)\n- East Club: All Settled\nUnion Owes Clubs: 0.00'],
        ['weekly_settlement_summary', 'Weekly Settlement Summary\nWeek Of Dec 14 To Dec 20\n\nNorth Club\n- This Week: Square With River Union\n- 2 Agent Bills Open, 13.10 Owed To North Club\n\nMarked Paid In The Last 7 Days\n- Nothing Marked Paid'],
        ['weekly_agent_transaction_summary', 'Weekly agent transaction summary · North Club\nDec 14 through Dec 20\n\nYou · Ace (agent) | Fees 20.00 | Agent net 1.00\n  River (player) | Fees 0.00'],
    ];
    for (const [kind, content] of cases) {
        const agent = kind === 'weekly_agent_transaction_summary';
        const msg = message({ message_type: agent ? 'text' : 'system', sender_id: agent ? OTHER : PLATFORM, media_metadata: { kind }, content });
        const html = bubble(msg);
        const summary = html.match(/<article data-weekly-summary[^>]*>(.*?)<\/article>/s);
        assert.ok(summary, kind);
        assert.match(summary[0], /overflow-wrap:anywhere/);
        assert.equal(summary[1].match(/<section/g)?.length, content.split('\n\n').length);
        assert.deepEqual([...summary[1].matchAll(/<(?:strong|div)\b[^>]*>([^<]*)<\//g)].map(m => m[1]),
            content.split(agent ? /\n+| \| / : /\n+/));
        assert.doesNotMatch(bubble({ ...msg, is_deleted: true }), /data-weekly-summary|Weekly Settlement Summary|Weekly agent/);
        assert.doesNotMatch(bubble({ ...msg, media_metadata: null }), /data-weekly-summary/);
        if (!agent) assert.doesNotMatch(bubble({ ...msg, sender_id: OTHER }), /data-weekly-summary/);
    }
});

test('both Messenger views recognize only incoming, persisted official alerts and accept only confirmed hides', () => {
    const alert = message({media_metadata:{kind:'critical_page'}});
    assert.equal(reliability.receivedCriticalAlert(alert, false), true);
    assert.equal(reliability.receivedCriticalAlert(alert, true), false);
    for (const change of [{id:null},{id:'temp-1'},{is_deleted:true},{sender_id:OTHER},{media_metadata:{kind:'ordinary'}}]) {
        assert.equal(reliability.receivedCriticalAlert({...alert,...change}, false), false);
    }
    assert.deepEqual([...reliability.confirmedAlertHides([alert.id], {hiddenIds:[OTHER,alert.id]})],[alert.id]);
    for (const result of [{}, {hiddenIds:[]}, {hiddenIds:[OTHER]}]) {
        assert.throws(() => reliability.confirmedAlertHides([alert.id],result));
    }
    const dock = source('../src/components/messenger/dock/MessengerChat.jsx');
    assert.match(dock,/receivedCriticalAlert\(message, own\)/);
    assert.match(dock,/handleDockClearResolved\(\[message.id\]\)/);
});

test('official inbox preview follows the private message page after hiding an alert', async () => {
    const { officialInboxPreview } = await import('../src/lib/server/messengerAccounts.mjs');
    const row = {id:message().conversation_id,otherUser:{id:PLATFORM},last_message_preview:'Hidden critical alert'};
    const normal = {id:OTHER,otherUser:{id:OTHER},last_message_preview:'Unchanged'};
    const inbox = {conversations:[row,normal],conversation:{...row}};
    const calls = [];
    const db = {rpc:async (name,args)=>{
        calls.push([name,args]);
        return {data:[message({content:'Earlier visible message'})]};
    }};
    await officialInboxPreview(db,OTHER,inbox);
    assert.deepEqual(calls,[['fn_messenger_private_message_page',{p_user_id:OTHER,p_conversation_id:row.id,p_before:null,p_before_id:null,p_limit:1}]]);
    assert.equal(row.last_message_preview,'Earlier visible message');
    assert.equal(inbox.conversation.last_message_preview,row.last_message_preview);
    for(const result of [{error:{}},{data:[]},{data:[message({is_deleted:true})]},{data:[message({conversation_id:OTHER})]}]){
        row.last_message_preview='Hidden critical alert';
        await officialInboxPreview({rpc:async()=>result},OTHER,inbox);
        assert.equal(row.last_message_preview,null);
    }
    assert.equal(normal.last_message_preview,'Unchanged');
    const route=source('../pages/api/messenger/get-conversations.js');
    assert.match(route,/officialInboxPreview\(getSupabase\(\), userId, workspace\)/);
});
