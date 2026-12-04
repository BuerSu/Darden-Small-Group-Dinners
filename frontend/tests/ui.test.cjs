const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '../public');
const pages = ['Hosts/host-dashboard.html', 'Hosts/Creating-a-dinner-event.html', 'Hosts/dinner-event-details.html', 'Hosts/dinner-event-details-simulator.html'];
const localResources = { interceptors: [requestInterceptor(request => {
  const parsed = new URL(request.url);
  assert.equal(parsed.origin, 'https://darden.test', 'No third-party runtime requests');
  const target = path.resolve(root, '.' + parsed.pathname);
  assert.ok(target.startsWith(root + path.sep));
  return new Response(fs.readFileSync(target), { headers: { 'Content-Type': target.endsWith('.css') ? 'text/css' : 'application/javascript' } });
})] };
async function load(file, query = '') {
  const errors = [];
  const console = new VirtualConsole(); console.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(fs.readFileSync(path.join(root, file), 'utf8'), {
    url: `https://darden.test/${file}${query}`, resources: localResources, runScripts: 'dangerously',
    pretendToBeVisual: true, virtualConsole: console,
    beforeParse(window) {
      window.structuredClone = structuredClone;
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    }
  });
  await new Promise(resolve => dom.window.addEventListener('load', resolve));
  assert.deepEqual(errors.map(e => e.message), []);
  return dom;
}
for (const file of pages) test(`${file}: shared shell and local assets`, async t => {
  const dom = await load(file); t.after(() => dom.window.close()); const d = dom.window.document;
  assert.equal(d.querySelectorAll('link[rel=stylesheet]').length, 1);
  assert.equal(d.querySelector('link[rel=stylesheet]').getAttribute('href'), '../assets/css/styles.css');
  assert.equal(d.querySelectorAll('style,[style],script:not([src])').length, 0);
  assert.equal(d.querySelectorAll('header').length, 1); assert.equal(d.querySelectorAll('footer').length, 1);
  assert.equal(d.querySelectorAll('h1').length, 1);
  assert.equal(d.querySelectorAll('nav a').length, 3); assert.ok(d.querySelector('nav [aria-current]'));
  for (const link of d.querySelectorAll('a[href]')) {
    const url = new URL(link.href); if (url.origin !== 'https://darden.test' || url.pathname === `/${file}`) continue;
    assert.ok(fs.existsSync(path.join(root, url.pathname)), `Missing link ${link.href}`);
  }
  const ids = [...d.querySelectorAll('[id]')].map(el => el.id); assert.equal(new Set(ids).size, ids.length);
});
test('mobile menu opens, closes on Escape, restores focus, and dismisses outside', async t => {
  const dom = await load(pages[0]); t.after(() => dom.window.close()); const { document: d, KeyboardEvent } = dom.window;
  const toggle = d.querySelector('.menu-toggle');
  // jsdom does not emulate a mobile viewport; expose the mobile control for this interaction check.
  toggle.style.display = 'inline-flex'; toggle.click(); assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false'); assert.equal(d.activeElement, toggle);
  toggle.click(); d.querySelector('h1').click(); assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});
