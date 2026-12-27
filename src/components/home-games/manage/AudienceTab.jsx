import FollowRequests from './FollowRequests';
import { Heart } from 'lucide-react';
import { safeImageUrl } from '../../../lib/security/imageHosts.js';

// `total` counts everybody who saved the game. `savers` names only members and
// followers; the rest have not told this host who they are.
export default function AudienceTab({ socialPageId, ...props }) {
  return <>
    {socialPageId && <FollowRequests key={socialPageId} pageId={socialPageId} />}
    <GroupSaves {...props} />
  </>;
}

function GroupSaves({ audience, unread, fetchData }) {
  const { total, savers } = audience;
  const others = total - savers.length;
  if (unread && total === 0) {
    return (
      <div role="alert" className="cmd-panel p-5 flex flex-wrap items-center gap-3 text-white">
        Could Not Load Who Saved This Game
        <button type="button" className="cmd-btn cmd-btn-secondary" onClick={() => fetchData()}>Try Again</button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="cmd-panel">
        <div className="p-4 border-b border-[#445E77]">
          <h3 className="font-semibold text-white">
            Saves / Favorites ({total.toLocaleString()})
          </h3>
          <p className="text-sm text-[#9FB3C8] mt-1">Users Who Tapped The Heart Button On Your Home Game.</p>
          {unread && <p role="status" className="text-sm text-[#DCEBFA] mt-1">Could Not Refresh. This List May Have Changed.</p>}
        </div>
        {total === 0 ? (
          <div className="p-8 text-center">
            <Heart className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
            <p className="text-[#9FB3C8]">No Saves Yet</p>
            <p className="text-sm text-[#8FA6BE] mt-1">
              When Players Find And Heart Your Game On Poker Near Me, They Appear Here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#445E77]">
            {savers.map((saveItem) => {
              return (
                <div key={saveItem.user_id} className="flex items-center gap-3 p-4">
                  <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center overflow-hidden">
                    {safeImageUrl(saveItem.avatar_url) ? (
                      <img src={safeImageUrl(saveItem.avatar_url)} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <Heart className="w-5 h-5 text-[#22D3EE]" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-white">{saveItem.display_name || 'Player'}</p>
                    <p className="text-sm text-[#9FB3C8]">
                      Saved On {new Date(saveItem.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              )
            })}
            {others > 0 && (
              <p className="p-4 text-sm text-[#9FB3C8]">
                {savers.length > 0 ? 'And ' : ''}{others.toLocaleString()} {savers.length > 0 ? (others === 1 ? 'Other Who Has' : 'Others Who Have') : (others === 1 ? 'Player Who Has' : 'Players Who Have')} Not Joined Or Followed
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
