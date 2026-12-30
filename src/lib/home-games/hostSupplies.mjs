// Equipment and shopping quantities for one game night, by player count.
// Planning estimates only: the host changes the numbers to suit the room.
export const SEATS_PER_TABLE = 9;

export function supplyPlan(count) {
  const players = Number(count);
  if (!Number.isInteger(players) || players < 2 || players > 100) return null;
  const tables = Math.ceil(players / SEATS_PER_TABLE);
  return {
    players,
    tables,
    equipment: [
      ['Poker Tables', tables],
      ['Chairs, Including Two Spares', players + 2],
      ['Card Decks, Two Per Table And One Spare', tables * 2 + 1],
      ['Poker Chips, 75 Per Player', players * 75],
      ['Dealer Buttons', tables],
    ],
    shopping: [
      ['Large Pizzas, Three Slices Each', Math.ceil(players * 3 / 8)],
      ['Soft Drinks, Two Each', players * 2],
      ['Water Bottles, Two Each', players * 2],
      ['Snack Bags, One Per Four Players', Math.ceil(players / 4)],
      ['Pounds Of Ice, One Each', players],
      ['Plates And Cups', players],
      ['Napkins, Four Each', players * 4],
    ],
  };
}

export function supplyListText(plan) {
  if (!plan) return '';
  const lines = (rows) => rows.map(([item, quantity]) => `- ${quantity} · ${item}`);
  return [`Game Night List For ${plan.players} Players`, '', 'Equipment', ...lines(plan.equipment), '', 'Food And Drinks', ...lines(plan.shopping)].join('\n');
}

// One checklist per account and game, on this device only.
const storageKey = (account, game) => `hg.setup.v1:${account}:${game}`;

export function loadSetup(account, game, storage = globalThis.window?.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey(account, game)));
    return {
      done: Array.isArray(saved?.done) ? saved.done.filter((item) => typeof item === 'string').slice(0, 20) : [],
      players: Number.isInteger(saved?.players) ? saved.players : null,
    };
  } catch { return { done: [], players: null }; }
}

export function saveSetup(account, game, value, storage = globalThis.window?.localStorage) {
  try { storage.setItem(storageKey(account, game), JSON.stringify(value)); return true; } catch { return false; }
}
