import { useId } from 'react';
import { TriviaGlassAction } from '../console/TriviaConsole';

/**
 * Spectator controls for a player whose run is over (or who never entered):
 * pick anyone still in the bracket to follow, and a prompt to watch the final
 * once it is live. Both are in-page only; they send nothing to the server.
 */
export default function FollowPlayerPicker({
    candidates = [],
    followedKey = '',
    onFollow,
    showWatchFinal = false,
    onWatchFinal = null,
    onDismissWatchFinal = null,
}) {
    const selectId = useId();
    const hasCandidates = candidates.length > 0 && typeof onFollow === 'function';
    if (!hasCandidates && !showWatchFinal) return null;
    return (
        <div className="tt-follow" data-follow-player-picker="true">
            {showWatchFinal ? (
                <div className="tt-follow__final" role="status" data-watch-final-prompt="true">
                    <strong className="tc-ink--green">The Championship Final Is Live</strong>
                    <div className="tt-actions">
                        {typeof onWatchFinal === 'function' ? <TriviaGlassAction label="Watch Final" ink="green" onClick={onWatchFinal} /> : null}
                        {typeof onDismissWatchFinal === 'function' ? <TriviaGlassAction label="Not Now" onClick={onDismissWatchFinal} /> : null}
                    </div>
                </div>
            ) : null}
            {hasCandidates ? (
                <label className="tt-search tt-follow__pick" htmlFor={selectId}>
                    <span>Follow A Player Still In The Bracket</span>
                    <select
                        id={selectId}
                        value={candidates.some(candidate => candidate.id === followedKey) ? followedKey : ''}
                        onChange={event => onFollow(event.target.value)}
                    >
                        <option value="">No One Followed</option>
                        {candidates.map(candidate => (
                            <option key={candidate.id} value={candidate.id} data-preserve-case="true">
                                {candidate.name} ({candidate.roundLabel})
                            </option>
                        ))}
                    </select>
                </label>
            ) : null}
        </div>
    );
}
