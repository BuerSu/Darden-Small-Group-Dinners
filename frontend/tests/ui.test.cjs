const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '../public');
const pages = ['Hosts/host-dashboard.html', 'Hosts/Creating-a-dinner-event.html', 'Hosts/dinner-event-details.html'];
const localResources = { interceptors: [requestInterceptor(request => {
  const parsed = new URL(request.url);
  assert.equal(parsed.origin, 'https://darden.test', 'No third-party runtime requests');
  const target = path.resolve(root, '.' + parsed.pathname);
  assert.ok(target.startsWith(root + path.sep));
  return new Response(fs.readFileSync(target), { headers: { 'Content-Type': target.endsWith('.css') ? 'text/css' : 'application/javascript' } });
})] };
async function load(file, query = '', api) {
  const errors = [];
  const console = new VirtualConsole(); console.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(fs.readFileSync(path.join(root, file), 'utf8'), {
    url: `https://darden.test/${file}${query}`, resources: localResources, runScripts: 'dangerously',
    pretendToBeVisual: true, virtualConsole: console,
    beforeParse(window) {
      window.structuredClone = structuredClone;
      if (api) window.fetch = async url => ({ ok: true, status: 200, json: async () => api(url) });
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    }
  });
  await new Promise(resolve => dom.window.addEventListener('load', resolve));
  assert.deepEqual(errors.map(e => e.message), []);
  return dom;
}
// The dashboard loads its dinners from the API; give it an empty list here.
const apiFor = file => file === 'Hosts/host-dashboard.html' ? () => ({ upcoming: [], past: [] }) : undefined;
for (const file of pages) test(`${file}: shared shell and local assets`, async t => {
  const dom = await load(file, '', apiFor(file)); t.after(() => dom.window.close()); const d = dom.window.document;
  assert.equal(d.querySelectorAll('link[rel=stylesheet]').length, 1);
  assert.equal(d.querySelector('link[rel=stylesheet]').getAttribute('href'), '../assets/css/styles.css');
  assert.equal(d.querySelectorAll('style,[style],script:not([src])').length, 0);
  assert.equal(d.querySelectorAll('header').length, 1); assert.equal(d.querySelectorAll('footer').length, 1);
  assert.equal(d.querySelectorAll('h1').length, 1);
  assert.equal(d.querySelectorAll('nav a').length, 4); assert.ok(d.querySelector('nav [aria-current]'));
  for (const link of d.querySelectorAll('a[href]')) {
    const url = new URL(link.href); if (url.origin !== 'https://darden.test' || url.pathname === `/${file}`) continue;
    assert.ok(fs.existsSync(path.join(root, url.pathname)), `Missing link ${link.href}`);
  }
  const ids = [...d.querySelectorAll('[id]')].map(el => el.id); assert.equal(new Set(ids).size, ids.length);
});
test('mobile menu opens, closes on Escape, restores focus, and dismisses outside', async t => {
  const dom = await load(pages[0], '', apiFor(pages[0])); t.after(() => dom.window.close()); const { document: d, KeyboardEvent } = dom.window;
  const toggle = d.querySelector('.menu-toggle');
  // jsdom does not emulate a mobile viewport; expose the mobile control for this interaction check.
  toggle.style.display = 'inline-flex'; toggle.click(); assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false'); assert.equal(d.activeElement, toggle);
  toggle.click(); d.querySelector('h1').click(); assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});
test('logo opens Browse dinners and navigation groups existing pages under Host and Guest', async t => {
  const dom = await load('Guests/Browsing-dinner-events.html', '', () => ({ dinners: [], topics: [] }));
  t.after(() => dom.window.close());
  const d = dom.window.document;
  assert.equal(new URL(d.querySelector('.brand').href).pathname, '/Guests/Browsing-dinner-events.html');
  assert.deepEqual([...d.querySelectorAll('.nav-group-toggle')].map(el => el.textContent.replace('⌄', '').trim()), ['Host', 'Guest']);
  assert.deepEqual([...d.querySelectorAll('[data-role="host"] a')].map(el => el.textContent), ['Dashboard', 'Create a dinner']);
  const guest = d.querySelector('[data-role="guest"] [data-nav-page="browse"]');
  assert.equal(guest.textContent, 'Browse dinners');
  assert.equal(guest.getAttribute('aria-current'), 'page');
  assert.equal(d.querySelector('[data-role="host"] [aria-current]'), null);
});
test('role dropdowns switch, close on Escape and outside clicks, and retain keyboard focus', async t => {
  const dom = await load(pages[0], '', apiFor(pages[0]));
  t.after(() => dom.window.close());
  const d = dom.window.document;
  const [host, guest] = d.querySelectorAll('.nav-group');
  host.querySelector('summary').click(); assert.equal(host.open, true);
  guest.querySelector('summary').click(); assert.equal(guest.open, true); assert.equal(host.open, false);
  guest.querySelector('a').focus();
  guest.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(guest.open, false); assert.equal(d.activeElement, guest.querySelector('summary'));
  host.querySelector('summary').click(); d.querySelector('h1').click(); assert.equal(host.open, false);
  const toggle = d.querySelector('.menu-toggle');
  toggle.click(); guest.querySelector('summary').click();
  toggle.click(); assert.equal(guest.open, false); assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});
