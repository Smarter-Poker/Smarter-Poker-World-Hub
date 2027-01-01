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
    '/poker': '<p>Tonight</p>',
    '/contact': '<p>Info [AT] RoyalClub (dot) example</p><a href="mailto:info%40royalclub.example?subject=Hello">Email us</a>' +
      '<p>Front desk: +44 20 7946 0018</p><a href="/contact-us">More</a>',
    '/about': '<a href="https://linkedin.com/company/royal-club">Company</a><p>events&#64;royalclub.example</p>',
  });
  const result = await collectOrganizerContacts({ ...venue, website: home + 'poker' });
  assert.deepEqual(requests, ['/robots.txt', '/', '/contact', '/poker', '/about']);
  assert.deepEqual(result.pages, [home, home + 'contact', home + 'poker', home + 'about']);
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
  for (const policy of ['User-agent: *\rDisallow: /', 'User-agent: *\nCrawl-delay: 30', 'User-agent: *\nCrawl-delay: soon', 'User-agent: *\nRequest-rate: 1/5',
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
    { status: 404, body: 'missing' }, '<html lang="ja"><p>info@royalclub.example</p></html>', 'a'.repeat(2 * 1024 * 1024 + 1)]) {
    fixtures['/'] = html;
    await assert.rejects(collectOrganizerContacts(venue));
  }
});

test('a published role address is found wherever a business site prints it, and a personal one is refused', async t => {
  const fixtures = { '/robots.txt': { status: 404, body: 'missing' } };
  site(t, fixtures);
  const emails = async html => {
    fixtures['/'] = html;
    return (await collectOrganizerContacts(venue)).contacts.filter(c => c.type === 'email').map(c => c.value);
  };
  const ld = data => '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';
  for (const html of [
    ld({ '@graph': [{ '@type': 'Casino', email: 'mailto:Info@RoyalClub.example' }] }),
    ld({ '@type': 'Organization', contactPoint: [{ '@type': 'ContactPoint', email: 'info@royalclub.example' }] }),
    '<div itemscope><meta itemprop="email" content="info@royalclub.example"></div>',
    '<p>info {at} royalclub {dot} example</p>', '<p>info (at) royalclub.example</p>', '<p>Email us at info at royalclub dot example</p>',
    '<a href="mailto:jane.doe@royalclub.example,info@royalclub.example">Write</a>',
    '<p>a.b@c</p>'.repeat(6000).replaceAll('@', '') + '<footer>info@royalclub.example</footer>',
  ]) assert.deepEqual(await emails(html), ['info@royalclub.example'], html.slice(0, 90));
  for (const html of [
    '<a href="mailto:kevin@royalclub.example">kevin@royalclub.example</a>', '<p>Business contact: jane.doe@royalclub.example</p>',
    '<p>jdoe [at] royalclub [dot] example</p>', '<p>Play poker at royalclub dot example</p>', '<p>Poker at royalclub.example tonight</p>',
    ld({ '@type': 'Person', email: 'manager@royalclub.example' }), ld({ '@type': 'Organization', employee: { email: 'info@royalclub.example' } }),
    ld({ '@type': 'Organization', email: 'kevin@royalclub.example' }), ld({ '@type': 'Organization', email: 'info@other.example' }),
    '<script type="application/ld+json">{broken</script>', '<a class="__cf_email__" data-cfemail="543d3a323b">[email&#160;protected]</a>',
  ]) assert.deepEqual(await emails(html), [], html.slice(0, 90));
});

test('linked public pages are read by path or label, best first, within a page limit and never pages about people', async t => {
  const page = '<p>Welcome</p>';
  const paths = ['/faq', '/events', '/poker-room', '/charities', '/membership', '/directions', '/page-18123', '/elements/pages/contact/', '/donation-requests'];
  const fixtures = { '/robots.txt': 'User-agent: *\nDisallow: /directions' };
  for (const path of paths) fixtures[path] = page;
  fixtures['/'] = paths.map(path => `<a href="${path}">${path === '/page-18123' ? 'Contact' : 'Read'}</a>`).join('') +
    ['/the-host-team/contact', '/careers', '/blog/events', '/login', '/our-staff', '/events/list/a/b/c/events', '/caf%C3%A9/contact'].map(path => `<a href="${path}">Contact</a>`).join('') + '<a href="/privacy-policy">Privacy</a><a href="/games">Games</a>';
  const requests = site(t, fixtures);
  await collectOrganizerContacts(venue);
  assert.equal(requests.length, 1 + 8, 'robots and eight pages');
  assert.deepEqual(requests.slice(0, 4), ['/robots.txt', '/', '/page-18123', '/elements/pages/contact/']);
  assert.ok(!requests.includes('/directions'), 'robots');
  assert.ok(requests.slice(2).every(path => paths.includes(path)));
});

