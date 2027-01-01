import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

// Creation is off for players (custom-avatar-creation-is-off.law.test.mjs). The creator stays
// proven here with its switch on, so turning it back on is not a rebuild.
const switchedOn = { 'passes.mjs': { CUSTOM_AVATAR_CREATION_OPEN: true } };
function mountComponent(path, fixtures, request) {
  const js = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, allowJs: true, esModuleInterop:true },
  }).outputText;
  const out = {};
  new Function('exports','require','document','window','fetch',js)(out,
    name => fixtures[name.split('/').pop()] || switchedOn[name.split('/').pop()] || require(name), {body:{}}, {dispatchEvent(){}}, request);
  return out.default;
}

test('The gallery opens an in-page popup, a failed generation is visible, a save can retry exactly once without losing the preview', async t => {
  const url = 'https://fixture.invalid/portrait.png';
  let generated = 0, saved = 0;
  const rows = Array.from({length:4}, (_,i)=>({id:String(i),image_url:'saved'+i}));
  const fixtures = {
    'react-dom': {createPortal:node=>node},
    AvatarContext:{useAvatar:()=>({user:{id:'player'},isVip:false,refreshAvatar:async()=>{},
      createCustomAvatar:async()=> ++generated===1 ? {success:false,error:'No preview'} : {success:true,imageUrl:url}})},
    'avatar-service':{getCustomAvatarGallery:async()=>rows,getAvailableAvatars:async()=>[]},
    'avatarImageModelSlotGuard.mjs':{},'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},
    authUtils:{getFreshAccessToken:async()=>'fixture'}, broadcastSync:{broadcastSync(){}},
    FeatureGatePopup:{useFeatureGate:()=>({isVip:true,hasAccess:true,guardAction:fn=>fn()})},
    VipKit:{VipDialog:({children})=>children},'CustomAvatarBuilder.module.css':{}, AvatarExamples:()=>null,
    SPImage:({alt})=>React.createElement('img',{alt}),toastStore:{},
  };
  fixtures.CustomAvatarBuilder = mountComponent('src/components/avatars/CustomAvatarBuilder.jsx',fixtures,async (path,init)=>{
    assert.equal(path,'/api/avatar/accept');
    assert.equal(JSON.parse(init.body).imageUrl,url);
    return Response.json(++saved===1 ? {success:false,error:'Save refused'} :
      {success:true,avatar:{id:'new',image_url:url}});
  });
  const Gallery = mountComponent('src/components/avatars/AvatarGallery.jsx',fixtures);
  let view;
  await act(async()=>{view=create(React.createElement(Gallery,{openCreator:true}));});
  t.after(()=>act(()=>view.unmount()));
  const find = text=>view.root.findAllByType('button').find(el=>el.children.includes(text));
  assert.equal(view.root.findAllByType('img').filter(el=>/^Custom Avatar /.test(el.props.alt)).length,4,'a lapsed member keeps their saved portraits');
  assert.match(readFileSync('pages/hub/avatars.js','utf8'),/router.query.create === '1'/);
  assert.equal(view.root.findAllByType('textarea').length,1);
  await act(async()=>view.root.findByType('textarea').props.onChange({target:{value:'a fox'}}));
  await act(async()=>{ find('Generate Avatar').props.onClick(); });
  assert.equal(view.root.findByProps({role:'alert'}).children[0],'No preview');
  await act(async()=>{ find('Generate Avatar').props.onClick(); });
  const save = () => find('Save And Use In Arena');
  assert.equal(save().props.disabled,true);
  await act(async()=>view.root.findByProps({alt:'Generated Poker Avatar'}).props.onLoad());
  assert.equal(save().props.disabled,false);
  await act(async()=>{save().props.onClick(); save().props.onClick();});
  assert.equal(saved,1);
  assert.equal(view.root.findByProps({role:'alert'}).children[0],'Save refused');
  await act(async()=>{save().props.onClick();});
  assert.equal(saved,2);
  assert.equal(generated,2);
  assert.equal(find('Return To Arena'),undefined);
  assert.ok(view.root.findAllByProps({role:'status'}).some(el=>el.children.includes('Your Poker Avatar Is Active.')));
  await act(async()=>find('View Gallery').props.onClick());
  assert.equal(view.root.findAllByType('textarea').length,0);
  assert.equal(view.root.findAllByType('img').filter(el=>/^Custom Avatar /.test(el.props.alt)).length,5);
  await act(async()=>find('Create Custom Avatar').props.onClick());
  assert.equal(view.root.findAllByType('textarea').length,1);
  assert.doesNotMatch(readFileSync('src/components/avatars/CustomAvatarBuilder.jsx','utf8'),/window\.(?:open|close|location)|router\.(push|replace)/);
});

