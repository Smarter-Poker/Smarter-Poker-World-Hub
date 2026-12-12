/* Runs in the browser before the app (Next.js instrumentation-client).

   Vercel BotID: signs the requests listed in BOT_PROTECTED_ROUTES so the
   server can tell a person from a script without showing anyone a puzzle.
   Its script and proxy are same-origin (next.config.js withBotId), so the
   enforced script-src 'self' already allows them.
   src/lib/security/frontDoor.mjs explains the front door.  */
import { initBotId } from 'botid/client/core';
import { BOT_PROTECTED_ROUTES } from './src/lib/security/frontDoor.mjs';

initBotId({ protect: BOT_PROTECTED_ROUTES.map((route) => ({ ...route })) });