test('dashboard retains upcoming and past dinners without summary counts', async t => {
  const dom = await load(pages[0]); t.after(() => dom.window.close()); const d = dom.window.document;
  assert.equal(d.querySelectorAll('#eventsList .dinner-link').length, 2);
  assert.equal(d.querySelectorAll('#pastEventsList .dinner-link').length, 2);
  assert.match(d.querySelector('#pastEventsList').textContent, /Completed/); assert.match(d.querySelector('#pastEventsList').textContent, /Cancelled/);
  assert.equal(d.querySelector('#summary'), null);
});
test('creation form quarter-hour selection, required description, clear and save', async t => {
  const dom = await load(pages[1]); t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  $('timeToggle').click(); $('timeHour').value = '7'; $('timePeriod').value = 'PM';
  d.querySelector('[data-minute="30"]').click(); assert.equal($('timePanel').hidden, true);
  const values = {theme:'Test dinner', description:'', eventDate:'2099-07-15', address1:'100 Main Street', address2:'Building A', city:'Charlottesville', state:'VA', zip:'22903', capacity:'6'};
  for (const [id, value] of Object.entries(values)) $(id).value = value;
  $('category').selectedIndex = 1; $('eventDate').dispatchEvent(new w.Event('change'));
  $('createDinnerForm').dispatchEvent(new w.Event('submit', { bubbles:true, cancelable:true }));
  assert.equal($('descriptionError').classList.contains('hidden'), false);
  $('description').value = 'A conversation over dinner.';
  $('createDinnerForm').dispatchEvent(new w.Event('submit', { bubbles:true, cancelable:true }));
  const [saved] = JSON.parse(w.localStorage.getItem('darden-small-group-dinners-v1'));
  assert.equal(saved.description, 'A conversation over dinner.'); assert.equal(saved.dateTime, '2099-07-15T19:30');
  assert.match(d.querySelector('.toast-container').textContent, /created successfully/);
  $('theme').value = 'Clear me'; $('clearForm').click(); assert.equal($('theme').value, '');
});
test('completed details retain names and attendance without planning panels', async t => {
  const dom = await load(pages[2], '?event=100'); t.after(() => dom.window.close()); const d = dom.window.document;
  const roster = d.getElementById('rosterList').textContent;
  for (const value of ['Alex Morgan', 'Priya Shah', 'Jordan Lee', 'Present', 'Absent', 'Excused Absence']) assert.ok(roster.includes(value));
  for (const selector of ['.sidebar', '.dietary-summary', '#checkInSection']) assert.equal(d.querySelector(selector).hidden, true);
});
test('cancelled details show real guest names and no attendance', async t => {
  const dom = await load(pages[2], '?event=99'); t.after(() => dom.window.close()); const d = dom.window.document;
  assert.match(d.querySelector('#rosterList').textContent, /Priya Shah/); assert.doesNotMatch(d.querySelector('#rosterList').textContent, /Curious Bee/);
  assert.equal(d.querySelector('#eventStatus').textContent, 'Cancelled');
  assert.ok([...d.querySelectorAll('#rosterList td:last-child')].every(cell => cell.textContent === 'Not applicable'));
});
test('upcoming detail update and cancellation dialogs still work', async t => {
  const dom = await load(pages[2], '?event=107'); t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  assert.match($('rosterList').textContent, /Alex Morgan/); assert.doesNotMatch($('main').textContent, /Sunny Owl/); $('updateDinner').click(); assert.equal($('editDialog').open, true);
  $('editDescription').value = 'Updated sample'; $('editDinnerForm').dispatchEvent(new w.Event('submit', {cancelable:true}));
  assert.equal($('eventDescription').textContent, 'Updated sample'); $('cancelDinner').click(); $('confirmCancel').click();
  assert.equal($('eventStatus').textContent, 'Cancelled');
});
test('simulator shares details and records excused absence', async t => {
  const dom = await load(pages[3]); t.after(() => dom.window.close()); const w = dom.window, d = w.document;
  d.getElementById('simFinish').click();
  for (const input of d.querySelectorAll('input[value=excused]')) { input.checked = true; input.dispatchEvent(new w.Event('change')); }
  d.getElementById('checkInForm').dispatchEvent(new w.Event('submit', {cancelable:true}));
  assert.match(d.getElementById('attendanceSummary').textContent, /0 absent · 3 excused/);
  d.getElementById('simReset').click(); assert.equal(d.getElementById('simStage').textContent, 'Before dinner');
});
test('browse page uses shared styles, filters by topic, and shows the description pop-up', async t => {
  const dom = await load('Guests/Browsing-dinner-events.html'); t.after(() => dom.window.close()); const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  assert.equal(d.querySelector('link[rel=stylesheet]').getAttribute('href'), '../assets/css/styles.css');
  assert.equal(d.querySelectorAll('style,[style],script:not([src])').length, 0);
  assert.equal($('dateFrom').min, $('dateTo').min); assert.match($('dateFrom').min, /^\d{4}-\d{2}-\d{2}$/);
  w.localStorage.setItem('darden-sgd-events', JSON.stringify([
    {id:1, theme:'Open dinner', category:'Darden & MBA Life', description:'Line one.\nLine two.', dateTime:'2099-07-15T19:00', location:'Pavilion IX', capacity:6, filled:2},
    {id:2, theme:'Full dinner', category:'Others', description:'Full.', dateTime:'2099-07-16T19:00', location:'Pavilion IX', capacity:4, filled:4}]));
  w.dispatchEvent(new w.Event('pageshow'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 1);
  $('showFull').checked = true; $('showFull').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 2);
  $('themeFilter').value = 'Others'; $('themeFilter').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.browse-dinner').length, 1); assert.match($('dinnersContainer').textContent, /Dinner Full/);
  $('clearFilters').click(); d.querySelector('.view-details').click();
  assert.equal($('detailsDialog').open, true);
  assert.equal($('detailsTitle').textContent, 'Open dinner'); assert.equal($('detailsDescription').textContent, 'Line one.\nLine two.');
  $('closeDetails').click(); assert.equal($('detailsDialog').open, false);
});
