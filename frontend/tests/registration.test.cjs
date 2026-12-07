const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '../public');
const DINNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const context = (extra = {}) => ({
  dinner: { id: DINNER, title: '<Dinner>', category: 'Other', description: '<script>unsafe</script>', startsAt: '2099-07-15T23:00:00Z', location: 'Main St, Charlottesville', capacity: 6, seatsLeft: 3 },
  eligibility: { allowed: true, message: 'You can register.' }, registration: null, ...extra
});
async function load(t, handler, query = `?event=${DINNER}`) {
  const errors = []; const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', e => errors.push(e));
  const html = fs.readFileSync(path.join(root, 'Guests/Signing-up-for-a-dinner.html'), 'utf8');
  const requests = [];
  const dom = new JSDOM(html, { url: `https://darden.test/Guests/Signing-up-for-a-dinner.html${query}`, runScripts: 'outside-only', virtualConsole });
  t.after(() => dom.window.close());
  dom.window.fetch = async (url, options) => {
    requests.push({ url, options });
    const body = await handler(url, options);
    return { ok: !body.error, status: body.error ? 409 : 200, json: async () => body };
  };
  for (const file of ['components/site-shell.js', 'api/client.js', 'pages/register-dinner.js']) {
    dom.window.eval(fs.readFileSync(path.join(root, 'assets/js', file), 'utf8'));
  }
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(errors, []);
  return { dom, d: dom.window.document, requests };
}
function change(dom, element, value) { element.value = value; element.dispatchEvent(new dom.window.Event('change', { bubbles: true })); }
function submit(dom, d) { d.getElementById('registrationForm').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('registration page uses shared assets, renders text safely, and reveals a required family count only for Yes', async t => {
  const { dom, d } = await load(t, () => context());
  assert.equal(d.querySelectorAll('link[rel="stylesheet"]').length, 1);
  assert.equal(d.querySelectorAll('header,footer').length, 2);
  assert.equal(d.getElementById('dinnerTitle').textContent, '<Dinner>');
  assert.equal(d.getElementById('dinnerDescription').querySelector('script'), null);
  assert.equal(d.getElementById('familyFields').hidden, true);
  change(dom, d.getElementById('bringingFamily'), 'yes');
  assert.equal(d.getElementById('familyFields').hidden, false);
  assert.equal(d.getElementById('familyCount').required, true);
  assert.equal(d.getElementById('familyCount').max, '2');
  d.getElementById('familyCount').value = '2'; d.getElementById('familyDietaryNotes').value = 'Nuts';
  change(dom, d.getElementById('bringingFamily'), 'no');
  assert.equal(d.getElementById('familyFields').hidden, true);
  assert.equal(d.getElementById('familyCount').disabled, true);
  assert.equal(d.getElementById('familyDietaryNotes').value, '');
});

test('registration posts party and dietary needs, prevents duplicate submissions, and shows confirmation', async t => {
  let resolvePost;
  const { dom, d, requests } = await load(t, (url, options) => options?.method === 'POST' ? new Promise(resolve => { resolvePost = resolve; }) : context());
  change(dom, d.getElementById('bringingFamily'), 'yes');
  d.getElementById('familyCount').value = '2'; d.getElementById('dietaryNotes').value = 'Vegan'; d.getElementById('familyDietaryNotes').value = 'Nut allergy';
  submit(dom, d); submit(dom, d);
  assert.equal(requests.filter(r => r.options.method === 'POST').length, 1);
  assert.deepEqual(JSON.parse(requests[1].options.body), { bringingFamily: true, familySeats: 2, dietaryNotes: 'Vegan', familyDietaryNotes: 'Nut allergy' });
  resolvePost({ registration: { seatsReserved: 3 } }); await tick();
  assert.equal(d.getElementById('registrationForm').hidden, true);
  assert.equal(d.getElementById('registrationSuccess').hidden, false);
  assert.match(d.getElementById('registrationStatus').textContent, /3 seat/);
  assert.match(d.getElementById('registeredDetails').href, /dinner-event-details.html\?event=/);
});

test('No reserves only the student; family count must be an integer within remaining capacity', async t => {
  const { dom, d, requests } = await load(t, (url, options) => options?.method === 'POST' ? { registration: { seatsReserved: 1 } } : context());
  change(dom, d.getElementById('bringingFamily'), 'yes');
  for (const value of ['', '0', '1.5', '3']) {
    d.getElementById('familyCount').value = value; submit(dom, d);
  }
  assert.equal(requests.length, 1);
  change(dom, d.getElementById('bringingFamily'), 'no'); submit(dom, d); await tick();
  assert.equal(JSON.parse(requests[1].options.body).familySeats, 0);
});

test('blocked, full and already registered states cannot submit; one remaining seat disables family Yes', async t => {
  for (const extra of [{ eligibility: { allowed: false, message: 'Host first.' } }, { registration: { familySeats: 1 } }]) {
    const { d } = await load(t, () => context(extra));
    assert.equal(d.getElementById('registrationForm').hidden, true);
  }
  const { d } = await load(t, () => context({ dinner: { ...context().dinner, seatsLeft: 1 } }));
  assert.equal(d.querySelector('#bringingFamily [value="yes"]').disabled, true);
});

test('failed submit refreshes availability and allows a corrected retry; load errors can be retried', async t => {
  let failLoad = true, posts = 0;
  const { dom, d } = await load(t, (url, options) => {
    if (failLoad) return { error: 'Connection unavailable' };
    if (options?.method === 'POST') { posts++; return { error: 'Not enough seats' }; }
    return context();
  });
  assert.equal(d.getElementById('retryRegistration').hidden, false);
  failLoad = false; d.getElementById('retryRegistration').click(); await tick();
  assert.equal(d.getElementById('registrationForm').hidden, false);
  change(dom, d.getElementById('bringingFamily'), 'no'); submit(dom, d); await tick();
  assert.equal(posts, 1); assert.match(d.getElementById('registrationStatus').textContent, /Not enough seats/);
  assert.equal(d.getElementById('registrationFields').disabled, false);
});

test('missing dinner id does not make a request', async t => {
  const { d, requests } = await load(t, () => context(), '');
  assert.equal(requests.length, 0); assert.match(d.getElementById('registrationStatus').textContent, /Browse dinners/);
});

test('a capacity conflict refreshes the family limit and prevents an oversized retry', async t => {
  let available = 3, posts = 0;
  const { dom, d } = await load(t, (url, options) => {
    if (options?.method === 'POST') { posts++; available = 1; return { error: 'Not enough seats' }; }
    return context({ dinner: { ...context().dinner, seatsLeft: available } });
  });
  change(dom, d.getElementById('bringingFamily'), 'yes');
  d.getElementById('familyCount').value = '2';
  submit(dom, d); await tick();
  assert.equal(posts, 1);
  assert.equal(d.getElementById('bringingFamily').value, 'no');
  assert.equal(d.querySelector('#bringingFamily [value="yes"]').disabled, true);
  assert.equal(d.getElementById('familyFields').hidden, true);
  assert.equal(d.getElementById('familyCount').value, '');
  assert.match(d.getElementById('seatAvailability').textContent, /1 of 6/);
});
