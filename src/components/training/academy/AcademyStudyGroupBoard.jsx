/**
 * AcademyStudyGroupBoard.jsx
 * ===========================================================================
 * The whole study group page: start a group, share its code or link, join a
 * friend's group, and see how many lessons each member has finished toward
 * the group's goal. A study group is private (up to eight friends) and a
 * member is shown as a display name and a lesson count, nothing else.
 *
 * Every rule (8 members, 3 groups, wrong-code limit) is the database's; this
 * component only asks /api/training/academy/study-groups and shows its
 * answer in plain words. Nothing here pays or moves anything.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch, getAuthUser, useAuthUser } from '../../../lib/authUtils';
import { copyAcademyText, shareOrCopy } from '../../../lib/academy/shareUtils';
import {
  STUDY_GROUP_ENDPOINT,
  STUDY_GROUP_GOALS,
  STUDY_GROUP_LIMITS,
  STUDY_GROUP_PAGE,
  cleanGroupName,
  goalProgress,
  groupSummary,
  inviteHref,
  isValidGroupName,
  normalizeInviteCode,
  studyGroupMessage,
} from '../../../lib/academy/studyGroups.mjs';
import styles from './AcademyStudyGroup.module.css';

export const STUDY_GROUP_STEPS = Object.freeze([
  'Start A Group And Pick A Goal, Like 20 Lessons Each.',
  'Send Your Friends The Code Or The Link.',
  'Watch Everyone Move Toward The Goal Together.',
]);

function MemberRow({ member, goalLessons }) {
  const progress = goalProgress(member.lessonsDone, goalLessons);
  return (
    <li className={styles.member} data-you={member.isYou ? 'true' : 'false'} data-study-group-member="">
      <div className={styles.memberTop}>
        <span className={styles.memberName}>
          <span data-preserve-case="true">{member.name}</span>
          {member.isYou && <span className={styles.tag}>You</span>}
          {member.isOwner && <span className={styles.tag}>Started The Group</span>}
        </span>
        <span className={`${styles.memberCount} ${progress.reached ? styles.reached : ''}`}>
          {progress.reached ? 'Goal Reached' : `${progress.done} Of ${progress.goal} Lessons`}
        </span>
      </div>
      <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={progress.goal} aria-valuenow={progress.done}
        aria-label={`${member.name}: ${progress.done} Of ${progress.goal} Lessons`}>
        <div className={styles.barFill} data-reached={progress.reached ? 'true' : 'false'} style={{ width: `${progress.percent}%` }} />
      </div>
    </li>
  );
}

function GroupPanel({ group, busy, onLeave, onNotice }) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const summary = groupSummary(group);
  const headingId = `study-group-${group.id}`;
  const share = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const result = await shareOrCopy({
      title: 'Join My Poker Academy Study Group',
      text: `Join ${group.name} On Poker Academy. The Code Is ${group.inviteCode}.`,
      url: inviteHref(group.inviteCode, origin),
    });
    if (result?.ok && result.method !== 'native') onNotice({ tone: 'ok', text: 'Invite Link Copied. Paste It To Your Friends.' });
    else if (!result?.ok && !result?.cancelled) onNotice({ tone: 'error', text: `Could Not Copy. Tell Your Friends The Code ${group.inviteCode}.` });
  };
  const copyCode = async () => {
    const result = await copyAcademyText(group.inviteCode);
    onNotice(result?.ok
      ? { tone: 'ok', text: 'Code Copied.' }
      : { tone: 'error', text: `Could Not Copy. The Code Is ${group.inviteCode}.` });
  };
  return (
    <section className={`sd-panel ${styles.panel}`} aria-labelledby={headingId} data-study-group="">
      <div className={styles.kicker}>Goal · {group.goalLessons} Lessons Each</div>
      <h2 id={headingId} data-preserve-case="true">{group.name}</h2>
      <p className={styles.summary}>
        {summary.reachedCount} Of {summary.memberCount} {summary.memberCount === 1 ? 'Member Has' : 'Members Have'} Reached The Goal
      </p>
      <ol className={styles.members} aria-label="Members And Their Lessons">
        {group.members.map((member, index) => <MemberRow key={`${index}-${member.name}`} member={member} goalLessons={group.goalLessons} />)}
      </ol>
      <div className={styles.invite}>
        <span className={styles.inviteLabel}>Invite Code</span>
        <span className={styles.inviteCode} data-preserve-case="true" data-study-group-code="">{group.inviteCode}</span>
        <span className={styles.hint}>
          {summary.openSeats > 0 ? `Room For ${summary.openSeats} More ${summary.openSeats === 1 ? 'Friend' : 'Friends'}` : 'This Group Is Full'}
        </span>
      </div>
      <div className={styles.actions}>
        <button type="button" className="sd-button sd-primary" onClick={share}>Share Invite Link</button>
        <button type="button" className="sd-button" onClick={copyCode}>Copy Code</button>
      </div>
      {confirmLeave ? (
        <div className={styles.leaveRow} role="group" aria-label="Leave This Group">
          <p className={styles.hint}>
            {group.members.length === 1 ? 'You Are The Only Member, So Leaving Closes This Group.' : 'Your Lessons Stay Yours. You Can Join Again With The Code.'}
          </p>
          <button type="button" className="sd-button" disabled={busy} onClick={() => onLeave(group.id)}>Yes, Leave This Group</button>
          <button type="button" className="sd-button sd-primary" onClick={() => setConfirmLeave(false)}>Stay In The Group</button>
        </div>
      ) : (
        <button type="button" className={styles.quiet} style={{ minHeight: 44 }} onClick={() => setConfirmLeave(true)}>Leave This Group</button>
      )}
    </section>
  );
}

export default function AcademyStudyGroupBoard({ inviteCode = '' }) {
  const { user, loading: authLoading } = useAuthUser();
  const userId = user?.id || null;
  const invited = normalizeInviteCode(inviteCode);
  const [groups, setGroups] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState(STUDY_GROUP_LIMITS.goalDefault);
  const [code, setCode] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    setLoadFailed(false);
    try {
      const response = await authedFetch(STUDY_GROUP_ENDPOINT);
      const body = await response.json().catch(() => null);
      // A reply for an account that is no longer signed in is never shown.
      if (getAuthUser()?.id !== userId || body?.userId !== userId) return;
      if (!response.ok || !body?.success) throw new Error('load failed');
      setGroups(Array.isArray(body.groups) ? body.groups : []);
    } catch {
      if (getAuthUser()?.id === userId) setLoadFailed(true);
    }
  }, [userId]);

  useEffect(() => { setGroups(null); setNotice(null); load(); }, [load]);

  const send = async (payload, okText) => {
    if (busy || !userId) return false;
    setBusy(true);
    setNotice(null);
    try {
      const response = await authedFetch(STUDY_GROUP_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, expectedUserId: userId }),
      });
      const body = await response.json().catch(() => null);
      if (getAuthUser()?.id !== userId) return false;
      if (!response.ok || !body?.success || body.userId !== userId) {
        setNotice({ tone: 'error', text: body?.code ? studyGroupMessage(body.code) : studyGroupMessage('try_again') });
        return false;
      }
      setGroups(Array.isArray(body.groups) ? body.groups : []);
      setNotice({ tone: 'ok', text: typeof okText === 'function' ? okText(body) : okText });
      return true;
    } catch {
      if (getAuthUser()?.id === userId) setNotice({ tone: 'error', text: studyGroupMessage('try_again') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event) => {
    event.preventDefault();
    if (!isValidGroupName(name)) { setNotice({ tone: 'error', text: studyGroupMessage('bad_name') }); return; }
    if (await send({ action: 'create', name: cleanGroupName(name), goalLessons: Number(goal) }, 'Your Study Group Is Ready. Share The Code With Your Friends.')) setName('');
  };
  const join = async (raw) => {
    const clean = normalizeInviteCode(raw);
    if (!clean) { setNotice({ tone: 'error', text: studyGroupMessage('bad_code') }); return; }
    if (await send({ action: 'join', code: clean }, (body) => (body.alreadyMember ? 'You Are Already In This Study Group.' : 'You Joined The Study Group.'))) setCode('');
  };
  const leave = (groupId) => send({ action: 'leave', groupId }, (body) => (body.groupRemoved ? 'You Left, And The Empty Group Was Closed.' : 'You Left The Study Group.'));

  const intro = (
    <section className={`sd-panel ${styles.panel}`} aria-labelledby="study-group-intro">
      <div className={styles.kicker}>Learn Together</div>
      <h2 id="study-group-intro">Study With Friends</h2>
      <p>A Study Group Is A Small Private Group Of Up To 8 Friends. Each Of You Sees How Many Lessons The Others Have Finished.</p>
      <ol className={styles.steps}>
        {STUDY_GROUP_STEPS.map((step) => <li key={step}>{step}</li>)}
      </ol>
      <p className={styles.hint}>Your Friends See Only Your Player Name And Your Lesson Count.</p>
    </section>
  );

  if (authLoading) {
    return <div className={styles.stack}><p className={styles.notice} role="status">Loading Your Study Groups</p></div>;
  }

  if (!userId) {
    const back = invited ? `${STUDY_GROUP_PAGE}?code=${invited}` : STUDY_GROUP_PAGE;
    return (
      <div className={styles.stack} data-study-group-signed-out="">
        {invited && (
          <p className={styles.notice} role="status">
            A Friend Invited You To A Study Group. Sign In And You Will Come Straight Back Here To Join.
          </p>
        )}
        {intro}
        <div className={styles.actions}>
          <Link href={`/auth/login?redirect=${encodeURIComponent(back)}`} className="sd-button sd-primary">Sign In To Start Or Join</Link>
          <Link href="/hub/poker-academy" className="sd-button">Back To Poker Academy</Link>
        </div>
      </div>
    );
  }

  const list = groups || [];
  const canAdd = list.length < STUDY_GROUP_LIMITS.groups;
  const invitedIsMine = invited && list.some((group) => group.inviteCode === invited);

  return (
    <div className={styles.stack} data-study-group-board="">
      {notice && <p className={styles.notice} data-tone={notice.tone} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>}

      {loadFailed && (
        <section className={`sd-panel ${styles.panel}`} aria-label="Study Groups Did Not Load">
          <p>Your Study Groups Did Not Load. Check Your Connection And Try Again.</p>
          <div className={styles.actions}><button type="button" className="sd-button sd-primary" onClick={load}>Try Again</button></div>
        </section>
      )}
      {groups === null && !loadFailed && <p className={styles.notice} role="status">Loading Your Study Groups</p>}

      {groups !== null && invited && !invitedIsMine && (
        <section className={`sd-panel ${styles.panel}`} aria-labelledby="study-group-invited" data-study-group-invite="">
          <div className={styles.kicker}>You Were Invited</div>
          <h2 id="study-group-invited">Join This Study Group</h2>
          <div className={styles.invite}>
            <span className={styles.inviteLabel}>Invite Code</span>
            <span className={styles.inviteCode} data-preserve-case="true">{invited}</span>
          </div>
          <div className={styles.actions}>
            <button type="button" className="sd-button sd-primary" disabled={busy || !canAdd} onClick={() => join(invited)}>Join This Group</button>
          </div>
          {!canAdd && <p className={styles.hint}>{studyGroupMessage('too_many_groups')}</p>}
        </section>
      )}

      {list.map((group) => <GroupPanel key={group.id} group={group} busy={busy} onLeave={leave} onNotice={setNotice} />)}

      {groups !== null && list.length === 0 && intro}

      {groups !== null && canAdd && (
        <>
          <section className={`sd-panel ${styles.panel}`} aria-labelledby="study-group-start">
            <h2 id="study-group-start">Start A Study Group</h2>
            <form className={styles.form} onSubmit={create}>
              <label className={styles.field}>
                <span>Group Name</span>
                <input type="text" value={name} onChange={(event) => setName(event.target.value)} maxLength={STUDY_GROUP_LIMITS.nameMax}
                  placeholder="Friday Night Crew" autoComplete="off" data-preserve-case="true" />
              </label>
              <label className={styles.field}>
                <span>Goal For Each Member</span>
                <select value={goal} onChange={(event) => setGoal(Number(event.target.value))}>
                  {STUDY_GROUP_GOALS.map((option) => <option key={option} value={option}>{`Finish ${option} Lessons`}</option>)}
                </select>
                <span className={styles.hint}>Poker Academy Course 1 Has 100 Lessons. Start Small If You Like.</span>
              </label>
              <div className={styles.actions}>
                <button type="submit" className="sd-button sd-primary" disabled={busy}>{busy ? 'Working' : 'Start My Group'}</button>
              </div>
            </form>
          </section>

          <section className={`sd-panel ${styles.panel}`} aria-labelledby="study-group-join">
            <h2 id="study-group-join">Join With A Code</h2>
            <form className={styles.form} onSubmit={(event) => { event.preventDefault(); join(code); }}>
              <label className={styles.field}>
                <span>The Code From Your Friend</span>
                <input type="text" className={styles.codeInput} value={code} onChange={(event) => setCode(event.target.value)} maxLength={12}
                  placeholder="ABCD2345" autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text" data-preserve-case="true" />
                <span className={styles.hint}>A Code Is 8 Letters And Numbers. Your Friend Finds It On Their Study Group Page.</span>
              </label>
              <div className={styles.actions}>
                <button type="submit" className="sd-button" disabled={busy}>Join The Group</button>
              </div>
            </form>
          </section>
        </>
      )}
      {groups !== null && !canAdd && <p className={styles.hint}>{studyGroupMessage('too_many_groups')}</p>}
    </div>
  );
}