test('one missing or refusing page does not discard what the other pages published', async t => {
  site(t, { '/robots.txt': { status: 404, body: 'missing' },
    '/': '<a href="/contact">Contact</a><a href="/about">About</a><a href="/events">Events</a><footer>info@royalclub.example</footer>',
    '/contact': { status: 404, body: 'gone' }, '/about': { robots: 'noindex', body: '<p>office@royalclub.example</p>' }, '/events': '<p>events@royalclub.example</p>' });
  const { contacts, pages } = await collectOrganizerContacts(venue);
  assert.deepEqual(contacts.filter(c => c.type === 'email').map(c => c.value), ['info@royalclub.example', 'events@royalclub.example']);
  assert.deepEqual(pages, [home, home + 'events']);
});

test('a slow website stops being read after its time limit', async t => {
  let now = 0;
  t.mock.method(Date, 'now', () => (now += 9000));
  const requests = site(t, { '/robots.txt': { status: 404, body: 'missing' }, '/': '<a href="/contact">C</a><a href="/about">A</a><a href="/events">E</a><a href="/faq">F</a>',
    '/contact': '<p>C</p>', '/about': '<p>A</p>', '/events': '<p>E</p>', '/faq': '<p>F</p>' });
  await collectOrganizerContacts(venue);
  assert.deepEqual(requests, ['/robots.txt', '/', '/contact', '/about']);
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
      if (id === 28) return {status:503,body:{success:false},reason:'Website Address Moved'};
    }
    if (id === 35) throw Error('socket');
    return {status:200,body:{success:true,blocked:id === 42 ? 'Restricted' : null,
      contacts:id === 63 ? [{type:'email'}] : [],
      checkedAt:id === 63 || id === 70 ? new Date(start-8*day).toISOString() : id === 49 ? new Date(start-2*day).toISOString() : id === 56 ? new Date(start-31*day).toISOString() : null}};
  };
  const first = await refreshDueContacts(db,{operate,clock:()=>start});
  assert.deepEqual(first,{checked:149,current:2,skipped:1,unavailable:2,deferred:0,reasons:{'Website Address Moved':1,Other:1}});
  assert.ok(posted.includes(56) && posted.includes(70) && ![7,14,21,35,42,49,63].some(id=>posted.includes(id)));
  for (let i=1;i<7;i++) await refreshDueContacts(db,{operate,clock:()=>start+i*day});
  assert.equal(new Set(posted).size,1100-7);
  assert.equal(posted.length,1100-7);
  let time = start;
  const slow = await refreshDueContacts(db,{operate,clock:()=>{const now=time;time+=70000;return now;}});
  assert.equal(slow.deferred,154-6);
  await assert.rejects(refreshDueContacts({from:()=>{throw Error('Contact Schedule Unavailable')}}),/Unavailable/);
  // Launch states are asked every night, first, and still only once a month after an address is found.
  for (const id of [2,3,4]) venues[id-1].state = id === 4 ? 'TX' : 'IL';
  posted.length = 0;
  await refreshDueContacts(db,{operate,clock:()=>start});
  assert.deepEqual(posted.slice(0,2).sort(),[2,3]);
  assert.ok(!posted.includes(4));
});

// 2026-12-31: 29 of 31 visits failed in one night and the job reported one number.
// A website that answers on its www address and is listed by its bare one was
// refused for the redirect, and a short pause between pages was read as a refusal.
function hosts(t, fixtures) {
  const requests = [];
  t.mock.method(dns, 'lookup', (host, options, done) => done(null, [{ address: '93.184.216.34', family: 4 }]));
  t.mock.method(https, 'get', (url, options, respond) => {
    requests.push(url);
    const req = new EventEmitter();
    queueMicrotask(() => {
      const row = fixtures[url] ?? { status: 404, body: 'missing' };
      const stream = Readable.from([Buffer.from(row.body ?? (row.to === undefined ? row : 'moved'))]);
      stream.statusCode = row.to !== undefined ? 301 : row.status || 200;
      stream.complete = true;
      stream.headers = { location: row.to, 'content-type': url.endsWith('/robots.txt') ? 'text/plain' : 'text/html' };
      respond(stream);
    });
    return req;
  });
  return requests;
}
const bare = 'https://royalclub.example/';

