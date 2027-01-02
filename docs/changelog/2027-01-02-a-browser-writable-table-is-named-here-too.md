# A table the browser can write is named here too (January 2, 2027)

On January 2 a few tables that decide something for a player turned out to be writable by that player. Club Arena now keeps a list of every table a browser can write, and a law that refuses a new one nobody named. It reads Club Arena's migrations only. Migrations here open tables in the same database, so the same law now reads them too.

- `scripts/ci/browser-writable-tables.json` is a byte copy. It is edited in Club Arena and copied here.
- `__tests__/a-new-browser-writable-table-is-named.law.test.mjs` refuses a migration newer than January 2 that opens a table the list does not name, or that pays somebody from a table a player writes.
- The four-hourly `live-schema` job in `hub-live-check.yml` compares the copy with Club Arena's and raises its issue when they differ or the original cannot be read.
