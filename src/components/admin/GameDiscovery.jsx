import React, { useState } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';

export default function GameDiscovery() {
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
      if (body) {
        const result = await send(body);
        if (result.preview) {
          setPreview(result.preview);
          return;
        }
        setNote(result.count == null ? 'Saved' : result.count + ' Listings Processed');
      }
      setData(await send());
      setPage(next);
    } catch (error) {
      setData(null);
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
        <fieldset disabled={busy}>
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
                defaultValue={k === 'country' ? 'US' : ''}
                placeholder={k === 'timezone' ? 'America/Chicago' : ''}
                required
                minLength={k === 'permission' ? 10 : 1}
                maxLength={k === 'url' ? 2048 : 500}
              />
            </label>
          ))}
          <label>
            Format
            <select name="format">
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
        button:disabled {
          opacity: 0.6;
        }
      `}</style>
    </details>
  );
}
