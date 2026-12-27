// Inlined by the Reddit-only documents so the form and quiz paint immediately.
export const REDDIT_START_CSS = `
:root {
  color-scheme: dark;
  --canvas: #050e15;
  --ink: #f3f8fb;
  --silver: #c1d0d9;
  --cyan: #78ddff;
  --edge: linear-gradient(128deg,#1c3443 0%,#b2ced9 13%,#f2f6f6 16%,#315f72 24%,#277193 52%,#a9ccdb 68%,#233d50 79%,#6e8c99 96%,#122530);
}
* { box-sizing: border-box; }
html,body { margin: 0; min-height:100%; background:var(--canvas); color:var(--ink); }
body { font: 16px/1.4 Arial, Helvetica, sans-serif; -webkit-font-smoothing:antialiased; }
button,input { font: inherit; } a { color:#9fe9ff; text-underline-offset:.15em; }
button,a,input { -webkit-tap-highlight-color:transparent; }
button { cursor:pointer; } button:disabled { cursor:wait; opacity:.7; }
[hidden] { display:none!important; }
/* Nothing shows before the opening. Lifts by itself if the script never runs. */
body.opening::before { content:""; position:fixed; inset:0; z-index:2147482999; background:#020306; animation:uncover 0s 9s forwards; }
@keyframes uncover { to { visibility:hidden; } }
:focus-visible { outline:3px solid #9cecff; outline-offset:3px; }

.masthead {
  background: #080e11 url('/images/bridge/black-quilted-leather.webp') center / auto 63px repeat;
  border-bottom: 1px solid #91afbc; box-shadow: 0 5px 12px #000a; position:relative; z-index:2;
}
.masthead::after {
  content:""; position:absolute; inset:auto 0 0; height:4px; pointer-events:none;
  background:#8ea3ad url('/images/bridge/header-chrome-rail.webp') center / 100% 100%;
}
.mast-inner {
  max-width:1344px; min-height:52px; margin:auto; padding:max(4px,env(safe-area-inset-top)) max(5%,env(safe-area-inset-right)) 5px max(5%,env(safe-area-inset-left));
  display:flex; align-items:center; justify-content:space-between; gap:18px;
}
.mast-inner img { width:clamp(153px,38vw,228px); height:auto; display:block; }
.sign-in { min-height: 44px; display:grid; place-items:center; padding:0 8px; font-weight:700; color:#e9f6ff; text-decoration:none; font-size:14px; text-shadow:0 2px 3px #000; }
.layout { max-width:1360px; margin:0 auto; padding-bottom:max(22px,env(safe-area-inset-bottom)); }
.portrait-column { min-width:0; }
.portrait {
  position:relative; isolation:isolate; overflow:hidden; min-height:174px; display:flex; align-items:flex-end;
  background:radial-gradient(ellipse at 70% 30%,#173744,#061018 78%);
}
.bridge-art { position:absolute; z-index:-2; inset:0 0 0 auto; width:84%; height:100%; object-fit:cover; object-position:center 49%; }
.portrait::after {
  content:""; position:absolute; z-index:-1; inset:0;
  background:linear-gradient(93deg,#05121c 0%,#05121ce8 17%,#06121c79 44%,transparent 73%),linear-gradient(0deg,#030c13 0%,#06131a4a 19%,transparent 57%);
}
.portrait-title { padding:22px 5.2% 17px; max-width:83%; }
.kicker,.offer p { color:var(--cyan); font-size:11px; font-weight:750; letter-spacing:.065em; margin:0; }
h1,h2,p { overflow-wrap:break-word; }
h1 {
  margin:7px 0 0; max-width:9.5em; font-size:clamp(35px,10.1vw,64px); line-height:.98;
  font-weight:900; font-style:italic; letter-spacing:-.057em; text-wrap:balance;
  color:#f7fafc; filter:drop-shadow(0 1px 0 #afc5ce) drop-shadow(0 2px 0 #3b535e) drop-shadow(0 4px 2px #041119);
}
@supports(background-clip:text) { h1 {
  background:linear-gradient(177deg,#fff 8%,#e4edf2 25%,#a6b7c2 44%,#fff 51%,#b8c7d0 76%,#e3eef4 95%);
  background-clip:text; -webkit-background-clip:text; color:transparent;
} }
.offer { padding:10px 5.2% 13px; border-bottom:1px solid #2d4653; background:linear-gradient(112deg,#10242e,#07131b 70%); }
.offer p { font-size:10px; letter-spacing:.055em; color:#9ec4d4; }
.offer-values { display:flex; flex-wrap:wrap; margin-top:4px; align-items:baseline; gap:0; color:#d8e4e9; font-size:clamp(11px,3.1vw,15px); }
.offer-values span { display:inline-flex; align-items:baseline; gap:.28em; }
.offer-values span + span { border-left:1px solid #50636b; padding-left:12px; margin-left:12px; }
.offer-values b { color:white; font-size:1.35em; font-style:italic; letter-spacing:-.035em; line-height:1; }
.actions-column { width:100%; padding:15px max(4.2%,env(safe-area-inset-right)) 0 max(4.2%,env(safe-area-inset-left)); min-width:0; }
.frame {
  border:2px solid transparent; border-radius:15px; padding:17px 16px;
  background:linear-gradient(145deg,#10232c,#06141c 53%,#07131a) padding-box,var(--edge) border-box;
  box-shadow:inset 0 0 0 1px #000c,inset 0 0 18px #4b9ab317,0 7px 18px #0006;
}
.kicker { font-size:10px; display:flex; align-items:center; gap:8px; }
.kicker span { width:19px; height:1px; background:currentColor; }
h2 { margin:9px 0 13px; font-size:clamp(19px,5vw,27px); font-weight:740; letter-spacing:-.035em; line-height:1.17; }
.choices { display:grid; gap:7px; counter-reset:choices; }
.choice {
  position:relative; display:flex; align-items:center; width:100%; min-height: 44px; padding:8px 11px; gap:10px;
  border:1px solid #49616b; border-radius:7px; color:#e9f4f8; background:linear-gradient(#15303b,#10222b 44%,#0b1921 62%,#12242b);
  box-shadow:inset 0 1px 0 #7293a040,0 2px 4px #0006; text-align:left; font-size:14px; line-height:1.22; font-weight:600;
}
.choice::before { counter-increment:choices; content:counter(choices,upper-alpha); display:grid; place-items:center; flex:0 0 23px; height:23px; border:1px solid #48616e; border-radius:50%; color:#c6d9e4; font-size:11px; background:#0a1721; }
.choice:hover,.choice:focus-visible { border-color:#67c9ed; }
.choice.is-right { border-color:#66cef8; background:linear-gradient(110deg,#154059,#112a38); }
.choice.is-right::before { content:"✓"; border-color:#8ddfff; background:#0a5f80; color:white; }
.choice.is-wrong { border-color:#ba8792; }
.choice.is-wrong::before { content:"×"; border-color:#c29098; color:#ffb1bd; }
.feedback,.explain { margin:0; } .feedback:empty,.hint:empty,#copy-status:empty {display:none;}
.feedback { border-top:1px solid #314653; padding-top:11px; margin-top:12px; color:var(--cyan); font-weight:700; font-size:15px; }
.explain,.summary { color:#c5d6df; font-size:14px; line-height:1.46; margin:5px 0 13px; }
.hit {
  width:100%; min-height: 44px; display:flex; justify-content:center; align-items:center; gap:8px;
  text-align:center; text-decoration:none; border:none; font-size:15px; font-weight:700; color:var(--ink);
}
.hit.primary {
  min-height:52px; padding:12px 9% 15px; font-size:clamp(17px,4.7vw,23px); line-height:1.1; font-weight:750; letter-spacing:-.02em;
  color:white; text-shadow:0 2px 3px #051827; background:transparent url('/images/bridge/electric-blue-cta-skin.webp') center / 100% 100% no-repeat;
}
.hit.primary:hover { filter:brightness(1.12); }
.hit.secondary,.sign-in {
  border:1px solid #7292a3; border-radius:8px; color:#e8f7ff;
  background:linear-gradient(#1e3542,#0c1c28 46%,#091823 60%,#142c3c);
  box-shadow:inset 0 1px 1px #b0dfee50, 0 2px 4px #0007;
}
.sign-in { min-width:70px; min-height:34px; position:relative; }
.sign-in::before { content:""; position:absolute; inset:-5px 0; }
#after-quiz { display:grid; gap:6px; margin-top:8px; }
.cta-block { margin:10px 2px 0; }
.tourney-note { margin:15px 4px; font-size:12px; line-height:1.45; color:#a7bdc8; }
.tourney-note b { font-size:13px; color:#d7e7ef; }
.field { display:block; font-size:14px; line-height:1.2; font-weight:650; margin:10px 0 4px; }
.email-fields .field:first-child {margin-top:0;}
input {
  width:100%; min-height: 44px; padding:9px 12px; margin:0; border:1px solid #587384; border-radius:7px;
  font-size:16px; color:white; background:linear-gradient(#060f16,#0b1c26); box-shadow:inset 0 2px 5px #0008,0 1px 0 #a7d3e522;
}
.hint,.error,.legal,.signin,.browser-help p {font-size:12px;line-height:1.4;color:#b5c8d2;}
.hint {margin:4px 0 0;} .error {color:#ffb8bc;margin:9px 0;}
#create-account {margin-top:12px;}
.legal {text-align:center;margin:7px 0 12px;}
.or {display:flex;gap:10px;align-items:center;justify-content:center;color:#9fb4be;font-size:12px;margin:12px 0 7px;}
.or::before,.or::after {content:"";height:1px;background:#304551;flex:1;}
.social { display:grid; gap:14px; margin:18px 0; }
.social button {
  position:relative; min-height:50px; padding:12px 40px; border:1px solid; border-radius:10px;
  font-size:16px; font-weight:650; line-height:1.4; box-shadow:0 3px 6px #0005;
}
.social img { position:absolute; left:15px; width:20px; height:20px; }
.social .google { background:#fff; border-color:#aab1ba; color:#1f1f1f; }
.social .facebook { background:#1059ba; border-color:#659adf; color:#fff; }
.social button:hover { filter:brightness(.95); }
.social button:active { transform:translateY(1px); }
#alias-status[data-state="available"] { color:#89e7aa; }
#alias-status[data-state="taken"] { color:#ff9da4; }
.browser-help { margin-top:12px; padding-top:12px; border-top:1px solid #334956; }
.browser-help p {margin:4px 0 9px;}
#copy-link {font-size:16px;} #copy-link-btn {margin-top:6px;}
.signin {text-align:center;margin:13px 0 0;}
body[data-result] .offer,body[data-result] .masthead .sign-in {display:none;}
#bonus-panel {padding:20px 16px;}
#bonus-panel h2 {margin-bottom:6px;}
.reward-list {list-style:none;padding:0;margin:17px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.reward-list li {
  display:flex;align-items:center;flex-direction:column;min-width:0;padding:9px 3px 10px;gap:4px;
  border:1px solid #527080;border-radius:7px;background:radial-gradient(ellipse at top,#1c4155,#0b1b26 70%);box-shadow:inset 0 1px 0 #a5ccda40;
  text-align:center;font-weight:600;font-size:11px;line-height:1.1;color:#c6dce8;
}
.reward-list strong {font-size:27px;line-height:1;font-style:italic;letter-spacing:-.055em;color:#fff;}
.prize-icon {width:40px;height:35px;display:block;background:transparent center / contain no-repeat;}
.reward-diamonds .prize-icon {
  border-radius:50%;
  -webkit-mask-image:radial-gradient(ellipse closest-side,#000 67%,transparent 100%);
  mask-image:radial-gradient(ellipse closest-side,#000 67%,transparent 100%);
}
.reward-diamonds .prize-icon {background-image:url('/images/smarterdesign/headers/store-diamonds-seal.webp');}
.reward-chips .prize-icon {width:31px;height:28px;margin:4px 0 3px;border:3px dashed #c2eaf9;border-radius:50%;background:radial-gradient(ellipse,#3b8aad 20%,#102e46 26%,#5789a0 35%,#16394e 40%);box-shadow:0 2px 0 #234c64,0 4px 0 #97b9c7,0 6px 0 #1b3e52;transform:scaleY(.7) rotate(-15deg);}
#enter-arena { margin-top:8px;}
@media(max-width:359px) {
  .mast-inner{min-height:46px;} .portrait{min-height:128px;} .portrait-title{padding:12px 5%;} h1{font-size:33px;}
  .frame{padding:13px 11px;}.offer {padding:8px 5%;}.offer-values span+span{margin-left:8px;padding-left:8px;}
  .actions-column{padding-top:10px;}
}
@media(min-width:640px) and (max-width:879px) {
 .layout{max-width:46rem;} .portrait{min-height:clamp(180px,26svh,240px);} .actions-column{padding:22px 5% 0;}
}
@media(min-width:880px) {
  body{background:radial-gradient(ellipse at top,#142e3b,#071219 72%);}
  .mast-inner {
    --header-gutter:clamp(24px,4vw,54px);
    min-height:66px;
    padding-inline:max(var(--header-gutter),env(safe-area-inset-left)) max(var(--header-gutter),env(safe-area-inset-right));
  }
  .layout {
    --gutter:clamp(24px,4.5vw,61px);
    display:grid;grid-template-columns:minmax(0,1.16fr) minmax(0,.94fr);gap:clamp(25px,4vw,54px);align-items:center;
    min-height:min(calc(100svh - 66px),64rem);
    padding-block:30px max(30px,env(safe-area-inset-bottom));
    padding-inline:max(var(--gutter),env(safe-area-inset-left)) max(var(--gutter),env(safe-area-inset-right));
  }
  .portrait-column{position:relative;overflow:hidden;border:1px solid #3c5561;border-radius:13px;background:#06131b;box-shadow:0 12px 36px #0006;}
  .portrait{min-height:clamp(290px,min(43vw,65svh),620px);align-items:flex-end;}
  .bridge-art{inset:0;width:100%;object-position:50% 48%;}
  .portrait::after{background:linear-gradient(0deg,#050d14 0%,#05101ae3 11%,#09182030 43%,transparent 58%);}
  .portrait-title{max-width:100%;padding:5.5%;}h1{font-size:clamp(47px,5.3vw,83px);max-width:9em;}
  .offer{padding:18px 5.5%;border-top:1px solid #324b58;border-bottom:none;}
  .offer-values{margin-top:7px;} .actions-column{padding:0;}
  .frame,#bonus-panel{padding:clamp(22px,2.4vw,33px);}
  h2{font-size:clamp(22px,2.05vw,32px);} .choice{min-height:51px;font-size:16px;}
  .hit.primary{min-height:64px;} .cta-block{margin:15px 4px;}
  .reward-list li{padding:14px 5px;font-size:13px;}
}
/* Put the first answer or form field alongside the artwork when height is scarce. */
@media (min-width:568px) and (max-height:540px) and (orientation:landscape) {
  .mast-inner {min-height:48px;padding-block:max(4px,env(safe-area-inset-top)) 5px;}
  .mast-inner img {width:clamp(153px,21vw,205px);}
  .layout {
    --gutter:clamp(12px,3vw,40px);
    display:grid;grid-template-columns:minmax(0,.76fr) minmax(0,1.24fr);align-items:start;align-content:start;
    max-width:1360px;gap:clamp(12px,2.5vw,32px);min-height:calc(100svh - 48px);
    padding-block:12px max(18px,env(safe-area-inset-bottom));
    padding-inline:max(var(--gutter),env(safe-area-inset-left)) max(var(--gutter),env(safe-area-inset-right));
  }
  .portrait {min-height:clamp(128px,42svh,220px);}
  .portrait-title {max-width:100%;padding:12px 6%;}
  h1 {font-size:clamp(29px,4.2vw,52px);}
  .offer {padding:10px 6%;}
  .offer-values {column-gap:8px;row-gap:4px;font-size:12px;}
  .offer-values span + span {margin:0;padding:0;border:0;}
  .actions-column {padding:0;}
  .frame,#bonus-panel {padding:clamp(12px,1.7vw,22px);}
  h2 {font-size:clamp(18px,2.5vw,26px);}
}
@media(forced-colors:active){h1{color:CanvasText;filter:none;}.hit,.choice,.frame{border:1px solid ButtonText;}}
`;
