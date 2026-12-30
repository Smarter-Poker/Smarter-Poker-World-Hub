import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import https from 'node:https';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { collectOrganizerContacts } from '../src/lib/poker-near-me/organizerContacts.mjs';

const home = 'https://www.royalclub.example/';
const venue = { website: home, kind: 'venue', type: 'poker_club' };

function site(t, fixtures, addresses = ['93.184.216.34']) {
  const requests = [];
  t.mock.method(dns, 'lookup', (host, options, done) => {
    assert.deepEqual(options, { family: 4, all: true });
    done(null, addresses.map(address => ({ address, family: 4 })));
  });
  t.mock.method(https, 'get', (url, options, respond) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin + '/', home);
    assert.equal(options.agent, false);
    assert.match(options.headers['User-Agent'], /^SmarterPokerBot /);
    assert.equal(options.headers['Accept-Encoding'], 'identity');
    requests.push(pathname);
    const req = new EventEmitter();
    queueMicrotask(() => options.lookup(new URL(url).hostname, {}, err => {
      if (err) return req.emit('error', err);
      const row = fixtures[pathname];
      assert.ok(row, 'No fixture for ' + pathname);
      const stream = Readable.from([Buffer.from(row.body ?? row)]);
      stream.statusCode = row.status || 200;
      stream.complete = row.complete ?? true;
      stream.headers = { 'x-robots-tag': row.robots, 'content-type': row.mime || (pathname === '/robots.txt' ? 'text/plain' : 'text/html') };
      respond(stream);
    }));
    return req;
  });
  return requests;
}

test('fetches only homepage and linked public pages, normalizes business details and retains page provenance', async t => {
  const requests = site(t, {
    '/robots.txt': { status: 404, mime: 'text/html', body: 'missing' },
    '/': '<a href="/about">About</a><a href="/contact?ref=nav">Contact</a><a href="/contact#form">Contact</a>' +
      '<a href="https://other.example/contact">Other</a><a href="/admin">Admin</a>' +
      '<footer><a href="tel:+1-512-222-3333">Call</a><a href="https://www.instagram.com/royalclub/?ref=foo">Instagram</a></footer>',
    '/contact': '<p>Info [AT] RoyalClub (dot) example</p><a href="mailto:info%40royalclub.example?subject=Hello">Email us</a>' +
      '<p>Front desk: +44 20 7946 0018</p><a href="/contact-us">More</a>',
    '/about': '<a href="https://linkedin.com/company/royal-club">Company</a><p>events&#64;royalclub.example</p>',
  });
  const result = await collectOrganizerContacts({ ...venue, website: home + 'poker' });
  assert.deepEqual(requests, ['/robots.txt', '/', '/contact', '/about']);
  assert.deepEqual(result.pages, [home, home + 'contact', home + 'about']);
  assert.deepEqual(result.contacts, [
    ['website', home, home],
    ['phone', '+15122223333', home],
    ['social', 'https://www.instagram.com/royalclub/', home],
    ['contact', home + 'contact', home + 'contact'],
    ['email', 'info@royalclub.example', home + 'contact'],
    ['phone', '+442079460018', home + 'contact'],
    ['social', 'https://linkedin.com/company/royal-club', home + 'about'],
    ['email', 'events@royalclub.example', home + 'about'],
  ].map(([type, value, sourceUrl]) => ({ type, value, sourceUrl })));
});

test('excludes home and personal records, platforms, credentialed URLs and local or private hosts before any request', async t => {
  const requests = site(t, {});
  for (const [kind, type] of [['group', 'casino'], ['import', 'charity'], ['venue', 'home_game'],
    ['lead', 'online_players'], ['social', 'creators'], ['lead', 'poker_club'], ['other', 'charities']]) {
    await assert.rejects(collectOrganizerContacts({ ...venue, kind, type }), /public business/);
  }
  for (const website of ['http://royalclub.example', 'https://127.0.0.1', 'https://host.local',
    'https://[::1]', 'https://www.facebook.com/page', home + 'private-games', home + '?token=abc',
    'https://name:password@royalclub.example', 'https://royalclub.example:8080']) {
    await assert.rejects(collectOrganizerContacts({ ...venue, website }));
  }
  assert.deepEqual(requests, []);
});

