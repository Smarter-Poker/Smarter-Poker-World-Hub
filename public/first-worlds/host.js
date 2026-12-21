(() => {
  'use strict';
  if (window.SmarterWorldTours) return;
  const base = new URL('.', document.currentScript.src);
  const worlds = {
    training: {
      cards: [
        { id: 'training', label: 'Training', box: [71, 233, 86, 48], hint: 'Tap All Games', y: 173 },
        {
          id: 'personal-assistant',
          label: 'Personal Assistant',
          box: [26, 532, 338, 54],
          hint: 'Tap Start Review',
          y: 477,
        },
        {
          id: 'poker-tools',
          label: 'Odds Calculator',
          box: [29, 545, 44, 62],
          hint: 'Choose Your Cards Under Hero',
          y: 462,
        },
        {
          id: 'bankroll-manager',
          label: 'Bankroll Manager',
          box: [301, 138, 60, 44],
          hint: 'Tap Add To Log A Session',
          y: 241,
        },
        {
          id: 'poker-academy',
          label: 'Poker Academy',
          box: [23, 558, 344, 44],
          hint: 'Tap Start My First Lesson',
          y: 492,
        },
        {
          id: 'preflop-charts',
          label: 'Preflop Charts',
          box: [12, 328, 366, 160],
          hint: 'Tap Range To Practise',
          y: 272,
        },
        {
          id: 'toke-tracker',
          label: 'Toke Tracker',
          box: [8, 256, 181, 48],
          hint: 'Tap Shift Tracker',
          y: 411,
        },
        {
          id: 'club-commander',
          label: 'Club Commander',
          box: [16, 156, 72, 40],
          hint: 'Find Staff Login',
          y: 242,
        },
        { id: 'poker-near-me', label: 'Poker Near Me', box: [236, 76, 70, 44], hint: 'Tap Map', y: 174 },
      ],
      lines: {
        'training-open': 'From Poker Arena, Swipe Left. Tap Training To Explore Nine Cards With Me.',
        training: 'Start With Training Games. Tap All Games To Find A Drill.',
        'personal-assistant':
          'In Personal Assistant, Sign In And Tap Start Review To Study Your Saved Hands.',
        'poker-tools':
          'Open Odds Calculator. Pick Your Cards Under Hero, Then Add Your Opponent\u2019s Hand.',
        'bankroll-manager': 'In Bankroll Manager, Use Add To Log A Session. Check Reports For Results.',
        'poker-academy': 'New To Poker? Open Poker Academy And Start Your First Lesson.',
        'preflop-charts': 'In Preflop Charts, Open Range To Practise Which Hands To Play.',
        'toke-tracker': 'Dealing Tonight? Open Toke Tracker, Then Shift Tracker To Record Your Shift.',
        'club-commander': 'Running A Poker Room? Club Commander Opens Separately. Look For Staff Login.',
        'poker-near-me': 'Open Poker Near Me. Search For A Venue, Or Tap Map To Look Around.',
        return: 'Tap Back To Return To Your Card. Swipe Left For The Next One.',
        'training-end': 'Tap Hub To Return Home. You Can Reopen A Recent Card From The Bottom Row.',
      },
      times: {
        'training-open': 4932,
        training: 3759,
        'personal-assistant': 5124,
        'poker-tools': 5188,
        'bankroll-manager': 4804,
        'poker-academy': 4314,
        'preflop-charts': 4228,
        'toke-tracker': 4719,
        'club-commander': 4762,
        'poker-near-me': 4442,
        return: 3759,
        'training-end': 4634,
      },
      css: ':host{display:block;position:absolute;inset:0;isolation:isolate;color-scheme:dark;background:radial-gradient(ellipse at 50% 28%,#0a3056,#031428 41%,#010711 78%);overflow:hidden;font:500 16px/1.3 -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif;color:#f4f9ff;user-select:none;-webkit-user-select:none;touch-action:manipulation}\n*{box-sizing:border-box}button{font:inherit;color:inherit;padding:0;border:none;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent;outline-offset:1px}button:focus-visible{outline:3px solid #8feaff}button:disabled{opacity:.28;cursor:default}\nimg{pointer-events:none;display:block;width:100%;-webkit-user-drag:none}svg{height:23px;width:23px;display:block}\nmain{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(var(--scale,1));width:390px;height:844px;overflow:hidden;background-color:#020c1a;background-image:radial-gradient(ellipse at 50% 44%,#157cf047,#0109145e 56%,#010816d9),var(--sky);background-size:cover;background-position:50%;box-shadow:0 0 150px 5px #0008}\n.stage{position:absolute;inset:0 0 180px;touch-action:pan-y;overflow:hidden;isolation:isolate}\n.header{position:absolute;width:390px;top:0}\n.stage .back,.stage .hub{position:absolute;top:6px;left:43px;width:53px;height:56px;z-index:6;border-radius:14px}\n.stage .hub{left:98px}\n.deck{position:absolute;inset:68px 0 0;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at center,#0249976f,transparent 70%)}\n.card{position:absolute;top:74px;left:63px;height:396px;width:264px;background:#031128;transition:transform .56s cubic-bezier(.17,.75,.2,1),opacity .46s}\n.card img{width:100%;height:100%;object-fit:contain}\n.card[aria-current]{filter:drop-shadow(0 0 16px #126bc573)}\n.landing .card{top:20px;height:354px;width:236px;left:77px}\n.recent{position:absolute;bottom:0;left:0;width:100%;height:170px}\n.title{position:absolute;top:21px;display:flex;align-items:center;gap:12px;font-weight:740;font-size:19px;letter-spacing:-.028em;text-shadow:0 2px 8px #000}\n.title small{font-size:13px;font-weight:700;color:#a9ddff;letter-spacing:.02em;font-variant-numeric:tabular-nums}\n.badge{position:absolute;z-index:8;left:50%;transform:translate(-50%,-50%);width:max-content;max-width:365px;background:linear-gradient(#0e63d3e8,#022d70f2 67%,#022156f2);padding:10px 18px;border-radius:25px;border:1px solid #83cdff;color:white;font-size:16px;line-height:1.28;box-shadow:0 0 8px #0c5fe996,0 3px 16px 2px #0008;text-shadow:0 1px 4px #000;font-weight:720;pointer-events:none;text-align:center}\n.screen{position:absolute;inset:0;overflow:hidden;background:#031325}\n.screen>img{position:absolute;top:0;width:390px;left:0}\n.screen[data-id=social-media]{background:radial-gradient(ellipse at 45% 55%,#0354a4,#031326 68%)}\n.screen[data-id=social-media] .inner{top:273px;left:92px;width:206px;filter:drop-shadow(0 4px 12px #0008)}\n.screen .tray{top:auto;bottom:0}\n.screen .news{height:506px;object-fit:cover;object-position:top}\n.screen:after{content:"";position:absolute;inset:560px 0 0;background:linear-gradient(transparent,#02101adc);pointer-events:none}\n.screen[data-id=social-media]:after{display:none}\n.hot{position:absolute;z-index:7;border-radius:8px;border:2px solid #a1ebff;box-shadow:0 0 0 2px #0277f9,0 0 14px 3px #007bffce,0 0 0 1000px #0012282b}\n.hot:active{background:#78d8ff44}\n.pointer{position:absolute;z-index:10;pointer-events:none;width:1px;height:1px;animation:point 1.58s ease-in-out infinite;filter:drop-shadow(0px 4px 6px #06193fde)}\n.pointer svg{width:52px;height:68px;position:absolute;top:-7px;left:-21px;transform-origin:40% 9%;transform:rotate(-14deg)}\n.pointer.up svg{transform:rotate(148deg)}\n.pointer span{display:block;position:absolute;top:-23px;left:-23px;width:46px;height:46px;border:2px solid #d2f2ff;border-radius:50%;background:#249fff49;box-shadow:0 0 14px 1px #0793ff,inset 0 0 12px #1170f8;animation:press 1.58s infinite}\n@keyframes point{0%,75%,100%{transform:translateY(0)}26%{transform:translateY(0) scale(.84)}50%{transform:translateY(4px)}}\n@keyframes press{0%{transform:scale(.5);opacity:0}24%{transform:scale(.72);opacity:1}66%,100%{transform:scale(1.65);opacity:0}}\n.guide{position:absolute;top:664px;left:0;right:0;height:111px;padding:12px 13px 7px 78px;background:linear-gradient(120deg,#0c2b50,#061931 68%,#061530);border-top:1px solid #1f538a}\n.head{position:absolute;left:12px;top:21px;width:56px;height:56px;border-radius:50%;border:2px solid #2399ff;background:#020810;box-shadow:0 0 14px #037fff44;object-fit:cover;object-position:53% 50%}\n.guide.speaking .head{animation:audio 1.4s ease-in-out infinite alternate}\n@keyframes audio{to{box-shadow:0 0 15px #2d9affb8;border-color:#9cdeff}}\n.caption{font-size:16px;line-height:1.23;letter-spacing:-.019em;font-weight:570;display:block}\n.kicker{display:flex;align-items:center;justify-content:space-between;color:#9ddcff;font-size:13px;font-weight:700;letter-spacing:.02em;margin-bottom:5px;line-height:18px}\n.count{font-size:12px;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:#acc7e5}\n.track{position:absolute;inset:auto 0 0;height:3px;background:#173250}.fill{width:100%;height:3px;transform-origin:left center;background:linear-gradient(90deg,#036df1,#64dbff);box-shadow:0 0 8px #178aff}\nnav{position:absolute;bottom:0;height:69px;left:0;right:0;padding:4px 9px;display:flex;justify-content:space-between;align-items:center;background:linear-gradient(#041527,#010915)}\nnav button{display:grid;place-items:center;width:54px;height:58px;position:relative;color:#d1eaff}\nnav button:active{transform:scale(.92)}.skip{font-size:16px;font-weight:740;width:122px;color:white;border:1px solid #439fff;border-radius:20px;background:linear-gradient(#1074eb,#0243a7 53%,#002b6d);box-shadow:0 2px 12px #0058c750;height:47px}\nnav .sound{width:70px;font-size:12px;line-height:1.2;gap:3px;display:flex;flex-direction:column;justify-content:center}\n.end{position:absolute;inset:0;background:linear-gradient(transparent 15%,#00122f75 61%,#020b18 91%);z-index:20;display:flex;align-items:center;justify-content:end;flex-direction:column;gap:18px;padding-bottom:51px}\n.end strong{font-size:24px;color:white;text-shadow:0 2px 8px #000}.end button{background:linear-gradient(#147cfe,#0340a3);border:1px solid #4cafff;min-width:170px;padding:14px 20px;border-radius:25px;font-weight:750;font-size:18px}\n[hidden]{display:none!important}\n@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.pointer{display:none}}\n',
      hand: '<span></span><svg viewBox="0 0 60 78" aria-hidden="true"><defs><linearGradient id="grad" x1=".25" y1="0" x2=".75" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#ceeaff"/><stop offset="1" stop-color="#5ea6fc"/></linearGradient></defs><path fill="url(#grad)" stroke="#03224c" stroke-width="2.5" d="M19 42V9c0-9 11-9 11 0v20c0-8 10-8 10 0v3c0-7 9-6 9 1v3c1-5 9-5 9 3v12c0 10-7 13-7 21H25C21 61 12 55 4 44c-5-7 3-13 8-8Z"/><path stroke="#2a67a2" stroke-linecap="round" stroke-width="2" d="M30 28v9m10-6v8m9-5v6"/><path fill="#105acf" d="M23 67h30v10H23z"/></svg>',
      files: [
        'circuit-brain-bg.webp',
        'hub-top.jpg',
        'hub-bottom.jpg',
        'geeves-avatar.webp',
        'hub-media-portal.webp',
        'hub-training-portal.webp',
        'poker-arena.webp',
        'training-open.mp3',
        'training.mp3',
        'personal-assistant.mp3',
        'poker-tools.mp3',
        'bankroll-manager.mp3',
        'poker-academy.mp3',
        'preflop-charts.mp3',
        'toke-tracker.mp3',
        'club-commander.mp3',
        'poker-near-me.mp3',
        'return.mp3',
        'training-end.mp3',
        'training.webp',
        'training.jpg',
        'personal-assistant.webp',
        'personal-assistant.jpg',
        'poker-tools.webp',
        'poker-tools.jpg',
        'bankroll-manager.webp',
        'bankroll-manager.jpg',
        'poker-academy.webp',
        'poker-academy.jpg',
        'preflop-charts.webp',
        'preflop-charts.jpg',
        'toke-tracker.webp',
        'toke-tracker.jpg',
        'club-commander.webp',
        'club-commander.jpg',
        'poker-near-me.webp',
        'poker-near-me.jpg',
      ],
    },
    media: {
      cards: [
        {
          id: 'social-media',
          label: 'Social Media',
          box: [130, 603, 65, 61],
          hint: 'Friends Is Left Of Chat',
          y: 549,
        },
        { id: 'news', label: 'News', box: [10, 381, 268, 44], hint: 'Search For A Story', y: 546 },
        {
          id: 'video-library',
          label: 'Video Library',
          box: [134, 243, 133, 44],
          hint: 'Choose Cash Games',
          y: 385,
        },
        { id: 'trivia', label: 'Trivia', box: [8, 320, 374, 54], hint: 'Tap Play Daily Trivia', y: 162 },
        {
          id: 'marketplace',
          label: 'Marketplace',
          box: [10, 260, 181, 44],
          hint: 'Tap Merch In The Diamond Store',
          y: 407,
        },
      ],
      lines: {
        'media-open': 'From Poker Arena, Swipe Right. Tap Social Media, News And Videos.',
        'social-media': 'Open Social Media. Find Friends At The Bottom, Just To The Left Of Chat.',
        news: 'In Poker News, Search For A Story Or Choose A Topic.',
        'video-library': 'In Video Library, Choose Cash Games Or Search For A Video.',
        trivia: 'Ready For A Challenge? Open Trivia And Choose Play Daily Trivia.',
        marketplace: 'Marketplace Opens The Diamond Store. Tap Merch To Find Poker Gear.',
        return: 'Tap Back To Return To Your Card. Swipe Left For The Next One.',
        'media-end': 'Tap Hub To Return Home. Find Your Recent Cards Along The Bottom.',
      },
      times: {
        'media-open': 4591,
        'social-media': 4442,
        news: 3631,
        'video-library': 3887,
        trivia: 4271,
        marketplace: 4676,
        return: 3759,
        'media-end': 4228,
      },
      css: ':host{display:block;position:absolute;inset:0;isolation:isolate;color-scheme:dark;background:radial-gradient(ellipse at 50% 28%,#0a3056,#031428 41%,#010711 78%);overflow:hidden;font:500 16px/1.3 -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif;color:#f4f9ff;user-select:none;-webkit-user-select:none;touch-action:manipulation}\n*{box-sizing:border-box}button{font:inherit;color:inherit;padding:0;border:none;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent;outline-offset:1px}button:focus-visible{outline:3px solid #8feaff}button:disabled{opacity:.28;cursor:default}\nimg{pointer-events:none;display:block;width:100%;-webkit-user-drag:none}svg{height:23px;width:23px;display:block}\nmain{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(var(--scale,1));width:390px;height:844px;overflow:hidden;background-color:#020c1a;background-image:radial-gradient(ellipse at 50% 44%,#157cf047,#0109145e 56%,#010816d9),var(--sky);background-size:cover;background-position:50%;box-shadow:0 0 150px 5px #0008}\n.stage{position:absolute;inset:0 0 180px;touch-action:pan-y;overflow:hidden;isolation:isolate}\n.header{position:absolute;width:390px;top:0}\n.stage .back,.stage .hub{position:absolute;top:6px;left:43px;width:53px;height:56px;z-index:6;border-radius:14px}\n.stage .hub{left:98px}\n.deck{position:absolute;inset:68px 0 0;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at center,#0249976f,transparent 70%)}\n.card{position:absolute;top:74px;left:63px;height:396px;width:264px;background:#031128;transition:transform .56s cubic-bezier(.17,.75,.2,1),opacity .46s}\n.card img{width:100%;height:100%;object-fit:contain}\n.card[aria-current]{filter:drop-shadow(0 0 16px #126bc573)}\n.landing .card{top:20px;height:354px;width:236px;left:77px}\n.recent{position:absolute;bottom:0;left:0;width:100%;height:170px}\n.title{position:absolute;top:21px;display:flex;align-items:center;gap:12px;font-weight:740;font-size:19px;letter-spacing:-.028em;text-shadow:0 2px 8px #000}\n.title small{font-size:13px;font-weight:700;color:#a9ddff;letter-spacing:.02em;font-variant-numeric:tabular-nums}\n.badge{position:absolute;z-index:8;left:50%;transform:translate(-50%,-50%);width:max-content;max-width:365px;background:linear-gradient(#0e63d3e8,#022d70f2 67%,#022156f2);padding:10px 18px;border-radius:25px;border:1px solid #83cdff;color:white;font-size:16px;line-height:1.28;box-shadow:0 0 8px #0c5fe996,0 3px 16px 2px #0008;text-shadow:0 1px 4px #000;font-weight:720;pointer-events:none;text-align:center}\n.screen{position:absolute;inset:0;overflow:hidden;background:#031325}\n.screen>img{position:absolute;top:0;width:390px;left:0}\n.screen[data-id=social-media]{background:radial-gradient(ellipse at 45% 55%,#0354a4,#031326 68%)}\n.screen[data-id=social-media] .inner{top:273px;left:92px;width:206px;filter:drop-shadow(0 4px 12px #0008)}\n.screen .tray{top:auto;bottom:0}\n.screen .news{height:506px;object-fit:cover;object-position:top}\n.screen:after{content:"";position:absolute;inset:560px 0 0;background:linear-gradient(transparent,#02101adc);pointer-events:none}\n.screen[data-id=social-media]:after{display:none}\n.hot{position:absolute;z-index:7;border-radius:8px;border:2px solid #a1ebff;box-shadow:0 0 0 2px #0277f9,0 0 14px 3px #007bffce,0 0 0 1000px #0012282b}\n.hot:active{background:#78d8ff44}\n.pointer{position:absolute;z-index:10;pointer-events:none;width:1px;height:1px;animation:point 1.58s ease-in-out infinite;filter:drop-shadow(0px 4px 6px #06193fde)}\n.pointer svg{width:52px;height:68px;position:absolute;top:-7px;left:-21px;transform-origin:40% 9%;transform:rotate(-14deg)}\n.pointer.up svg{transform:rotate(148deg)}\n.pointer span{display:block;position:absolute;top:-23px;left:-23px;width:46px;height:46px;border:2px solid #d2f2ff;border-radius:50%;background:#249fff49;box-shadow:0 0 14px 1px #0793ff,inset 0 0 12px #1170f8;animation:press 1.58s infinite}\n@keyframes point{0%,75%,100%{transform:translateY(0)}26%{transform:translateY(0) scale(.84)}50%{transform:translateY(4px)}}\n@keyframes press{0%{transform:scale(.5);opacity:0}24%{transform:scale(.72);opacity:1}66%,100%{transform:scale(1.65);opacity:0}}\n.guide{position:absolute;top:664px;left:0;right:0;height:111px;padding:12px 13px 7px 78px;background:linear-gradient(120deg,#0c2b50,#061931 68%,#061530);border-top:1px solid #1f538a}\n.head{position:absolute;left:12px;top:21px;width:56px;height:56px;border-radius:50%;border:2px solid #2399ff;background:#020810;box-shadow:0 0 14px #037fff44;object-fit:cover;object-position:53% 50%}\n.guide.speaking .head{animation:audio 1.4s ease-in-out infinite alternate}\n@keyframes audio{to{box-shadow:0 0 15px #2d9affb8;border-color:#9cdeff}}\n.caption{font-size:16px;line-height:1.23;letter-spacing:-.019em;font-weight:570;display:block}\n.kicker{display:flex;align-items:center;justify-content:space-between;color:#9ddcff;font-size:13px;font-weight:700;letter-spacing:.02em;margin-bottom:5px;line-height:18px}\n.count{font-size:12px;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:#acc7e5}\n.track{position:absolute;inset:auto 0 0;height:3px;background:#173250}.fill{width:100%;height:3px;transform-origin:left center;background:linear-gradient(90deg,#036df1,#64dbff);box-shadow:0 0 8px #178aff}\nnav{position:absolute;bottom:0;height:69px;left:0;right:0;padding:4px 9px;display:flex;justify-content:space-between;align-items:center;background:linear-gradient(#041527,#010915)}\nnav button{display:grid;place-items:center;width:54px;height:58px;position:relative;color:#d1eaff}\nnav button:active{transform:scale(.92)}.skip{font-size:16px;font-weight:740;width:122px;color:white;border:1px solid #439fff;border-radius:20px;background:linear-gradient(#1074eb,#0243a7 53%,#002b6d);box-shadow:0 2px 12px #0058c750;height:47px}\nnav .sound{width:70px;font-size:12px;line-height:1.2;gap:3px;display:flex;flex-direction:column;justify-content:center}\n.end{position:absolute;inset:0;background:linear-gradient(transparent 15%,#00122f75 61%,#020b18 91%);z-index:20;display:flex;align-items:center;justify-content:end;flex-direction:column;gap:18px;padding-bottom:51px}\n.end strong{font-size:24px;color:white;text-shadow:0 2px 8px #000}.end button{background:linear-gradient(#147cfe,#0340a3);border:1px solid #4cafff;min-width:170px;padding:14px 20px;border-radius:25px;font-weight:750;font-size:18px}\n[hidden]{display:none!important}\n@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.pointer{display:none}}\n',
      hand: '<span></span><svg viewBox="0 0 60 78" aria-hidden="true"><defs><linearGradient id="grad" x1=".25" y1="0" x2=".75" y2="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#ceeaff"/><stop offset="1" stop-color="#5ea6fc"/></linearGradient></defs><path fill="url(#grad)" stroke="#03224c" stroke-width="2.5" d="M19 42V9c0-9 11-9 11 0v20c0-8 10-8 10 0v3c0-7 9-6 9 1v3c1-5 9-5 9 3v12c0 10-7 13-7 21H25C21 61 12 55 4 44c-5-7 3-13 8-8Z"/><path stroke="#2a67a2" stroke-linecap="round" stroke-width="2" d="M30 28v9m10-6v8m9-5v6"/><path fill="#105acf" d="M23 67h30v10H23z"/></svg>',
      files: [
        'circuit-brain-bg.webp',
        'hub-top.jpg',
        'hub-bottom.jpg',
        'geeves-avatar.webp',
        'hub-media-portal.webp',
        'hub-training-portal.webp',
        'poker-arena.webp',
        'media-open.mp3',
        'social-media.mp3',
        'news.mp3',
        'video-library.mp3',
        'trivia.mp3',
        'marketplace.mp3',
        'return.mp3',
        'media-end.mp3',
        'social-media.webp',
        'social-media.jpg',
        'news.webp',
        'news.jpg',
        'video-library.webp',
        'video-library.jpg',
        'trivia.webp',
        'trivia.jpg',
        'marketplace.webp',
        'marketplace.jpg',
        'social-menu.jpg',
      ],
    },
  };
  /* Mounted inside its own shadow root. All interactions are local demonstrations. */
  function createWorldLesson(host, world, data, { onExit, signal } = {}) {
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const { cards, lines, times, assets, css, hand } = data;
    const isTraining = world === 'training',
      dir = isTraining ? 1 : -1;
    const menu = ['hub-media-portal', 'poker-arena', 'hub-training-portal'];
    const opening = world + '-open',
      finish = world + '-end';
    const ids = [opening, cards[0].id, 'return', ...cards.slice(1).map((c) => c.id), finish];
    const icon = (name) =>
      '<svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="' +
      {
        prev: 'M15 4 7 12 15 20',
        next: 'M9 4 17 12 9 20',
        again: 'M4 4v6h6 M4 10a8 8 0 1 1 1 7',
        sound: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M18 5q7 7 0 14',
        quiet: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6l-6 6',
      }[name] +
      '"/></svg>';
    const image = (k, cls = '') =>
      '<img alt="" class="' + cls + '" draggable="false" src="' + assets[k] + '">';
    root.innerHTML =
      '<style>' +
      css +
      '</style><main role="region" aria-label="' +
      (isTraining ? 'Training' : 'Social') +
      ' Tour"><div class="stage"></div><aside class="guide">' +
      image('geeves-avatar.webp', 'head') +
      '<div class="kicker"><span class="topic"></span><span class="count"></span></div><div class="caption" aria-live="polite"></div><div class="track"><div class="fill"></div></div></aside><nav aria-label="Tour Controls"><button class="prev" aria-label="Previous Step">' +
      icon('prev') +
      '</button><button class="again" aria-label="Replay Step">' +
      icon('again') +
      '</button><button class="next" aria-label="Next Step">' +
      icon('next') +
      '</button><button class="sound"></button><button class="skip">Skip Tour</button></nav><div class="end" hidden><strong>Back At The Hub</strong><button>Replay Tour</button></div></main>';
    const $ = (q) => root.querySelector(q),
      main = $('main'),
      stage = $('.stage'),
      voice = new Audio(),
      reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const title = isTraining ? 'Training' : 'Social';
    const inner = cards.map((c) => c.id);
    const getStep = (i) => ids.indexOf(cards[i].id);
    const events = [],
      activated = [];
    let index,
      card,
      started,
      clock,
      waited = 0,
      hiddenTime = 0,
      active = true,
      muted = false,
      blocked = false,
      scale,
      frame,
      drag,
      skipClick = false,
      current,
      limit,
      timers = [],
      revision = 0,
      disposed = false;
    const handlers = new AbortController(),
      bind = (obj, event, fn) => obj.addEventListener(event, fn, { signal: handlers.signal });
    const setup = () => {
      scale = Math.min(host.clientWidth / 390, host.clientHeight / 844);
      main.style.setProperty('--scale', scale);
    };
    const observer = new ResizeObserver(setup);
    observer.observe(host);
    setup();
    main.style.setProperty('--sky', 'url("' + assets['circuit-brain-bg.webp'] + '")');
    const elapsed = () => Math.max(0, (hiddenTime || performance.now()) - started - waited);
    const after = (ms, fn) => {
      timers.push({ ms, fn });
      timers.sort((a, b) => a.ms - b.ms);
    };
    const drop = () => {
      stage.querySelectorAll('.badge,.hot,.pointer').forEach((e) => e.remove());
    };
    const caption = (msg, y) => {
      const tag = document.createElement('div');
      tag.className = 'badge';
      tag.textContent = msg;
      tag.style.top = y + 'px';
      stage.appendChild(tag);
    };
    function point(x, y) {
      if (reduced) return;
      const el = document.createElement('div');
      el.className = 'pointer' + (y > 564 ? ' up' : '');
      el.style.cssText = 'left:' + x + 'px;top:' + y + 'px';
      el.innerHTML = hand;
      stage.append(el);
      return el;
    }
    function aim(box, label, action, which, y, offset = 0.68) {
      drop();
      if (which === 'hub' || which === 'back') $('.' + which)?.remove();
      const [x, top, w, h] = box;
      const target = document.createElement('button');
      target.className = 'hot';
      target.setAttribute('aria-label', label);
      target.dataset.key = which;
      Object.assign(target.style, {
        left: x - 2 + 'px',
        top: top - 2 + 'px',
        width: w + 4 + 'px',
        height: h + 4 + 'px',
      });
      target.onclick = () => {
        activated.push([which, performance.now()]);
        action();
      };
      stage.append(target);
      caption(label, y ?? (top > 160 ? top - 48 : top + h + 52));
      point(x + w * (w > 125 ? offset : 0.78), top + h * 0.87);
    }
    function topButtons() {
      stage.insertAdjacentHTML(
        'beforeend',
        '<button class="back" aria-label="Back"></button><button class="hub" aria-label="Hub"></button>'
      );
      $('.back').onclick = () => {
        if ($('.screen')) return returnToCard();
        if (index === 0) return exit();
        go(0);
      };
      $('.hub').onclick = () => {
        if (current === finish) land();
        else go(ids.length - 1);
      };
    }
    function drawDeck(home, i, landing = false) {
      const group = home ? menu : inner,
        n = group.length;
      stage.innerHTML =
        image('hub-top.jpg', 'header') + '<div class="deck' + (landing ? ' landing' : '') + '"></div>';
      topButtons();
      const deck = $('.deck');
      if (!landing) {
        const name = home ? 'World Hub' : cards[i].label;
        deck.innerHTML =
          '<div class="title">' +
          name +
          (home ? '' : '<small>' + (i + 1) + ' Of ' + n + '</small>') +
          '</div>';
      }
      const entries = group.map((id, j) => {
        const b = document.createElement('button');
        b.className = 'card';
        b.dataset.id = id;
        b.innerHTML = image(id + '.webp');
        b.setAttribute(
          'aria-label',
          home
            ? ['Social Media, News And Videos', 'Poker Arena', 'Training Games And Tools'][j]
            : cards[j].label
        );
        deck.append(b);
        b.onclick = () => {
          if (home) {
            if (j === dir + 1) {
              if (landing) go(0);
              else go(1);
            } else if (j === 1 && index === 0) slide();
            else if (landing) go(0);
            else {
              drop();
              caption(isTraining ? 'Swipe Left To Training' : 'Swipe Right To Social', 582);
            }
          } else if (j !== card) go(getStep(j));
          else {
            timers = [];
            showPage(card);
          }
        };
        return b;
      });
      if (landing) stage.insertAdjacentHTML('beforeend', image('hub-bottom.jpg', 'recent'));
      function pose(x) {
        entries.forEach((el, j) => {
          let d = j - x;
          if (d > n / 2) d -= n;
          if (d < -n / 2) d += n;
          el.style.transform = 'translateX(' + d * 105 + '%)';
          el.style.opacity = Math.abs(d) > 1.45 ? '0' : '1';
          el.style.zIndex = 2 - Math.abs(Math.round(d));
          el.tabIndex = d === 0 ? 0 : -1;
          el.style.visibility = Math.abs(d) > 1.45 ? 'hidden' : 'visible';
          el.toggleAttribute('aria-current', d === 0);
        });
      }
      pose(i);
      return pose;
    }
    let move;
    function slide() {
      if (current !== opening) return;
      timers = [];
      drop();
      move(dir + 1);
      after(elapsed() + 490, () => {
        caption(isTraining ? 'Tap Training' : 'Tap Social Media', 582);
        point(219, 370);
      });
    }
    function intro() {
      move = drawDeck(true, 1);
      caption(isTraining ? 'Swipe Left For Training' : 'Swipe Right For Social', 582);
      after(630, () => {
        let finger = point(195 + dir * 102, 360);
        if (finger)
          finger.animate([{ translate: '0 0' }, { translate: -dir * 202 + 'px 0' }], {
            duration: 1130,
            easing: 'ease-in-out',
            fill: 'forwards',
          });
      });
      after(1190, () => move(dir + 1));
      after(2040, () => {
        drop();
        caption(isTraining ? 'Tap Training' : 'Tap Social Media', 582);
        point(204, 369);
      });
    }
    function showPage(i) {
      const c = cards[i],
        d = c.id;
      stage.innerHTML =
        '<div class="screen" data-id="' +
        d +
        '">' +
        image(d + '.jpg', d === 'news' ? 'news' : '') +
        (d === 'social-media' ? image('social-media.webp', 'inner') + image('social-menu.jpg', 'tray') : '') +
        '</div>';
      if (!reduced)
        $('.screen').animate(
          [
            { opacity: 0.36, transform: 'scale(.96)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: 340, easing: 'ease-out' }
        );
      if (d !== 'club-commander') topButtons();
      if (current === 'return' || current === finish) return;
      aim(
        c.box,
        c.hint,
        () => {
          if (card === 0) go(2);
          else if (card === cards.length - 1) go(ids.length - 1);
          else returnToCard();
        },
        d,
        c.y
      );
    }
    function returnToCard() {
      if (current === 'return') {
        backToDeck();
        return;
      }
      if (current === finish) {
        land();
        return;
      }
      timers = [];
      drawDeck(false, card);
      caption('Swipe Left Or Tap Next', 582);
      point(309, 365);
      after(elapsed() + 300, () => {
        $('.pointer')?.animate([{ translate: '0 0' }, { translate: '-202px 0' }], {
          duration: 1150,
          easing: 'ease-in-out',
          fill: 'forwards',
        });
      });
    }
    function backToDeck() {
      timers = [];
      drawDeck(false, 0);
      caption('Swipe Left For The Next Card', 582);
      let el = point(279, 382);
      el?.animate([{ translate: '0 0' }, { translate: '-172px 0' }], {
        duration: 1370,
        easing: 'ease-in-out',
        fill: 'forwards',
      });
    }
    function land() {
      timers = [];
      drawDeck(true, 1, true);
      caption('Recently Visited', 472);
      point(146, 585);
    }
    function render() {
      if (current === opening) {
        intro();
        return;
      }
      if (current === 'return') {
        card = 0;
        showPage(0);
        aim([44, 13, 51, 41], 'Tap Back', backToDeck, 'back', 122);
        after(2030, backToDeck);
        return;
      }
      if (current === finish) {
        card = cards.length - 1;
        showPage(card);
        aim([98, 13, 52, 41], 'Tap Hub', land, 'hub', 122);
        after(1720, land);
        return;
      }
      card = inner.indexOf(current);
      move = drawDeck(false, card);
      if (card > 0 && !reduced) {
        move(card - 1);
        void stage.offsetWidth;
        move(card);
      }
      caption('Tap ' + cards[card].label, 582);
      after(540, () => point(212, 389));
      after(1660, () => showPage(card));
    }
    function soundButton() {
      $('.sound').innerHTML =
        icon(muted || blocked ? 'quiet' : 'sound') +
        (blocked ? 'Play Voice' : muted ? 'Sound Off' : 'Sound On');
    }
    function speak() {
      const token = revision;
      if (hiddenTime || muted) return;
      voice
        .play()
        .then(() => {
          if (token === revision) {
            blocked = false;
            soundButton();
          }
        })
        .catch((e) => {
          if (token === revision && e.name !== 'AbortError') {
            blocked = true;
            soundButton();
          }
        });
    }
    bind(voice, 'playing', () => {
      events.push([current, performance.now()]);
      $('.guide').classList.add('speaking');
    });
    bind(voice, 'pause', () => $('.guide').classList.remove('speaking'));
    function go(n) {
      if (!active || n < 0) return;
      if (n >= ids.length) return exit();
      revision++;
      drag = null;
      timers = [];
      index = n;
      current = ids[n];
      started = performance.now();
      waited = 0;
      limit = times[current] + (current === 'return' ? 1300 : 1170);
      card = 0;
      $('.topic').textContent = 'Geeves  /  ' + title + ' Tour';
      $('.count').textContent = n + 1 + ' Of ' + ids.length;
      $('.caption').textContent = lines[current];
      $('.prev').disabled = n === 0;
      $('.next').setAttribute('aria-label', n === ids.length - 1 ? 'Finish Tour' : 'Next Step');
      render();
      voice.pause();
      voice.src = assets[current + '.mp3'];
      speak();
    }
    function exit() {
      if (!active) return;
      revision++;
      active = false;
      timers = [];
      voice.pause();
      cancelAnimationFrame(frame);
      if (onExit) {
        destroy();
        onExit();
        return;
      }
      $('.guide').hidden = true;
      $('nav').hidden = true;
      drawDeck(true, 1, true);
      stage.inert = true;
      $('.end').hidden = false;
      $('.end button').focus({ preventScroll: true });
    }
    function destroy() {
      if (disposed) return;
      disposed = true;
      active = false;
      revision++;
      voice.pause();
      voice.removeAttribute('src');
      voice.load();
      observer.disconnect();
      cancelAnimationFrame(frame);
      handlers.abort();
      root.replaceChildren();
    }
    function tick() {
      if (!active || disposed) return;
      if (!hiddenTime) {
        const t = elapsed();
        while (timers.length && timers[0].ms <= t) timers.shift().fn();
        $('.fill').style.transform = 'scaleX(' + (index + Math.min(1, t / limit)) / ids.length + ')';
        if (!drag && t > limit && (voice.ended || muted || blocked || voice.error || t > limit + 5500))
          go(index + 1);
      }
      if (active) frame = requestAnimationFrame(tick);
    }
    bind(document, 'visibilitychange', () => {
      if (!active) return;
      if (document.hidden) {
        hiddenTime = performance.now();
        voice.pause();
      } else if (hiddenTime) {
        waited += performance.now() - hiddenTime;
        hiddenTime = 0;
        if (!voice.ended) speak();
      }
    });
    bind(stage, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      skipClick = false;
      e.target.setPointerCapture(e.pointerId);
    });
    bind(stage, 'pointerup', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = (drag.x - e.clientX) / scale,
        dy = (drag.y - e.clientY) / scale;
      drag = null;
      if (Math.abs(dx) < 30 || Math.abs(dx) < Math.abs(dy)) return;
      skipClick = true;
      if (current === opening) {
        if (dx * dir > 0) slide();
        return;
      }
      if (current === finish) return;
      const next = (card + (dx > 0 ? 1 : -1) + cards.length) % cards.length;
      go(getStep(next));
    });
    bind(stage, 'pointercancel', () => {
      drag = null;
    });
    stage.addEventListener(
      'click',
      (e) => {
        if (skipClick && e.detail) {
          skipClick = false;
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      },
      { capture: true, signal: handlers.signal }
    );
    $('.prev').onclick = () => go(index - 1);
    $('.next').onclick = () => go(index + 1);
    $('.again').onclick = () => go(index);
    $('.skip').onclick = exit;
    $('.end button').onclick = () => {
      active = true;
      stage.inert = false;
      $('.end').hidden = true;
      $('nav').hidden = false;
      $('.guide').hidden = false;
      go(0);
      tick();
    };
    $('.sound').onclick = () => {
      if (!muted && !blocked) {
        muted = true;
        voice.pause();
      } else {
        muted = false;
        blocked = false;
        go(index);
      }
      soundButton();
    };
    bind(root, 'keydown', (e) => {
      if (!active) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        exit();
      } else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    });
    if (signal?.aborted) {
      destroy();
      return;
    }
    if (signal) signal.addEventListener('abort', destroy, { once: true, signal: handlers.signal });
    soundButton();
    go(0);
    tick();
    return {
      destroy,
      events,
      activated,
      get index() {
        return index;
      },
      get active() {
        return active;
      },
      get phase() {
        return current;
      },
      get elapsed() {
        return elapsed();
      },
    };
  }

  let active = null,
    removeReplay = null;

  const canLaunch = () => document.body && !document.hidden && !document.querySelector('dialog[open]:modal');
  function showReplay({ world, signal, onClose }) {
    removeReplay?.();
    if (signal?.aborted || active || !canLaunch()) return;
    const container = document.createElement('div');
    container.style.cssText =
      'position:fixed;z-index:2147483646;bottom:calc(80px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);';
    const shadow = container.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>button{border:1px solid #74d9ff;border-radius:24px;box-shadow:0 4px 20px #000a;background:linear-gradient(#1075ee,#023372);padding:12px 27px;font:700 16px/22px -apple-system,BlinkMacSystemFont,sans-serif;color:white;cursor:pointer}button:focus-visible{outline:3px solid #90ecff}</style><button type="button">Replay</button>';
    const cleanup = () => {
      clearTimeout(timeout);
      container.remove();
      signal?.removeEventListener('abort', cleanup);
      window.removeEventListener('pagehide', cleanup);
      if (removeReplay === cleanup) removeReplay = null;
    };
    const timeout = setTimeout(cleanup, 2500);
    removeReplay = cleanup;
    signal?.addEventListener('abort', cleanup, { once: true });
    window.addEventListener('pagehide', cleanup, { once: true });
    shadow.querySelector('button').onclick = () => {
      cleanup();
      void open({ world, signal, onClose });
    };
    document.body.append(container);
  }

  async function open(options = {}) {
    const { world, claim, signal, onClose } = options;
    if (
      (world !== 'media' && world !== 'training') ||
      active ||
      signal?.aborted ||
      !canLaunch() ||
      typeof HTMLDialogElement === 'undefined' ||
      !HTMLDialogElement.prototype.showModal
    )
      return false;
    if (claim !== undefined && typeof claim !== 'function') return false;
    removeReplay?.();
    const control = new AbortController(),
      run = control.signal;
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', world === 'media' ? 'Social Tour' : 'Training Tour');
    dialog.dataset.worldTour = world;
    dialog.style.cssText =
      'position:fixed;inset:0;padding:0;margin:0;border:0;border-radius:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#010713;overflow:hidden;overscroll-behavior:contain';
    const target = document.createElement('div');
    target.style.cssText =
      'position:absolute;inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    dialog.append(target);
    let mounted = false;
    active = control;
    function finish(replay) {
      if (active !== control) return;
      control.abort();
      if (dialog.open) dialog.close();
      dialog.remove();
      active = null;
      if (mounted) {
        if (previous?.isConnected) previous.focus?.({ preventScroll: true });
        if (replay) showReplay({ world, signal, onClose });
        onClose?.();
      }
    }
    const listen = { once: true, signal: run };
    signal?.addEventListener('abort', () => finish(false), listen);
    window.addEventListener('pagehide', () => finish(false), listen);
    dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        finish(true);
      },
      listen
    );
    dialog.addEventListener('close', () => finish(false), listen);
    const interrupted = new Promise((resolve) =>
      run.addEventListener('abort', () => resolve(false), { once: true })
    );
    try {
      const data = worlds[world];
      const assets = Object.fromEntries(data.files.map((name) => [name, new URL(name, base).href]));
      const ready = Promise.all(
        ['poker-arena.webp', 'hub-top.jpg', 'hub-media-portal.webp', 'hub-training-portal.webp'].map(
          (file) => {
            const image = new Image();
            image.src = assets[file];
            return image.decode();
          }
        )
      );
      if (!(await Promise.race([ready.then(() => true), interrupted])) || run.aborted || !canLaunch())
        return false;
      if (claim && (await Promise.race([claim(), interrupted])) !== true) return false;
      if (run.aborted || !canLaunch()) return false;
      document.body.append(dialog);
      dialog.showModal();
      if (run.aborted || !dialog.open) return false;
      createWorldLesson(target, world, { ...data, assets }, { signal: run, onExit: () => finish(true) });
      if (run.aborted) return false;
      mounted = true;
      target.shadowRoot.querySelector('.skip').focus({ preventScroll: true });
      return true;
    } catch (error) {
      if (!run.aborted) console.warn('World tour unavailable', error?.name);
      return false;
    } finally {
      if (!mounted) finish(false);
    }
  }
  window.SmarterWorldTours = Object.freeze({ open });
})();
