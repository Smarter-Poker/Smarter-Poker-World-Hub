/** Only an explicit, freshly quoted POST may confirm a game. */
import { createPvpRoute } from '../../../../src/lib/trivia/pvpApiHandler';
import { serviceClient } from '../tournament-lifecycle';

// Leave room for authentication and response delivery around the 18s RPC.
export const config = { maxDuration: 30 };
export default createPvpRoute('runback', { serviceClient });