test('mixed public and private DNS responses fail at the socket resolver', async t => {
  const requests = site(t, {}, ['93.184.216.34', '169.254.169.254']);
  await assert.rejects(collectOrganizerContacts(venue), /Source Request Failed/);
  assert.deepEqual(requests, ['/robots.txt']);
});

test('robots directives include folded bot groups, wildcards, anchors and percent encoded paths', async t => {
  const requests = site(t, {
    '/robots.txt': 'User-agent: *\nDisallow: /%63ontact*\nUser-Agent: other\nUser-agent: smarterpokerbot\nDisallow: /*about$ # comment',
    '/': '<a href="/contact-us">Contact</a><a href="/about">About</a><a href="/about-us">Info</a><a href="/about/" rel="nofollow">More</a>',
    '/about-us': '<form action="/private"><input type="email"><textarea></textarea></form>',
  });
  const { contacts } = await collectOrganizerContacts({ website: home, kind: 'social', type: 'charities' });
  assert.deepEqual(requests, ['/robots.txt', '/', '/about-us']);
  assert.deepEqual(contacts.at(-1), { type: 'contact', value: home + 'about-us', sourceUrl: home + 'about-us' });
});

test('robots failure, redirect, pacing request and wildcard denial stop before HTML', async t => {
  const fixtures = {};
  const requests = site(t, fixtures);
  for (const policy of ['User-agent: *\rDisallow: /', 'User-agent: *\nCrawl-delay: 2',
    { status: 301, body: 'redirect' }, { status: 403, body: 'denied' }, { status: 503, body: 'error' },
    { complete: false, body: 'truncated' }, { mime: 'text/html', body: 'not robots' }]) {
    fixtures['/robots.txt'] = policy;
    await assert.rejects(collectOrganizerContacts(venue));
    assert.deepEqual(requests.splice(0), ['/robots.txt']);
  }
});

test('personal profiles, private, off-domain, staff, scripts and hidden data are never contact records', async t => {
  const fixtures = {
    '/robots.txt': 'User-agent: *\nDisallow:',
    '/': '<p>Jane.Doe@royalclub.example</p><p>sales@other.example</p><script>marketing@royalclub.example</script>' +
      '<p style="display: none">hello@royalclub.example</p><p>Private game <b>sales@royalclub.example</b></p>' +
      '<p hidden>events@royalclub.example</p><div class="staff">office@royalclub.example</div>' +
      '<p>Mobile <a href="tel:5122223333">Jane</a></p><p>Office: 8907300127</p>' +
      '<a href="https://www.linkedin.com/in/person">Staff</a><a href="https://instagram.com/jane">Jane</a>' +
      '<a href="https://facebook.com.evil.example/royalclub">Spoof</a><p>Private game: info@royalclub.example</p>',
  };
  site(t, fixtures);
  const result = await collectOrganizerContacts({ website: home, kind: 'lead', type: 'casino_vendors' });
  assert.deepEqual(result, { contacts: [{ type: 'website', value: home, sourceUrl: home }], pages: [home] });
  for (const html of [{ robots: 'noindex', body: 'private' }, '<h1>Home Game</h1>', '<meta name="robots" content="noindex, nofollow">', { status: 302, body: 'redirect' },
    { status: 404, body: 'missing' }, 'a'.repeat(512 * 1024 + 1)]) {
    fixtures['/'] = html;
    await assert.rejects(collectOrganizerContacts(venue));
  }
});

