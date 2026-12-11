import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { authedFetch, getAuthUser } from '../../../lib/authUtils';
import {
  clearOtherCourse2Accounts,
  saveCourse2UnitOffline,
  verifiedCourse2Unit,
} from '../../../lib/academy/course2OfflinePack.mjs';

/**
 * Save For Offline for one Course 2 unit, the same control as a Course 1
 * chapter's. Loaded only when the unit is open, so the reader page carries
 * none of the download code. A receipt that no longer verifies reads as not
 * saved, and one tap saves the unit again.
 */
export default function Course2OfflineSave({ unit, userId }) {
  const [ready, setReady] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setReady(null);
    void clearOtherCourse2Accounts(userId).catch(() => {}).then(() => verifiedCourse2Unit(unit.id, userId))
      .then((receipt) => { if (active) setReady(receipt || null); });
    return () => { active = false; };
  }, [unit.id, userId]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setNotice('');
    try {
      const receipt = await saveCourse2UnitOffline({ unitId: unit.id, userId, fetchUnit: (path) => authedFetch(path) });
      if (getAuthUser()?.id !== userId) return;
      setReady(receipt);
      setNotice(`Saved Unit ${unit.letter} Offline (${receipt.lessonCount} Lessons Ready For Commute / Flight Mode).`);
    } catch (error) {
      setNotice((error?.message || 'The Unit Download Was Interrupted') + '. Reconnect And Retry To Finish Missing Files.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-academy-course2-offline={unit.id} style={{ display: 'grid', gap: 6, justifyItems: 'start' }}>
      <button type="button" className="sd-button" disabled={saving} onClick={save}
        style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Download size={16} aria-hidden="true" />
        {saving ? 'Saving...' : ready ? `Offline Ready (${ready.lessonCount} Lessons)` : `Save Unit ${unit.letter} Offline`}
      </button>
      {notice && <p role="status" style={{ margin: 0 }}>{notice}</p>}
    </div>
  );
}