// What GET /api/host/dinners returns: already split and sorted by the server.
const hostedDinner = (id, outcome, extra = {}) => ({ id, title: `Dinner ${id}`, category: 'Other', location: '1 Main St, Charlottesville, VA 22903',
  startsAt: '2099-07-15T23:00:00.000Z', endsAt: '2099-07-16T01:00:00.000Z', capacity: 6, seatsTaken: 3,
  status: outcome === 'Cancelled' ? 'cancelled' : outcome ? 'completed' : 'open', outcome, ...extra });
const hostedDinners = () => ({ upcoming: [hostedDinner('u1', null), hostedDinner('u2', null)],
  past: [hostedDinner('p1', 'Completed'), hostedDinner('p2', 'Cancelled')] });
test('dashboard shows the host\'s upcoming and past dinners from the API without summary counts', async t => {
  const requests = [];
  const dom = await load(pages[0], '', url => { requests.push(url); return hostedDinners(); });
  t.after(() => dom.window.close()); const d = dom.window.document;
  await new Promise(resolve => dom.window.setTimeout(resolve, 0));
  assert.deepEqual(requests, ['/api/host/dinners']);
  assert.equal(d.querySelectorAll('#eventsList .dinner-link').length, 2);
  assert.equal(d.querySelector('#eventsList .dinner-link').getAttribute('href'), 'dinner-event-details.html?event=u1');
  assert.match(d.querySelector('#eventsList').textContent, /3 \/ 6 seats/);
  assert.equal(d.querySelectorAll('#pastEventsList .dinner-link').length, 2);
  assert.match(d.querySelector('#pastEventsList').textContent, /Completed/); assert.match(d.querySelector('#pastEventsList').textContent, /Cancelled/);
  assert.equal(d.querySelector('#summary'), null);
  assert.doesNotMatch(d.body.textContent, /sample dinners/);
  assert.equal(d.querySelector('h1').textContent, 'Dinners hosted by me');
  assert.deepEqual([...d.querySelectorAll('#pastEventsList .badge')].map(b => b.className), ['badge complete', 'badge cancelled']);
  assert.equal(d.querySelector('script[src*="demo-data"]'), null);
});
test('dashboard shows empty states, and an error with a retry button when the API fails', async t => {
  const dom = await load(pages[0], '', () => ({ upcoming: [], past: [] }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document;
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.match(d.getElementById('eventsList').textContent, /No upcoming dinners yet/);
  assert.match(d.getElementById('pastEventsList').textContent, /No past dinners yet/);
  // Returning via the Back button reloads; this time the server fails.
  w.fetch = async () => ({ ok: false, status: 500, json: async () => ({ error: 'Something went wrong.' }) });
  const back = new w.Event('pageshow'); Object.defineProperty(back, 'persisted', { value: true }); w.dispatchEvent(back);
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.match(d.getElementById('eventsList').textContent, /Could not load your dinners\. Something went wrong\./);
  w.fetch = async () => ({ ok: true, status: 200, json: async () => hostedDinners() });
  d.querySelector('#eventsList button').click();
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.equal(d.querySelectorAll('#eventsList .dinner-link').length, 2);
});
test('creation form quarter-hour selection, required description, clear and save via the API', async t => {
  const dom = await load(pages[1]); t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  $('timeToggle').click(); $('timeHour').value = '7'; $('timePeriod').value = 'PM';
  d.querySelector('[data-minute="30"]').click(); assert.equal($('timePanel').hidden, true);
  const values = {theme:'Test dinner', description:'', eventDate:'2099-07-15', streetNumber:'100', streetName:'Main Street', address2:'', city:'Charlottesville', state:'VA', zip:'22903', capacity:'6'};
  for (const [id, value] of Object.entries(values)) $(id).value = value;
  $('category').selectedIndex = 1; $('eventDate').dispatchEvent(new w.Event('change'));
  $('createDinnerForm').dispatchEvent(new w.Event('submit', { bubbles:true, cancelable:true }));
  assert.equal($('descriptionError').classList.contains('hidden'), false);
  $('description').value = 'A conversation over dinner.';
  const requests = [];
  w.fetch = async (url, options) => {
    requests.push({ url, method: options && options.method, body: JSON.parse(options.body) });
    return { ok: true, status: 201, json: async () => ({ dinner: { id: 'new-id', title: 'Test dinner' } }) };
  };
  $('createDinnerForm').dispatchEvent(new w.Event('submit', { bubbles:true, cancelable:true }));
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/dinners'); assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].body.description, 'A conversation over dinner.');
  assert.equal(requests[0].body.startsAt, '2099-07-15T23:30:00.000Z');
  assert.equal(requests[0].body.streetNumber, '100'); assert.equal(requests[0].body.capacity, 6);
  assert.equal('host_id' in requests[0].body, false);
  assert.equal(w.localStorage.getItem('darden-small-group-dinners-v1'), null);
  assert.match(d.querySelector('.toast-container').textContent, /created successfully/);
  $('theme').value = 'Clear me'; $('clearForm').click(); assert.equal($('theme').value, '');
});
// One dinner as GET /api/dinners/:id returns it (host view: real names included).
const detailParticipant = (id, name, nickname, diet, plusOne, plusOneDiet) => ({ id, name, nickname, diet, plusOne, plusOneDiet, familySeats: plusOne ? 1 : 0 });
const detailDinner = (overrides = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Summer Internship Stories',
  category: 'Career & Professional Life', description: 'Share internship experiences.',
  location: 'Pavilion IX, West Lawn', startsAt: '2099-07-15T23:00:00.000Z', endsAt: '2099-07-16T01:00:00.000Z',
  signupDeadline: '2099-07-14T23:00:00.000Z', capacity: 6, seatsTaken: 3, seatsLeft: 3, isFull: false,
  isHost: true, isRegistered: false, status: 'open', cancelled: false,
  participants: [
    detailParticipant('guest-100-a', 'Alex Morgan', 'Sunny Owl', 'Vegetarian', false),
    detailParticipant('guest-100-b', 'Priya Shah', 'Curious Bee', 'None', true, 'Nut allergy'),
    detailParticipant('guest-100-c', 'Jordan Lee', 'Calm Otter', 'Gluten-free', false)
  ], attendance: {}, dietarySummary: 'Vegetarian · Nut allergy · Gluten-free', cancellationCount: 0, ...overrides
});
const tick = w => new Promise(resolve => w.setTimeout(resolve, 0));

test('dinner roster displays every reserved family seat and shared family dietary needs', async t => {
  const participant = { ...detailParticipant('family-booking', 'Priya Shah', 'Curious Bee', 'Vegetarian', true, 'Nut allergy'), familySeats: 3 };
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () => ({ dinner: detailDinner({ participants: [participant], seatsTaken: 4 }) }));
  t.after(() => dom.window.close());
  const d = dom.window.document; await tick(dom.window);
  assert.match(d.getElementById('rosterList').textContent, /With 3 family members/);
  assert.match(d.getElementById('rosterList').textContent, /Family: Nut allergy/);
  assert.match(d.getElementById('capacityCounter').textContent, /4 \/ 6 spots filled/);
});

