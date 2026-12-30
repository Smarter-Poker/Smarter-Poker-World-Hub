import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

function mountComponent(path, fixtures, request) {
  const js = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, allowJs: true, esModuleInterop:true },
  }).outputText;
  const out = {};
  new Function('exports','require','document','window','fetch',js)(out,
    name => fixtures[name.split('/').pop()] || require(name), {body:{}}, {dispatchEvent(){}}, request);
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
    VipKit:{VipDialog:({children})=>children},'CustomAvatarBuilder.module.css':{},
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

test('Profile Edit opens the creator in place and can return to the gallery without navigation', async t => {
  const source = readFileSync('pages/hub/profile-edit.js','utf8');
  // The original six-button flex row pushed Create to x=426 on a 390px viewport.
  assert.match(source,/className="profile-edit-tools"[^]*?className="profile-create-avatar"/);
  assert.match(source,/\.profile-edit-tools\s*\{\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(source,/\.profile-create-avatar\s*\{\s*grid-column:\s*1 \/ -1;/);
  assert.doesNotMatch(source,/router\.push\(['"]\/hub\/avatars/);
  assert.match(source,/onClick=\{\(\) => setAvatarCreatorOpen\(true\)\}[^]*?Build A Custom Avatar[^]*?avatarCreatorOpen && \(\s*<AvatarSelectorModal isOpen startCreating/);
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
    CustomAvatarBuilder:()=>null, toastStore:{}, 'customPortraitStyle.mjs':{customPortraitStyle:()=>({})},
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
    VipKit:{VipDialog:({children})=>children},'CustomAvatarBuilder.module.css':{},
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
