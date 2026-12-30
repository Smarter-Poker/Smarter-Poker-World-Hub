import GameDiscoveryMetrics from './GameDiscoveryMetrics';
import React, { useState, useRef } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';

import { metros, intents } from '../../lib/home-games/metroSearch.mjs';

export default function GameDiscovery() {
  const [search, setSearch] = useState(null);
  const [usage, setUsage] = useState(null);
  const [candidate, setCandidate] = useState(null);
  const registry = useRef(null);
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(null);
  async function run(body, next = page) {
    if (busy) return;
    setBusy(true);
    setNote('');
    setPreview(null);
    async function send(payload) {
      const { response } = await adminFetch('/api/admin/game-discovery?page=' + next, {
        timeoutMs: payload?.action === 'searchMetro' ? 55000 : 20000,
        redirectPath: '/admin/venue-reports#discovery',
        ...(payload
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }
          : {}),
      });
      if (!response) throw Error('Sign In To Continue');
      const json = await response.json();
      if (!response.ok || !json.success)
        throw Error(json.error || 'Review Your Session And Try Again');
      return json;
    }
    try {
      if (body?.action === 'searchStatus') {
        setUsage(await send(body));
        return;
      }
      if (body?.action === 'searchMetro') {
        setSearch(null);
        try {
          setSearch((await send(body)).search);
        } finally {
          setUsage(await send({ action: 'searchStatus' }));
        }
        return;
      }
      if (body) {
        const result = await send(body);
        if (result.preview) {
          setPreview(result.preview);
          return;
        }
        if (body.action === 'add') {
          registry.current?.reset();
          setCandidate(null);
          setSearch(null);
        }
        setNote(result.count == null ? 'Saved' : result.count + ' Listings Processed');
      }
      setData(await send());
      setPage(next);
    } catch (error) {
      if (!['searchStatus', 'searchMetro'].includes(body?.action)) setData(null);
      setNote(error.message);
    } finally {
      setBusy(false);
    }
  }
  function button(action, id, label, confirmText) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (!confirmText || window.confirm(confirmText)) run({ action, id });
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <details
      id="discovery"
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !busy) run();
      }}
    >
      <summary>Home Game Discovery</summary>
      <p role="status">{busy ? 'Working…' : note}</p>
      <button type="button" disabled={busy} onClick={() => run()}>
        Refresh Discovery
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run({
            ...Object.fromEntries(new FormData(event.currentTarget)),
            action: 'searchMetro',
            request: crypto.randomUUID(),
          });
        }}
      >
        <fieldset disabled={busy}>
          <legend>Find Public Sources</legend>
          <p>Private Review Only. Search Results Do Not Authorize Collection Or Publication.</p>
          <button type="button" onClick={() => run({ action: 'searchStatus' })}>
            {usage ? 'Refresh Search Usage' : 'Check Search Availability'}
          </button>
          {usage && (
            <>
              <p>
                {usage.budget.today}/{usage.budget.dayLimit} Today · {usage.budget.monthly}/
                {usage.budget.monthLimit} This Month (UTC) ·{' '}
                {Object.keys(usage.budget.coverage).length}/{metros.length} Metros Searched This Month
              </p>
              <label>
                Search Area
                <select name="metro" required>
                  {metros.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.city}, {place.state}
                      {usage.budget.coverage[place.id] ? ' · ' + usage.budget.coverage[place.id].slice(0,10) : ' · Unsearched'}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Search Type
                <select name="intent" required>
                  {Object.entries(intents).map(([id, label]) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </select>
              </label>
              {usage.configured ? (
                <button disabled={usage.budget.today >= usage.budget.dayLimit || usage.budget.monthly >= usage.budget.monthLimit}>
                  Search Web (1 Request)
                </button>
              ) : <p>Search Provider Not Configured</p>}
            </>
          )}
          {search && (() => {
            const place = metros.find((item) => item.id === search.metro);
            return (
              <div>
                <h3>{place.city}, {place.state} · {intents[search.intent]}</h3>
                {search.urls.length === 0 && <p>No Eligible Source Links Returned</p>}
                {search.urls.map((url) => (
                  <article key={url}>
                    <a href={url} rel="noopener noreferrer nofollow" target="_blank">{url}</a>{' '}
                    <button type="button" onClick={() => {
                      registry.current?.reset();
                      setCandidate({ ...place, url, format: 'html' });
                      setNote('Review Area, Format And Permission Before Registering');
                      registry.current?.scrollIntoView({ block: 'start' });
                    }}>
                      Review For Registration
                    </button>
                  </article>
                ))}
              </div>
            );
          })()}
        </fieldset>
      </form>
      <form
        ref={registry}
        onChange={(event) => {
          const form = event.currentTarget;
          if (event.target.type !== 'checkbox') form.querySelector('input[type="checkbox"]').checked = false;
          if (event.target.name === 'url') form.elements.permission.value = '';
        }}
        onSubmit={(e) => {
          e.preventDefault();
          run(
            {
              ...Object.fromEntries(new FormData(e.currentTarget)),
              action: 'add',
              authorized: true,
            },
            0
          );
        }}
      >
        <fieldset key={candidate?.url || 'manual'} disabled={busy}>
          <legend>Register A Permitted Feed</legend>
          {['url', 'city', 'state', 'country', 'timezone', 'permission'].map((k) => (
            <label key={k}>
              {
                {
                  url: 'HTTPS Feed',
                  city: 'City',
                  state: 'State Or Region',
                  country: 'Country Code',
                  timezone: 'Time Zone',
                  permission: 'Permission Record',
                }[k]
              }
              <input
                name={k}
                type={k === 'url' ? 'url' : 'text'}
                defaultValue={candidate?.[k] ?? (k === 'country' ? 'US' : '')}
                placeholder={k === 'timezone' ? 'America/Chicago' : ''}
                required
                minLength={k === 'permission' ? 10 : 1}
                maxLength={k === 'url' ? 2048 : 500}
              />
            </label>
          ))}
          <label>
            Format
            <select name="format" defaultValue={candidate?.format || 'json'}>
              <option value="json">JSON</option>
              <option value="html">HTML</option>
              <option value="text">Text</option>
            </select>
          </label>
          <label>
            <input type="checkbox" required /> Collection And Republication Authorized For This Area
          </label>
          <button>Add Source</button>
        </fieldset>
      </form>
      {data && (
        <>
          <GameDiscoveryMetrics metrics={data.metrics} />
          <h3>Claims And Reports ({data.requests.length})</h3>
          {data.requests.map((r) => (
            <article key={r.id}>
              <strong>
                {r.action === 'claim' ? 'Claim' : 'Report'} · {r.pnm_game_imports?.name} ·{' '}
                {r.pnm_game_imports?.state}
              </strong>
              <p>{r.pnm_game_imports?.pnm_game_sources?.url}</p>
              <p>{r.reason}</p>
              <small>
                Account {r.reporter_id} · {r.created_at}
              </small>
              {r.action === 'claim' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run({ action: 'claim', id: r.id, group: e.currentTarget.elements.group.value });
                  }}
                >
                  <label>
                    Existing Host Group ID
                    <input
                      required
                      name="group"
                      defaultValue={r.group_id || ''}
                      readOnly={!!r.group_id}
                    />
                  </label>
                  <label>
                    <input required type="checkbox" /> Ownership Independently Verified
                  </label>
                  <button disabled={busy}>Link Group And Retire Import</button>
                </form>
              )}
              {button('dismiss', r.id, 'Dismiss', 'Dismiss This Request?')}{' '}
              {button('suppress', r.id, 'Suppress Listing', 'Permanently Suppress This Import?')}
            </article>
          ))}
          <h3>Sources ({data.sources.length})</h3>
          {data.sources.map((s) => (
            <article key={s.id}>
              <strong>
                {s.city}, {s.state} · {s.enabled ? 'Enabled' : 'Paused'}
              </strong>
              <p>
                {s.url} · {s.permission}
              </p>
              <p>
                {s.last_run || 'Never Run'} ·{' '}
                {s.failed
                  ? 'Check Feed'
                  : (s.accepted ?? 0) + ' Accepted · ' + (s.rejected ?? 0) + ' Skipped'}
              </p>
              {s.enabled ? (
                <>
                  {button('preview', s.id, 'Preview')}{' '}
                  {button(
                    'collect',
                    s.id,
                    'Collect',
                    'Refresh This Feed? Missing Listings Will Expire.'
                  )}{' '}
                  {button('disable', s.id, 'Pause And Hide')}
                </>
              ) : (
                button('enable', s.id, 'Resume', 'Restore Unexpired Approved Listings?')
              )}
            </article>
          ))}
          {preview && (
            <article>
              <strong>Preview Only · {preview.rejected} Skipped</strong>
              {preview.games.map((g) => (
                <p key={g.fingerprint}>
                  {g.name} · {g.stakes} · {g.starts_at || g.frequency}
                </p>
              ))}
            </article>
          )}
          <h3>Current Listings ({data.listings.length})</h3>
          {data.listings.map((g) => (
            <article key={g.id}>
              <strong>
                {g.name} · {g.state} · {g.stakes} · {g.frequency} {g.starts_at}
              </strong>
              <p>
                {g.pnm_game_sources?.url} · {g.status} · Expires {g.expires_at}
              </p>
              {g.status === 'review' &&
                g.pnm_game_sources?.enabled &&
                button(
                  'publish',
                  g.id,
                  'Publish',
                  'Confirm Current Game, Publication Rights, Local Eligibility, Privacy And No Duplicate?'
                )}{' '}
              {button('remove', g.id, 'Suppress', 'Permanently Suppress This Import?')}
            </article>
          ))}
          <button type="button" disabled={busy || !page} onClick={() => run(null, page - 1)}>
            Previous
          </button>{' '}
          Page {page + 1}{' '}
          <button
            type="button"
            disabled={
              busy ||
              ![data.listings, data.sources, data.requests].some((rows) => rows.length === 30)
            }
            onClick={() => run(null, page + 1)}
          >
            Next
          </button>
        </>
      )}
      <style jsx>{`
        details {
          margin: 16px 0;
          padding: 14px;
          color: #e6f0ff;
          border: 1px solid #425674;
          border-radius: 12px;
          background: #101e32;
          overflow-wrap: anywhere;
        }
        summary {
          cursor: pointer;
          font-weight: bold;
        }
        article,
        fieldset {
          margin: 10px 0;
          padding: 12px;
          border: 1px solid #425674;
          border-radius: 8px;
          min-width: 0;
        }
        label {
          display: inline-grid;
          gap: 4px;
          margin: 6px;
          max-width: 95%;
        }
        input,
        select,
        button {
          color: inherit;
          background: #192e4a;
          border: 1px solid #567ca8;
          padding: 9px;
          border-radius: 6px;
          max-width: 100%;
          margin: 3px;
        }
        button {
          cursor: pointer;
          background: #144a87;
        }
        a {
          color: #9bdcff;
          text-decoration: underline;
        }
        input, select {
          min-width: 0;
          box-sizing: border-box;
        }
        button:disabled {
          opacity: 0.6;
        }
      `}</style>
    </details>
  );
}