test('a website that answers on its own www address is read, and its contacts keep the listed address', async t => {
  const requests = hosts(t, {
    [bare + 'robots.txt']: { to: home + 'robots.txt' }, [home + 'robots.txt']: 'User-agent: *\nDisallow: /events',
    [bare]: { to: home }, [home]: `<a href="${home}contact">Contact</a><a href="/events">Events</a>`,
    [bare + 'contact']: { to: home + 'contact' }, [home + 'contact']: '<p>info@royalclub.example</p>',
  });
  const { contacts, pages } = await collectOrganizerContacts({ ...venue, website: bare });
  assert.deepEqual(contacts.filter(c => c.type === 'email'), [{ type: 'email', value: 'info@royalclub.example', sourceUrl: bare + 'contact' }]);
  assert.deepEqual(pages, [bare, bare + 'contact']);
  assert.ok(contacts.every(c => c.sourceUrl.startsWith(bare)));
  assert.ok(!requests.some(url => url.includes('/events')), 'the rules of the host that answers are kept');
});

test('when only the front page moves, the rules of the host that answers are read before its page is used', async t => {
  hosts(t, { [bare + 'robots.txt']: '', [home + 'robots.txt']: 'User-agent: *\nDisallow: /', [bare]: { to: home }, [home]: '<p>info@royalclub.example</p>' });
  await assert.rejects(collectOrganizerContacts({ ...venue, website: bare }), /Disallows/);
});

test('a redirect to any other host, path, port or scheme is refused and never followed', async t => {
  for (const to of ['https://other.example/', home + 'lander', 'http://www.royalclub.example/', 'https://www.royalclub.example:8443/',
    'https://www.www.royalclub.example/', 'https://user@www.royalclub.example/', home + '?from=bare', bare, '', 'not a url']) {
    const requests = hosts(t, { [bare + 'robots.txt']: '', [bare]: { to } });
    await assert.rejects(collectOrganizerContacts({ ...venue, website: bare }), /Website Address Moved/, to);
    assert.deepEqual(requests, [bare + 'robots.txt', bare], to);
    t.mock.restoreAll();
  }
  hosts(t, { [bare + 'robots.txt']: '', [bare]: { to: home }, [home]: { to: bare } });
  await assert.rejects(collectOrganizerContacts({ ...venue, website: bare }), /Website Address Moved/);
});

test('a short pause a website asks for is kept before every page', async t => {
  hosts(t, { [home + 'robots.txt']: 'User-agent: *\nCrawl-delay: 10', [home]: '<a href="/contact">Contact</a><a href="/about">About</a>',
    [home + 'contact']: '<p>info@royalclub.example</p>', [home + 'about']: '<p>About</p>' });
  let now = 1000;
  const pauses = [];
  t.mock.method(Date, 'now', () => now);
  const { contacts, pages } = await collectOrganizerContacts(venue, async ms => { pauses.push(ms); now += ms + 1; });
  assert.deepEqual(pauses, [10000, 10000]);
  assert.deepEqual(pages, [home, home + 'contact']);
  assert.ok(contacts.some(c => c.type === 'email'));
});

test('every way a website can refuse has a name of our own in the daily count', async () => {
  const { contactOperation } = await import('../src/lib/poker-near-me/organizerContactServer.mjs');
  const { readFileSync } = await import('node:fs');
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const db = { rpc: async () => ({ data: { ...venue, requestId: 'lease', blocked: null } }) };
  const why = async message => (await contactOperation(db, 'job', 'POST', { kind: 'venue', id: '3', action: 'refresh' }, async () => { throw Error(message); }));
  const thrown = read('src/lib/poker-near-me/organizerContacts.mjs').matchAll(/throw Error\('([^']+)'\)/g);
  for (const [, message] of thrown) if (message !== 'Not a public business') assert.equal((await why(message)).reason, message);
  const source = read('src/lib/home-games/collectorSource.mjs');
  for (const [, message] of source.slice(source.indexOf('async function readPublicSource')).matchAll(/Error\('([^']+)'\)/g)) assert.equal((await why(message)).reason, message);
  const other = await why('<b>words from a website</b>');
  assert.equal(other.reason, 'Other');
  assert.equal(JSON.stringify(other.body).includes('words from'), false);
});
