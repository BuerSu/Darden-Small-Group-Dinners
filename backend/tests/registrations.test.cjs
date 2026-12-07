const { test, mock, afterEach, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const pg = require('pg');
const db = require('../src/config/database');
const repository = require('../src/repositories/registrations.repository');
const service = require('../src/services/registrations.service');
const notifications = require('../src/services/notifications.service');
const { createApp } = require('../src/app');
const USER = '11111111-1111-4111-8111-111111111111';
const DINNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2030-06-15T12:00:00Z');
const DAY = 86400000;
const originalEnv = { ...process.env };
const originalRepository = { ...repository };
const originalTransaction = db.transaction;
const valid = { bringingFamily: false, familySeats: 0 };
const snapshot = (extra = {}) => ({
  dinner: { id: DINNER, host_id: 'other', title: 'Dinner', topic_category: 'Other', description: 'A discussion',
    street_number: '123', street_name: 'Main St', unit: 'Apt 4', city: 'Charlottesville', state: 'VA', zip: '22903',
    starts_at: new Date('2099-07-15T23:00:00Z'), signup_deadline: new Date('2099-07-14T23:00:00Z'), guest_capacity: 6, status: 'open' },
  profile: { id: USER, account_status: 'active', suspended_until: null },
  counts: { hosted: 0, attended: 0, pending: 0 }, seatsTaken: 0, noShows: [], registration: null, ...extra
});
beforeEach(() => { mock.method(notifications, 'ensureTracking', async () => {}); });
afterEach(() => { mock.restoreAll(); Object.assign(repository, originalRepository); db.transaction = originalTransaction; process.env = { ...originalEnv }; });
const at = days => ({ status_changed_at: new Date(NOW.getTime() + days * DAY) });

test('reservation validates an explicit family choice, integer counts, and bounded dietary text', () => {
  assert.deepEqual(service.validateReservation(valid), { familySeats: 0, dietaryNotes: '', familyDietaryNotes: '' });
  assert.deepEqual(service.validateReservation({ bringingFamily: true, familySeats: 2, dietaryNotes: ' Vegan ', familyDietaryNotes: ' Nuts ' }), { familySeats: 2, dietaryNotes: 'Vegan', familyDietaryNotes: 'Nuts' });
  assert.equal(service.validateReservation({ ...valid, familyDietaryNotes: 'discard' }).familyDietaryNotes, '');
  for (const input of [null, [], 'text', {}, { ...valid, bringingFamily: 'yes' }, { ...valid, familySeats: 1 }, { ...valid, familySeats: -1 }, { ...valid, familySeats: '0' }, { ...valid, familySeats: 0.5 }, { ...valid, familySeats: Infinity }, { bringingFamily: true, familySeats: 0 }, { ...valid, dietaryNotes: null }, { ...valid, dietaryNotes: 'x'.repeat(2001) }, { ...valid, familyDietaryNotes: 'x'.repeat(4001) }]) {
    assert.throws(() => service.validateReservation(input), error => error.status === 400);
  }
});

test('hosting allowance counts dinners, not family seats; reservations consume allowance too', () => {
  for (const [hosted, attended, pending, allowed, left] of [[0,0,0,true,3],[0,2,0,true,1],[0,3,0,false,0],[0,0,3,false,0],[1,3,0,true,3],[1,5,1,false,0],[2,6,0,true,3]]) {
    const result = service.eligibilityFor(snapshot({ counts: { hosted, attended, pending } }), USER, NOW);
    assert.equal(result.allowed, allowed); assert.equal(result.hostingSlotsLeft, left);
  }
});

test('second no-show suspends regardless of spacing; visits and additional no-shows do not extend it', () => {
  assert.equal(service.noShowRestriction([at(-1)], null, NOW).suspendedUntil, null);
  const until = new Date(NOW.getTime() + 29 * DAY).toISOString();
  for (const first of [-32, -365, -1000]) {
    assert.equal(service.noShowRestriction([at(first), at(-1)], null, NOW).suspendedUntil, until);
  }
  assert.equal(service.noShowRestriction([at(-365)], null, NOW).recentNoShows, 1);
  assert.equal(service.noShowRestriction([at(-15), at(-1)], null, NOW).suspendedUntil, until);
  assert.equal(service.noShowRestriction([at(-15), at(-1), at(0)], null, NOW).suspendedUntil, until);
  assert.equal(service.noShowRestriction([at(-31), at(-1)], null, NOW).suspendedUntil, until);
  assert.equal(service.noShowRestriction([at(1), { status_changed_at: 'invalid' }], null, NOW).suspendedUntil, null);
});

test('suspension expires at exactly 30 days, resets count and respects existing suspension dates', () => {
  assert.equal(service.noShowRestriction([at(-40), at(-30)], null, NOW).suspendedUntil, null);
  assert.equal(service.noShowRestriction([at(-60), at(-59), at(-20)], null, NOW).recentNoShows, 1);
  assert.equal(service.noShowRestriction([at(-60), at(-59), at(-20), at(-1)], null, NOW).suspendedUntil, at(29).status_changed_at.toISOString());
  assert.equal(service.noShowRestriction([at(-15), at(-1)], at(-5).status_changed_at, NOW).suspendedUntil, null);
  assert.equal(service.noShowRestriction([], at(3).status_changed_at, NOW).suspendedUntil, at(3).status_changed_at.toISOString());
});

test('no-show count resets after suspension and retains old no-shows in each new cycle', () => {
  const history = [at(-500), at(-499), at(-400)];
  assert.equal(service.noShowRestriction(history, null, NOW).suspendedUntil, null);
  assert.equal(service.noShowRestriction(history, null, NOW).recentNoShows, 1);
  assert.equal(service.noShowRestriction([...history, at(-1)], null, NOW).suspendedUntil, at(29).status_changed_at.toISOString());
  assert.equal(service.noShowRestriction([at(-70), at(-60), at(-45)], null, NOW).recentNoShows, 0);
  // At expiry a new no-show is the first of a fresh cycle.
  assert.equal(service.noShowRestriction([at(-70), at(-60), at(-30)], null, NOW).recentNoShows, 1);
  assert.equal(service.noShowRestriction([at(-1), at(-365)], null, NOW).suspendedUntil, at(29).status_changed_at.toISOString());
});

test('registration enforces widely spaced no-shows in the transaction and permits booking after reset', async () => {
  mock.method(db, 'transaction', work => work({}));
  let history = [at(-365), at(-1)];
  mock.method(repository, 'loadSnapshot', async () => snapshot({ noShows: history }));
  const save = mock.method(repository, 'saveRegistration', async () => ({ id: 'saved', family_seats: 0, status: 'reserved' }));
  assert.equal((await service.getRegistrationContext(USER, DINNER, NOW)).eligibility.reason, 'suspended');
  await assert.rejects(service.registerForDinner(USER, DINNER, valid, NOW), error => error.status === 403 && /suspended/.test(error.message));
  assert.equal(save.mock.calls.length, 0);
  history = [at(-365), at(-30)];
  assert.equal((await service.getRegistrationContext(USER, DINNER, NOW)).eligibility.allowed, true);
  assert.equal((await service.registerForDinner(USER, DINNER, valid, NOW)).registration.seatsReserved, 1);
});

test('eligibility rejects missing profiles, own dinner, suspension, verification, deadline and capacity', () => {
  assert.throws(() => service.eligibilityFor({ dinner: null }, USER, NOW), e => e.status === 404);
  assert.throws(() => service.eligibilityFor(snapshot({ profile: null }), USER, NOW), e => e.status === 403);
  const checks = [
    [snapshot({ registration: { status: 'reserved' } }), 'already_registered'],
    [snapshot({ dinner: { ...snapshot().dinner, host_id: USER } }), 'own_dinner'],
    [snapshot({ noShows: [at(-2), at(-1)] }), 'suspended'],
    [snapshot({ profile: { account_status: 'not_verified' } }), 'not_verified'],
    [snapshot({ profile: { account_status: 'suspended' } }), 'suspended'],
    [snapshot({ dinner: { ...snapshot().dinner, status: 'cancelled' } }), 'closed'],
    [snapshot({ dinner: { ...snapshot().dinner, starts_at: NOW } }), 'closed'],
    [snapshot({ dinner: { ...snapshot().dinner, signup_deadline: NOW } }), 'closed'],
    [snapshot({ seatsTaken: 6 }), 'full']
  ];
  for (const [state, reason] of checks) assert.equal(service.eligibilityFor(state, USER, NOW).reason, reason);
  assert.equal(service.eligibilityFor(snapshot({ profile: { account_status: 'suspended', suspended_until: at(-1).status_changed_at } }), USER, NOW).allowed, true);
});

test('context hides street number/unit until registered, and returns a cancelled reservation as available', async () => {
  mock.method(repository, 'loadSnapshot', async () => snapshot());
  let context = await service.getRegistrationContext(USER, DINNER, NOW);
  assert.equal(context.registration, null); assert.equal(context.dinner.location, 'Main St, Charlottesville, VA 22903');
  mock.method(repository, 'loadSnapshot', async () => snapshot({ registration: { id: 'saved', status: 'reserved', family_seats: 2 } }));
  context = await service.getRegistrationContext(USER, DINNER, NOW);
  assert.equal(context.dinner.location, '123 Main St, Apt 4, Charlottesville, VA 22903');
  assert.deepEqual(context.registration, { id: 'saved', familySeats: 2 });
  mock.method(repository, 'loadSnapshot', async () => snapshot({ registration: { status: 'cancelled' } }));
  assert.equal((await service.getRegistrationContext(USER, DINNER, NOW)).eligibility.allowed, true);
  await assert.rejects(service.getRegistrationContext(USER, 'bad'), e => e.status === 404);
});

test('registration locks and rechecks state, uses signed-in identity and saves full party and notes', async () => {
  const client = {};
  mock.method(db, 'transaction', work => work(client));
  const read = mock.method(repository, 'loadSnapshot', async () => snapshot());
  const save = mock.method(repository, 'saveRegistration', async () => ({ id: 'saved', family_seats: 2, status: 'reserved' }));
  const result = await service.registerForDinner(USER, DINNER, { bringingFamily: true, familySeats: 2, dietaryNotes: 'Vegan', familyDietaryNotes: 'Nut allergy', studentId: 'spoof' }, NOW);
  assert.deepEqual(read.mock.calls[0].arguments, [client, USER, DINNER, true, NOW]);
  assert.deepEqual(save.mock.calls[0].arguments, [client, USER, DINNER, { familySeats: 2, dietaryNotes: 'Vegan', familyDietaryNotes: 'Nut allergy' }]);
  assert.equal(result.registration.seatsReserved, 3);
});

test('registration refuses oversize parties, changed eligibility, duplicates, and database failure', async () => {
  mock.method(db, 'transaction', work => work({}));
  const save = mock.method(repository, 'saveRegistration', async () => null);
  mock.method(repository, 'loadSnapshot', async () => snapshot({ seatsTaken: 5 }));
  await assert.rejects(service.registerForDinner(USER, DINNER, { bringingFamily: true, familySeats: 1 }, NOW), e => e.status === 409);
  assert.equal(save.mock.calls.length, 0);
  mock.method(repository, 'loadSnapshot', async () => snapshot({ counts: { hosted: 0, attended: 3, pending: 0 } }));
  await assert.rejects(service.registerForDinner(USER, DINNER, valid, NOW), e => e.status === 403);
  mock.method(repository, 'loadSnapshot', async () => snapshot({ registration: { status: 'reserved' } }));
  await assert.rejects(service.registerForDinner(USER, DINNER, valid, NOW), e => e.status === 409);
  mock.method(repository, 'loadSnapshot', async () => snapshot());
  await assert.rejects(service.registerForDinner(USER, DINNER, valid, NOW), e => e.status === 409);
  mock.method(repository, 'saveRegistration', async () => { throw new Error('offline'); });
  await assert.rejects(service.registerForDinner(USER, DINNER, valid, NOW), /offline/);
  await assert.rejects(service.registerForDinner(USER, 'bad', valid), e => e.status === 404);
});

test('repository locks dinner before profile, binds all values, reads counters and handles missing rows', async () => {
  const replies = [[snapshot().dinner], [snapshot().profile], [], [snapshot().counts], [{ seats: 2 }], []];
  const calls = [];
  const client = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: replies.shift() }; } };
  const state = await repository.loadSnapshot(client, USER, DINNER, true, NOW);
  assert.equal(state.seatsTaken, 2);
  assert.match(calls[0].sql, /FOR UPDATE/); assert.match(calls[1].sql, /FOR UPDATE/);
  assert.deepEqual(calls[0].params, [DINNER]); assert.deepEqual(calls[1].params, [USER]);
  assert.deepEqual(calls[3].params, [USER, NOW]);
  assert.match(calls[3].sql, /r.status = 'reserved' AND d.status <> 'cancelled'/);
  assert.match(calls[3].sql, /host_id = \$1 AND status = 'completed'/);
  assert.match(calls[5].sql, /r.status = 'no_show' AND d.status = 'completed'/);
  assert.equal((await repository.loadSnapshot({ query: async () => ({ rows: [] }) }, USER, DINNER)).dinner, null);
  let count = 0;
  assert.equal((await repository.loadSnapshot({ query: async () => ({ rows: count++ ? [] : [snapshot().dinner] }) }, USER, DINNER)).profile, null);
  let params;
  await repository.saveRegistration({ query: async (sql, values) => {
    assert.match(sql, /WHERE dinner_app.registrations.status = 'cancelled'/); params = values; return { rows: [{ id: 'saved' }] };
  } }, USER, DINNER, { familySeats: 2, dietaryNotes: "Vegan'; --", familyDietaryNotes: 'Nuts' });
  assert.deepEqual(params, [DINNER, USER, 2, "Vegan'; --", 'Nuts']);
});

