import React from 'react';
import { AlertCircle } from 'lucide-react';
import { ExportEverything } from '../HostTools';

/** Owner only: archive, export everything, then delete. */
export default function DangerZone({ id, current, deleteError, handleDeleteGroup, onSetActive, requestAction }) {
  return (
    <div className="cmd-panel border border-[#EF4444]/30 p-6">
      <h3 className="font-semibold text-[#EF4444] mb-4">Danger Zone</h3>
      {onSetActive && (
        <div className="mb-5 pb-5 border-b border-[#445E77]">
          <p className="text-sm text-[#9FB3C8] mb-3">{current?.is_active === false ? 'This Group Is Archived And Hidden From Players. Reactivate It To Resume Hosting Games.' : 'Archiving Cancels Open Upcoming Games And Hides The Group While Preserving Past History And Members.'}</p>
          <button type="button" onClick={() => requestAction({
              eyebrow: 'Group Lifecycle', title: current?.is_active === false ? 'Reactivate This Group?' : 'Archive This Group?',
              message: current?.is_active === false ? 'Approved Members Will See The Group Again. Schedule A New Game When You Are Ready.' : 'All Open Scheduled Games Will Be Cancelled And Members Notified. Historical Records Stay Saved For Reactivation.',
              confirmLabel: current?.is_active === false ? 'Reactivate Group' : 'Archive Group',
              destructive: current?.is_active !== false, action: () => onSetActive(current?.is_active === false),
            })} className="px-4 min-h-[44px] bg-[#132240] text-[#86DAFF] border border-[#86DAFF]/40 font-medium rounded-lg hover:bg-[#1E3A5F]">
            {current?.is_active === false ? 'Reactivate Group' : 'Archive Group'}
          </button>
        </div>
      )}
      <p className="text-sm text-[#9FB3C8] mb-4">Once You Delete A Group, There Is No Going Back. All Scheduled Games And Member Data Will Be Permanently Removed.</p>
      <div className="mb-4"><ExportEverything groupId={id} groupName={current.name} /></div>
      <button onClick={() => requestAction({
          eyebrow: 'Danger Zone', title: 'Delete This Group?',
          message: 'All Scheduled Games And Member Data Will Be Permanently Removed. This Action Cannot Be Undone.',
          confirmLabel: 'Delete Group', destructive: true, action: handleDeleteGroup,
        })} className="px-4 py-2 bg-[#EF4444] text-white font-medium rounded-lg hover:bg-[#DC2626]">
        Delete Group
      </button>
      {deleteError && <div className="mt-3 flex items-center gap-2 text-sm text-[#EF4444]"><AlertCircle className="w-4 h-4 flex-shrink-0" /><span>{deleteError}</span></div>}
    </div>
  );
}
