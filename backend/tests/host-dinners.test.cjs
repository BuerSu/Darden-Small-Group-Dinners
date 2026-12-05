const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const dinnersRepository = require('../src/repositories/dinners.repository');
const hostDinnersService = require('../src/services/host-dinners.service');
const { createApp } = require('../src/app');

const HOST_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2099-07-01T12:00:00Z');
const row = (overrides = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Case Method Tips', topic_category: 'Darden & MBA Life',
  street_number: '123', street_name: 'Main St', unit: 'Apt 4B', city: 'Charlottesville', state: 'VA', zip: '22903',
  starts_at: new Date('2099-07-15T23:00:00Z'), ends_at: new Date('2099-07-16T01:00:00Z'),
  guest_capacity: 6, seats_taken: 2, status: 'open', ...overrides
});

afterEach(() => mock.restoreAll());

test('service splits upcoming and past dinners and sorts each', async () => {
  const find = mock.method(dinnersRepository, 'findDinnersHostedBy', async () => [
    row({ id: 'later', starts_at: new Date('2099-08-01T23:00:00Z'), ends_at: new Date('2099-08-02T01:00:00Z') }),
    row({ id: 'sooner' }),
    row({ id: 'cancelled', status: 'cancelled' }),
    row({ id: 'ended', starts_at: new Date('2099-06-01T23:00:00Z'), ends_at: new Date('2099-06-02T01:00:00Z') }),
    row({ id: 'completed', status: 'completed', starts_at: new Date('2099-05-01T23:00:00Z'), ends_at: new Date('2099-05-02T01:00:00Z') })
  ]);
  const { upcoming, past } = await hostDinnersService.listHostedDinners(HOST_ID, NOW);
  assert.deepEqual(find.mock.calls[0].arguments, [HOST_ID, 500]);
  assert.deepEqual(upcoming.map(d => d.id), ['sooner', 'later']);
  assert.deepEqual(past.map(d => d.id), ['cancelled', 'ended', 'completed']);
  assert.deepEqual(past.map(d => d.outcome), ['Cancelled', 'Completed', 'Completed']);
  assert.equal(upcoming[0].outcome, null);
  assert.equal(upcoming[0].location, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(upcoming[0].seatsTaken, 2); assert.equal(upcoming[0].capacity, 6);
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

test('GET /api/host/dinners uses the demo host, not the demo student', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; delete process.env.DEMO_HOST_ID; });
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = STUDENT_ID; process.env.DEMO_HOST_ID = HOST_ID;
  const find = mock.method(dinnersRepository, 'findDinnersHostedBy', async () => [row()]);
  const { status, body } = await getJson(createApp(), '/api/host/dinners?hostId=someone-else');
  assert.equal(status, 200);
  assert.equal(find.mock.calls[0].arguments[0], HOST_ID);
  assert.equal(body.upcoming.length, 1); assert.deepEqual(body.past, []);
});

test('GET /api/host/dinners requires a signed-in user and hides database errors', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_HOST_ID; });
  assert.equal((await getJson(createApp(), '/api/host/dinners')).status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_HOST_ID = HOST_ID;
  mock.method(dinnersRepository, 'findDinnersHostedBy', async () => { throw new Error('password authentication failed'); });
  mock.method(console, 'error', () => {});
  const { status, body } = await getJson(createApp(), '/api/host/dinners');
  assert.equal(status, 500); assert.doesNotMatch(body.error, /password/);
});
