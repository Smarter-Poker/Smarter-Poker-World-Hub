import { Plus, Trophy } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { supabase } from '../../../lib/supabase';
import { hostErrorMessage } from '../../../lib/home-games/hostErrors.mjs';
import TournamentList from '../TournamentList';

// Dan-fix/tournament-buildout: Add / Edit / Cancel for tournament events.
// Tournaments persist as commander_home_games rows with format='tournament';
// the backing RPCs are rpc_hg_create_tournament + rpc_hg_update_tournament +
// cancel_home_game. The page's Realtime listener already subscribes to
// commander_home_games changes so the list refreshes after each mutation
// without an explicit refetch.
export default function TournamentsTab({ tournaments, unread, currentUserId, setTournamentModal, fetchData }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Tournaments</h2>
          <p className="text-sm text-[#9FB3C8] mt-0.5">
            {tournaments.filter((t) => t.status === 'scheduled').length} Upcoming
            {tournaments.filter((t) => t.status === 'cancelled').length > 0 &&
              ` · ${tournaments.filter((t) => t.status === 'cancelled').length} Cancelled`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTournamentModal({ open: true, mode: 'create', target: null })}
          className="cmd-btn cmd-btn-primary min-h-[44px] px-4 flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add Tournament
        </button>
      </div>

      {unread && (
        <div role="alert" className="cmd-panel p-4 flex flex-wrap items-center gap-3 text-white">
          {tournaments.length === 0 ? 'Could Not Load Tournaments' : 'Could Not Refresh. This List May Have Changed.'}
          <button type="button" className="cmd-btn cmd-btn-secondary" onClick={() => fetchData()}>Try Again</button>
        </div>
      )}
      {unread && tournaments.length === 0 ? null : tournaments.length === 0 ? (
        <div className="cmd-panel p-8 text-center">
          <Trophy className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
          <p className="text-[#9FB3C8]">No Tournaments Scheduled</p>
          <p className="text-xs text-[#9FB3C8] mt-1">
            Tournaments Inherit The RSVP And Seat-Reservation Systems Automatically Once Created.
          </p>
          <button
            type="button"
            onClick={() => setTournamentModal({ open: true, mode: 'create', target: null })}
            className="mt-4 cmd-btn cmd-btn-primary"
          >
            Schedule A Tournament
          </button>
        </div>
      ) : (
        <TournamentList
          tournaments={tournaments}
          mode="host"
          showTitle={false}
          onEdit={(t) => setTournamentModal({ open: true, mode: 'edit', target: t })}
          onCancel={async (t) => {
            try {
              const { error: cancelErr } = await supabase.rpc('cancel_home_game', {
                p_game_id: t.id,
                p_caller_user_id: currentUserId,
                p_reason: 'Cancelled by host from manage page',
              });
              if (cancelErr) throw cancelErr;
              toast.success(`"${t.name}" Cancelled`);
              // Refresh via fetchData (Realtime should also fire, but
              // explicit refetch avoids any race on the toast → render).
              fetchData();
            } catch (ex) {
              toast.error(hostErrorMessage(ex, 'Could Not Cancel This Tournament. Try Again.'));
            }
          }}
        />
      )}
    </div>
  );
}