test('a list asked for before VIP was known never locks a member\'s avatars', async t => {
  let context = {user:{id:'player'},isVip:false,vipResolved:false,refreshAvatar:async()=>{}};
  const answers = [];
  const fixtures = {
    AvatarContext:{useAvatar:()=>context},
    'avatar-service':{getCustomAvatarGallery:async()=>[],getAvailableAvatars:(id,tier,vip)=>new Promise(done=>answers.push({vip,done}))},
    'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},CustomAvatarBuilder:()=>null,AvatarExamples:()=>null,
    SPImage:({alt})=>React.createElement('img',{alt}),toastStore:{},
  };
  const Gallery = mountComponent('src/components/avatars/AvatarGallery.jsx',fixtures);
  const avatar = isLocked=>[{id:'vip-1',name:'Pro Wrestler',tier:'VIP',category:'SPORTS',image:'/avatars/vip/x.webp',isLocked}];
  let view;
  await act(async()=>{view=create(React.createElement(Gallery));});
  t.after(()=>act(()=>view.unmount()));
  context = {...context,isVip:true,vipResolved:true};
  await act(async()=>{view.update(React.createElement(Gallery));});
  assert.deepEqual(answers.map(a=>a.vip),[false,true]);
  await act(async()=>answers[1].done(avatar(false)));
  await act(async()=>answers[0].done(avatar(true)));
  const page = JSON.stringify(view.toJSON());
  assert.match(page,/Pro Wrestler/);
  assert.doesNotMatch(page,/VIP ONLY|LOCKED/);
});

