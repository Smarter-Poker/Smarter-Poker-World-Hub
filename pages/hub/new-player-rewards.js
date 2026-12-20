import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, ChevronRight, Gem } from 'lucide-react';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import StoreImageHeader from '../../src/components/diamond-store/StoreImageHeader';
import SEOHead from '../../src/components/seo/SEOHead';
import { useRequireAuth, getAuthUserId } from '../../src/lib/authUtils';
import { supabase } from '../../src/lib/supabase';
import { readArenaRewards, arenaDestinations, arenaSteps } from '../../src/lib/rewards/arenaRewards.mjs';
import styles from '../../src/components/rewards/NewPlayerRewards.module.css';

const languages = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français' };
const help = {
  steps: [
    'Check Your Available Rewards Here. Return After Each Step To See Your Progress.',
    'Use Diamonds In Diamond Spins For A Chance To Win Chips. Check The Cost And Prizes Before Spinning. Your Club Chip Balance Appears In Cashier.',
    'Phone Verification Is Optional. Eligible Accounts Get The Welcome Reward Once. Never Share Your Verification Code.',
  ],
  faqs: [
    { question: 'Where Is My Free Spin?', answer: 'Availability Depends On Your Club And Whether You Already Used The Welcome Spin. If It Is Available, Choose Play Free Spin To Open The Wheel.' },
    { question: 'What If A Reward Is Missing?', answer: 'Visit Help And Support With Your Club Name And The Time Of The Action. Keep Your Password And Code Private.' },
  ],
};

function MessageSettings({ snapshot }) {
  const [enabled, setEnabled] = useState(snapshot.reminders_enabled);
  const [locale, setLocale] = useState(snapshot.locale);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);

  async function save(option, value) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (getAuthUserId() !== snapshot.user_id) throw new Error('Account Changed');
      const reminders = option === 'reminders';
      const { data, error } = reminders
        ? await supabase.rpc('fn_set_my_arena_reminders', { p_enabled: value })
        : await supabase.rpc('fn_set_my_arena_locale', {
            p_locale: value,
            p_timezone: snapshot.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || null,
          });
      if (error || data !== (reminders ? value : true)) throw new Error('Save Not Confirmed');
      if (reminders) setEnabled(value);
      else setLocale(value);
      setNotice('Saved');
      setFailed(false);
    } catch {
      setFailed(true);
      setNotice('Could Not Confirm This Change. Refresh And Try Again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className={'sd-panel ' + styles.settings} aria-label="New Player Messages">
    <div className={styles.setting}>
      <strong>New Player Reminders</strong>
      <button type="button" className="sd-button" disabled={busy} aria-pressed={enabled}
        aria-label="New Player Reminders" onClick={() => save('reminders', !enabled)}>
        {enabled ? 'On' : 'Off'}
      </button>
    </div>
    <label className={styles.setting}>
      <strong>Message Language</strong>
      <select className="sd-button" disabled={busy} value={locale} onChange={e => save('locale', e.target.value)}>
        {Object.entries(languages).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
      </select>
    </label>
    <span role="status" className={failed ? styles.error : styles.status}>{busy ? 'Saving…' : notice}</span>
  </section>;
}

async function loadSnapshot(userId) {
  const snapshot = await readArenaRewards(supabase, userId);
  // Seed only unset preferences. A player's saved selection always wins.
  const language = navigator.language?.split('-')[0]?.toLowerCase();
  const locale = !snapshot.locale_set && Object.hasOwn(languages, language) ? language : snapshot.locale;
  const timezone = snapshot.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if ((locale !== snapshot.locale || timezone !== snapshot.timezone) && getAuthUserId() === userId) {
    try {
      const { data, error } = await supabase.rpc('fn_set_my_arena_locale', { p_locale: locale, p_timezone: timezone || null });
      if (!error && data === true) return { ...snapshot, locale, timezone };
    } catch { /* Optional browser defaults must not prevent reading rewards. */ }
  }
  return snapshot;
}

function Progress({ snapshot }) {
  const steps = arenaSteps(snapshot);
  const total = steps.filter(step => !step.unavailable).length;
  const count = steps.filter(step => step.done).length;
  const next = steps.find(step => step.href && !step.unavailable && !step.done);
  return <>
    <section className={'sd-panel ' + styles.progress} aria-label="Player Progress">
      <div className={styles.summary}>
        <div><span>Diamond Balance</span>
          <strong><Gem size={20} aria-hidden="true" />{snapshot.diamond_balance.toLocaleString()}</strong>
        </div>
        <div><span>Steps Complete</span><strong>{count} / {total}</strong></div>
      </div>
      <progress max={total} value={count} aria-label="Steps Complete" />
      <ol className={styles.list}>
        {steps.map((step, index) => {
          const content = <>
            <span className={styles.marker} aria-hidden="true">{step.done ? <Check size={18} /> : index + 1}</span>
            <span className={styles.copy}>
              <strong>{step.title}</strong>
              <span>{step.detail}</span>
            </span>
            {step.href && <span className={'sd-button ' + styles.action + (step === next ? ' sd-primary' : '')}>
              {step.action}<ChevronRight size={16} aria-hidden="true" />
            </span>}
          </>;
          return <li key={step.title} data-complete={step.done}>
            {step.href ? <a className={styles.step} href={step.href}>{content}</a>
              : <div className={styles.step}>{content}</div>}
          </li>;
        })}
      </ol>
    </section>
    <nav className={styles.links} aria-label="Player Tools">
      <a className="sd-button" href={arenaDestinations(snapshot).cashier}>Cashier</a>
      <Link className="sd-button" href="/hub/help">Help And Support</Link>
    </nav>
    <MessageSettings snapshot={snapshot} />
  </>;
}

export default function NewPlayerRewards() {
  const { user, checking } = useRequireAuth('/hub/new-player-rewards');
  const userId = user?.id;
  const [snapshot, setSnapshot] = useState(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (checking || !userId) return undefined;
    let active = true;
    setFailed(false);
    setSnapshot(null);
    loadSnapshot(userId)
      .then(data => { if (active) setSnapshot(data); })
      .catch(() => { if (active) setFailed(true); });
    // The Arena is a separate app. Back can restore this document from memory.
    const refresh = () => { if (!document.hidden) setRevision(n => n + 1); };
    const restore = event => { if (event.persisted) refresh(); };
    const changedAccount = event => {
      if (event.key === 'smarter-poker-auth' && getAuthUserId() !== userId) setRevision(n => n + 1);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', restore);
    window.addEventListener('storage', changedAccount);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('storage', changedAccount);
    };
  }, [checking, userId, revision]);

  return <>
    <SEOHead title="New Player Rewards" canonical="/hub/new-player-rewards" noindex />
    <UniversalHeader pageDepth={2} />
    <main className={'smarterdesign ' + styles.page}>
      <div className={styles.wrap}>
        <Link className={styles.back} href="/hub"><ArrowLeft size={18} aria-hidden="true" />World Hub</Link>
        <StoreImageHeader art="store-rewards" parent="Poker Arena" title="New Player Rewards" help={help} />
        {failed ? <section className="sd-panel">
          <p role="alert" className={styles.error}>We Couldn’t Check Your Rewards.</p>
          <button className="sd-button" type="button" onClick={() => setRevision(n => n + 1)}>Try Again</button>
        </section> : !checking && userId && snapshot?.user_id === userId ? <Progress snapshot={snapshot} />
          : <p className="sd-panel" role="status">Checking Your Rewards…</p>}
      </div>
    </main>
  </>;
}
