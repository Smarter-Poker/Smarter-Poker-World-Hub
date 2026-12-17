/** Only an explicit, freshly quoted POST may confirm a game. */
import { createPvpRoute } from '../../../../src/lib/trivia/pvpApiHandler';
import { serviceClient } from '../tournament-lifecycle';

export default createPvpRoute('runback', { serviceClient });
