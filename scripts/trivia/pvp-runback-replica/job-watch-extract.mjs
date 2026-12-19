// The Nightly health body this repository last wrote out in full.
import { readFileSync } from 'node:fs';
const sql = readFileSync(new URL('../../../supabase/migrations/20261124052600_trivia_tournament_health_activation_window.sql', import.meta.url), 'utf8');
const start = sql.search(/CREATE (?:OR REPLACE )?FUNCTION public\.trivia_tournament_health_v1\(/);
const rest = sql.slice(start);
const tag = rest.match(/\bAS (\$[a-zA-Z_]*\$)/)?.[1];
const end = rest.indexOf(`${tag};`);
if (start < 0 || !tag || end < 0) throw new Error('Missing trivia_tournament_health_v1');
console.log(rest.slice(0, end + tag.length + 1));
