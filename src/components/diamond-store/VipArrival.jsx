import { useEffect, useRef, useState } from 'react';
import { arrivalSession, vipLanding } from '../../lib/store/vipArrival.mjs';
import { createPortal } from 'react-dom';
import { safeHubReturnPath } from '../../lib/store/phoneWelcomeOfferTerms.mjs';

export function rememberVipOrigin(account, session, next, user) {
  try {
    const from = new URL(document.referrer || '/hub', location.origin);
    const prior = from.origin === location.origin ? from.pathname + from.search : null;
    const path =
      safeHubReturnPath(next) ||
      safeHubReturnPath(sessionStorage.getItem('vip-prior')) ||
      safeHubReturnPath(prior) ||
      '/hub';
    const welcome =
      sessionStorage.getItem('vip-welcome:' + account) === '1' ||
      (user?.id === account &&
        Math.abs(Date.parse(user.last_sign_in_at) - Date.parse(user.created_at)) < 60000);
    sessionStorage.removeItem('vip-prior');
    sessionStorage.setItem('vip-origin:' + session, JSON.stringify({ account, welcome, path }));
  } catch {
    /* A verified receipt still works without storage. */
  }
}

export function VipArrival({ state, account }) {
  const session = arrivalSession(state, account);
  const [show, setShow] = useState(null);
  useEffect(() => {
    if (!session) {
      setShow(null);
      return;
    }
    try {
      if (sessionStorage.getItem('vip-seen:' + session)) return;
    } catch {
      /* optional */
    }
    setShow(session);
  }, [session]);
  if (!session || show !== session) return null;
  function finish() {
    let destination = '/hub';
    try {
      const key = 'vip-origin:' + session;
      const source = JSON.parse(sessionStorage.getItem(key) || 'null');
      sessionStorage.setItem('vip-seen:' + session, '1');
      sessionStorage.removeItem(key);
      sessionStorage.removeItem('vip-welcome:' + account);
      const landing = vipLanding(source, account);
      destination = landing.destination;
      if (landing.tour) {
        sessionStorage.setItem('phone_prompt_shown', '1');
        sessionStorage.setItem('vip-tour:' + account, '1');
      }
    } catch {
      /* default Hub */
    }
    setShow(null);
    window.location.replace(destination);
  }
  return createPortal(
    <RewardShow onFinish={finish} />,
    document.querySelector('#__next > [class*="variable"]') || document.body
  );
}

