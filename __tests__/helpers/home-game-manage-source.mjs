// The Home Games manage page is a shell; each tab and dialog it opens is a file
// in src/components/home-games/manage. A contract about the console reads all
// of them, so moving code between these files never hides it from a test.
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
export const MANAGE_PAGE = 'pages/hub/commander/home-games/[id]/manage.js';
export const MANAGE_DIR = 'src/components/home-games/manage/';

export const manageParts = () => readdirSync(new URL(MANAGE_DIR, ROOT)).filter((f) => /\.jsx?$/.test(f)).sort().map((f) => MANAGE_DIR + f);
export const manageFiles = () => [MANAGE_PAGE, ...manageParts()];
export const readManageConsole = () => manageFiles().map((f) => readFileSync(new URL(f, ROOT), 'utf8')).join('\n');
