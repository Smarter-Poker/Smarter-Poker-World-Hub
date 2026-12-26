/**
 * The HTTP side of Supabase, in front of a real PostgreSQL, for tests that run
 * a real route with the real client library.
 *
 *   /rest/v1   answered by PostgreSQL as service_role. A function is found by
 *              the names it is sent, so a wrong name fails here as it does in
 *              production (PGRST202).
 *   /auth/v1   the two admin calls, on the real auth tables. A soft delete does
 *              what Supabase Auth's does: the address, the phone, the metadata
 *              and the identities go, and deleted_at is set. This part is a
 *              copy of the service's behaviour, not the service.
 *   /storage/v1 list and remove, over a plain object of bucket -> file names.
 */
import { createServer } from 'node:http';

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => { if (!IDENT.test(name)) throw new Error(`not a plain name: ${name}`); return `"${name}"`; };

export async function startSupabaseGateway({ db, storage = {}, calls = [] }) {
  const asService = async (sql, params) => {
    await db.query('BEGIN');
    try {
      await db.query('SET LOCAL ROLE service_role');
      await db.query("SELECT set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true), set_config('request.jwt.claim.role', 'service_role', true)");
      const out = await db.query(sql, params);
      await db.query('COMMIT');
      return out.rows;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  };

  async function rpc(fn, args) {
    const names = Object.keys(args);
    // PostgREST's own rule: every name sent is a parameter, and every one left out has a default.
    const { rows } = await db.query(
      `SELECT a.n, format_type(p.proargtypes[a.i - 1], NULL) t FROM pg_proc p
         LEFT JOIN LATERAL unnest(p.proargnames[1:p.pronargs]) WITH ORDINALITY a(n, i) ON true
        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = $1
          AND $2::text[] <@ coalesce(p.proargnames[1:p.pronargs], '{}')
          AND NOT EXISTS (SELECT 1 FROM unnest(p.proargnames[1:p.pronargs - p.pronargdefaults]) r WHERE r <> ALL ($2::text[]))`, [fn, names]);
    if (!rows.length) return [404, { code: 'PGRST202', message: `Could not find the function public.${fn}(${names.join(', ')}) in the schema cache` }];
    const type = new Map(rows.map((r) => [r.n, r.t]));
    const list = names.map((n, i) => `${ident(n)} => $${i + 1}${type.has(n) ? `::${type.get(n)}` : ''}`).join(', ');
    const values = names.map((n) => (args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n]));
    try {
      const [row] = await asService(`SELECT to_jsonb(public.${ident(fn)}(${list})) AS answer`, values);
      return [200, row?.answer ?? null];
    } catch (error) {
      return [error.code === '42501' ? 403 : 400, { code: error.code, message: error.message }];
    }
  }

  async function table(name, method, url, body, single) {
    if (method === 'POST') {
      const row = Array.isArray(body) ? body[0] : body;
      const keys = Object.keys(row);
      await asService(`INSERT INTO public.${ident(name)} (${keys.map(ident)}) SELECT ${keys.map(ident)} FROM jsonb_populate_record(NULL::public.${ident(name)}, $1::jsonb)`, [JSON.stringify(row)]);
      return [201, null];
    }
    const where = []; const values = [];
    const changed = method === 'PATCH' ? Object.keys(body) : [];
    if (changed.length) values.push(JSON.stringify(body));
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
      if (!value.startsWith('eq.')) throw new Error(`filter not supported here: ${key}=${value}`);
      values.push(value.slice(3)); where.push(`${ident(key)}::text = $${values.length}`);
    }
    if (changed.length) {
      if (!where.length) throw new Error('an update without a filter');
      await asService(`UPDATE public.${ident(name)} t SET (${changed.map(ident)}) = (SELECT ${changed.length > 1 ? '' : 'ROW('}${changed.map((k) => `r.${ident(k)}`)}${changed.length > 1 ? '' : ')'} FROM jsonb_populate_record(NULL::public.${ident(name)}, $1::jsonb) r) WHERE ${where.join(' AND ')}`, values);
      return [204, null];
    }
    const columns = url.searchParams.get('select').split(',').map((c) => ident(c.trim()));
    const rows = await asService(`SELECT ${columns} FROM public.${ident(name)}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`, values);
    return single ? [rows.length ? 200 : 406, rows[0] ?? { code: 'PGRST116', details: 'The result contains 0 rows', message: 'no rows' }] : [200, rows];
  }

  async function auth(method, id, body) {
    if (method === 'DELETE') {
      if (body?.should_soft_delete !== true) return [400, { msg: 'only a soft delete is expected here' }];
      await db.query(`UPDATE auth.users SET email = encode(sha256(coalesce(email, '')::bytea), 'hex'), phone = NULL, raw_user_meta_data = '{}', deleted_at = now() WHERE id = $1`, [id]);
      await db.query('DELETE FROM auth.identities WHERE user_id = $1', [id]);
      return [200, {}];
    }
    const { rows } = await db.query(`SELECT u.id, u.email, u.created_at, (SELECT coalesce(jsonb_agg(jsonb_build_object('provider', i.provider, 'id', i.provider_id, 'user_id', i.user_id)), '[]') FROM auth.identities i WHERE i.user_id = u.id) AS identities FROM auth.users u WHERE u.id = $1`, [id]);
    return rows[0] ? [200, rows[0]] : [404, { msg: 'User not found' }];
  }

  function files(method, path, body) {
    const [, , bucket] = path;
    const names = storage[bucket] ?? [];
    if (method === 'POST') {
      const folder = `${body.prefix}/`;
      const here = names.filter((n) => n.startsWith(folder) && !n.slice(folder.length).includes('/') && n.slice(folder.length).startsWith(body.search ?? ''));
      return [200, here.slice(body.offset ?? 0, (body.offset ?? 0) + (body.limit ?? 100)).map((n) => ({ id: n, name: n.slice(folder.length) }))];
    }
    storage[bucket] = names.filter((n) => !body.prefixes.includes(n));
    return [200, body.prefixes.map((name) => ({ name }))];
  }

  let turn = Promise.resolve(); // one connection: one request at a time
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c)).on('end', () => {
      turn = turn.then(async () => {
        const url = new URL(req.url, 'http://gateway');
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
        const path = url.pathname.split('/').filter(Boolean).slice(2);
        calls.push(`${req.method} ${url.pathname}`);
        let answer;
        try {
          if (url.pathname.startsWith('/rest/v1/rpc/')) answer = await rpc(path[1], body ?? {});
          else if (url.pathname.startsWith('/rest/v1/')) answer = await table(path[0], req.method, url, body, /pgrst\.object/.test(req.headers.accept ?? ''));
          else if (url.pathname.startsWith('/auth/v1/admin/users/')) answer = await auth(req.method, path[2], body);
          else if (url.pathname.startsWith('/storage/v1/object/')) answer = files(req.method, req.method === 'POST' ? path : ['object', '', path[1]], body);
          else answer = [404, { message: `not served here: ${url.pathname}` }];
        } catch (error) { answer = [500, { code: error.code, message: error.message }]; }
        res.writeHead(answer[0], { 'content-type': 'application/json' });
        res.end(answer[1] === null && [201, 204].includes(answer[0]) ? '' : JSON.stringify(answer[1]));
      });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
