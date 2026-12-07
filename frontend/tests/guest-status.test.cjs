const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '../public');
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = Date.parse('2030-06-15T12:00:00Z');
const data = (extra = {}) => ({
  dinner: { id: ID, title: '<Dinner>', category: 'Other', description: '<script>test</script>',
    location: '123 Main St', arrivalInstructions: 'Ring the bell', startsAt: '2030-06-17T12:00:00Z',
    seatsReserved: 3, familySeats: 2, dinnerStatus: 'open', attendanceStatus: 'reserved', outcome: 'Reserved',
    notice: 'Dinner details have changed.', cancellation: { allowed: true, deadline: '2030-06-16T00:00:00Z', message: 'You can cancel.' }, ...extra },
  signups: { students: 2, familySeats: 3, seatsReserved: 5, capacity: 8, minimumMet: false }
});
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function load(t, handler = () => data(), query = `?event=${ID}`) {
  const errors = [], requests = [], timers = []; const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(e));
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'Guests/dinner-status.html'), 'utf8'), {
    url: `https://darden.test/Guests/dinner-status.html${query}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc
  });
  t.after(() => dom.window.close()); const w = dom.window;
  w.Date.now = () => NOW;
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.setInterval = (callback, interval) => { const timer = { callback, interval, active: true }; timers.push(timer); return timer; };
  w.clearInterval = timer => { if (timer) timer.active = false; };
  w.fetch = async (url, options) => {
    requests.push({ url, options }); const body = await handler(url, options);
    return { ok: !body.error, status: body.error ? 409 : 200, json: async () => body };
  };
  for (const file of ['components/site-shell.js', 'api/client.js', 'pages/guest-dinner-status.js']) w.eval(fs.readFileSync(path.join(root, 'assets/js', file), 'utf8'));
  await tick(); assert.deepEqual(errors, []);
  return { w, d: w.document, requests, timers };
}

test('guest status renders saved details safely, shows family-inclusive counts, minimum status and change warning', async t => {
  const { d, requests } = await load(t);
  assert.equal(requests[0].url, `/api/guest/dinners/${ID}`);
  assert.equal(d.getElementById('dinnerTitle').textContent, '<Dinner>');
  assert.equal(d.querySelector('#dinnerDescription script'), null);
  assert.match(d.getElementById('signupCounts').textContent, /2 student.*3 family.*5 of 8/);
  assert.match(d.getElementById('participationMessage').textContent, /Fewer than three/);
  assert.equal(d.getElementById('dinnerNotice').hidden, false);
  assert.equal(d.getElementById('cancelRegistration').hidden, false);
  assert.equal(d.querySelector('[aria-current="location"]').dataset.navPage, 'guest-dashboard');
});

test('cancellation confirms the full party, posts once, reloads saved status and does not claim email delivery', async t => {
  let cancelled = false, release;
  const { d, requests } = await load(t, (url, options) => {
    if (options?.method === 'POST') return new Promise(resolve => { release = () => { cancelled = true; resolve({ cancelled: true }); }; });
    return cancelled ? data({ attendanceStatus: 'cancelled', outcome: 'Registration cancelled', notice: 'You cancelled this registration.', cancellation: { allowed: false, deadline: data().dinner.cancellation.deadline, message: 'Cancelled.' } }) : data();
  });
  d.getElementById('cancelRegistration').click(); assert.equal(d.getElementById('cancelRegistrationDialog').open, true);
  assert.match(d.getElementById('cancelPartySummary').textContent, /3 seat.*all family seats/);
  d.getElementById('keepRegistration').click(); assert.equal(d.getElementById('cancelRegistrationDialog').open, false);
  d.getElementById('cancelRegistration').click(); d.getElementById('confirmCancellation').click();
  assert.equal(d.getElementById('confirmCancellation').disabled, true);
  d.getElementById('confirmCancellation').click(); assert.equal(requests.filter(r => r.options?.method === 'POST').length, 1);
  assert.equal(requests[1].url, `/api/guest/dinners/${ID}/cancel`);
  release(); await tick(); await tick();
  assert.equal(d.getElementById('cancelRegistration').hidden, true);
  assert.equal(d.getElementById('cancelRegistrationDialog').open, false);
  assert.match(d.getElementById('statusMessage').textContent, /host can see/i);
});

test('server rejection refreshes eligibility and preserves the error instead of showing success', async t => {
  let blocked = false;
  const { d } = await load(t, (url, options) => {
    if (options?.method === 'POST') { blocked = true; return { error: 'The 36-hour deadline has passed.' }; }
    return blocked ? data({ cancellation: { allowed: false, deadline: data().dinner.cancellation.deadline, message: 'Too late.' } }) : data();
  });
  d.getElementById('cancelRegistration').click(); d.getElementById('confirmCancellation').click(); await tick(); await tick();
  assert.match(d.getElementById('statusMessage').textContent, /36-hour deadline/);
  assert.equal(d.getElementById('cancelRegistration').hidden, true);
});

test('deadline timer hides cancellation immediately after cutoff; cancelled dinners never offer it', async t => {
  const { w, d, timers } = await load(t);
  w.Date.now = () => Date.parse(data().dinner.cancellation.deadline);
  timers.find(t => t.interval === 1000).callback(); assert.equal(d.getElementById('cancelRegistration').hidden, false);
  w.Date.now = () => Date.parse(data().dinner.cancellation.deadline) + 1;
  timers.find(t => t.interval === 1000).callback(); assert.equal(d.getElementById('cancelRegistration').hidden, true);
  assert.match(d.getElementById('cancelHelp').textContent, /deadline has passed/);
  const cancelled = await load(t, () => data({ dinnerStatus: 'cancelled', notice: 'Do not attend.', cancellation: { allowed: false, deadline: data().dinner.cancellation.deadline, message: 'Dinner cancelled.' } }));
  assert.equal(cancelled.d.getElementById('cancelRegistration').hidden, true);
  assert.match(cancelled.d.getElementById('participationMessage').textContent, /will not take place/);
});

test('refresh failure marks stale data, hides cancellation and recovers; polling stops on pagehide', async t => {
  let failing = false;
  const { w, d, timers } = await load(t, () => failing ? { error: 'Offline' } : data());
  failing = true; await timers.find(t => t.interval === 15000).callback(); await tick();
  assert.match(d.getElementById('statusMessage').textContent, /out of date/);
  assert.equal(d.getElementById('cancelRegistration').hidden, true);
  failing = false; d.getElementById('refreshStatus').click(); await tick();
  assert.equal(d.getElementById('cancelRegistration').hidden, false);
  w.dispatchEvent(new w.Event('pagehide')); assert.ok(timers.every(timer => !timer.active));
  w.dispatchEvent(Object.assign(new w.Event('pageshow'), { persisted: true })); await tick();
  assert.ok(timers.some(timer => timer.active));
});

test('missing booking and failed initial load show actionable errors', async t => {
  const missing = await load(t, () => data(), '');
  assert.equal(missing.requests.length, 0); assert.match(missing.d.getElementById('statusMessage').textContent, /Guest dashboard/);
  const failed = await load(t, () => ({ error: 'This registration was not found.' }));
  assert.equal(failed.d.getElementById('dinnerCard').hidden, true);
  assert.match(failed.d.getElementById('statusMessage').textContent, /not found/);
});
