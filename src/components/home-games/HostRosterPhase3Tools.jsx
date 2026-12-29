/**
 * HostRosterPhase3Tools — Dynamically loaded (ssr: false) inside MembersTab.jsx.
 * Provides: 60-Second Text-Thread / CSV Roster Importer, Mid-Season Points Importer,
 * Private Host-Only Member Notes & Regulars-First VIP Flag, and Local Game Request Board.
 */
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { parseRosterImport, parseSeasonImport } from '../../lib/home-games/phase3Supercharge.mjs';

export default function HostRosterPhase3Tools({ groupId, groupCity = '', groupState = '', members = [], isStaff = false }) {
  const [rosterRaw, setRosterRaw] = useState('');
  const [parsedRoster, setParsedRoster] = useState([]);
  const [seasonRaw, setSeasonRaw] = useState('');
  const [parsedSeason, setParsedSeason] = useState([]);
  const [selectedMember, setSelectedMember] = useState('');
  const [noteText, setNoteText] = useState('');
  const [vipRegular, setVipRegular] = useState(false);
  const [notesMap, setNotesMap] = useState({});
  const [localRequests, setLocalRequests] = useState([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!groupId || !isStaff) return undefined;
    let active = true;
    supabase.rpc('hg_member_private_note', { p_group: groupId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
      if (active && !error && data?.ok) {
        const map = {};
        for (const row of data.notes || []) map[row.member_user_id] = row;
        setNotesMap(map);
      }
    }, () => {});
    supabase.rpc('hg_local_game_requests', {
      p_action: 'list',
      p_data: { city: groupCity || '', state: groupState || '' },
    }).then(({ data, error }) => {
      if (active && !error && data?.ok) setLocalRequests(data.requests || []);
    }, () => {});
    return () => { active = false; };
  }, [groupId, groupCity, groupState, isStaff]);

  if (!isStaff) return null;

  const handleSaveNote = async () => {
    if (!selectedMember) return;
    const { data, error } = await supabase.rpc('hg_member_private_note', {
      p_group: groupId,
      p_action: 'upsert',
      p_data: { member_user_id: selectedMember, note: noteText, tags: [], vip_regular: vipRegular },
    });
    if (!error && data?.ok) {
      const map = {};
      for (const row of data.notes || []) map[row.member_user_id] = row;
      setNotesMap(map);
      setMsg('Saved Private Host Note & Regulars-First VIP Flag');
    }
  };

  const handleAtomicRevoke = async () => {
    if (!selectedMember) return;
    const { data, error } = await supabase.rpc('hg_atomic_member_revoke', {
      p_group: groupId,
      p_target_user: selectedMember,
      p_reason: noteText || 'Host Removal Cascade',
    });
    if (!error && data) {
      setMsg(`Atomic Revoke Complete: Cleared ${data.offers_revoked || 0} Offers, ${data.subhost_revoked || 0} Sub-Host Grants, ${data.guests_cancelled || 0} Guests`);
    }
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
            value={selectedMember}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedMember(id);
              const existing = notesMap[id];
              setNoteText(existing?.note || '');
              setVipRegular(Boolean(existing?.vip_regular));
            }}
            style={{ flex: '1 1 160px', minHeight: 38, padding: '0 8px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            <option value="">Select Member…</option>
            {(members || []).map((m) => (
              <option key={m.user_id || m.id} value={m.user_id || m.id}>
                {m.display_name || m.name || 'Member'}{notesMap[m.user_id || m.id]?.vip_regular ? ' [VIP]' : ''}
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
          <button type="button" onClick={handleSaveNote} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Save
          </button>
          <button type="button" onClick={handleAtomicRevoke} disabled={!selectedMember} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: 'transparent', color: '#fca5a5', border: '1px solid rgba(248,113,113,0.45)', fontWeight: 700, cursor: selectedMember ? 'pointer' : 'default' }}>
            Atomic Revoke
          </button>
        </div>
      </div>

      {/* 60-Second Roster Importer */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
          60-Second Text-Thread / CSV Roster Importer
        </div>
        <textarea
          rows={2}
          value={rosterRaw}
          onChange={(e) => setRosterRaw(e.target.value)}
          placeholder="Paste Names Or CSV Rows (E.G., Alex, VIP Regular)"
          style={{ width: '100%', padding: 8, borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)', marginBottom: 6 }}
        />
        <button
          type="button"
          onClick={() => {
            const parsed = parseRosterImport(rosterRaw);
            setParsedRoster(parsed);
            setMsg(`Parsed ${parsed.length} Roster Entries Ready For Invites`);
          }}
          style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#fff', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}
        >
          Parse Roster List
        </button>
        {parsedRoster.length > 0 && (
          <div style={{ marginTop: 6, fontSize: 12, color: '#cbd5e1' }}>
            Ready: {parsedRoster.map((e) => `${e.name}${e.vipRegular ? ' (VIP)' : ''}`).join(', ')}
          </div>
        )}
      </div>

      {/* Mid-Season Leaderboard Importer */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
          Mid-Season Points Importer (Name, Points, Games)
        </div>
        <textarea
          rows={2}
          value={seasonRaw}
          onChange={(e) => setSeasonRaw(e.target.value)}
          placeholder="Alex, 140, 6"
          style={{ width: '100%', padding: 8, borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)', marginBottom: 6 }}
        />
        <button
          type="button"
          onClick={() => {
            const rows = parseSeasonImport(seasonRaw);
            setParsedSeason(rows);
            setMsg(`Parsed ${rows.length} Season Standings Rows`);
          }}
          style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#fff', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}
        >
          Preview Season Standings
        </button>
        {parsedSeason.length > 0 && (
          <div style={{ marginTop: 6, fontSize: 12, color: '#cbd5e1' }}>
            {parsedSeason.slice(0, 5).map((r, i) => `#${i + 1} ${r.name} (${r.points} pts)`).join(' · ')}
          </div>
        )}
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

      {msg && <div role="status" style={{ marginTop: 8, fontSize: 12.5, color: '#7dd3fc', fontWeight: 700 }}>{msg}</div>}
    </section>
  );
}