test('completed details retain names and attendance without planning panels', async t => {
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () => ({ dinner: detailDinner({ status: 'completed', attendance: { 'guest-100-a': 'present', 'guest-100-b': 'absent', 'guest-100-c': 'excused' } }) }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  const roster = d.getElementById('rosterList').textContent;
  for (const value of ['Alex Morgan', 'Priya Shah', 'Jordan Lee', 'Present', 'Absent', 'Excused Absence']) assert.ok(roster.includes(value));
  for (const selector of ['.sidebar', '.dietary-summary', '#checkInSection']) assert.equal(d.querySelector(selector).hidden, true);
});
test('cancelled details show real guest names and no attendance', async t => {
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () => ({ dinner: detailDinner({ status: 'cancelled', cancelled: true, participants: [
    detailParticipant('guest-99-a', 'Daniel Kim', 'Thoughtful Fox', 'Vegetarian', false),
    detailParticipant('guest-99-b', 'Priya Shah', 'Curious Bee', 'None', true, 'Gluten-free')
  ] }) }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.match(d.querySelector('#rosterList').textContent, /Priya Shah/); assert.doesNotMatch(d.querySelector('#rosterList').textContent, /Curious Bee/);
  assert.equal(d.querySelector('#eventStatus').textContent, 'Cancelled');
  assert.ok([...d.querySelectorAll('#rosterList td:last-child')].every(cell => cell.textContent === 'Not applicable'));
});
test('upcoming detail update and cancellation dialogs still work', async t => {
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () => ({ dinner: detailDinner() }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id); await tick(w);
  assert.match($('rosterList').textContent, /Alex Morgan/); assert.doesNotMatch($('main').textContent, /Sunny Owl/); $('updateDinner').click(); assert.equal($('editDialog').open, true);
  $('editDescription').value = 'Updated description'; $('editDinnerForm').dispatchEvent(new w.Event('submit', {cancelable:true}));
  assert.equal($('eventDescription').textContent, 'Updated description'); $('cancelDinner').click(); $('confirmCancel').click();
  assert.equal($('eventStatus').textContent, 'Cancelled');
});
test('details page shows an error state instead of sample data when the API fails', async t => {
  // No API stub: fetch is undefined in this window, so the page cannot reach the server.
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.equal(d.getElementById('eventTheme').textContent, 'Could not load this dinner');
  assert.doesNotMatch(d.querySelector('#rosterList').textContent, /Alex Morgan|Sunny Owl/);
  assert.match(d.getElementById('eventNotice').textContent, /Could not reach the server/);
});

test('details page shows an error state with no dinner id in the URL', async t => {
  // No ?event= id and no API stub: the page must show the error state, never
  // fall back to any built-in dinner data.
  const dom = await load(pages[2]);
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.equal(d.getElementById('eventTheme').textContent, 'Could not load this dinner');
  assert.match(d.getElementById('eventNotice').textContent, /No dinner was selected/);
  assert.equal(d.querySelector('#rosterList').textContent.trim(), 'No dinner was selected. Open a dinner from your dashboard or the browse page.');
});

test('details page shows nicknames, not real names, to a signed-up guest', async t => {
  const guestDinner = detailDinner({ isHost: false, isRegistered: true });
  guestDinner.participants = guestDinner.participants.map(({ name, ...rest }) => rest);
  const dom = await load(pages[2], '?event=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () => ({ dinner: guestDinner }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.match(d.getElementById('rosterList').textContent, /Sunny Owl/);
  assert.doesNotMatch(d.getElementById('rosterList').textContent, /Alex Morgan/);
  assert.equal(d.querySelector('[data-role="guest"] a').getAttribute('aria-current'), 'location');
  assert.equal(d.querySelector('[data-role="host"] [aria-current]'), null);
});

test('browse page loads dinners from the API, filters them, and shows the description pop-up', async t => {
  const requests = [];
  const dinner = (id, title, category, seatsTaken, capacity, extra = {}) => ({id, title, category, description: title + '.', location: 'Pavilion IX',
    startsAt: '2099-07-15T23:00:00.000Z', endsAt: '2099-07-16T01:00:00.000Z', signupDeadline: '2099-07-14T23:00:00.000Z',
    capacity, seatsTaken, seatsLeft: Math.max(capacity - seatsTaken, 0), isFull: seatsTaken >= capacity, isRegistered: false, ...extra});
  const dinners = [dinner('a1', 'Open dinner', 'Darden & MBA Life', 2, 6, {description: 'Line one.\nLine two.'}),
    dinner('b2', 'Full dinner', 'Other', 4, 4), dinner('c3', 'Dinner I signed up for', 'Other', 1, 6, {isRegistered: true})];
  const topics = ['Career & Professional Life', 'Darden & MBA Life', 'Ideas, Books & Current Events',
    'Culture & Global Perspectives', 'Hobbies & Interests', 'Personal Life & Wellbeing', 'Other'];
  const dom = await load('Guests/Browsing-dinner-events.html', '', url => { requests.push(url); return { dinners, topics }; });
  t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.deepEqual(requests, ['/api/dinners']);
  assert.equal(d.querySelector('link[rel=stylesheet]').getAttribute('href'), '../assets/css/styles.css');
  assert.equal(d.querySelectorAll('style,[style],script:not([src])').length, 0);
  assert.equal($('dateFrom').min, $('dateTo').min); assert.match($('dateFrom').min, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual([...$('themeFilter').options].map(o => o.value), ['', ...topics], 'every topic, in server order');
  assert.equal(d.querySelectorAll('.browse-dinner').length, 2); assert.match($('dinnersContainer').textContent, /You're signed up/);
  assert.doesNotMatch($('dinnersContainer').textContent, /You're hosting/);
  assert.match($('dinnersContainer').textContent, /Jul 15/);
  $('showFull').checked = true; $('showFull').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 3);
  $('themeFilter').value = 'Other'; $('themeFilter').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 2); assert.match($('dinnersContainer').textContent, /Dinner Full/);
  $('timeFilter').value = 'late'; $('timeFilter').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 0, '23:00 UTC is 7 PM Eastern, not 8 PM or later');
  $('clearFilters').click(); d.querySelector('.view-details').click();
  assert.equal($('detailsDialog').open, true);
  assert.equal($('detailsTitle').textContent, 'Open dinner'); assert.equal($('detailsDescription').textContent, 'Line one.\nLine two.');
  $('closeDetails').click(); assert.equal($('detailsDialog').open, false);
});
test('browse page shows an empty state, and an error with a retry button when the API fails', async t => {
  const dom = await load('Guests/Browsing-dinner-events.html', '', () => ({ dinners: [], topics: ['Hobbies & Interests'] }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document;
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.match(d.getElementById('dinnersContainer').textContent, /No upcoming dinners yet/);
  w.fetch = async () => ({ ok: false, status: 500, json: async () => ({ error: 'Something went wrong.' }) });
  w.dispatchEvent(Object.assign(new w.Event('pageshow'), { persisted: true }));
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.match(d.getElementById('dinnersContainer').textContent, /Could not load dinners[\s\S]*Something went wrong/);
  assert.ok(d.getElementById('retryLoad'));
});

test('guest dashboard displays only the API booking and attendance sections with family seat counts', async t => {
  const requests = [];
  const dinner = { id: 'my-dinner', title: '<My dinner>', category: 'Other', startsAt: '2099-07-15T23:00:00Z',
    location: '123 Main St', familySeats: 2, seatsReserved: 3, attendanceStatus: 'reserved', outcome: 'Reserved' };
  const dom = await load('Guests/guest-dashboard.html', '', url => {
    requests.push(url); return { upcoming: [dinner], past: [{ ...dinner, id: 'previous', title: 'Previous dinner', familySeats: 0, seatsReserved: 1, attendanceStatus: 'attended', outcome: 'Attended' }] };
  });
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.deepEqual(requests, ['/api/guest/dinners']);
  assert.equal(d.querySelector('#guestUpcoming strong').textContent, '<My dinner>');
  assert.equal(d.querySelector('#guestUpcoming strong').children.length, 0);
  assert.match(d.querySelector('#guestUpcoming').textContent, /You \+ 2 family members · 3 seats/);
  assert.match(d.querySelector('#guestPast').textContent, /Attended/);
  assert.match(d.querySelector('#guestPast').textContent, /You · 1 seat/);
  assert.match(d.querySelector('#guestUpcoming a').href, /dinner-status.html\?event=my-dinner/);
  assert.match(d.querySelector('#guestPast a').href, /event=previous/);
  assert.equal(d.querySelector('[aria-current="page"]').dataset.navPage, 'guest-dashboard');
  const guestLinks = [...d.querySelectorAll('[data-role="guest"] a')];
  assert.deepEqual(guestLinks.map(a => new URL(a.href).pathname), ['/Guests/guest-dashboard.html', '/Guests/Browsing-dinner-events.html']);
});

test('guest dashboard shows distinct empty states, retries errors and refreshes when returning from registration', async t => {
  const dom = await load('Guests/guest-dashboard.html', '', () => ({ upcoming: [], past: [] }));
  t.after(() => dom.window.close()); const w = dom.window, d = w.document; await tick(w);
  assert.match(d.getElementById('guestUpcoming').textContent, /No upcoming reservations/);
  assert.match(d.getElementById('guestPast').textContent, /No attended dinners yet/);
  w.fetch = async () => ({ ok: false, status: 500, json: async () => ({ error: 'Try later.' }) });
  w.dispatchEvent(Object.assign(new w.Event('pageshow'), { persisted: true })); await tick(w);
  assert.match(d.getElementById('guestUpcoming').textContent, /Could not load your dinners/);
  assert.ok(d.querySelector('#guestPast button'));
  w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ upcoming: [], past: [] }) });
  d.querySelector('#guestUpcoming button').click(); await tick(w);
  assert.match(d.getElementById('guestUpcoming').textContent, /No upcoming reservations/);
  assert.equal(d.querySelector('#guestPast button'), null);
});
