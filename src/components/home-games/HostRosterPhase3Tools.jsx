/**
 * HostRosterPhase3Tools — Dynamically loaded (ssr: false) inside MembersTab.jsx.
 * Provides: Text-Thread / CSV Names For The Roster Importer (HomeRoster.jsx),
 * Private Host-Only Member Notes & Regulars-First VIP Flag, and Local Game Request Board.
 */
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { parseRosterImport } from '../../lib/home-games/phase3Supercharge.mjs';

const notesById = (rows) => Object.fromEntries((rows || []).map((row) => [row.member_user_id, row]));

export default function HostRosterPhase3Tools({ groupId, groupCity = '', groupState = '', members = [], isStaff = false, requestAction, onImportNames }) {
  const [rosterRaw, setRosterRaw] = useState('');
  const [selectedMember, setSelectedMember] = useState('');
  const [noteText, setNoteText] = useState('');
  const [vipRegular, setVipRegular] = useState(false);
  // Null until the saved notes were read: saving before that would erase them.
  const [notesMap, setNotesMap] = useState(null);
  const [localRequests, setLocalRequests] = useState([]);
  const [msg, setMessage] = useState({ text: '', failed: false });
  const setMsg = (text, failed = false) => setMessage({ text, failed });
  const [busy, setBusy] = useState(false);
  // Roster-only guests have no account, so they can hold no note, offer or sub-host access.
  const players = (members || []).filter((m) => m.user_id);
  const nameOf = (m) => m?.profiles?.display_name || m?.display_name || m?.name || 'Member';

  useEffect(() => {
    if (!groupId || !isStaff) return undefined;
    let active = true;
    supabase.rpc('hg_member_private_note', { p_group: groupId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data?.ok) { setMsg('Could Not Read Private Notes. Reopen Members Before Saving.', true); return; }
      setNotesMap(notesById(data.notes));
    }, () => { if (active) setMsg('Could Not Read Private Notes. Reopen Members Before Saving.', true); });
    supabase.rpc('hg_local_game_requests', {
      p_action: 'list',
      p_data: { city: groupCity || '', state: groupState || '' },
    }).then(({ data, error }) => {
      if (active && !error && data?.ok) setLocalRequests(data.requests || []);
    }, () => {});
    return () => { active = false; };
  }, [groupId, groupCity, groupState, isStaff]);

  if (!isStaff) return null;

  const change = async (name, args, confirmed, failure) => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc(name, args);
      if (error || !confirmed(data)) throw new Error('Not Confirmed');
      return data;
    } catch {
      setMsg(failure, true);
      return null;
    } finally { setBusy(false); }
  };

  const handleSaveNote = async () => {
    if (!selectedMember || !notesMap || busy) return;
    const data = await change('hg_member_private_note', {
      p_group: groupId,
      p_action: 'upsert',
      // The save replaces the whole row, so tags already on it are sent back.
      p_data: { member_user_id: selectedMember, note: noteText, tags: notesMap[selectedMember]?.tags || [], vip_regular: vipRegular },
    }, (d) => d?.ok === true && (d.notes || []).some((row) => row.member_user_id === selectedMember),
    'Note Not Saved. Check Your Connection And Try Again.');
    if (!data) return;
    setNotesMap(notesById(data.notes));
    setMsg('Saved Private Host Note & Regulars-First VIP Flag');
  };

  const revokeAccess = async (target, name) => {
    const data = await change('hg_atomic_member_revoke', {
      p_group: groupId,
      p_target_user: target,
      // Never the private note: the reason is kept in a log that sub-hosts can read.
      p_reason: 'Host Removed Special Access',
    }, (d) => d?.target_user_id === target, `Access For ${name} Was Not Changed. Check Your Connection And Try Again.`);
    if (!data) return;
    setNotesMap((map) => (map?.[target] ? { ...map, [target]: { ...map[target], vip_regular: false } } : map));
    setVipRegular(false);
    setMsg(`Special Access Removed For ${name}: ${data.offers_revoked || 0} Seat Offers, ${data.subhost_revoked || 0} Sub-Host Grants, ${data.guests_cancelled || 0} Guests`);
  };

  const handleAtomicRevoke = () => {
    const member = players.find((m) => m.user_id === selectedMember);
    if (!member || busy) return;
    const name = nameOf(member);
    requestAction({
      eyebrow: 'Roster Control',
      title: `Remove Special Access For ${name}?`,
      message: `This Cancels ${name}'s Pending Seat Offers, Sub-Host Access And Sponsored Guests, And Turns Off VIP Early Access. ${name} Stays A Member And Keeps Reserved Seats.`,
      confirmLabel: 'Remove Special Access',
      destructive: true,
      action: () => revokeAccess(member.user_id, name),
    });
  };

  return (
    <section
      data-testid="host-roster-phase3-tools"
      style={{
        marginTop: 16,
        padding: 16,
        borderRadius: 12,
        background: '#081426',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        color: '#e2e8f0',
      }}
    >
      <strong style={{ display: 'block', fontSize: 15, color: '#7dd3fc', marginBottom: 12 }}>
        Host Growth, Private Notes &amp; Migration Tools
      </strong>

      {/* Private Host-Only Member Notes & VIP Regular Flag */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
          Private Host-Only Notes &amp; Regulars-First VIP Wave (Hidden From Players)
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
          <select
            aria-label="Member"
            value={selectedMember}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedMember(id);
              const existing = notesMap?.[id];
              setNoteText(existing?.note || '');
              setVipRegular(Boolean(existing?.vip_regular));
            }}
            style={{ flex: '1 1 160px', minHeight: 38, padding: '0 8px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            <option value="">Select Member…</option>
            {players.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {nameOf(m)}{notesMap?.[m.user_id]?.vip_regular ? ' [VIP]' : ''}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="E.G., Prefers PLO, Brings Drinks, Corner Seat"
            style={{ flex: '2 1 200px', minHeight: 38, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input type="checkbox" checked={vipRegular} onChange={(e) => setVipRegular(e.target.checked)} />
            VIP Early Access
          </label>
          <button type="button" onClick={handleSaveNote} disabled={!selectedMember || !notesMap || busy} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Save
          </button>
          <button type="button" onClick={handleAtomicRevoke} disabled={!selectedMember || busy} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: 'transparent', color: '#fca5a5', border: '1px solid rgba(248,113,113,0.45)', fontWeight: 700, cursor: selectedMember ? 'pointer' : 'default' }}>
            Remove Special Access
          </button>
        </div>
      </div>

      {/* 60-Second Roster Importer */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
          Text-Thread / CSV Names To Roster
        </div>
        <textarea
          rows={2}
          aria-label="Names To Import"
          value={rosterRaw}
          onChange={(e) => setRosterRaw(e.target.value)}
          placeholder="Paste Names Or CSV Rows, One Player Per Line"
          style={{ width: '100%', padding: 8, borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)', marginBottom: 6 }}
        />
        <button
          type="button"
          disabled={!rosterRaw.trim()}
          onClick={() => {
            const names = parseRosterImport(rosterRaw).map((entry) => entry.name);
            if (!names.length) { setMsg('No Names Found. Put One Player On Each Line.', true); return; }
            onImportNames(names.join('\n'));
            setMsg(`${names.length === 100 ? 'First 100' : names.length} ${names.length === 1 ? 'Name' : 'Names'} Moved To Player Roster And Imports. Preview And Add Them There.`);
          }}
          style={{ minHeight: 44, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#fff', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}
        >
          Review In Roster Importer
        </button>
      </div>

      {/* Local City/Area "Looking For A Game" Request Board */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>
          Local Players Looking For A Game ({groupCity || 'Your Area'})
        </div>
        {localRequests.length === 0 ? (
          <div style={{ fontSize: 12, color: '#94a3b8' }}>No Open Local Requests In This Area Yet.</div>
        ) : (
          <div style={{ fontSize: 12, color: '#cbd5e1' }}>
            {localRequests.slice(0, 5).map((r) => (
              <div key={r.id} style={{ marginBottom: 4 }}>
                • {r.city}, {r.state} - {r.game_type} ({r.stakes}) On {r.preferred_day}{r.notes ? `: ${r.notes}` : ''}
              </div>
            ))}
          </div>
        )}
      </div>

      {msg.text && <div role={msg.failed ? 'alert' : 'status'} style={{ marginTop: 8, fontSize: 12.5, color: msg.failed ? '#fca5a5' : '#7dd3fc', fontWeight: 700 }}>{msg.text}</div>}
    </section>
  );
}
