import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sourceInput, isId, refreshSource } from '../../../src/lib/home-games/importServer.mjs';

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
      const [sources, listings, requests, metrics] = await Promise.all([
        read(
          db
            .from('pnm_game_sources')
            .select('*')
            .order('created_at', { ascending: false })
            .range(start, start + 29)
        ),
        read(
          db
            .from('pnm_game_imports')
            .select('*,pnm_game_sources(url,enabled)')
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
      ]);
      return res.status(200).json({ success: true, sources, listings, requests, metrics });
    }
    if (req.method !== 'POST') return fail(405, 'Method Not Allowed');
    const actor = req.adminSecondFactor?.userId;
    if (!isId(actor)) return fail(403, 'Admin Required');
    const { action, id, group } = req.body || {};
    if (action === 'searchStatus') {
      return res.status(200).json({ success: true, ...(await searchStatus(db)) });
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
          .update({ enabled: action === 'enable' })
          .eq('id', id)
          .select('id')
          .maybeSingle()
      );
    } else if (['publish', 'remove'].includes(action)) {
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
    return fail(
      409,
      'Operation Unconfirmed. Refresh And Check Source, Ownership Or Current Status.'
    );
  }
}
export default withAdminSecondFactor(handler);
