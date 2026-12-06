import Link from 'next/link';
import { useRouter } from 'next/router';
import { getLessonMetaById } from '../../../../content/academy/curriculum';
import { FIRST_TABLE_SKILLS, firstTableLessonHref } from '../../../../lib/academy/firstTablePath.mjs';
import { FOUNDATION_DRILLS, foundationDrillState } from '../../../../lib/academy/foundationPractice.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import AcademyHandDiagram from '../AcademyHandDiagram';
import AcademySpotReport from '../AcademySpotReport';

const ROUTE = '/hub/training/academy/felt-lab';
const RANKS = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

function cardName(code) {
  return (RANKS[code[0]] || code[0]) + ' of ' + SUITS[code[1]];
}

export function practiceLessonHref(id, path) {
  const lesson = getLessonMetaById(id);
  if (!lesson) return '/hub/poker-academy#first-table';
  if (path === 'first-table' && FIRST_TABLE_SKILLS.some(skill => skill.id === id)) return firstTableLessonHref(id);
  return '/hub/training/academy/' + lesson.phaseId + '/' + lesson.courseId + '?lesson=' + lesson.id;
}

export default function AcademyFoundationPractice() {
  const { query } = useRouter();
  const theme = useClubArenaTableTheme('NLH');
  const { drill: id, step, answer } = query;
  const state = foundationDrillState(id, step, answer);
  if (!state) return null;
  const { drill, options, result, compare, isShowdown, replay, board, pot, showOpponent, winningCards, correct } = state;
  const lesson = getLessonMetaById(query.lesson) || getLessonMetaById(drill.lesson);
  const href = (nextId, nextStep, nextAnswer) => {
    const params = new URLSearchParams({ drill: nextId });
    if (nextStep) params.set('step', nextStep);
    if (nextAnswer) params.set('answer', nextAnswer);
    if (getLessonMetaById(query.lesson)) params.set('lesson', query.lesson);
    if (query.path === 'first-table') params.set('path', query.path);
    return ROUTE + '?' + params;
  };
  const currentHref = href(id, result ? replay ? 'replay' : 'reveal' : compare ? 'compare' : '', result ? answer : '');
  const nextId = Object.keys(FOUNDATION_DRILLS)[Object.keys(FOUNDATION_DRILLS).indexOf(id) + 1];
  return (
    <section className="sd-panel foundation" aria-labelledby="practice-drill-title">
      <div className="heading">
        <div><p className="eyebrow">Guided Practice</p><h2 id="practice-drill-title">{drill.title}</h2></div>
        <details><summary>Choose A Hand</summary>
          <nav aria-label="Guided hands">{Object.entries(FOUNDATION_DRILLS).map(([key, item]) =>
            <Link key={key} href={href(key)} aria-current={key === id ? 'page' : undefined}>{item.title}</Link>
          )}</nav>
        </details>
      </div>
      <div className="layout">
        <AcademyHandDiagram pot={pot} hero={drill.hero} board={board} heroPosition={id === 'check' ? 'BB' : 'BTN'}
          opponents={id === 'check' ? ['BTN'] : ['BB']} theme={theme} opponentFolded={id === 'uncalled'}
          opponentCards={showOpponent ? drill.opponent : undefined} winningCards={winningCards} />
        <div className="decision">
          <p className="eyebrow">{id === 'fold' && replay && answer === 'fold' ? 'Possible River After A Fold' :
            ({0: 'Before The Flop', 3: 'Flop', 4: 'Turn', 5: 'River'})[board.length]} · {pot} Chips {result && id === 'fold' && answer === 'fold' ? 'Awarded' : 'In The Pot'}</p>
          {!result ? <>
            <p data-preserve-case="true">{compare ? 'Whose five cards win this pot?' : drill.prompt}</p>
            <div className="choices" aria-label="Practice decisions">
              {isShowdown && !compare ? <Link scroll={false} className="sd-button sd-primary" href={href(id, 'compare')}>Turn Over The Hands</Link> :
                options.map(([key, label]) => <Link scroll={false} key={key} className="sd-button" href={href(id, 'reveal', key)}>{label}</Link>)}
            </div>
          </> : <>
            <div role="status">
              <h3>{correct ? id === 'fold' ? 'Good Fold' : 'That’s Right' : 'Review Your Choice'}</h3>
              <p data-preserve-case="true">{!correct && drill.alternative ? drill.alternative : drill.reason}</p>
              {id === 'fold' && <p data-preserve-case="true">{answer === 'fold' ? 'The unmatched 60 goes back to your opponent. They collect the original 20.' :
                'After your call, 20 + 60 + 60 makes a pot of 140.'}</p>}
              {replay && id === 'fold' && <p data-preserve-case="true">{answer === 'fold' ?
                'In a real hand the river stays undealt after a fold. This example river would have made your flush. You could not know that when you chose.' :
                'This river gives you a flush. Their aces lose. Winning this time does not improve the price you were offered.'}</p>}
              {winningCards && <p data-preserve-case="true"><strong>Winning Five</strong><br />{winningCards.map(cardName).join(', ')}.</p>}
            </div>
            <div className="choices">
              {id === 'fold' && !replay && <Link href={href(id, 'replay', answer)} scroll={false} className="sd-button sd-primary">
                {answer === 'fold' ? 'Explore A Possible River' : 'Reveal The River'}</Link>}
              <Link href={href(id)} scroll={false} className="sd-button">Replay This Decision</Link>
              {nextId && <Link href={href(nextId)} className="sd-button">Next Guided Hand</Link>}
            </div>
          </>}
          <details><summary>Help With This Hand</summary>
            <p data-preserve-case="true">{isShowdown ? 'Each player may use any five of their seven cards. Compare the strongest five for each player. An exact tie shares the pot.' :
              id === 'check' ? 'Check adds 0 chips. A raise to 4 adds 2 to your posted 2. The smallest full raise here is 2 more than the previous bet of 2.' :
              id === 'fold' ? 'Fold adds 0 chips and ends your hand. Call adds 60 to the 80 already in the middle. The opponent is all-in, so there is nobody left to raise.' :
              'An uncalled bet has no matching chips from another player. Return that bet before awarding the pot.'}</p>
            <AcademySpotReport label={drill.title} href={currentHref} excerpt={result ? drill.reason : drill.prompt} />
          </details>
          <Link className="sd-button" href={practiceLessonHref(lesson.id, query.path)}>Back To Lesson · {lesson.title}</Link>
        </div>
      </div>
      <style jsx>{`
        .foundation {display:grid;gap:12px;background:#0a1729;color:#f1f5f9;}
        h2,h3,p {margin:0;} .eyebrow {color:#b8dfff;font-size:13px;font-weight:700;}
        .heading,.choices {display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
        .heading {justify-content:space-between;} .layout {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start;}
        .decision,.decision [role=status],nav {display:grid;gap:12px;} .decision p {line-height:1.55;}
        summary,.foundation :global(a) {min-height:44px;align-content:center;} summary {cursor:pointer;color:#c4e6ff;font-weight:700;}
        .foundation :global(.sd-button) {white-space:normal;text-align:center;} nav :global(a) {color:#c4e6ff;}
        @media(max-width:768px){.layout {grid-template-columns:minmax(0,1fr);} }
      `}</style>
    </section>
  );
}
