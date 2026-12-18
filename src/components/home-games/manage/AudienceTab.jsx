import { Heart } from 'lucide-react';

export default function AudienceTab({ saves }) {
  return (
    <div className="space-y-4">
      <div className="cmd-panel">
        <div className="p-4 border-b border-[#445E77]">
          <h3 className="font-semibold text-white">
            Saves / Favorites ({saves.length})
          </h3>
          <p className="text-sm text-[#9FB3C8] mt-1">Users Who Tapped The Heart Button On Your Home Game.</p>
        </div>
        {saves.length === 0 ? (
          <div className="p-8 text-center">
            <Heart className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
            <p className="text-[#9FB3C8]">No Saves Yet</p>
            <p className="text-sm text-[#8FA6BE] mt-1">
              When Players Find And Heart Your Game On Poker Near Me, They Appear Here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#445E77]">
            {saves.map((saveItem) => {
              const profile = saveItem.profiles || {};
              return (
                <div key={saveItem.id} className="flex items-center gap-3 p-4">
                  <div className="w-10 h-10 rounded-full bg-[#EF4444]/10 flex items-center justify-center overflow-hidden">
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <Heart className="w-5 h-5 text-[#EF4444]" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-white">{profile.display_name || 'Anonymous Poker Player'}</p>
                    <p className="text-sm text-[#9FB3C8]">
                      Saved On {new Date(saveItem.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  );
}
