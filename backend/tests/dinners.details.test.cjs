const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const dinnersRepository = require('../src/repositories/dinners.repository');
const dinnersService = require('../src/services/dinners.service');
const { createApp } = require('../src/app');

const HOST_ID = '11111111-1111-4111-8111-111111111111';
const GUEST_ID = '22222222-2222-4222-8222-222222222222';
const DINNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const insertedRow = (overrides = {}) => ({
  id: DINNER_ID, title: 'Summer Internship Stories', topic_category: 'Career & Professional Life',
  description: 'Share internship experiences and lessons.',
  street_number: '123', street_name: 'Main St', unit: 'Apt 4B', city: 'Charlottesville', state: 'VA', zip: '22903',
  starts_at: new Date('2099-07-15T23:00:00.000Z'), ends_at: new Date('2099-07-16T01:00:00.000Z'),
  signup_deadline: new Date('2099-07-14T23:00:00.000Z'), guest_capacity: 6, status: 'open', ...overrides
});

const dinnerRow = (overrides = {}) => ({
  ...insertedRow(), host_id: HOST_ID, is_host: false, is_registered: false, ...overrides
});

const rosterRow = (overrides = {}) => ({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', student_id: GUEST_ID, status: 'reserved', family_seats: 1,
  dietary_notes: '', family_dietary_notes: 'Nut allergy', created_at: new Date('2099-01-02T00:00:00.000Z'),
  full_name: 'Priya Shah',
  is_vegan: false, is_vegetarian: true, is_pescatarian: false,
  has_nut_allergy: false, has_dairy_allergy: false, has_gluten_restriction: false, other_notes: '',
  ...overrides
});

test('details: the host sees real names, full address, dietary summary, and attendance', async () => {
  mock.method(dinnersRepository, 'findDinnerById', async () => dinnerRow({ is_host: true }));
  mock.method(dinnersRepository, 'findRoster', async () => [
    rosterRow(),
    rosterRow({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', student_id: '33333333-3333-4333-8333-333333333333', status: 'attended', family_seats: 0, full_name: 'Alex Morgan', is_vegetarian: false })
  ]);
  const dinner = await dinnersService.getDinnerDetails(HOST_ID, DINNER_ID);
  assert.equal(dinner.location, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(dinner.participants[0].name, 'Priya Shah');
  assert.equal(dinner.participants[0].diet, 'Vegetarian');
  assert.equal(dinner.participants[0].plusOne, true);
  assert.equal(dinner.participants[0].plusOneDiet, 'Nut allergy');
  assert.equal(dinner.dietarySummary, 'Vegetarian · Nut allergy');
  assert.equal(dinner.seatsTaken, 3);
  assert.equal(dinner.attendance['cccccccc-cccc-4ccc-8ccc-cccccccccccc'], 'present');
  assert.equal(dinner.cancellationCount, 0);
});

test('details: a signed-up guest sees nicknames only, never a real name', async () => {
  mock.method(dinnersRepository, 'findDinnerById', async () => dinnerRow({ is_registered: true }));
  mock.method(dinnersRepository, 'findRoster', async () => [rosterRow()]);
  const dinner = await dinnersService.getDinnerDetails(GUEST_ID, DINNER_ID);
  assert.equal('name' in dinner.participants[0], false);
  assert.doesNotMatch(JSON.stringify(dinner), /Priya Shah/);
  assert.match(dinner.participants[0].nickname, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
});

test('details: strangers, unknown dinners, and malformed ids all get the same 404', async () => {
  mock.method(dinnersRepository, 'findDinnerById', async () => dinnerRow());
  mock.method(dinnersRepository, 'findRoster', async () => []);
  await assert.rejects(
    () => dinnersService.getDinnerDetails(GUEST_ID, DINNER_ID),
    error => error.status === 404 && /not found/.test(error.message)
  );
  await assert.rejects(
    () => dinnersService.getDinnerDetails(GUEST_ID, 'not-a-uuid'),
    error => error.status === 404
  );
  mock.method(dinnersRepository, 'findDinnerById', async () => null);
  await assert.rejects(
    () => dinnersService.getDinnerDetails(GUEST_ID, DINNER_ID),
    error => error.status === 404
  );
});

async function request(app, method, url, body) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  } finally {
    server.close();
  }
}

test('GET /api/dinners/:id requires a signed-in user and 404s for unknown dinners', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; });
  assert.equal((await request(createApp(), 'GET', `/api/dinners/${DINNER_ID}`)).status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = HOST_ID;
  mock.method(dinnersRepository, 'findDinnerById', async () => null);
  const missing = await request(createApp(), 'GET', `/api/dinners/${DINNER_ID}`);
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /not found/);
});