async function request(t, path, method = 'GET', body) {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { response, body: await response.json() };
}

test('registration endpoints require sign-in; return 201, safe errors, no-store, and context', async t => {
  mock.method(console, 'error', () => {});
  delete process.env.AUTH_MODE;
  assert.equal((await request(t, `/api/dinners/${DINNER}/registration`)).response.status, 401);
  assert.equal((await request(t, `/api/dinners/${DINNER}/registrations`, 'POST', valid)).response.status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = USER;
  mock.method(repository, 'loadSnapshot', async () => snapshot());
  const context = await request(t, `/api/dinners/${DINNER}/registration`);
  assert.equal(context.response.status, 200); assert.equal(context.body.eligibility.allowed, true);
  assert.equal(context.response.headers.get('cache-control'), 'no-store');
  assert.equal((await request(t, '/api/dinners/bad/registration')).response.status, 404);
  mock.method(db, 'transaction', work => work({}));
  mock.method(repository, 'saveRegistration', async () => ({ id: 'saved', family_seats: 0, status: 'reserved' }));
  const created = await request(t, `/api/dinners/${DINNER}/registrations`, 'POST', valid);
  assert.equal(created.response.status, 201); assert.equal(created.body.registration.seatsReserved, 1);
  assert.equal(created.response.headers.get('cache-control'), 'no-store');
  assert.equal((await request(t, `/api/dinners/${DINNER}/registrations`, 'POST', {})).response.status, 400);
  mock.method(repository, 'loadSnapshot', async () => { throw new Error('private database detail'); });
  const failed = await request(t, `/api/dinners/${DINNER}/registration`);
  assert.equal(failed.response.status, 500); assert.doesNotMatch(failed.body.error, /private/);
});

test('database transactions commit or roll back on one client and always release it', async () => {
  const events = []; let rejectSql;
  mock.method(pg, 'Pool', function () { return { connect: async () => ({
    query: async sql => { events.push(sql); if (sql === rejectSql || (rejectSql === 'BOTH' && ['FAIL', 'ROLLBACK'].includes(sql))) throw new Error('failure'); },
    release: () => events.push('RELEASE')
  }), end: async () => {} }; });
  process.env.DATABASE_URL = 'postgres://test:test@localhost/test'; process.env.DATABASE_SSL = 'false';
  const modulePath = require.resolve('../src/config/database'); const previous = require.cache[modulePath]; delete require.cache[modulePath];
  const isolated = require(modulePath);
  try {
    assert.equal(await isolated.transaction(async client => { await client.query('WORK'); return 7; }), 7);
    assert.deepEqual(events.splice(0), ['BEGIN', 'WORK', 'COMMIT', 'RELEASE']);
    for (rejectSql of ['FAIL', 'COMMIT', 'BOTH', 'BEGIN']) {
      await assert.rejects(isolated.transaction(client => client.query('FAIL')), /failure/);
      assert.equal(events.at(-1), 'RELEASE'); assert.ok(events.includes('ROLLBACK')); events.length = 0;
    }
  } finally { await isolated.close(); require.cache[modulePath] = previous; }
});