export function RewardShow({ onFinish }) {
  const canvas = useRef(null),
    done = useRef(onFinish);
  const track = useRef(null);
  const [playing, setPlaying] = useState(false);
  const start = useRef(0);
  const [scene, setScene] = useState(-1);
  done.current = onFinish;
  useEffect(() => {
    let active = true,
      stop;
    const audio = track.current;
    function summary() {
      if (!active) return;
      setScene(3);
      const id = setTimeout(() => done.current(), 4500);
      stop = () => clearTimeout(id);
    }
    const fallback = setTimeout(summary, 8000);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(fallback);
      summary();
    } else {
      const image = new Image();
      image.src = '/images/vip-spade.webp';
      const font =
        getComputedStyle(canvas.current).getPropertyValue('--font-orbitron').trim() || 'Orbitron';
      Promise.all([import('./vipCinema'), image.decode(), document.fonts.load('900 32px ' + font)])
        .then(([{ launch }]) => {
          if (active && !stop) {
            clearTimeout(fallback);
            stop = launch(canvas.current, setScene, () => done.current(), image, font);
            start.current = performance.now();
            audio.play().catch(() => {
              if (active) setPlaying(false);
            });
          }
        })
        .catch(() => {
          clearTimeout(fallback);
          if (!stop) summary();
        });
    }
    return () => {
      active = false;
      clearTimeout(fallback);
      audio.pause();
      stop?.();
    };
  }, []);
  const labels = [
    ['+25', 'Promo Chips', 'Added To Your Player Wallet'],
    ['+500', 'Diamonds', 'Added To Your Diamond Wallet'],
    ['VIP', 'Membership Active', 'Welcome To Diamond Club'],
    ['VIP', 'Membership Active', '25 Promo Chips • 500 Diamonds'],
  ];
  const [value, name, caption] = labels[Math.max(0, scene)];
  return (
    <div
      role="dialog"
      aria-label="Welcome To VIP"
      aria-modal="true"
      className="arrival"
      data-act={scene}
    >
      <style dangerouslySetInnerHTML={{ __html: `
 .arrival{--flare:0;--tint:245,173,88;position:fixed;inset:0;z-index:2147483000;text-align:center;color:white;font:700 17px/1.25 var(--font-rajdhani,Rajdhani);isolation:isolate}
 .arrival[data-act="1"]{--tint:64,170,255}
 .arrival:before,.arrival:after{content:"";position:absolute;inset:var(--sp-header-height,58px) 0 0;z-index:-2;background:radial-gradient(ellipse at 50% 46%,rgba(var(--tint),.6),transparent 38%),radial-gradient(ellipse at 50% 47%,#302018,#080709 57%,#010204)}
 .arrival[data-act="1"]:before{background:radial-gradient(ellipse at 50% 46%,#138bdb,#031631 34%,#010309 72%)}
 .arrival:after{z-index:1;opacity:var(--flare);pointer-events:none;background:radial-gradient(ellipse 80% 2% at 50% 46%,white,transparent),radial-gradient(circle at 50% 46%,white 5%,rgba(var(--tint),.86) 18%,transparent 54%);mix-blend-mode:screen}
 .arrival canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
 .arrival h2,.arrival section{position:absolute;left:0;width:100%;margin:0;text-shadow:0 3px 9px black;letter-spacing:.16em}
 .arrival h2{top:max(85px,17%);font:900 clamp(17px,5.8vw,40px) var(--font-orbitron,Orbitron);letter-spacing:.015em}
 .arrival h2 span{display:block;color:#bddeff;font:700 15px var(--font-rajdhani,Rajdhani);letter-spacing:.26em;margin:0 auto 10px;width:fit-content;padding:6px 15px;background:linear-gradient(#194d7e,#071b32);border:1px solid #76c6ff;border-radius:18px;box-shadow:0 0 16px #047aff55}
 .arrival section{top:68%;text-transform:uppercase;animation:reveal-reward .65s ease-out both}
 .arrival[data-act="3"] section{top:45%}
 .arrival strong{display:block;font:900 clamp(46px,8vh,88px)/1 var(--font-orbitron,Orbitron);letter-spacing:-.025em;background:linear-gradient(#fff 20%,#9eb4c7 52%,white 66%,#86a6c3);color:transparent;background-clip:text;text-shadow:none;filter:drop-shadow(0 4px 5px black)}
 .arrival p{font-size:clamp(21px,5vw,32px);margin:6px 0}
 .arrival small{font-size:17px;text-transform:none;color:#e2effd;letter-spacing:0}
 .arrival button{position:absolute;left:50%;bottom:3%;transform:translateX(-50%);font:inherit;letter-spacing:.1em;color:#def0ff;min-height:44px;padding:10px 28px;border:1px solid #8dabc5;border-radius:24px;background:linear-gradient(#1f3349,#080f18);cursor:pointer}
 .arrival h2 b,.arrival strong,.arrival p{display:block;transform:skewX(-8deg);color:transparent;text-shadow:none;background:linear-gradient(175deg,transparent 43%,#ffffffdb 50%,transparent 58%) 150% 0/28% 100% no-repeat,linear-gradient(#6591bc 4%,#fff 27%,#dfedff 52%,#b4d7ff 71%,#9bdcff 90%);background-clip:text;filter:drop-shadow(0 1px #fff) drop-shadow(0 2px #295e94) drop-shadow(0 3px #082445) drop-shadow(0 5px 6px black);animation:vip-gloss 2.5s infinite}
 .arrival[data-act="0"] strong,.arrival[data-act="1"] strong{font:700 clamp(62px,10vh,100px)/.82 var(--font-rajdhani,Rajdhani)}
 @keyframes vip-gloss{0%{background-position:-50% 0,0 0}70%,100%{background-position:150% 0,0 0}}
 .arrival button.vipSound{bottom:auto;top:max(64px,calc(var(--sp-header-height,58px) + 4px));left:auto;right:8px;transform:none;font-size:14px;padding:6px 12px;letter-spacing:.04em;min-height:38px;background:linear-gradient(#177ada,#05235b)}
 @media(max-height:740px){.arrival h2{top:106px}.arrival section{top:66%}.arrival strong{font-size:45px!important}.arrival p{margin:2px}.arrival button:not(.vipSound){bottom:1%;padding:4px 15px}}
 @keyframes reveal-reward{from{opacity:0;transform:translateY(17px)}}
 @media(max-height:610px){.arrival h2{top:65px}.arrival section{top:66%}.arrival strong{font-size:34px}.arrival button{bottom:1%;left:auto;right:1%;transform:none}}
 ` }} />
      <canvas ref={canvas} />
      <audio
        ref={track}
        src="/audio/vip-arrival.mp3"
        preload="auto"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {scene >= 0 && scene < 3 && (
        <button
          type="button"
          className="vipSound"
          aria-pressed={playing}
          onClick={() => {
            const audio = track.current;
            if (playing) audio.pause();
            else {
              audio.currentTime = (performance.now() - start.current) / 1000;
              audio.play().catch(() => setPlaying(false));
            }
          }}
        >
          {playing ? 'Mute' : 'Play Sound'}
        </button>
      )}
      <h2>
        <span role="status">✓ PAYMENT CONFIRMED</span>
        <b>WELCOME TO VIP</b>
      </h2>
      {scene >= 0 && (
        <section role="status" key={scene}>
          <strong>{value}</strong>
          <p>{name}</p>
          <small>{caption}</small>
        </section>
      )}
      <button onClick={onFinish} autoFocus>
        Skip Animation
      </button>
    </div>
  );
}
