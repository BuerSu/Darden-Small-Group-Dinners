const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const dinnersRepository = require('../src/repositories/dinners.repository');
const dinnersService = require('../src/services/dinners.service');
const { createApp } = require('../src/app');

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const row = (overrides = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Case Method Tips', topic_category: 'Darden & MBA Life',
  description: 'Bring questions.',
  street_number: '123', street_name: 'Main St', unit: 'Apt 4B', city: 'Charlottesville', state: 'VA', zip: '22903',
  starts_at: new Date('2099-07-15T23:00:00Z'), ends_at: new Date('2099-07-16T01:00:00Z'),
  signup_deadline: new Date('2099-07-13T23:00:00Z'), guest_capacity: 6, seats_taken: 2,
  is_host: false, is_registered: false, ...overrides
});

afterEach(() => mock.restoreAll());

test('service counts seats left and hides private fields', async () => {
  const find = mock.method(dinnersRepository, 'findAvailableDinners', async () => [row(), row({ seats_taken: 7 })]);
  const [open, overbooked] = await dinnersService.listAvailableDinners(STUDENT_ID);
  assert.deepEqual(find.mock.calls[0].arguments, [STUDENT_ID, 200]);
  assert.equal(open.seatsLeft, 4); assert.equal(open.isFull, false);
  assert.equal(open.startsAt, '2099-07-15T23:00:00.000Z');
  assert.equal(overbooked.seatsLeft, 0); assert.equal(overbooked.isFull, true);
  for (const key of ['host_id', 'hostId', 'arrival_instructions', 'arrivalInstructions']) assert.equal(key in open, false);
});

test('browsing students see street, city, state and ZIP; the host and signed-up guests also see number and unit', async () => {
  mock.method(dinnersRepository, 'findAvailableDinners', async () => [
    row(), row({ is_registered: true }), row({ is_host: true }), row({ street_number: '', unit: '', is_registered: true })]);
  const [browsing, registered, hosting, noNumber] = await dinnersService.listAvailableDinners(STUDENT_ID);
  assert.equal(browsing.location, 'Main St, Charlottesville, VA 22903');
  assert.doesNotMatch(JSON.stringify(browsing), /123|4B/);
  assert.equal(registered.location, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(hosting.location, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(noNumber.location, 'Main St, Charlottesville, VA 22903');
});

test('create page offers exactly the topics the backend and database use', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../frontend/public/Hosts/Creating-a-dinner-event.html'), 'utf8');
  const select = html.match(/<select id="category"[\s\S]*?<\/select>/)[0];
  const options = [...select.matchAll(/<option>([^<]+)<\/option>/g)].map(m => m[1].replace(/&amp;/g, '&'));
  assert.deepEqual(options, dinnersService.listTopicCategories());
});

async function getJson(app, url) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`);
    return { status: response.status, body: await response.json() };
  } finally {
    server.close();
  }
}

test('GET /api/dinners returns dinners for the demo student', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; });
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = STUDENT_ID;
  const find = mock.method(dinnersRepository, 'findAvailableDinners', async () => [row()]);
  const { status, body } = await getJson(createApp(), '/api/dinners');
  assert.equal(status, 200);
  assert.equal(body.dinners.length, 1); assert.equal(body.dinners[0].title, 'Case Method Tips');
  assert.deepEqual(body.topics, ['Career & Professional Life', 'Darden & MBA Life', 'Ideas, Books & Current Events',
    'Culture & Global Perspectives', 'Hobbies & Interests', 'Personal Life & Wellbeing', 'Other']);
  assert.equal(find.mock.calls[0].arguments[0], STUDENT_ID);
});

test('GET /api/dinners requires a signed-in user and hides database errors', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; });
  assert.equal((await getJson(createApp(), '/api/dinners')).status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = STUDENT_ID;
  mock.method(dinnersRepository, 'findAvailableDinners', async () => { throw new Error('password authentication failed'); });
  mock.method(console, 'error', () => {});
  const { status, body } = await getJson(createApp(), '/api/dinners');
  assert.equal(status, 500); assert.doesNotMatch(body.error, /password/);
});
