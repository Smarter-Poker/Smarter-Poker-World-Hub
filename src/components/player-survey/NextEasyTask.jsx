import { useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';
import { FEED_PATH, nextEasyTask, readFeedPayload } from '../../lib/offerwall/unifiedEarnFeed.mjs';
import TaskFrame from '../diamond-store/TaskFrame';
import TaskSheet from '../diamond-store/TaskSheet';
import TournamentStyleOfferCard from '../diamond-store/TournamentStyleOfferCard';
import useTaskLaunch from '../diamond-store/useTaskLaunch';
import feedStyles from '../diamond-store/UnifiedEarnFeed.module.css';

/** One easy task for a player who has just finished the survey. Nothing when the feed names none. */
export default function NextEasyTask() {
  const [task, setTask] = useState(null);
  const [open, setOpen] = useState(false);
  const [frameUrl, setFrameUrl] = useState('');
  const [ended, setEnded] = useState('');
  const [reads, setReads] = useState(0);
  const launch = useTaskLaunch({
    // Read again, for the next easy one.
    onEnded(offer, words) {
      setOpen(false);
      setEnded(words);
      setTask(null);
      setReads((count) => count + 1);
    },
    onFrame(offer, url) {
      setOpen(false);
      setFrameUrl(url);
    },
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFreshAccessToken();
      const response = await fetch(FEED_PATH, { headers: { Authorization: `Bearer ${token}` } });
      const payload = response.ok ? await response.json() : null;
      if (!cancelled) setTask(nextEasyTask(payload && readFeedPayload(payload)));
    })().catch(() => {}); // The survey is finished either way.
    return () => {
      cancelled = true;
    };
  }, [reads]);

  if (!task && !ended) return null;
  return (
    <section className={feedStyles.feed} style={{ marginTop: 24 }} aria-label="An Easy Task For You">
      {ended ? <p className={feedStyles.notice} role="status">{ended}</p> : null}
      {task && frameUrl ? <TaskFrame url={frameUrl} offer={task} onBack={() => setFrameUrl('')} /> : null}
      {task && !frameUrl ? (
        <>
          <h2 style={{ margin: 0, fontSize: '1.375rem' }}>Here Is An Easy Task For You</h2>
          <TournamentStyleOfferCard
            offer={task}
            onOpen={() => {
              setEnded('');
              launch.reset();
              setOpen(true);
            }}
          />
        </>
      ) : null}
      <a className={feedStyles.button} href="/hub">{task ? 'No Thanks, Back To The Hub' : 'Back To The Hub'}</a>
      {task && open ? <TaskSheet offer={task} launch={launch} onClose={() => { launch.reset(); setOpen(false); }} /> : null}
    </section>
  );
}
