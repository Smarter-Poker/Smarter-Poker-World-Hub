import GameDiscoveryMetrics, { GameScorecard } from './GameDiscoveryMetrics';
import GameDiscoveryCoverage from './GameDiscoveryCoverage';
import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { adminFetch, buildAdminMfaHref } from '../../lib/admin/adminClientFetch';

import { STARTER_SOURCES } from '../../lib/home-games/starterSources.mjs';
import { metros, intents } from '../../lib/home-games/metroSearch.mjs';

const back = '/admin/venue-reports#discovery';
const unconfirmed = 'Could Not Confirm This Action. Refresh Discovery To Check It.';

async function request(payload, query) {
  const { response, redirected } = await adminFetch('/api/admin/game-discovery?' + query, {
    timeoutMs: ['searchMetro', 'collect', 'preview'].includes(payload?.action) ? 55000 : 20000,
    redirectPath: back,
    ...(payload && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  });
  if (!response || redirected) throw Object.assign(Error(), { refusal: 'Sign In To Continue.' });
  const json = await response.json();
  if (response.status === 403 && (json?.requiresMfa || json?.code === 'mfa_required')) {
    throw Object.assign(Error(), { mfa: buildAdminMfaHref(json.requiresEnrollment, back) });
  }
  if (!response.ok || json?.success !== true) {
    throw Object.assign(Error(), {
      refusal: typeof json?.error === 'string' ? json.error : '',
      duplicates: json?.duplicates,
    });
  }
  return json;
}

export default function GameDiscovery() {
  const [coverage, setCoverage] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [night, setNight] = useState(null);
  const [problem, setProblem] = useState(null);
  const [target, setTarget] = useState(null);
  const lock = useRef(false);
  const [search, setSearch] = useState(null);
  const [usage, setUsage] = useState(null);
  const [candidate, setCandidate] = useState(null);
  const registry = useRef(null);
  const hostSent = useRef(null);
  const found = useRef(null);
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(null);
  // A refused or lost action never clears what staff were reading. The reason
  // appears beside the record it concerns.
  async function run(body, next = page) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNote('');
    setProblem(null);
    setPreview(null);
    setTarget(body?.id || null);
    try {
      if (body?.action === 'searchStatus') {
        setUsage(await request(body, ''));
        return;
      }
      if (body?.action === 'coverage') {
        setCoverage((await request(null, 'view=coverage')).coverage);
        return;
      }
      if (body?.action === 'scorecard') {
        setScorecard((await request(null, 'view=scorecard')).scorecard);
        return;
      }
      if (body?.action === 'showNight') {
        setNight({ day: body.day, changes: (await request(null, 'view=night&day=' + body.day)).changes });
        return;
      }
      if (body?.action === 'undoNight') {
        setNight(null);
        const { undone, scorecard: fresh } = await request(body, '');
        setScorecard(fresh);
        setNote(`${undone.put_back} Put Back · ${undone.hidden} New Games Moved To Review · ${undone.kept} Left Alone Because Someone Changed Them Since`);
        return;
      }
      if (body?.action === 'searchMetro') {
        setSearch(null);
        try {
          setSearch((await request(body, '')).search);
        } finally {
          await request({ action: 'searchStatus' }, '').then(setUsage, () => {});
        }
        return;
      }
      if (body) {
        const result = await request(body, '');
        if (result.preview) {
          setPreview({ ...result.preview, source: body.id });
          return;
        }
        if (body.action === 'addHostSent') hostSent.current?.reset();
        if (body.action === 'addFound') found.current?.reset();
        if (body.action === 'add') {
          registry.current?.reset();
          setCandidate(null);
          setSearch(null);
        }
        setNote(result.count == null ? 'Saved' : result.count + ' Listings Processed');
      }
      const fresh = await request(null, 'page=' + next).catch((error) => {
        // The write is done. Only the reload failed.
        if (body && !error.mfa) error.refusal = 'Saved, But The Page Could Not Reload. Refresh Discovery.';
        throw error;
      });
      setData(fresh);
      setPage(next);
    } catch (error) {
      if (Array.isArray(error.duplicates)) {
        setData((old) => old && {
          ...old,
          listings: old.listings.map((row) => (row.id === body.id ? { ...row, duplicates: error.duplicates } : row)),
        });
      }
      setNote('');
      setProblem(error.mfa
        ? { message: 'Verify Your Staff Account To Continue.', mfa: error.mfa }
        : { message: error.refusal || unconfirmed });
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const shown = target && data && ['sources', 'listings', 'expired', 'requests', 'suggestions']
    .some((key) => data[key]?.some((row) => row.id === target));
  const feedback = (
    <>
      <p role="status">{busy ? 'Working…' : note}</p>
      {problem && (
        <p role="alert">
          {problem.message} {problem.mfa && <Link href={problem.mfa}>Complete Verification</Link>}
        </p>
      )}
    </>
  );
  const beside = (id) => id === target && feedback;
  function review(place, url) {
    registry.current?.reset();
    setCandidate({ ...place, url, format: /\.ics$|\?ical=1$/.test(url) ? 'text' : 'html' });
    setNote('Review Area, Format And Permission Before Registering');
    registry.current?.scrollIntoView({ block: 'start' });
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
      {!shown && feedback}
      <button type="button" disabled={busy} onClick={() => run()}>
        Refresh Discovery
      </button>
      <button type="button" disabled={busy} onClick={() => run({ action: 'coverage' })}>
        {coverage ? 'Refresh Coverage Board' : 'Show Coverage Board'}
      </button>
      {coverage && <GameDiscoveryCoverage rows={coverage} />}
      <button type="button" disabled={busy} onClick={() => run({ action: 'scorecard' })}>
        {scorecard ? 'Refresh Scorecard' : 'Show Scorecard And Nightly Changes'}
      </button>
      {scorecard && <GameScorecard card={scorecard} busy={busy} night={night} onShow={(day) => run({ action: 'showNight', day })} onUndo={(day) => {
        if (window.confirm('Put Back Every Listing The Nightly Job Changed On ' + day + '? Games It Added Go To Review, And Dates It Marked No Game Are Open Again.')) run({ action: 'undoNight', day });
      }} />}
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
                {usage.history && <> · {metros.filter((m) => usage.history[m.id]?.lastSearch).length}/{metros.length} Ever</>}
              </p>
              <label>
                Search Area
                <select name="metro" required>
                  {metros.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.city}, {place.state}
                      {usage.history
                        ? ' · ' + (usage.history[place.id]?.lastSearch?.slice(0, 10) || 'Unsearched')
                        : ' · History Unavailable'}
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
                    <button type="button" onClick={() => review(place, url)}>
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
              <option value="text">Text Or ICS Calendar</option>
            </select>
          </label>
          <label>
            <input type="checkbox" required /> Collection And Republication Authorized For This Area
          </label>
          <button>Add Source</button>
        </fieldset>
      </form>
      <form ref={hostSent} onSubmit={(e) => {
        e.preventDefault();
        run({ ...Object.fromEntries(new FormData(e.currentTarget)), country: 'US', action: 'addHostSent', authorized: true }, 0);
      }}>
        <fieldset disabled={busy}>
          <legend>Add A Game A Host Sent Us</legend>
          <p>Use This When A Host Answers An Email With The Details. It Waits Below For Review. Never Type A Street Address Or A Phone Number.</p>
          {[['name', 'Name Of The Game', 80], ['city', 'City', 60], ['state', 'State', 30], ['game', 'What They Play', 40], ['stakes', 'Buy-In Or Free', 40], ['heard', 'Who Told Us, How And When', 300]].map(([k, label, max]) => (
            <label key={k}>{label}<input name={k} required maxLength={max} minLength={k === 'heard' ? 10 : 2} /></label>
          ))}
          <label>Day<select name="day" required defaultValue=""><option value="" disabled>Choose A Day</option>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label>Start Time<input name="time" type="time" required /></label>
          <label>How Often<select name="rate"><option value="weekly">Every Week</option><option value="biweekly">Every Other Week</option><option value="monthly">Every Month</option></select></label>
          <label>Time Zone<select name="timezone">{[['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label><input type="checkbox" required /> The Host Asked Us To List This Game</label>
          <button>Add For Review</button>
        </fieldset>
      </form>
      <form ref={found} onSubmit={(e) => {
        e.preventDefault();
        run({ ...Object.fromEntries(new FormData(e.currentTarget)), action: 'addFound' }, 0);
      }}>
        <fieldset disabled={busy}>
          <legend>Add A Public Game You Found</legend>
          <p>For A Bar, Lodge, League Or Public Group That Advertises Its Game. Type Only What Its Own Page Says. For A Private Host, Leave Phone And Email Empty.</p>
          <label>Kind<select name="kind" required defaultValue=""><option value="" disabled>Choose A Kind</option>{Object.entries({ bar_league: 'Bar League', bar: 'Bar Or Restaurant', vfw: 'VFW', legion: 'American Legion', elks: 'Elks', moose: 'Moose', eagles: 'Eagles', kofc: 'Knights Of Columbus', senior: 'Senior Center', community: 'Community Center', charity: 'Charity', home_group: 'Home Game Group', other_club: 'Another Club' }).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {[['organizer', 'Organizer', 80, true], ['venue_name', 'Venue', 60], ['city', 'City', 60, true], ['state', 'State', 30, true], ['cost', 'Cost Or Buy-In', 40], ['url', 'Page That Advertises The Game', 500, true], ['phone', 'Published Phone', 30], ['email', 'Published Email', 254], ['contact_proof', 'Page Where You Saw The Phone Or Email', 500]].map(([k, label, max, needed]) => (
            <label key={k}>{label}<input name={k} type={['url', 'contact_proof'].includes(k) ? 'url' : 'text'} required={Boolean(needed)} maxLength={max} /></label>
          ))}
          <label>Day<select name="day" defaultValue=""><option value="">No Fixed Day</option>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label>Start Time<input name="time" type="time" /></label>
          <label>How Often<select name="rate"><option value="weekly">Every Week</option><option value="biweekly">Every Other Week</option><option value="monthly">Every Month</option></select></label>
          <label>Week Of The Month<input name="which_week" maxLength={30} placeholder="2nd, Or 2nd And 4th" /></label>
          <label>Time Zone<select name="timezone" defaultValue="America/Chicago">{[['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <button>Add Found Game For Review</button>
        </fieldset>
      </form>
      {data && (
        <>
          <h3>Starter Sources</h3>
          <p>Public Calendars Organizers Publish Themselves. A Registered Source Is Previewed And Every Listing Is Reviewed Before Players See It.</p>
          {STARTER_SOURCES.map(({ organizer, evidence, venue, ...source }) => (
            <article key={source.url}>
              <strong>{organizer} · {source.city}, {source.state}</strong>
              <p>{evidence}</p>
              <p>{source.permission}</p>
              <p><a href={source.url} rel="noopener noreferrer nofollow" target="_blank">{source.url}</a></p>
              {data.sources.some((s) => s.url === source.url) ? <p>Registered</p> : (
                <button type="button" disabled={busy} onClick={() => {
                  if (window.confirm('Register ' + organizer + '? No Written Permission Is On File. Confirm Collection And Republication Are Authorized For This Area.')) {
                    run({ ...source, action: 'add', authorized: true }, 0);
                  }
                }}>
                  Register {organizer}
                </button>
              )}
            </article>
          ))}
          <GameDiscoveryMetrics metrics={data.metrics} />
          <h3>Player Suggestions {data.suggestions && '(' + data.suggestions.length + ')'}</h3>
          {!data.suggestions && <p>Suggestions Unavailable</p>}
          {data.suggestions?.map((item) => (
            <article key={item.id}>
              {item.unreadable ? <strong>Suggestion Could Not Be Verified</strong> : (
                <>
                  <strong>{item.type} · {item.city}, {item.state}</strong>
                  <p><a href={item.url} rel="noopener noreferrer nofollow" target="_blank">{item.url}</a></p>
                </>
              )}
              <small>{item.created_at}</small>
              {beside(item.id)}
              <div>
                {!item.unreadable && (
                  <button type="button" disabled={busy} onClick={() => review(
                    { city: item.city, state: item.state, country: 'US',
                      timezone: metros.find((m) => m.city.toLowerCase() === item.city.toLowerCase() && m.state === item.state)?.timezone },
                    item.url
                  )}>
                    Review For Registration
                  </button>
                )}{' '}
                {button('closeSuggestion', item.id, 'Close Suggestion', 'Close This Suggestion?')}
              </div>
            </article>
          ))}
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
              {beside(r.id)}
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
                {s.city}, {s.state} · {s.health?.label || (s.enabled ? 'Enabled' : 'Paused')}
              </strong>
              <p>
                {s.url} · {s.permission}
              </p>
              <p>
                {s.last_run || 'Never Run'} ·{' '}
                {s.failed
                  ? s.enabled ? 'Check Feed' : 'The Website’s Crawl Rules No Longer Allow This Address. Resume Only After They Change.'
                  : (s.accepted ?? 0) + ' Accepted · ' + (s.rejected ?? 0) + ' Skipped'}
              </p>
              {s.enabled && s.read_by === 'person' ? button('disable', s.id, 'Pause And Hide') : s.enabled ? (
                <>
                  {button('preview', s.id, 'Preview')}{' '}
                  {button(
                    'collect',
                    s.id,
                    'Collect',
                    'Refresh This Feed? Missing Listings Will Expire. An Empty Feed Keeps Them.'
                  )}{' '}
                  {button('disable', s.id, 'Pause And Hide')}
                </>
              ) : (
                button('enable', s.id, 'Resume', 'Restore Unexpired Approved Listings?')
              )}
              {beside(s.id)}
              {preview?.source === s.id && (
                <div>
                  <strong>Preview Only · {preview.rejected} Skipped</strong>
                  {preview.merged > 0 && (
                    <p role="alert">
                      {preview.merged} Skipped {preview.merged === 1 ? 'Ad Shares' : 'Ads Share'} A Title With Another Ad
                      But {preview.merged === 1 ? 'States' : 'State'} Different Stakes, Days Or Times. Ask The Source For Distinct Titles.
                    </p>
                  )}
                  {preview.games.map((g) => (
                    <p key={g.fingerprint}>
                      {[g.name, g.stakes, g.frequency, g.starts_at].filter(Boolean).join(' · ')}
                    </p>
                  ))}
                </div>
              )}
            </article>
          ))}
          <h3>Current Listings ({data.listings.length})</h3>
          {data.listings.map((g) => (
            <article key={g.id}>
              <strong>
                {g.name} · {g.state} · {g.stakes} · {g.frequency} {g.starts_at}
              </strong>
              <p>
                {g.pnm_game_sources?.url} · {g.status} · Expires {g.expires_at}
              </p>
              {[g.pnm_game_contacts].flat().filter(Boolean).map((c) => (
                <p key="contact">
                  {[c.organizer, c.phone, c.email, c.contact_url].filter(Boolean).join(' · ')} · Read {c.checked_on}{' '}
                  <a href={c.proof_url} rel="noopener noreferrer nofollow" target="_blank">Proof</a>
                  {c.address && ' · ' + c.address}
                  {c.other_phone && <strong> · Another Source Prints {c.other_phone}</strong>}{' '}
                  {button(c.logo_hidden ? 'showLogo' : 'hideLogo', g.id, c.logo_hidden ? 'Show Logo Again' : 'Remove Logo', c.logo_hidden ? undefined : 'Remove This Organizer’s Logo From Every Listing?')}
                </p>
              ))}
              {beside(g.id)}
              {g.status === 'review' && g.pnm_game_sources?.enabled && (
                <form
                  key={JSON.stringify(g.duplicates)}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (window.confirm('Confirm Current Game, Publication Rights, Local Eligibility, Privacy And No Duplicate?')) {
                      run({ action: 'publish', id: g.id, acknowledged: (g.duplicates || []).map((m) => m.id) });
                    }
                  }}
                >
                  {!g.duplicates && <p>Duplicate Check Unavailable. Publishing Will Check Again.</p>}
                  {g.duplicates?.length > 0 && (
                    <>
                      <p>Possible Duplicate Of {g.duplicates.length} Hosted {g.duplicates.length === 1 ? 'Game' : 'Games'}</p>
                      <ul>
                        {g.duplicates.map((m) => (
                          <li key={m.id}>
                            {[m.name, m.city + ', ' + m.state, m.game, m.stakes, m.certain && 'Same Game And Stakes'].filter(Boolean).join(' · ')}
                          </li>
                        ))}
                      </ul>
                      <label>
                        <input required type="checkbox" /> I Checked Each Match. This Is A Different Game.
                      </label>
                    </>
                  )}
                  <button disabled={busy}>Publish</button>
                </form>
              )}{' '}
              {button('remove', g.id, 'Suppress', 'Permanently Suppress This Import?')}
            </article>
          ))}
          <h3>Expired Listings ({data.expired.length})</h3>
          <p>Suppressed, Claimed And Finished Games Are Not Listed. A Renewed Listing Returns To Review.</p>
          {data.expired.map((g) => (
            <article key={g.id}>
              <strong>
                {[g.name, g.state, g.stakes, g.frequency, g.starts_at].filter(Boolean).join(' · ')}
              </strong>
              <p>
                {g.pnm_game_sources?.url} · Last Seen {g.last_seen_at} · Expired {g.expires_at}
              </p>
              {beside(g.id)}
              {g.pnm_game_sources?.enabled &&
                button('renew', g.id, 'Renew For Review', 'Confirm The Ad Is Still Current On Its Source?')}{' '}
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
              ![data.listings, data.sources, data.requests, data.expired, data.suggestions].some((rows) => rows?.length === 30)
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
