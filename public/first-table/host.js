// Poker Arena orientation. All example controls stay inside this dialog.
// The host owns identity, consent and the one-time claim. No game API here.
(() => {
  'use strict';
  if (window.SmarterFirstTable) return;
  const base = new URL('.', document.currentScript.src);
  const file = (name) => new URL(name, base).href;
  const speech = (key) => file(key + '.mp3' + (key === 'chooseCash' || key === 'toMtt' ? '?v=2' : ''));
  const voiceLines = {
    welcome: [
      'Welcome To Smarter.Poker. The Only Poker App On The Planet That Has Literally Everything A Poker Player Ever Needs, All Inside Of One App.',
      9633,
    ],
    arenaGuide: [
      'I’m Geeves, Your Personal Assistant. Let’s Open Poker Arena. I’ll Show You How To Find Your Club, Join A Cash Game, And Register For A Tournament.',
      8495,
    ],
    arrived: [
      'I’m Geeves, Your Personal Assistant. You’re Already In Your Club. We’ll Use Kings Club As An Example To Join A Cash Game And Register For A Tournament.',
      8538,
    ],
    kings: ['Find Your Club And Tap Its Card. We’ll Use Kings Club.', 3588],
    firstLobby: ['This Is Your Game Lobby. To Come Back Here, Tap Game Lobby At The Bottom.', 4399],
    direct: [
      'Your Club Link Brought You Here. Tap Game Lobby At The Bottom Whenever You Want To Come Back.',
      4996,
    ],
    chooseCash: ['For A Cash Game, Choose Cash Games.', 2297],
    classic: ['In Classic, You Stay At Your Table. If You Fold, You Wait For That Hand To Finish.', 4719],
    lightning: [
      'Lightning Games Use A Player Pool. When Lightning Fold Is Available, Tap It To Move On To The Next Available Hand, With A Fresh Mix Of Players.',
      8431,
    ],
    pickCash: ['Check The Stakes And The Buy-In. Let’s Open The One, Two No Limit Hold’em Game.', 5018],
    joinCash: ['View Game Lets You Watch. To Take A Seat, Tap Join Game.', 3759],
    openSeat: ['If You’re Watching, Tap An Open Seat Marked With A Plus.', 3439],
    buyDemo: ['Here’s Your Seat Offer. Slide To Choose Your Buy-In, Then Tap Buy Chips.', 4356],
    cashResult: ['You’re Seated. Your Stack Appears Just Below Your Name.', 3375],
    toMtt: ['Let’s Try A Tournament. Back In The Game Lobby, Tap Tournaments.', 3788],
    chooseMtt: ['You’ll Find Multi-Table Tournaments Under MTTs. Let’s Open The Daily Main Event.', 5871],
    registerDemo: ['Check The Buy-In And Start Time. Then Tap Register.', 3460],
    verifyDemo: ['Review The Entry Fee And Your Remaining Balance. To Enter, Tap Confirm.', 4719],
    registeredDemo: ['You’re Registered. The Countdown Shows When Your Tournament Starts.', 3887],
    formats: [
      'Here Are Three More Ways To Play. Try Spins For A Prize Wheel. A Sit & Go Starts When The Table Fills. And Satellites Let You Qualify For A Bigger Event.',
      9178,
    ],
    diamondNav: ['Diamond Spins Has Its Own Button. Look For The Diamond At The Bottom Left.', 4655],
    freeWheel: ['If You See Welcome Spin, Your Club Covers One Free Spin. Tap Welcome Spin To Use It.', 5444],
    yourClub: ['Want To Run Your Own Club? Back In Poker Arena, Tap Create A Club.', 4228],
    watch: [
      'To Watch This Again, Open The Menu In The Top Left. Then Tap Watch Tutorial. You’ll Find Each Page’s Tutorial In Its Own Menu.',
      7578,
    ],
    access: [
      'If You See Join Club, Tap It. Some Clubs Need To Approve Your Request Before You Can Play.',
      5359,
    ],
  };
  const style = `:host {all:initial}
dialog{display:none;box-sizing:border-box;position:fixed;inset:0;margin:0;border:none;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px);width:100vw;max-width:none;height:100dvh;max-height:none;overflow:hidden;overscroll-behavior:contain;background:radial-gradient(ellipse at center,#082449,#01060f 68%);font:650 15px/1.24 system-ui,sans-serif;color:white;isolation:isolate}
dialog[open]{display:grid;grid-template-rows:minmax(0,1fr) 54px}
dialog::backdrop{background:#010610}
main{min-height:0;position:relative;overflow:hidden;touch-action:none}
article{width:390px;height:844px;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(var(--zoom));overflow:hidden;isolation:isolate;background:#000}
img,video,.slide,section{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;user-select:none}
section{pointer-events:auto}
button{box-sizing:border-box;font:inherit;color:inherit;cursor:pointer;padding:0;border:0;background:none;touch-action:manipulation}
button:focus-visible{outline:3px solid white;outline-offset:-3px}
nav{align-self:center;justify-self:center;display:flex;align-items:center;gap:2px;padding:1px 6px;background:#031327;border:1px solid #245b90;border-radius:27px;box-shadow:inset 0 1px 2px #619ce866,0 2px 15px #0055b133;max-width:96vw}
nav button{min-width:44px;height:44px;border-radius:22px;font-size:14px;padding:0 10px}
nav button:active{background:#1264a8}
nav button:disabled{opacity:.32;cursor:default}
nav .turn{font-size:26px;line-height:1}
#sound{width:100px;padding:0 4px;color:#9adfff}
#sound[data-retry]{background:linear-gradient(#1269dc,#00336e);color:white;box-shadow:inset 0 0 0 1px #8bd8ff}
.lobby-tabs{position:absolute;left:20px;width:350px;height:56px;pointer-events:none;display:flex;overflow:hidden;border-radius:12px;box-shadow:inset 0 0 0 2px #b4c2cd;background:#081320}
.lobby-tabs span{margin:5px 1px;height:46px;width:173px;background-size:390px 844px;border-radius:8px}
button.spot,.mark{position:absolute;border-radius:8px}
.spot::before{content:'';position:absolute;inset:50% auto auto 50%;transform:translate(-50%,-50%);width:max(100%,44px);height:max(100%,44px)}
.lit{outline:2px solid #b2eaff;outline-offset:-2px;background:#359fff12;box-shadow:0 0 0 2px #0060eb,0 0 14px 1px #0182ff,inset 0 0 12px #2d9aff88}
#hand{position:absolute;left:0;top:0;width:50px;pointer-events:none;filter:drop-shadow(1px 2px 5px #000a) drop-shadow(0 0 5px #0f6ed3)}
#hand svg{display:block;transform:translate(-40%,-9%) rotate(-17deg);transform-origin:40% 9%}
#hand.flip svg{transform:translate(-40%,-9%) rotate(142deg)}
#hand span{position:absolute;border-radius:50%;width:38px;height:38px;background:#329dff61;border:2px solid #dcfbff;transform:translate(-50%,-50%);animation:touch 1.4s ease-out 1 both}
@keyframes touch{0%,29%{opacity:0}35%{opacity:1;box-shadow:0 0 0 5px #2d91ff,0 0 35px #0788ff}100%{width:64px;height:64px;opacity:0}}
aside{position:absolute;left:50%;transform:translate(-50%,-50%);width:max-content;max-width:354px;text-align:center;text-wrap:balance;line-height:1.28;padding:10px 14px;border-radius:22px;background:linear-gradient(#065dc5,#002c6a 65%,#001635);border:1px solid #8ad7ff;color:white;text-shadow:0 2px 4px #03172d;box-shadow:0 3px 12px #000a,0 0 17px #167dee77;pointer-events:none}
aside.words{background:#010d20f5;border-radius:12px;font-size:16px}
.slide{clip-path:inset(58px 0 61px)}
.slide>div{position:absolute;inset:0}
.slide img:first-child{top:276px}
.slide img:last-of-type{clip-path:inset(58px 0 61px)}
#again{position:fixed;bottom:calc(86px + env(safe-area-inset-bottom));right:16px;z-index:2147483647;height:46px;padding:0 20px;border:1px solid #8bd8ff;border-radius:24px;background:linear-gradient(#1269dc,#00336e);font:700 16px system-ui;color:white;box-shadow:0 4px 16px #0009}
#amount{appearance:none;position:absolute;left:74px;top:369px;height:122px;width:44px;margin:0;direction:rtl;writing-mode:vertical-lr;cursor:pointer;touch-action:none;background:linear-gradient(#0a1726,#091421);border-radius:7px}
#amount::-webkit-slider-runnable-track{background:linear-gradient(to top,#65beff var(--fill),#102438 var(--fill));width:8px;border-radius:6px;box-shadow:0 0 6px #0a99ff}
#amount::-webkit-slider-thumb{appearance:none;width:23px;height:23px;background:#05090c;border:2px solid white;box-shadow:0 0 5px #4cacff,inset 0 0 2px #fff;border-radius:50%;margin-left:-7.5px}
#amount::-moz-range-thumb{height:20px;width:20px;background:#05090c;border:2px solid #def;border-radius:50%}
#amount::-moz-range-track{background:#123251;width:8px}
.minimum [aria-label=Minimum],.maximum [aria-label=Maximum]{background:linear-gradient(#1277e580,#00499e90);outline:1px solid #90cbff}
output{position:absolute;display:grid;place-items:center;font-variant-numeric:tabular-nums;color:#fff;text-shadow:0 0 9px #1581ff6b;pointer-events:none}
#amountValue{left:183px;top:428px;width:86px;height:26px;font-size:20px;background:#040d16}
#bigBlinds{left:138px;top:506px;width:51px;height:22px;background:#0a1523;font-size:10px}
#stack{left:165px;top:729px;width:60px;height:16px;background:#0b0c1b;font-size:12px}
#time{left:96px;width:198px;height:53px;font:bold 42px/53px Arial,sans-serif;background:linear-gradient(90deg,transparent,#060e1c 15%,#060e1c 85%,transparent)}
#held{left:284px;top:333px;width:32px;height:16px;background:#081624;font-size:10px}
[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*::after,#hand span{animation:none!important}}
.help{background:#03172ded;border:1px solid #3579b5;border-radius:24px}
.close{background:#0b1e32;border:2px solid #42648a}
`;
  const tournaments = [25, 351, 169, 46],
    cash = [196, 351, 169, 46];
  const classic = [4, 321, 382, 142],
    lightning = [4, 477, 382, 142];
  const eventRow = [4, 347, 382, 237];
  const openClub = [113, 195, 164, 304],
    menu = [5, 5, 38, 58];
  const formatTabs = [
    ['spin', 'Spins', 108, 351],
    ['sng', 'Sit & Go', 195, 351],
    ['sat', 'Satellites', 282, 317],
  ];
  let active;
  async function open({ lesson, club = false, claim, signal, onClose } = {}) {
    if (active?.replay && !claim) active.dispose();
    if (active || signal?.aborted || !window.HTMLDialogElement?.prototype.showModal || !document.body)
      return false;
    const owner = {};
    active = owner;
    const releasePending = () => {
      if (active === owner && !owner.mounted) active = null;
    };
    signal?.addEventListener('abort', releasePending, { once: true });
    try {
      if (claim) {
        // Never spend first login when the intro cannot be displayed.
        const cover = new Image();
        cover.src = file('hub.webp');
        await cover.decode();
        if (signal?.aborted || document.hidden || !(await claim())) return false;
      }
      if (signal?.aborted) return false;
      show(owner, club, signal, onClose, lesson, Boolean(claim) && !lesson);
      return true;
    } finally {
      signal?.removeEventListener('abort', releasePending);
      releasePending();
    }
  }
  function show(owner, club, signal, onClose, lesson, firstVisit) {
    // One plain total for a new player's first tour: the last step they saw and
    // how it ended. No account goes with it, and Do Not Track is respected.
    let counted = !firstVisit;
    function countEnd(how) {
      if (counted || !line) return;
      counted = true;
      try {
        if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1') return;
        // Automated checks and the team are not new players. Same rule as
        // isNotAPlayer in src/lib/hub/navigationCounts.mjs.
        if (navigator.webdriver === true) return;
        let email = '';
        try { email = JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.user?.email || ''; } catch { /* signed out */ }
        if (/(\.invalid|\.local|\.test|@hydra\.bot|@example\.(com|org|net)|@([a-z0-9-]+\.)*(smarter\.poker|pepnationlab\.com|bekavactrading\.com))$/i.test(email)) return;
        const target = line.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
        navigator.sendBeacon('/api/hub/navigation', new Blob([JSON.stringify({ kind: 'tour', target, source: how })], { type: 'application/json' }));
      } catch {
        /* A count is never worth interrupting the tour for. */
      }
    }
    const parent = document.createElement('div');
    const root = parent.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${style}</style>
      <dialog aria-label="Poker Arena Tutorial">
        <main><article>
          <section></section>
          <aside hidden aria-live="polite"></aside>
          <div id="hand" aria-hidden="true" hidden><span></span><svg viewBox="0 0 60 78" aria-hidden="true"><defs><linearGradient id="grad" x1=".25" y1="0" x2=".75" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#ceeaff"/><stop offset="1" stop-color="#5ea6fc"/></linearGradient></defs><path fill="url(#grad)" stroke="#03224c" stroke-width="2.5" d="M19 42V9c0-9 11-9 11 0v20c0-8 10-8 10 0v3c0-7 9-6 9 1v3c1-5 9-5 9 3v12c0 10-7 13-7 21H25C21 61 12 55 4 44c-5-7 3-13 8-8Z"/><path stroke="#2a67a2" stroke-linecap="round" stroke-width="2" d="M30 28v9m10-6v8m9-5v6"/><path fill="#105acf" d="M23 67h30v10H23z"/></svg></div>
        </article></main>
        <nav aria-label="Tutorial Controls">
          <button class="turn" aria-label="Previous Step">‹</button>
          <button id="sound"></button>
          <button id="skip" autofocus>Skip Tour</button>
          <button class="turn" aria-label="Next Step">›</button>
        </nav>
      </dialog><button hidden id="again">↻ Replay</button>`;
    const get = (sel) => root.querySelector(sel);
    const dialog = get('dialog'),
      scene = get('section'),
      card = get('article'),
      hand = get('#hand');
    const caption = get('aside'),
      again = get('#again'),
      sound = get('#sound');
    const prev = get('nav button:first-child'),
      next = get('nav button:last-child');
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (lesson) dialog.setAttribute('aria-label', lesson.title + ' Tutorial');
    const steps = lesson
      ? lesson.steps.map((step) => '../lessons/' + step.key)
      : [
          'welcome',
          ...(club ? ['arrived', 'direct'] : ['arenaGuide', 'kings', 'firstLobby']),
          'chooseCash',
          'classic',
          'lightning',
          'pickCash',
          'joinCash',
          'buyDemo',
          'cashResult',
          'toMtt',
          'chooseMtt',
          'registerDemo',
          'verifyDemo',
          'registeredDemo',
          'formats',
          'diamondNav',
          'freeWheel',
          'yourClub',
          'watch',
        ];
    const player = new Audio(),
      upcoming = new Audio();
    let fx,
      seq = 0,
      index = 0,
      line = '',
      clock = 0,
      progressAt = 0,
      last = 0,
      duration = 0,
      tasks = [],
      raf = 0;
    let voiceAttempt = 0,
      position = 0,
      playing = false;
    let released = false,
      muted = false,
      denied = false,
      dragging = false,
      changed = false,
      stack = 400,
      offered = true;
    let notice = '',
      noticeY = 0,
      replayTimeout,
      lastFocus,
      act = 0;
    const controller = new AbortController();
    const resize = new ResizeObserver(([{ contentRect: r }]) => {
      card.style.setProperty('--zoom', Math.min(r.width / 390, r.height / 844));
    });
    const pause = () => {
      ++voiceAttempt;
      player.pause();
      scene.querySelector('video')?.pause();
      cancelAnimationFrame(raf);
    };
    function dispose() {
      if (active !== owner) return;
      countEnd('left');
      active = null;
      controller.abort();
      signal?.removeEventListener('abort', dispose);
      pause();
      clearTimeout(replayTimeout);
      resize.disconnect();
      if (dialog.open) dialog.close();
      parent.remove();
      upcoming.removeAttribute('src');
      player.removeAttribute('src');
      if (fx) void fx.close().catch(() => {});
      onClose?.();
    }
    function finish(done) {
      if (!dialog.open) return;
      countEnd(done === true ? 'done' : 'skip');
      ++seq;
      pause();
      tasks = [];
      scene.replaceChildren();
      dialog.close();
      if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
      owner.replay = true;
      delete parent.dataset.tutorialOpen;
      again.hidden = false;
      replayTimeout = setTimeout(dispose, 2500);
    }
    function begin() {
      clearTimeout(replayTimeout);
      owner.replay = false;
      parent.dataset.tutorialOpen = 'true';
      again.hidden = true;
      if (!dialog.open) lastFocus = document.activeElement;
      if (!dialog.open) dialog.showModal();
      go(0);
    }
    function schedule(at, fn) {
      tasks.push({ at, fn });
      tasks.sort((a, b) => a.at - b.at);
    }
    function tick(now) {
      if (!dialog.open || document.hidden) return;
      const marker = seq;
      clock += Math.max(0, now - last);
      // Keep the demonstration with the spoken cue across buffering. Captions
      // continue on their own clock when audible autoplay is unavailable.
      if (!muted && !denied && !released && !player.ended) {
        if (player.currentTime > position) {
          position = player.currentTime;
          progressAt = now;
        }
        // A single sustained stall triggers captions. Several short buffers
        // over the same sentence must not silence the rest of the tutorial.
        if (now - progressAt > 4500) voiceUnavailable(voiceAttempt);
        else clock = Math.min(clock, player.currentTime * 1000 + 150);
      }
      last = now;
      while (tasks.length && tasks[0].at <= clock) {
        tasks.shift().fn();
        if (seq !== marker) return;
      }
      if (
        clock >= duration &&
        !dragging &&
        (released || player.ended || denied || muted || clock >= duration + 4500)
      )
        advance();
      else raf = requestAnimationFrame(tick);
    }
    function captions() {
      const showText = muted || !playing || quiet;
      caption.className = showText ? 'words' : '';
      caption.textContent = showText ? lesson?.steps[index].words || voiceLines[line][0] : notice;
      caption.hidden = !caption.textContent;
      caption.style.top = (showText ? Math.min(753, Math.max(94, noticeY || 635)) : noticeY) + 'px';
      sound.textContent = muted ? 'Sound Off' : denied ? 'Hear Geeves' : playing ? 'Sound On' : 'Loading Voice';
      sound.toggleAttribute('data-retry', denied && !muted);
      sound.setAttribute('aria-pressed', String(playing && !muted));
    }
    function announce(text, y = 640) {
      notice = text;
      noticeY = y;
      captions();
    }
    function voiceUnavailable(id) {
      if (id !== voiceAttempt || muted || document.hidden || released) return;
      ++voiceAttempt;
      player.pause();
      playing = false;
      denied = true;
      captions();
    }
    function narrate() {
      if (muted || document.hidden || released) return;
      const id = ++voiceAttempt;
      position = player.currentTime;
      progressAt = performance.now();
      player.play().then(() => {
        if (id !== voiceAttempt || muted || document.hidden || released || player.paused) return;
        playing = true;
        denied = false;
        captions();
      }).catch(() => voiceUnavailable(id));
    }
    function chime() {
      if (muted || denied || !window.AudioContext) return;
      try {
        fx ||= new AudioContext();
        if (fx.state !== 'running') return;
        const wave = fx.createOscillator(),
          gain = fx.createGain(),
          t = fx.currentTime;
        wave.frequency.value = 650;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.038, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
        wave.connect(gain).connect(fx.destination);
        wave.start();
        wave.stop(t + 0.28);
      } catch {
        /* Browsers can require user activation for audio. */
      }
    }
    function clearCue() {
      act++;
      hand.hidden = true;
      hand.getAnimations().forEach((a) => a.cancel());
      scene.querySelectorAll('.lit').forEach((el) => el.classList.remove('lit'));
    }
    function pointer(x, y) {
      hand.hidden = false;
      hand.style.left = x + 'px';
      hand.style.top = y + 'px';
      hand.classList.toggle('flip', y > 765);
    }
    // Slider input can re-request the same hint many times. Show the
    // outline every time, but demonstrate each control only once per scene.
    const demonstrated = new WeakSet();
    function cue(el, text, y, at, point) {
      schedule(at, () => {
        if (!el.isConnected) return;
        clearCue();
        el.classList.add('lit');
        announce(text, y);
        if (quiet || !el.matches('button') || demonstrated.has(el) || sounded.has(el)) return;
        demonstrated.add(el);
        const id = act;
        const [x, cy] = point || [
          el.offsetLeft + el.offsetWidth * (el.offsetWidth > 100 ? 0.73 : 0.5),
          el.offsetTop + el.offsetHeight / 2,
        ];
        pointer(x, cy);
        hand.animate(
          [
            { opacity: 0, transform: 'translate(26px,' + (cy > 765 ? -50 : 50) + 'px)' },
            { opacity: 1, transform: 'none', offset: 0.64 },
            { transform: 'scale(.91)', offset: 0.83 },
            { transform: 'none' },
          ],
          { duration: 780, easing: 'ease-out' }
        );
        schedule(clock + 525, () => {
          if (id === act) soundTap(el);
        });
        schedule(clock + 2550, () => {
          if (id === act) hand.hidden = true;
        });
      });
    }
    // A demonstrated tap and a player's tap on the same button share one cue.
    const sounded = new WeakSet();
    function soundTap(el) {
      if (sounded.has(el)) return;
      sounded.add(el);
      chime();
    }
    function target(rect, name, fn) {
      const [x, y, w, h] = rect;
      const el = document.createElement(fn ? 'button' : 'div');
      el.className = fn ? 'spot' : 'mark';
      el.setAttribute('aria-label', name);
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      if (fn)
        el.onclick = () => {
          soundTap(el);
          fn();
        };
      scene.append(el);
      return el;
    }
    function photo(key) {
      const img = new Image();
      img.src = file(key + '.webp');
      img.alt = '';
      img.draggable = false;
      return img;
    }
    // Reuse the painted inlays in the captures. Both the stationary frame
    // and its moving scroll layer must show the same lobby order.
    function lobbyTabs(parent, key, y) {
      const tabs = document.createElement('div');
      tabs.className = 'lobby-tabs';
      tabs.style.top = y + 'px';
      tabs.setAttribute('aria-hidden', 'true');
      for (const x of [195, 21]) {
        const tab = document.createElement('span');
        tab.style.backgroundImage = 'url("' + file(key + '.webp') + '")';
        tab.style.backgroundPosition = '-' + x + 'px -75px';
        tabs.append(tab);
      }
      parent.append(tabs);
    }
    function picture(key) {
      clearCue();
      const img = photo(key === 'board' ? 'mtt-top' : key);
      img.onerror = () => {
        if (!img.isConnected) return;
        const retry = document.createElement('button');
        retry.textContent = 'Reload This Step';
        retry.onclick = () => go(index, line);
        scene.replaceChildren(retry);
        denied = true;
        captions();
      };
      scene.replaceChildren(img);
      const y = { board: 346, cash: 70, mtt: 70, spin: 286, sng: 286, sat: 252 }[key];
      if (y) lobbyTabs(scene, key === 'cash' ? 'cash' : 'mtt', y);
      if (!quiet) img.animate([{ opacity: 0.64 }, { opacity: 1 }], { duration: 225 });
    }
    function scroll(key) {
      if (quiet) return;
      const rail = document.createElement('div'),
        track = document.createElement('div');
      rail.className = 'slide';
      track.append(photo(key), photo(key + '-top'));
      lobbyTabs(track, key, 346);
      rail.append(track);
      scene.append(rail);
      scene.inert = true;
      schedule(440, () => {
        pointer(295, 655);
        announce('Swipe Up To See Games', 268);
      });
      schedule(850, () => {
        const options = { duration: 990, easing: 'cubic-bezier(.25,.1,.16,1)', fill: 'both' };
        track.animate([{ transform: 'none' }, { transform: 'translateY(-276px)' }], options);
        hand.animate([{ transform: 'none' }, { transform: 'translateY(-245px)' }], options);
      });
      schedule(1860, () => {
        clearCue();
        rail.remove();
        scene.inert = false;
        announce('');
      });
    }
    function value(id, text) {
      const el = document.createElement('output');
      el.id = id;
      el.textContent = text;
      scene.append(el);
      return el;
    }
    function buy() {
      picture('amount');
      stack = 400;
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '100';
      slider.max = '400';
      slider.step = '2';
      slider.id = 'amount';
      slider.setAttribute('aria-label', 'Practice Buy-In');
      slider.setAttribute('aria-orientation', 'vertical');
      scene.append(slider);
      const count = value('amountValue', '400'),
        bbs = value('bigBlinds', '200BB'),
        timer = value('held', '60s');
      const confirm = target([197, 539, 125, 33], 'Buy Chips', advance);
      const update = (v, manual) => {
        slider.value = String(v);
        stack = slider.valueAsNumber;
        count.textContent = String(stack);
        bbs.textContent = stack / 2 + 'BB';
        scene.classList.toggle('maximum', stack === 400);
        scene.classList.toggle('minimum', stack === 100);
        slider.style.setProperty('--fill', (stack - 100) / 3 + '%');
        if (manual) {
          changed = true;
          clearCue();
          duration = Math.max(duration, clock + 2500);
          cue(confirm, 'Tap Buy Chips', 253, clock);
        }
      };
      update(400, false);
      slider.oninput = () => update(slider.value, true);
      slider.onpointerdown = (e) => {
        slider.setPointerCapture(e.pointerId);
        dragging = true;
        changed = true;
        clearCue();
      };
      slider.onpointerup =
        slider.onpointercancel =
        slider.onlostpointercapture =
          () => {
            dragging = false;
          };
      target([68, 502, 61, 31], 'Minimum', () => update(100, true));
      target([197, 502, 60, 31], 'Maximum', () => update(400, true));
      target([68, 539, 125, 33], 'Close', back);

      for (let j = 1; j < 60; j++)
        schedule(j * 1000, () => {
          timer.textContent = 60 - j + 's';
        });
      for (let i = 0; i <= 55; i++)
        schedule(1450 + i * 30, () => {
          if (changed) return;
          const p = 0.5 - 0.5 * Math.cos((Math.PI * i) / 55);
          update(400 - 200 * p, false);
          if (!quiet) pointer(95, 380 + 59 * p);
        });
      schedule(3500, () => {
        if (!changed) cue(confirm, 'Tap Buy Chips', 253, clock);
      });
    }
    function formats(name, manual = false) {
      picture(name);
      if (manual) {
        tasks = [];
        duration = Math.max(duration, clock + 3000);
      }
      for (const [key, label, x] of formatTabs) {
        const btn = target([x, name === 'sat' ? 317 : 351, 87, 44], label, () => formats(key, true));
        if (key === name) {
          // A manual selection is already the tap. Do not tap the same tab again.
          if (manual) {
            btn.classList.add('lit');
            announce(label, name === 'sat' ? 440 : 479);
          } else cue(btn, label, name === 'sat' ? 440 : 479, clock + 180);
        }
      }
    }
    function run() {
      const tap = (rect, text, y, at = 1050, fn = advance, position) =>
        cue(target(rect, text, fn), text, y, at, position);
      if (lesson) {
        const step = lesson.steps[index];
        const [x, y, width, height] = step.rect;
        const following = lesson.steps[index + 1];
        const before = lesson.steps[index - 1];
        const slide = (step.scroll || 0) - (before?.scroll || 0);
        const swipe = step.label.startsWith('Swipe');
        picture('../lessons/' + step.img);
        const img = scene.querySelector('img');
        const drawing = !quiet && before && (slide > 0 || /swipe up/i.test(before.words));
        if (drawing) {
          const old = photo('../lessons/' + before.img);
          scene.prepend(old);
          img.animate(
            [
              { transform: 'translateY(28%)', opacity: 0 },
              { transform: 'none', opacity: 1 },
            ],
            { duration: 680, easing: 'ease-out' }
          );
          old.animate(
            [
              { transform: 'none', opacity: 1 },
              { transform: 'translateY(-28%)', opacity: 0 },
            ],
            { duration: 680, easing: 'ease-out' }
          );
          schedule(695, () => old.remove());
        }
        const center = y + height / 2;
        const note = center > 395 ? Math.max(120, y - 105) : Math.min(718, y + height + 120);
        const button = target(step.rect, step.label, advance);
        cue(button, step.label, note, drawing ? 1100 : 620, [Math.min(364, x + width * 0.54), center]);
        if (swipe) {
          let start;
          button.onpointerdown = (e) => {
            start = e.clientY;
            button.setPointerCapture(e.pointerId);
          };
          button.onpointerup = (e) => {
            if (start - e.clientY > 28) {
              soundTap(button);
              advance();
            }
          };
          if (!quiet)
            schedule(1500, () => {
              hand.animate([{ transform: 'none' }, { transform: 'translateY(-200px)', opacity: 0 }], {
                duration: 1020,
                fill: 'forwards',
              });
            });
        }
        if (following && swipe) photo('../lessons/' + following.img);
        return;
      }
      switch (line) {
        case 'welcome':
          // Sign-in owns the spade explosion. Geeves starts in the Hub.
          picture('hub');
          break;
        case 'arenaGuide':
          picture('hub');
          tap([78, 281, 234, 351], 'Tap Poker Arena', 195, 2450);
          break;
        case 'kings': {
          picture('home');
          tap(openClub, 'Tap Your Club', 158);
          const help = target([12, 713, 166, 48], 'See Join Club?', () => go(index, 'access'));
          help.classList.add('help');
          help.textContent = 'See Join Club?';
          break;
        }
        case 'access':
          picture('club');
          tap([57, 682, 276, 48], 'Join Club If Asked', 590, 1100, () =>
            announce('Wait For Club Approval', 590)
          );
          break;
        case 'direct':
        case 'firstLobby':
          picture('board');
          tap([236, 783, 62, 61], 'Tap Game Lobby', 675);
          break;
        case 'arrived':
          picture('board');
          cue(target([6, 64, 378, 149], 'Kings Club'), 'Kings Club', 515, 1500);
          break;
        case 'chooseCash':
          picture('board');
          tap(cash, 'Tap Cash Games', 533);
          break;
        case 'classic':
          picture('cash');
          scroll('cash');
          cue(target(classic, 'Classic'), 'Classic · Stay At Your Table', 263, 2010);
          break;
        case 'lightning':
          picture('cash');
          cue(target(lightning, 'Lightning'), 'Lightning · Fast-Fold Pool', 405, 520);
          break;
        case 'pickCash':
          picture('cash');
          tap(classic, 'Tap NLH Classic · 1/2', 250, 1970, advance, [193, 402]);
          break;
        case 'joinCash':
          picture('panel');
          tap([45, 478, 131, 58], 'View Game To Watch', 637, 570, () => {
            offered = false;
            go(index, 'openSeat');
          });
          tap([195, 477, 141, 59], 'Tap Join Game', 637, 2630, () => {
            offered = true;
            advance();
          });
          target([323, 70, 44, 44], 'Close', back);
          break;
        case 'openSeat':
          picture('seat');
          tap([159, 675, 73, 41], 'Tap The Plus To Sit', 532);
          break;
        case 'buyDemo':
          buy();
          break;
        case 'cashResult':
          picture('seated');
          value('stack', stack);
          cue(target([157, 711, 76, 39], 'Your Stack'), 'Your Stack Is Below Your Name', 536, 975);
          break;
        case 'toMtt':
          picture('board');
          tap(tournaments, 'Tap Tournaments', 526, 1850);
          break;
        case 'chooseMtt':
          picture('mtt');
          scroll('mtt');
          tap([21, 135, 87, 44], 'Multi-Table Tournaments', 261, 2110, () =>
            announce('Choose An Event', 264)
          );
          tap(eventRow, 'Open Daily Main Event', 270, 3920, advance, [283, 559]);
          break;
        case 'registerDemo':
        case 'registeredDemo': {
          const registered = line === 'registeredDemo';
          picture(registered ? 'result' : 'event');
          const face = value('time', '');
          face.style.top = registered ? '285px' : '291px';
          const seconds = registered ? 45 : 58;
          for (let s = 0; s <= 25; s++)
            schedule(s * 1000, () => {
              face.textContent = '59:' + (seconds - s);
            });
          if (registered) cue(face, 'Registered · Watch The Countdown', 449, 550);
          else tap([86, 789, 298, 49], 'Tap Register', 674, 2100);
          break;
        }
        case 'verifyDemo':
          picture('enter');
          target([55, 656, 133, 45], 'Cancel', back);
          target([307, 134, 42, 42], 'Close', back);
          tap([202, 656, 133, 45], 'Tap Confirm', 78, 2890);
          break;
        case 'formats':
          picture('mtt');
          for (const [key, label, x] of formatTabs) target([x, 135, 87, 44], label, () => formats(key, true));
          schedule(1550, () => formats('spin'));
          schedule(4210, () => formats('sng'));
          schedule(6940, () => formats('sat'));
          break;
        case 'diamondNav':
          picture('board');
          tap([0, 783, 99, 61], 'Tap Diamond Spins', 675);
          break;
        case 'freeWheel':
          picture('wheel');
          tap([197, 658, 80, 32], 'Look For Welcome Spin', 192, 920, () =>
            announce('The Club Covers One Spin', 180)
          );
          tap([156, 734, 78, 72], 'Tap Welcome Spin', 187, 3350, () => {
            announce('Practice Only · No Spin Used', 184);
            duration = clock + 1100;
            player.pause();
            released = true;
          });
          break;
        case 'yourClub':
          picture('home');
          tap([6, 80, 129, 73], 'Tap Create A Club', 242, 1980, () => {
            tasks = [];
            picture('create');
            duration = Math.max(duration, clock + 4300);
            target([320, 32, 44, 44], 'Close', advance);
            target([26, 728, 165, 48], 'Close Form', advance);
            announce('Set Your Club Name And Logo', 562);
          });
          break;
        case 'watch': {
          picture(club ? 'board' : 'hub');
          const reveal = () => {
            tasks = [];
            picture(club ? 'menu-club' : 'menu-hub');
            if (!quiet)
              scene.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], {
                duration: 440,
                easing: 'ease-out',
              });
            tap([11, club ? 93 : 122, 351, 64], 'Watch Tutorial', 270, clock + 595, begin);
          };
          tap(menu, 'Tap Menu', 185, 525, reveal);
          schedule(3600, reveal);
          break;
        }
      }
    }
    function advance() {
      go(index + 1);
    }
    function back() {
      if (line === 'access' || line === 'openSeat') go(index);
      else if (line === 'buyDemo' && !offered) go(index - 1, 'openSeat');
      else go(Math.max(0, index - 1));
    }
    function go(n, override) {
      if (n >= steps.length) {
        finish(true);
        return;
      }
      ++seq;
      pause();
      clearCue();
      tasks = [];
      scene.inert = false;
      scene.className = '';
      index = n;
      line = override || steps[n];
      playing = denied = released = changed = dragging = false;
      if (line === 'joinCash') offered = true;
      clock = 0;
      duration =
        (lesson?.steps[index].ms || voiceLines[line][1]) +
        (line === 'welcome' ? 0 : line === 'watch' ? 2200 : 1250);
      prev.disabled = index === 0;
      notice = '';
      noticeY = 0;
      captions();
      dialog.dataset.scene = line;
      run();
      player.src = speech(line);
      narrate();
      const following = steps[n + 1];
      if (following) {
        upcoming.preload = 'auto';
        upcoming.src = speech(following);
        const image = lesson
          ? '../lessons/' + lesson.steps[n + 1].img
          : {
              arenaGuide: 'hub',
              arrived: 'mtt-top',
              kings: 'home',
              firstLobby: 'mtt-top',
              classic: 'cash-top',
              joinCash: 'panel',
              buyDemo: 'amount',
              cashResult: 'seated',
              chooseMtt: 'mtt-top',
              registerDemo: 'event',
              verifyDemo: 'enter',
              registeredDemo: 'result',
              freeWheel: 'wheel',
            }[following];
        if (image) photo(image);
      }
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    again.onclick = begin;
    next.onclick = advance;
    prev.onclick = back;
    get('#skip').onclick = () => finish();
    window.addEventListener('pagehide', () => countEnd('left'), { signal: controller.signal });
    dialog.onkeydown = (e) => e.stopPropagation();
    dialog.oncancel = (e) => {
      e.preventDefault();
      finish();
    };
    sound.onclick = () => {
      if (!muted && playing) {
        muted = true;
        playing = false;
        ++voiceAttempt;
        player.pause();
        captions();
        return;
      }
      // Browser autoplay can be blocked after checkout. Play the whole cue
      // inside the tap, even when captions have advanced beyond its audio.
      muted = false;
      if (denied || !Number.isFinite(player.duration) || clock >= player.duration * 1000) {
        go(index, line);
        return;
      }
      player.currentTime = clock / 1000;
      narrate();
      captions();
    };
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!dialog.open) return;
        if (document.hidden) pause();
        else {
          last = performance.now();
          if (!released && !player.ended) narrate();
          scene
            .querySelector('video')
            ?.play()
            .catch(() => {});
          raf = requestAnimationFrame(tick);
        }
      },
      { signal: controller.signal }
    );
    owner.dispose = dispose;
    parent.dataset.firstTable = '';
    signal?.addEventListener('abort', dispose, { once: true });
    window.addEventListener('pagehide', dispose, { signal: controller.signal });
    try {
      document.body.append(parent);
      resize.observe(get('main'));
      begin();
      owner.mounted = true;
    } catch (error) {
      dispose();
      throw error;
    }
  }
  window.SmarterFirstTable = Object.freeze({ open });
})();
