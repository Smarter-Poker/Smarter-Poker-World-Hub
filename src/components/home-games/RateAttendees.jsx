import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import RateGame from './RateGame';
import { attendeesToRate, ratingOpen } from '../../lib/home-games/reputation.mjs';

// Host side of post-game ratings: every account that held a seat at a
// completed game, never guests and never the host themself.
export default function RateAttendees({ game, userId, db = supabase }) {
  const [people, setPeople] = useState(null);
  const open = ratingOpen(game);
  useEffect(() => {
    let live = true;
    if (!open || !game?.id) return undefined;
    db.rpc('rpc_hg_list_tables_and_reservations', { p_game_id: game.id })
      .then(({ data, error }) => { if (live) setPeople(error ? [] : attendeesToRate(data, userId)); })
      .catch(() => live && setPeople([]));
    return () => { live = false; };
  }, [open, game?.id, userId, db]);
  if (!open || !people?.length) return null;
  return <RateGame gameId={game.id} people={people} title="Rate Your Players" db={db} />;
}