test('Profile Edit opens the creator in place and can return to the gallery without navigation', async t => {
  const source = readFileSync('pages/hub/profile-edit.js','utf8');
  // The original six-button flex row pushed Create to x=426 on a 390px viewport.
  assert.match(source,/className="profile-edit-tools"[^]*?className="profile-create-avatar"/);
  assert.match(source,/\.profile-edit-tools\s*\{\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(source,/\.profile-create-avatar\s*\{\s*grid-column:\s*1 \/ -1;/);
  assert.doesNotMatch(source,/router\.push\(['"]\/hub\/avatars/);
  assert.match(source,/onClick=\{\(\) => setAvatarCreatorOpen\(true\)\}[^]*?Build A Custom Avatar[^]*?CUSTOM_AVATAR_CREATION_OPEN && avatarCreatorOpen && \(\s*<AvatarSelectorModal isOpen startCreating/);
  const Creator = () => null;
  const Gallery = () => null;
  const Selector = mountComponent('src/components/avatars/AvatarSelectorModal.jsx', {
    CustomAvatarBuilder:Creator, AvatarGallery:Gallery
  });
  let closed=0, view;
  await act(async()=>{view=create(React.createElement(Selector,{isOpen:true,startCreating:true,onClose:()=>{closed++;}}));});
  t.after(()=>act(()=>view.unmount()));
  const popup=view.root.findByType(Creator);
  assert.equal(view.root.findAllByType(Gallery).length,0);
  await act(async()=>popup.props.onViewGallery());
  assert.equal(view.root.findAllByType(Gallery).length,1);
  assert.equal(closed,0);
  await act(async()=>view.root.findByProps({'aria-label':'Close'}).props.onClick());
  assert.equal(closed,1);
});

test('selecting a custom portrait unmounts previous pixels and reuses the original preview URL', async t => {
  const image = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/custom-avatars/generated/preview.png';
  let avatar = { type:'preset', imageUrl:'/avatars/free/ninja.webp' };
  const Gallery = mountComponent('src/components/avatars/AvatarGallery.jsx',{
    AvatarContext:{useAvatar:()=>({user:{id:'player'},isVip:true,avatar})},
    'avatar-service':{getCustomAvatarGallery:async()=>[{id:'new',image_url:image}],getAvailableAvatars:async()=>[]},
    CustomAvatarBuilder:()=>null, AvatarExamples:()=>null, toastStore:{}, 'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},
    SPImage:props=>React.createElement('img',props)
  });
  let view;
  await act(async()=>{view=create(React.createElement(Gallery));});
  t.after(()=>act(()=>view.unmount()));
  const current=()=>view.root.findAllByType('img').find(el=>el.props.alt==='Current Avatar');
  const previous=current();
  await act(async()=>previous.props.onLoad());
  avatar={type:'custom',imageUrl:image};
  await act(async()=>view.update(React.createElement(Gallery)));
  assert.equal(previous===current(),false,'never retain the old portrait while a new URL decodes');
  assert.equal(current().props.src,image);
  assert.equal(current().props.unoptimized,true);
  assert.equal(current().props.loading,'eager');
  assert.equal(view.root.findAllByType('img').find(el=>el.props.alt==='Active Custom Avatar').props.unoptimized,true);
});

test('regenerating keeps the earlier portrait, and choosing it saves that one', async t => {
  const urls = ['https://fixture.invalid/one.png', 'https://fixture.invalid/two.png'];
  let made = 0, sent;
  const Builder = mountComponent('src/components/avatars/CustomAvatarBuilder.jsx', {
    'react-dom': {createPortal:node=>node},
    AvatarContext:{useAvatar:()=>({user:{id:'player'},refreshAvatar:async()=>{},
      createCustomAvatar:async()=>({success:true,imageUrl:urls[made++]})})},
    'avatar-service':{getCustomAvatarGallery:async()=>[]},
    'avatarImageModelSlotGuard.mjs':{},'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},
    authUtils:{getFreshAccessToken:async()=>'fixture'}, broadcastSync:{broadcastSync(){}},
    FeatureGatePopup:{useFeatureGate:()=>({isVip:true,hasAccess:true,guardAction:fn=>fn()})},
    VipKit:{VipDialog:({children})=>children},'CustomAvatarBuilder.module.css':{}, AvatarExamples:()=>null,
  }, async (_path,init)=>{ sent=JSON.parse(init.body).imageUrl; return Response.json({success:true,avatar:{id:'new',image_url:sent}}); });
  let view;
  await act(async()=>{view=create(React.createElement(Builder));});
  t.after(()=>act(()=>view.unmount()));
  const find = text=>view.root.findAllByType('button').find(el=>el.children.includes(text));
  const portrait = () => view.root.findByProps({alt:'Generated Poker Avatar'});
  await act(async()=>view.root.findByType('textarea').props.onChange({target:{value:'a fox'}}));
  await act(async()=>{ find('Generate Avatar').props.onClick(); });
  await act(async()=>{ find('Regenerate').props.onClick(); });
  assert.equal(portrait().props.src, urls[1]);
  await act(async()=>view.root.findByProps({'aria-label':'Portrait 1'}).props.onClick());
  assert.equal(portrait().props.src, urls[0]);
  await act(async()=>find('Change Description').props.onClick());
  await act(async()=>find('Back To Your Portraits').props.onClick());
  await act(async()=>view.root.findByProps({'aria-label':'Portrait 1'}).props.onClick());
  await act(async()=>portrait().props.onLoad());
  await act(async()=>{ find('Save And Use In Arena').props.onClick(); });
  assert.equal(sent, urls[0]);
});

test('a large phone photo is shrunk to a JPEG before it is sent', () => {
  const service = readFileSync('src/services/avatar-service.js','utf8');
  assert.match(service,/photoBase64 = await avatarPhotoData\(photoFile\)/);
  assert.doesNotMatch(service,/readAsDataURL\(photoFile\)/);
  assert.doesNotMatch(readFileSync('src/components/avatars/CustomAvatarBuilder.jsx','utf8'),/3 \* 1024 \* 1024/);
});

test('examples show only to a player the server says is not VIP, and open the creator in the page', async t => {
  const Examples = mountComponent('src/components/avatars/AvatarExamples.jsx', {'AvatarExamples.module.css':{}});
  const Builder = () => null;
  const shown = async account => {
    const Gallery = mountComponent('src/components/avatars/AvatarGallery.jsx',{
      AvatarContext:{useAvatar:()=>({user:{id:'player'},avatar:null,...account})},
      'avatar-service':{getCustomAvatarGallery:async()=>[],getAvailableAvatars:async()=>[]},
      CustomAvatarBuilder:Builder, AvatarExamples:Examples, toastStore:{}, 'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},
      SPImage:props=>React.createElement('img',props)
    });
    let view;
    await act(async()=>{view=create(React.createElement(Gallery));});
    t.after(()=>act(()=>view.unmount()));
    return view;
  };
  assert.equal((await shown({isVip:true,vipResolved:true})).root.findAllByType(Examples).length,0);
  assert.equal((await shown({isVip:false,vipResolved:false})).root.findAllByType(Examples).length,0,'an unknown answer is not "not VIP"');
  const view = await shown({isVip:false,vipResolved:true});
  const card = view.root.findByType(Examples);
  for (const img of card.findAllByType('img')) assert.ok(readFileSync('public' + img.props.src).length > 1000, img.props.src);
  assert.equal(view.root.findAllByType(Builder).length,0);
  await act(async()=>card.findByType('button').props.onClick());
  assert.equal(view.root.findAllByType(Builder).length,1);
});

test('a player without access sees the examples beside the access options', async t => {
  const Examples = () => null;
  const Builder = mountComponent('src/components/avatars/CustomAvatarBuilder.jsx', {
    'react-dom': {createPortal:node=>node}, AvatarExamples:Examples,
    AvatarContext:{useAvatar:()=>({user:{id:'player'}})}, 'avatar-service':{getCustomAvatarGallery:async()=>[]},
    'avatarImageModelSlotGuard.mjs':{},'customPortraitStyle.mjs':{},authUtils:{},broadcastSync:{},
    FeatureGatePopup:{useFeatureGate:()=>({isVip:false,hasAccess:false})},
    VipKit:{VipDialog:({children})=>children},'CustomAvatarBuilder.module.css':{},
  });
  let view;
  await act(async()=>{view=create(React.createElement(Builder));});
  t.after(()=>act(()=>view.unmount()));
  assert.equal(view.root.findAllByType(Examples).length,1);
  assert.ok(view.root.findAllByType('button').some(b=>b.children.includes('View Access Options')));
});

test('a verified VIP receipt opens the creator over the receipt, and no other receipt offers it', async t => {
  const Creator = () => null;
  const Panel = mountComponent('src/components/diamond-store/CheckoutStatusPanel.jsx', {
    dynamic:()=>Creator, link:({children})=>children, VipClubClaim:{VipClubClaim:()=>null}, 'CheckoutStatusPanel.module.css':{},
    'marketplaceCopy':{marketplaceCopy:x=>x}, checkoutReconciliation:{checkoutReceiptHref:()=>null},
    'formatStoreMoney.mjs':{formatUsdCents:()=>'$20'}, 'vipSignupPromo.mjs':{VIP_SIGNUP_PROMO_COPY:{}},
  });
  globalThis.requestAnimationFrame ??= () => 0; globalThis.cancelAnimationFrame ??= () => {};
  const offer = async (status, receipt) => {
    let view;
    await act(async()=>{view=create(React.createElement(Panel,{state:{status,receipt}}));});
    t.after(()=>act(()=>view.unmount()));
    return [view, view.root.findAllByType('button').find(b=>[].concat(b.props.children).includes('Create Your VIP Avatar'))];
  };
  const vip = {type:'subscription',orderSource:'vip',paymentStatus:'paid',sessionId:'cs_live_000000000001'};
  const signup = {action:'phone',vipThrough:'2028-03-10T00:00:00.000Z',diamonds:500,chips:0};
  for (const [status,receipt] of [['complete',vip],['complete',{...vip,type:'vip_lifetime'}],['pending',{...vip,vipSignup:signup}]]) {
    const [view,button] = await offer(status,receipt);
    assert.ok(button,status + receipt.type);
    assert.equal(view.root.findAllByType(Creator).length,0);
    await act(async()=>button.props.onClick());
    assert.deepEqual([view.root.findByType(Creator).props.isOpen,view.root.findByType(Creator).props.startCreating],[true,true]);
    await act(async()=>view.root.findByType(Creator).props.onClose());
    assert.equal(view.root.findAllByType(Creator).length,0);
  }
  const panel = readFileSync('src/components/diamond-store/CheckoutStatusPanel.jsx','utf8');
  assert.ok(
    panel.indexOf('Verify Phone To Claim 25 Chips</Link>') > 0 &&
      panel.indexOf('Verify Phone To Claim 25 Chips</Link>') < panel.indexOf('Create Your VIP Avatar'),
    'delivering the benefits comes first'
  );
  for (const [status,receipt] of [['pending',vip],['verifying',vip],['refunded',vip],['failed',vip],
    ['pending',{...vip,vipSignup:{...signup,vipThrough:null}}],['complete',{...vip,type:'diamonds',orderSource:'diamonds'}],
    ['complete',{...vip,orderSource:null}],['canceled',null]]) {
    assert.equal((await offer(status,receipt))[1],undefined,status);
  }
});
