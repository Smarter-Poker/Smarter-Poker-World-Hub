import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  addHostSent,
  expiredListings,
  isId,
  refreshSource,
  renewListing,
  sourceFailure,
  sourceInput,
} from '../../../src/lib/home-games/importServer.mjs';
import { addFoundGame, addNewTowns } from '../../../src/lib/home-games/foundGames.mjs';
import { allAcknowledged, findDuplicates } from '../../../src/lib/home-games/importDuplicates.mjs';
import {
  discoveryCoverage,
  searchHistory,
  sourceHealth,
} from '../../../src/lib/home-games/discoveryCoverage.mjs';
import { closeSuggestion, openSuggestions } from '../../../src/lib/home-games/gameSuggestion.mjs';

import { searchMetro, searchStatus } from '../../../src/lib/home-games/metroSearchServer.mjs';

export const config = { maxDuration: 60 };

async function read(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
async function one(query) {
  const result = await read(query);
  if (!result) throw Error('Record Unavailable');
  return result;
}
async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (code, error) => res.status(code).json({ success: false, error });
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  try {
    const db = getServiceSupabase();
    if (req.method === 'GET') {
      const page = Number(req.query.page || 0);
      if (!Number.isSafeInteger(page) || page < 0 || page > 10000) return fail(400, 'Invalid Page');
      const start = page * 30;
      if (req.query.view === 'coverage') {
        return res.status(200).json({ success: true, coverage: await discoveryCoverage(db) });
      }
      if (req.query.view === 'scorecard') {
        return res.status(200).json({ success: true, scorecard: await read(db.rpc('pnm_game_scorecard')) });
      }
      if (req.query.view === 'night') {
        if (!/^\d{4}-\d\d-\d\d$/.test(req.query.day || '')) return fail(400, 'Choose A Night');
        return res.status(200).json({ success: true, changes: await read(db.rpc('pnm_game_nightly_changes', { p_day: req.query.day })) });
      }
      const [sources, listings, requests, metrics, expired, suggestions] = await Promise.all([
        read(
          db
            .from('pnm_game_sources')
            .select('*')
            .order('enabled', { ascending: false })
            .order('failed', { ascending: false })
            .order('last_run', { ascending: true, nullsFirst: true })
            .order('id')
            .range(start, start + 29)
        ),
        read(
          db
            .from('pnm_game_imports')
            .select('*,pnm_game_sources(url,enabled),pnm_game_contacts(organizer,kind,phone,email,contact_url,proof_url,checked_on,address,other_phone,logo_hidden),pnm_game_votes(vote)')
            .in('status', ['review', 'published'])
            .gt('expires_at', new Date().toISOString())
            .order('first_seen_at', { ascending: false })
            .order('id')
            .range(start, start + 29)
        ),
        read(
          db
            .from('pnm_game_requests')
            .select('*,pnm_game_imports(name,city,state,status,pnm_game_sources(url))')
            .is('resolved_at', null)
            .order('created_at')
            .range(start, start + 29)
        ),
        read(db.rpc('pnm_game_metrics')),
        expiredListings(db, start),
        // Support tickets are another system. Its outage must not hide feeds.
        openSuggestions(db, start).catch(() => null),
      ]);
      const review = listings.filter((row) => row.status === 'review');
      const matches = await findDuplicates(db, review).catch(() => null);
      return res.status(200).json({
        success: true,
        sources: sources
          .map((row) => ({ ...row, health: sourceHealth(row) }))
          .sort((a, b) => a.health.rank - b.health.rank),
        listings: listings.map((row) =>
          row.status === 'review' ? { ...row, duplicates: matches?.get(row.id) || null } : row
        ),
        requests,
        metrics,
        expired,
        suggestions,
      });
    }
    if (req.method !== 'POST') return fail(405, 'Method Not Allowed');
    const actor = req.adminSecondFactor?.userId;
    if (!isId(actor)) return fail(403, 'Admin Required');
    const { action, id, group } = req.body || {};
    if (action === 'searchStatus') {
      return res.status(200).json({
        success: true,
        ...(await searchStatus(db)),
        history: await searchHistory(db).catch(() => null),
      });
    }
    if (action === 'undoNight') {
      const day = String(req.body.day || '');
      if (!/^\d{4}-\d\d-\d\d$/.test(day)) return fail(400, 'Choose A Night');
      const done = await read(db.rpc('pnm_game_nightly_undo', { p_day: day }));
      return res.status(200).json({ success: true, undone: done, scorecard: await read(db.rpc('pnm_game_scorecard')) });
    }
    if (action === 'searchMetro') {
      const search = await searchMetro(db, actor, req.body);
      if (search.error) return fail(search.code, search.error);
      return res.status(200).json({ success: true, search });
    }
    if (action === 'add') {
      const row = sourceInput(req.body, actor);
      if (!row) return fail(400, 'Check Source Permission, Area And Time Zone');
      await one(db.from('pnm_game_sources').insert(row).select('id').maybeSingle());
    } else if (action === 'addHostSent') {
      const added = await addHostSent(db, req.body, actor);
      if (added.error) return fail(400, added.error);
    } else if (action === 'addFound') {
      const added = await addFoundGame(db, req.body, actor);
      if (added.error) return fail(400, added.error);
      // Placed now, not tonight. The daily job tries again if the lookup is down.
      await addNewTowns(db).catch(() => null);
    } else if (!isId(id)) return fail(400, 'Invalid ID');
    else if (action === 'collect' || action === 'preview') {
      const source = await one(
        db.from('pnm_game_sources').select('*').eq('id', id).eq('enabled', true).maybeSingle()
      );
      if (action === 'preview') {
        const { collectHomeGames } = await import('../../../src/lib/home-games/collector.mjs');
        return res.status(200).json({ success: true, preview: await collectHomeGames(source) });
      }
      const count = await refreshSource(db, source);
      return res.status(200).json({ success: true, count });
    } else if (['enable', 'disable'].includes(action)) {
      await one(
        db
          .from('pnm_game_sources')
          .update(action === 'enable' ? { enabled: true } : { enabled: false, failed: false })
          .eq('id', id)
          .select('id')
          .maybeSingle()
      );
    } else if (['hideLogo', 'showLogo'].includes(action)) {
      // One organizer, every bar it runs: a league that asks is never asked twice.
      const { organizer } = await one(db.from('pnm_game_contacts').select('organizer').eq('listing_id', id).maybeSingle());
      await read(db.from('pnm_game_contacts').update({ logo_hidden: action === 'hideLogo' }).eq('organizer', organizer));
    } else if (action === 'renew') {
      if (!(await renewListing(db, id)))
        return fail(409, 'Only An Expired Listing That Has Not Been Suppressed, Claimed Or Finished Can Be Renewed.');
    } else if (action === 'closeSuggestion') {
      if (!(await closeSuggestion(db, id))) return fail(409, 'This Suggestion Is Already Closed.');
    } else if (['publish', 'remove'].includes(action)) {
      if (action === 'publish') {
        const listing = await read(
          db.from('pnm_game_imports').select('id,city,state,game_type,stakes').eq('id', id).maybeSingle()
        );
        if (!listing) return fail(404, 'Listing Unavailable');
        const duplicates = (await findDuplicates(db, [listing])).get(id);
        if (!allAcknowledged(duplicates, req.body.acknowledged))
          return res.status(409).json({
            success: false,
            error: 'This May Already Be A Hosted Game. Check Each Match, Then Publish Again.',
            duplicates,
          });
      }
      let update = db
        .from('pnm_game_imports')
        .update({
          status: action === 'publish' ? 'published' : 'suppressed',
          reviewed_by: actor,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (action === 'publish')
        update = update.eq('status', 'review').gt('expires_at', new Date().toISOString());
      else update = update.in('status', ['review', 'published']);
      await one(update.select('id').maybeSingle());
    } else if (['dismiss', 'suppress', 'claim'].includes(action)) {
      if (action === 'claim' && !isId(group)) return fail(400, 'Enter A Group ID');
      await read(
        db.rpc('pnm_game_resolve', {
          p_request: id,
          p_admin: actor,
          p_outcome: action,
          p_group: action === 'claim' ? group : null,
        })
      );
    } else return fail(400, 'Unknown Action');
    return res.status(200).json({ success: true });
  } catch (error) {
    console.warn('[game-discovery]', error?.code || 'Unavailable');
    const reason = /^The Nightly Job Is Still Running/.test(error?.message || '') ? error.message : sourceFailure(error);
    return fail(
      409,
      reason || 'Operation Unconfirmed. Refresh And Check Source, Ownership Or Current Status.'
    );
  }
}
export default withAdminSecondFactor(handler);
