import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const { create, act } = require('react-test-renderer');
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const compile = name => ts.transpileModule(read('src/components/admin/' + name + '.jsx'), {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const compiled = compile('OrganizerInvites');
const contacts = compile('OrganizerContacts');
const id = '11111111-1111-4111-8111-111111111111';
const inviteId = '22222222-2222-4222-8222-222222222222';
const email = 'owner@example.invalid';
const expiresAt = '2099-01-01T00:00:00.123456+00:00';
const row = { id, name:'Pine Club', city:'Austin', state:'TX', email, blocked:null, invitation:null };
const nextInvite = { id:inviteId, email, expiresAt, status:'pending' };
const response = (body, status=200) => ({response: {status, ok:status===200, json:async()=>body}});
const listed = (item=row) => response({success:true, rows:[item], hasMore:false});
const success = ({code}) => response({
  success:true, id:inviteId, expiresAt,
  link:'https://smarter.poker/hub/poker-near-me/claim-venue?organizer=' + inviteId + '#proof=' + code,
});
const event = {preventDefault(){}};

async function mount(reply, props={}) {
  const sent = [], copied = [];
  const details = { open:false };
  const api = {
    adminFetch:async (url, options) => {
      const body = options.body && JSON.parse(options.body);
      sent.push({url, body});
      return reply(body, sent.length);
    },
    copyTextWithFallback:async value => { copied.push(value); return true; },
    buildAdminMfaHref: enroll => enroll ? '/enroll' : '/verify',
  };
  const exports = {};
  const context = {
    exports, URL, URLSearchParams, crypto:webcrypto,
    window:{location:{hash:'#organizer-invites'},addEventListener(){},removeEventListener(){}},
    require(name) {
      if (name === './OrganizerContacts') {
        const child = {};
        vm.runInNewContext(contacts, {...context, exports: child});
        return child;
      }
      if (name === 'react') return React;
      if (name === 'next/link') return 'a';
      if (name.endsWith('/adminClientFetch')) return api;
      if (name.endsWith('.css') || name.endsWith('/searchInputHardening.mjs')) return {};
      throw Error(name);
    },
  };
  vm.runInNewContext(compiled, context);
  let view;
  await act(async () => {
    view = create(React.createElement(exports.default, props), {
      createNodeMock: el => el.type === 'details' ? details : null,
    });
  });
  const by = type => view.root.findAllByType(type);
  const button = title => by('button').find(b => b.children[0] === title);
  const click = title => act(async () => { button(title).props.onClick(); });
  const toggle = open => act(async () => {
    details.open = open;
    by('details')[0].props.onToggle({currentTarget:details});
  });
  assert.equal(details.open,true);
  await toggle(true);
  const prepare = async () => {
    await click('Prepare Invitation');
    assert.equal(button('Create Invitation').props.disabled,true);
    await act(async () => { by('textarea')[0].props.onChange({target:{value:'Called published number and confirmed owner'}}); });
    await act(async () => { by('input').find(i=>i.props.type==='checkbox').props.onChange({target:{checked:true}}); });
    assert.equal(button('Create Invitation').props.disabled,false);
  };
  const issue = async (times=1) => act(async () => {
    const submit = by('form')[1].props.onSubmit;
    for(let i=0;i<times;i++) submit(event);
  });
  return {sent,copied,by,button,click,toggle,prepare,issue,markup:()=>JSON.stringify(view.toJSON())};
}

test('venue reports and both growth lead lists reach the same invitation picker', async () => {
  const parent = read('pages/admin/venue-reports.js');
  assert.match(parent, /<OrganizerInvites\s/);
  const crm = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
  assert.match(crm, /inviteKind=social&inviteId=\$\{encodeURIComponent\(lead.id\)\}#organizer-invites/);
  assert.match(crm, /inviteKind=lead&inviteId=\$\{encodeURIComponent\(row.id\)\}#organizer-invites/);
  assert.match(crm, /inviteKind=venue&inviteId=\$\{encodeURIComponent\(room.venueId\)\}#organizer-invites/);
  for (const initialKind of ['venue','social','lead','group','import']) {
    const initialId = initialKind === 'venue' ? '312' : id;
    const panel = await mount(() => response({
      success:true, rows:[{...row,id:initialId},{...row,id:'12',name:'Other Club 312'}], hasMore:true,
    }), {initialKind,initialId});
    assert.equal(panel.by('article').length,1);
    assert.ok(!panel.markup().includes('Other Club 312'));
    assert.equal(panel.sent[0].url, '/api/admin/organizer-invites?kind=' + initialKind + '&q=' + initialId + '&page=0');
    assert.ok(panel.button('Prepare Invitation'));
  }
});

test('uncertain issue retries the same operation and proof, copy checks status and revocation clears access', async () => {
  let attempts = 0;
  const panel = await mount(body => {
    if (!body) return listed(attempts ? {...row,invitation:nextInvite} : row);
    if (body.action === 'revoke') return response({success:true,id:body.id});
    if (!attempts++) throw Error('lost receipt');
    return success(body);
  });
  await panel.prepare();
  await panel.issue(2);
  assert.equal(panel.sent.length,2);
  assert.match(panel.markup(),/Creation Unconfirmed/);
  assert.ok(!panel.button('Copy Link'));
  await panel.issue();
  const first = panel.sent[1].body;
  assert.equal(first.action,'issue');
  assert.equal(first.verified,true);
  assert.equal(first.email,email);
  assert.equal(first.id,id);
  assert.match(first.code,/^[0-9a-f]{64}$/);
  assert.match(first.requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(panel.sent[2].body,first);
  assert.ok(!panel.markup().includes(first.code));
  assert.equal(panel.copied.length,0);
  await panel.click('Copy Invitation');
  assert.ok(panel.copied[0].endsWith('#proof=' + first.code));
  assert.ok(!panel.copied[0].includes(first.evidence));
  assert.ok(!panel.copied[0].includes(email));
  await panel.click('Revoke');
  assert.equal(panel.sent.length,4);
  await panel.click('Confirm Revocation');
  assert.deepEqual(panel.sent[4].body,{action:'revoke',id:inviteId});
  assert.ok(!panel.button('Copy Link'));
  assert.ok(panel.button('Prepare Invitation'));
});

test('stale, blocked, accepted and restored records never expose a copy action or a new claim', async () => {
  for(const item of [{...row,blocked:'Managed'}, {...row,invitation:nextInvite},
    {...row,invitation:{...nextInvite,status:'accepted'}}]){
    const panel = await mount(()=>listed(item));
    assert.ok(!panel.button('Copy Link'));
    assert.ok(!panel.button('Prepare Invitation'));
  }
  const panel = await mount((body,n)=>body ? success(body) : n===1 ? listed() :
    listed({...row,invitation:nextInvite,blocked:'Do Not Contact'}));
  await panel.prepare();
  await panel.issue();
  await panel.click('Copy Link');
  assert.equal(panel.copied.length,0);
  assert.ok(!panel.button('Copy Invitation'));
});

test('closing drops the secret and a changed recipient requires a new approval', async () => {
  const panel = await mount(body=>body ? success(body) : listed());
  await panel.prepare();
  await act(async()=>{panel.by('input').find(i=>i.props.type==='email').props.onChange({target:{value:'other@example.invalid'}});});
  assert.equal(panel.button('Create Invitation').props.disabled,true);
  await act(async()=>{panel.by('input').find(i=>i.props.type==='checkbox').props.onChange({target:{checked:true}});});
  await panel.issue();
  assert.ok(panel.button('Copy Link'));
  await panel.toggle(false);
  await panel.toggle(true);
  assert.ok(!panel.button('Copy Link'));
  assert.ok(panel.button('Revoke'));
});

test('MFA and unexpected response destinations fail closed', async () => {
  const mfa = await mount(()=>response({code:'mfa_required',requiresEnrollment:true},403));
  assert.equal(mfa.by('a')[0].props.href,'/enroll');
  const panel = await mount(body=>body ? response({success:true,id:inviteId,expiresAt,link:'https://example.invalid/other'}) : listed());
  await panel.prepare();
  await panel.issue();
  assert.match(panel.markup(),/Creation Unconfirmed/);
  assert.ok(!panel.button('Copy Link'));
});

test('an exact match may be mixed-case on entry, but a changed invitation or recipient can never be copied', async () => {
  for (const invitation of [{...nextInvite,email:'other@example.invalid'},{...nextInvite,id},
    {...nextInvite,expiresAt:'2001-04-03T01:00:00Z'}]) {
    const panel = await mount((body,n) => body ? success(body) : n === 1
      ? listed({...row,email:'Owner@Example.Invalid'})
      : listed({...row,invitation}));
    await panel.prepare();
    await panel.issue();
    assert.equal(panel.sent[1].body.email,email);
    await panel.click('Copy Invitation');
    assert.equal(panel.copied.length,0);
    assert.ok(!panel.button('Copy Link'));
  }
});

const site = 'https://club.example.invalid/';
const details = {
  success:true, blocked:null, website:site, checkedAt:expiresAt,
  contacts:[{type:'email', value:'staff@example.invalid', sourceUrl:site+'about?key=private', foundAt:expiresAt}],
};

test('business contacts load on demand only, without changing invitation data or sending anything', async () => {
  for (const initialKind of ['venue','lead','social','group','import']) {
    const target = initialKind === 'venue' ? '312' : id;
    const panel = await mount((body,n)=> n===1 ? listed({...row,id:target}) : response(details),{initialKind});
    assert.equal(panel.sent.length,1);
    if (['group','import'].includes(initialKind)) {
      assert.ok(!panel.button('Business Contacts'));
      continue;
    }
    await panel.click('Business Contacts');
    assert.equal(panel.sent[1].url,'/api/admin/organizer-contacts?kind='+initialKind+'&id='+target);
    assert.match(panel.markup(),/staff@example.invalid/);
    assert.match(panel.markup(),/club.example.invalid\/about/);
    assert.doesNotMatch(panel.markup(),/key=private/);
    assert.equal(panel.by('a').length,0);
    await panel.click('Refresh From Website');
    assert.deepEqual(panel.sent[2],{url:'/api/admin/organizer-contacts',body:{kind:initialKind,id:target,action:'refresh'}});
    await panel.click('Prepare Invitation');
    assert.equal(panel.by('input').find(i=>i.props.type==='email').props.value,email);
    assert.equal(panel.copied.length,0);
    assert.equal(panel.sent.length,3);
    await panel.toggle(false);
    assert.doesNotMatch(panel.markup(),/staff@example.invalid/);
  }
});

test('suppression, incomplete results, and MFA never leave cached contacts or a refresh action', async () => {
  const blocked = await mount(()=>listed({...row,blocked:'Do Not Contact'}));
  assert.ok(!blocked.button('Business Contacts'));
  for (const result of [
    response({...details,blocked:'Do Not Contact'}),
    response({...details,blocked:undefined}),
    response({...details,contacts:[null]}),
    response({code:'mfa_required'},403),
    response({error:'private'},500),
  ]) {
    const panel = await mount((body,n)=>n===1 ? listed() : n===2 ? response(details) : result);
    await panel.click('Business Contacts');
    await panel.click('Refresh From Website');
    assert.doesNotMatch(panel.markup(),/staff@example.invalid|club.example.invalid|private/);
    assert.ok(!panel.button('Refresh From Website'));
    if (result.response.status===403) assert.equal(panel.by('a')[0].props.href,'/verify');
    if (result.response.status===500) assert.ok(panel.button('Check Saved Contacts'));
  }
});

test('closing and reopening discards stale responses and only allows refresh for a public website', async () => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const panel = await mount((body,n)=>n===1 ? listed() : n===2 ? wait :
    response({...details,website:'javascript:void(0)',contacts:[]}));
  await panel.click('Business Contacts');
  assert.match(panel.markup(),/Loading Contacts/);
  await panel.click('Hide Business Contacts');
  await panel.click('Business Contacts');
  await act(async()=>release(response(details)));
  assert.match(panel.markup(),/No Business Contacts Found/);
  assert.doesNotMatch(panel.markup(),/staff@example.invalid|javascript:/);
  assert.ok(!panel.button('Refresh From Website'));
});
