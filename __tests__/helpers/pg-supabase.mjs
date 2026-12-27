/**
 * The few supabase-js calls the offerwall server code makes, answered by a real
 * PostgreSQL as service_role, for tests that run a real route.
 */
import pg from 'pg';

const NAME = /^[a-z_][a-z0-9_]*$/;
const quoted = (name) => { if (!NAME.test(name)) throw new Error(`not a plain name: ${name}`); return `"${name}"`; };
const list = (names) => names.split(',').map((name) => quoted(name.trim())).join(', ');

export async function connectAsService(t, port) {
  const client = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
  // The server is stopped under the connection when the test ends.
  client.on('error', () => {});
  // jsonb and timestamps the way PostgREST sends them.
  client.setTypeParser(1184, (text) => new Date(text).toISOString());
  client.setTypeParser(1082, (text) => text);
  await client.connect();
  t.after(() => client.end().catch(() => {}));
  // As Supabase has it: the server role is not held by row level security.
  await client.query('ALTER ROLE service_role BYPASSRLS');
  await client.query('SET ROLE service_role');

  let turn = Promise.resolve(); // one connection: one statement at a time
  const ask = (sql, values) => {
    turn = turn.then(() => client.query(sql, values)).then(
      ({ rows }) => ({ data: rows, error: null }),
      (error) => ({ data: null, error: { code: error.code, message: error.message } }),
    );
    return turn;
  };

  function from(table) {
    const values = [];
    const where = [];
    const bind = (value) => { values.push(value); return `$${values.length}`; };
    let columns = null;
    let write = null;
    let tail = '';
    const filter = (op) => (name, value) => { where.push(`${quoted(name)} ${op} ${bind(value)}`); return query; };
    const run = async () => {
      const cond = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const target = `public.${quoted(table)}`;
      if (!write) return ask(`SELECT ${list(columns)} FROM ${target}${cond}${tail}`, values);
      const keys = Object.keys(write.row);
      const row = bind(JSON.stringify(write.row));
      const source = `SELECT ${keys.map((key) => `r.${quoted(key)}`).join(', ')} FROM jsonb_populate_record(NULL::${target}, ${row}::jsonb) r`;
      const back = columns ? ` RETURNING ${list(columns)}` : '';
      const answer = await ask(write.kind === 'update'
        ? `UPDATE ${target} SET (${keys.map(quoted).join(', ')}) = ROW(${keys.map((key) => `(SELECT x.${quoted(key)} FROM (${source}) x)`).join(', ')})${cond}${back}`
        : `INSERT INTO ${target} (${keys.map(quoted).join(', ')}) ${source}${write.conflict ? ` ON CONFLICT (${list(write.conflict)}) DO NOTHING` : ''}${back}`, values);
      return columns ? answer : { ...answer, data: null };
    };
    const query = {
      select: (names) => { columns = names; return query; },
      eq: filter('='), gt: filter('>'), gte: filter('>='), lt: filter('<'), lte: filter('<='),
      is: (name, value) => { if (value !== null) throw new Error('only is null'); where.push(`${quoted(name)} IS NULL`); return query; },
      in: (name, items) => { where.push(`${quoted(name)}::text = ANY (${bind(items.map(String))}::text[])`); return query; },
      order: (name, { ascending = true } = {}) => { tail += `${tail.includes('ORDER BY') ? ',' : ' ORDER BY'} ${quoted(name)} ${ascending ? 'ASC' : 'DESC'}`; return query; },
      limit: (count) => { tail += ` LIMIT ${Number(count)}`; return query; },
      range: (first, last) => { tail += ` LIMIT ${Number(last) - Number(first) + 1} OFFSET ${Number(first)}`; return query; },
      insert: (row) => { write = { kind: 'insert', row }; return query; },
      update: (row) => { write = { kind: 'update', row }; return query; },
      upsert: (row, { onConflict }) => { write = { kind: 'insert', row, conflict: onConflict }; return query; },
      maybeSingle: async () => {
        const { data, error } = await run();
        if (!error && data?.length > 1) return { data: null, error: { code: 'PGRST116', message: 'more than one row' } };
        return { data: data?.[0] || null, error };
      },
      then: (done, fail) => run().then(done, fail),
    };
    return query;
  }

  return {
    from,
    async rpc(name, args) {
      const names = Object.keys(args);
      const { data, error } = await ask(
        `SELECT to_jsonb(public.${quoted(name)}(${names.map((key, i) => `${quoted(key)} => $${i + 1}`).join(', ')})) AS answer`,
        names.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])),
      );
      return { data: error ? null : data[0].answer, error };
    },
  };
}
