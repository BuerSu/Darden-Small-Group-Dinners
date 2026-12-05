const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const dinnersRepository = require('../src/repositories/dinners.repository');
const dinnersService = require('../src/services/dinners.service');
const { createApp } = require('../src/app');

const HOST_ID = '11111111-1111-4111-8111-111111111111';
const GUEST_ID = '22222222-2222-4222-8222-222222222222';
const DINNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2099-01-01T12:00:00.000Z');

const valid = {
  title: 'Summer Internship Stories',
  category: 'Career & Professional Life',
  description: 'Share internship experiences and lessons.',
  startsAt: '2099-07-15T23:00:00.000Z',
  streetNumber: '123', streetName: 'Main St', unit: 'Apt 4B',
  city: 'Charlottesville', state: 'VA', zip: '22903', capacity: 6
};

afterEach(() => mock.restoreAll());

function assertValidationError(input, pattern, now = NOW) {
  assert.throws(() => dinnersService.validateCreateDinner(input, now), error => {
    assert.equal(error.status, 400);
    assert.match(error.message, pattern);
    return true;
  });
}

test('create validation accepts a valid dinner and maps form fields to database columns', () => {
  const out = dinnersService.validateCreateDinner(valid, NOW);
  assert.equal(out.title, 'Summer Internship Stories');
  assert.equal(out.topic_category, 'Career & Professional Life');
  assert.equal(out.guest_capacity, 6);
  assert.equal(out.street_number, '123');
  assert.equal(out.street_name, 'Main St');
  assert.equal(out.unit, 'Apt 4B');
  assert.equal(out.address, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(out.starts_at.toISOString(), '2099-07-15T23:00:00.000Z');
  assert.equal(out.ends_at.toISOString(), '2099-07-16T01:00:00.000Z');
  assert.equal(out.signup_deadline.toISOString(), '2099-07-14T23:00:00.000Z');
});

test('create validation stores the form categories as-is (form aligned to the database list)', () => {
  assert.equal(dinnersService.validateCreateDinner({ ...valid, category: 'Other' }, NOW).topic_category, 'Other');
  assert.equal(
    dinnersService.validateCreateDinner({ ...valid, category: 'Life & Connection' }, NOW).topic_category,
    'Life & Connection'
  );
  // The old combined form value and plural 'Others' are no longer valid.
  for (const category of ['Interests, Life & Connection', 'Others']) {
    assertValidationError({ ...valid, category }, /category/);
  }
});

test('create validation rejects a bad category, past date, and non-quarter-hour time', () => {
  assertValidationError({ ...valid, category: 'Cooking' }, /category/);
  assertValidationError({ ...valid, startsAt: '2098-07-15T23:00:00.000Z' }, /future/);
  assertValidationError({ ...valid, startsAt: '2099-07-15T23:07:00.000Z' }, /15-minute/);
  assertValidationError({ ...valid, startsAt: 'not a date' }, /date and time/);
});

test('create validation rejects bad capacity and address fields', () => {
  for (const capacity of [2, 11, 6.5, '6']) assertValidationError({ ...valid, capacity }, /Capacity/);
  assertValidationError({ ...valid, streetName: '   ' }, /street number/);
  assertValidationError({ ...valid, state: 'Virginia' }, /street number/);
  assertValidationError({ ...valid, zip: '2290' }, /street number/);
  assertValidationError({ ...valid, title: '  ' }, /theme/);
  assertValidationError({ ...valid, description: '' }, /description/);
});

const insertedRow = (overrides = {}) => ({
  id: DINNER_ID, title: 'Summer Internship Stories', topic_category: 'Career & Professional Life',
  description: 'Share internship experiences and lessons.',
  street_number: '123', street_name: 'Main St', unit: 'Apt 4B', city: 'Charlottesville', state: 'VA', zip: '22903',
  starts_at: new Date('2099-07-15T23:00:00.000Z'), ends_at: new Date('2099-07-16T01:00:00.000Z'),
  signup_deadline: new Date('2099-07-14T23:00:00.000Z'), guest_capacity: 6, status: 'open', ...overrides
});

test('createDinner uses the signed-in host id, never a host id from the body', async () => {
  mock.method(dinnersRepository, 'hostProfileExists', async () => true);
  const insert = mock.method(dinnersRepository, 'insertDinner', async () => insertedRow());
  const dinner = await dinnersService.createDinner(HOST_ID, { ...valid, host_id: GUEST_ID, hostId: GUEST_ID }, NOW);
  assert.equal(insert.mock.calls[0].arguments[0], HOST_ID);
  assert.equal(dinner.id, DINNER_ID);
  assert.equal(dinner.location, '123 Main St, Apt 4B, Charlottesville, VA 22903');
  assert.equal(dinner.isHost, true);
  assert.equal(dinner.seatsLeft, 6);
});

test('createDinner refuses a host with no profile row instead of failing on the foreign key', async () => {
  mock.method(dinnersRepository, 'hostProfileExists', async () => false);
  const insert = mock.method(dinnersRepository, 'insertDinner', async () => insertedRow());
  await assert.rejects(
    () => dinnersService.createDinner(HOST_ID, valid, NOW),
    error => error.status === 403 && /profile/.test(error.message)
  );
  assert.equal(insert.mock.calls.length, 0);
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

test('POST /api/dinners creates a dinner for the demo student and rejects bad input with 400', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; });
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = HOST_ID;
  mock.method(dinnersRepository, 'hostProfileExists', async () => true);
  mock.method(dinnersRepository, 'insertDinner', async () => insertedRow());
  const created = await request(createApp(), 'POST', '/api/dinners', valid);
  assert.equal(created.status, 201);
  assert.equal(created.body.dinner.title, 'Summer Internship Stories');
  const bad = await request(createApp(), 'POST', '/api/dinners', { ...valid, capacity: 2 });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Capacity/);
});

test('POST /api/dinners and GET /api/dinners/:id require a signed-in user', async t => {
  t.after(() => { delete process.env.AUTH_MODE; delete process.env.DEMO_STUDENT_ID; });
  assert.equal((await request(createApp(), 'POST', '/api/dinners', valid)).status, 401);
  assert.equal((await request(createApp(), 'GET', `/api/dinners/${DINNER_ID}`)).status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = HOST_ID;
  mock.method(dinnersRepository, 'findDinnerById', async () => null);
  const missing = await request(createApp(), 'GET', `/api/dinners/${DINNER_ID}`);
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /not found/);
});