test('staff refresh reads only the reserved site, never leaks the lease, fails closed and never sends', async () => {
  const {contactOperation} = await import('../src/lib/poker-near-me/organizerContactServer.mjs');
  const log = [];
  let blocked = false;
  const db = {rpc:async(name,args)=>{
    assert.equal(name,'organizer_contacts');
    log.push(args.p_input.action);
    const data = blocked ? {blocked:'Restricted',contacts:[{value:'hidden'}]} :
      args.p_input.action === 'reserve' ? {...venue,requestId:'lease',blocked:null}
      : {blocked:null,website:home,contacts:args.p_input.contacts || []};
    return {data};
  }};
  const input = {kind:'venue',id:'3',action:'refresh',website:'https://evil.test'};
  const collect = async target => {
    assert.deepEqual(target,venue);
    return {contacts:[{type:'website',value:home,sourceUrl:home}]};
  };
  assert.equal((await contactOperation(db,null,'POST',input,collect)).status,403);
  assert.equal((await contactOperation(db,'admin','POST',{...input,kind:'group'},collect)).status,400);
  assert.deepEqual(log,[]);
  const res = await contactOperation(db,'admin','POST',input,collect);
  assert.equal(res.body.contacts[0].value,home);
  assert.equal(res.body.requestId,undefined);
  assert.equal((await contactOperation(db,'admin','GET',input,collect)).status,200);
  assert.equal((await contactOperation(db,'admin','POST',input,async()=>{throw Error()})).status,503);
  blocked = true;
  assert.deepEqual((await contactOperation(db,'admin','POST',input,collect)).body.contacts,[]);
  assert.deepEqual(log,['reserve','save','read','reserve','reserve']);
});

test('daily job reaches every unshared business weekly, isolates refusing websites, stops on time and never sends', async () => {
  const {readFileSync} = await import('node:fs');
  const {refreshDueContacts} = await import('../src/lib/poker-near-me/organizerContactSchedule.mjs');
  const read = file => readFileSync(new URL('../' + file, import.meta.url),'utf8');
  const route = read('pages/api/internal/pnm-integrity-refresh.js');
  assert.match(route,/if \(!validateCronAuth\(req\)\)[\s\S]*await refreshDueSources[\s\S]*await refreshDueContacts\(getSupabase\(\)\)/);
  assert.doesNotMatch(read('src/lib/poker-near-me/organizerContactSchedule.mjs') + read('src/lib/poker-near-me/organizerContactServer.mjs'),
    /sendTransactionalEmail|outreach|resend|twilio|\.insert\(/i);
  const day = 86400000, start = 7000 * day;
  const venues = Array.from({length:1100},(_,i)=>({id:i+1,website:'http://room' + (i+1) + '.example/poker'}));
  Object.assign(venues[6],{website:'https://www.shared.example/one'});
  Object.assign(venues[13],{website:'https://shared.example/two'});
  venues[20].website = 'not a website';
  const db = {from(table) {
    assert.equal(table,'poker_venues');
    const query = {range:async(a,b)=>({data:venues.slice(a,b+1)})};
    for (const step of ['select','eq','in','is','not','order']) query[step] = () => query;
    return query;
  }};
  const posted = [];
  const operate = async(_,actor,method,input)=>{
    assert.ok(actor);
    assert.equal(input.kind,'venue');
    const id = +input.id;
    if (method === 'POST') {
      assert.equal(input.action,'refresh');
      posted.push(id);
      if (id === 28) return {status:503,body:{success:false}};
    }
    if (id === 35) throw Error('socket');
    return {status:200,body:{success:true,blocked:id === 42 ? 'Restricted' : null,
      checkedAt:id === 49 ? new Date(start-2*day).toISOString() : id === 56 ? new Date(start-31*day).toISOString() : null}};
  };
  const first = await refreshDueContacts(db,{operate,clock:()=>start});
  assert.deepEqual(first,{checked:150,current:1,skipped:1,unavailable:2,deferred:0});
  assert.ok(posted.includes(56) && ![7,14,21,35,42,49].some(id=>posted.includes(id)));
  for (let i=1;i<7;i++) await refreshDueContacts(db,{operate,clock:()=>start+i*day});
  assert.equal(new Set(posted).size,1100-6);
  assert.equal(posted.length,1100-6);
  let time = start;
  const slow = await refreshDueContacts(db,{operate,clock:()=>{const now=time;time+=70000;return now;}});
  assert.equal(slow.deferred,154-6);
  await assert.rejects(refreshDueContacts({from:()=>{throw Error('Contact Schedule Unavailable')}}),/Unavailable/);
});
