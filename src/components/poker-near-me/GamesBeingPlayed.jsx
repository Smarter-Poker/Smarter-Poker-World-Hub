/**
 * Which cash games are being played now, most tables first. Counted from the same feed as the
 * table count at the top of the page.
 */
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';

/** Tables for each game over every room, most first. */
export function gamesByTables(rooms) {
  const games = new Map();
  for (const room of rooms || []) {
    if (room.is_stale) continue;
    for (const game of room.games || []) {
      const tables = Number(game.tables_running) || 0;
      if (!tables) continue;
      const name = game.canonical?.canonicalLabel || game.game;
      const row = games.get(name) || { name, tables: 0, rooms: 0 };
      row.tables += tables; row.rooms += 1;
      games.set(name, row);
    }
  }
  return [...games.values()].sort((a, b) => b.tables - a.tables || a.name.localeCompare(b.name));
}

const count = (number, one) => `${number.toLocaleString('en-US')} ${one}${number === 1 ? '' : 's'}`;

export default function GamesBeingPlayed({ rooms = null, estimated = true, failed = false }) {
  const games = gamesByTables(rooms);
  const most = games[0]?.tables || 1;
  return (
    <PokerNearMePanelShell as="section" className="games-being-played pnm-console-tool" bodyClassName="pnm-console-tool__body" aria-labelledby="pnm-games-played-title">
      <div className="pah-header">
        <PokerNearMeConsoleIcon name="live-games" className="pnm-console-tool__header-icon" />
        <div className="pah-heading">
          <h3 id="pnm-games-played-title">Games Being Played Now</h3>
          {games.length > 0 && <div className="pah-observed-days">{estimated ? 'Estimated From Each Room\u2019s Usual Games, Hours And Day' : 'Reported By Rooms, With Estimates Where A Room Does Not Report'}</div>}
        </div>
      </div>
      {!games.length && (
        <div className="pah-state" role="status">
          {failed ? 'Table Counts Could Not Load. Please Try Again Shortly.' : rooms ? 'No Cash Games Are Expected At This Hour.' : 'Counting Tables…'}
        </div>
      )}
      <ol className="gbp-list">
        {games.slice(0, 12).map((game) => (
          <li key={game.name}>
            <strong>{game.name}</strong>
            <span>{estimated ? 'About ' : ''}{count(game.tables, 'Table')} At {count(game.rooms, 'Room')}</span>
            <i aria-hidden="true"><b style={{ width: `${Math.round((game.tables / most) * 100)}%` }} /></i>
          </li>
        ))}
      </ol>
    </PokerNearMePanelShell>
  );
}
