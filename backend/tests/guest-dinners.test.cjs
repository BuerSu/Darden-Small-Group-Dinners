const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/config/database');
const repository = require('../src/repositories/guest-dinners.repository');
const dinnersRepository = require('../src/repositories/dinners.repository');
const service = require('../src/services/guest-dinners.service');
const { createApp } = require('../src/app');
const STUDENT = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2030-06-15T12:00:00Z');
const originalEnv = { ...process.env };
const originalRepository = { ...repository };
const row = (extra = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Discussion', topic_category: 'Other',
  street_number: '123', street_name: 'Main St', unit: 'Apt 4', city: 'Charlottesville', state: 'VA', zip: '22903',
  starts_at: new Date('2030-06-20T22:00:00Z'), ends_at: new Date('2030-06-21T00:00:00Z'),
  signup_deadline: new Date('2030-06-19T22:00:00Z'), description: 'Discussion', arrival_instructions: 'Front door',
  registered_at: new Date('2030-06-01T12:00:00Z'), status_changed_at: new Date('2030-06-01T12:00:00Z'),
  updated_at: new Date('2030-05-01T12:00:00Z'),
  status: 'open', registration_status: 'reserved', family_seats: 2, ...extra
});
const past = (extra = {}) => row({ status: 'completed', registration_status: 'attended',
  starts_at: new Date('2030-06-01T22:00:00Z'), ends_at: new Date('2030-06-02T00:00:00Z'), ...extra });
afterEach(() => { mock.restoreAll(); Object.assign(repository, originalRepository); process.env = { ...originalEnv }; });

test('guest dashboard splits and sorts bookings and attended history; family does not create extra dinners', async () => {
  const find = mock.method(repository, 'findGuestDinners', async () => [
    row({ id: 'later', starts_at: new Date('2030-07-01T22:00:00Z'), ends_at: new Date('2030-07-02T00:00:00Z') }),
    row({ id: 'sooner' }), past({ id: 'older', starts_at: new Date('2030-05-01T22:00:00Z') }), past({ id: 'recent' })
  ]);
  const result = await service.listGuestDinners(STUDENT, NOW);
  assert.deepEqual(find.mock.calls[0].arguments, [STUDENT]);
  assert.deepEqual(result.upcoming.map(d => d.id), ['sooner', 'later']);
  assert.deepEqual(result.past.map(d => d.id), ['recent', 'older']);
  assert.equal(result.upcoming[0].familySeats, 2); assert.equal(result.upcoming[0].seatsReserved, 3);
  assert.equal(result.upcoming[0].location, '123 Main St, Apt 4, Charlottesville, VA 22903');
  assert.equal(result.past[0].outcome, 'Attended');
  assert.equal('student_id' in result.upcoming[0], false);
});

test('past history requires attended completed events; cancellations, absences, and unmarked attendance are excluded', async () => {
  mock.method(repository, 'findGuestDinners', async () => [
    past({ id: 'attended' }), past({ id: 'no-show', registration_status: 'no_show' }),
    past({ id: 'excused', registration_status: 'excused' }), past({ id: 'unmarked', registration_status: 'reserved' }),
    past({ id: 'cancelled-booking', registration_status: 'cancelled' }), past({ id: 'cancelled-dinner', status: 'cancelled' }),
    past({ id: 'not-completed', status: 'open' }), row({ registration_status: 'attended' }),
    row({ status: 'cancelled' }), row({ registration_status: 'cancelled' }),
    row({ id: 'ended-at-boundary', ends_at: NOW }),
    row({ id: 'in-progress', starts_at: new Date('2030-06-15T11:00:00Z'), ends_at: new Date('2030-06-15T13:00:00Z'), family_seats: 0 })
  ]);
  const result = await service.listGuestDinners(STUDENT, NOW);
  assert.deepEqual(result.past.map(d => d.id), ['attended']);
  assert.deepEqual(result.upcoming.map(d => d.id), ['in-progress']);
  assert.equal(result.upcoming[0].outcome, 'In progress'); assert.equal(result.upcoming[0].seatsReserved, 1);
});

test('empty guest lists return empty sections and database failure propagates', async () => {
  mock.method(repository, 'findGuestDinners', async () => []);
  assert.deepEqual(await service.listGuestDinners(STUDENT), { upcoming: [], past: [], other: [] });
  mock.method(repository, 'findGuestDinners', async () => { throw new Error('offline'); });
  await assert.rejects(service.listGuestDinners(STUDENT), /offline/);
});

test('repository binds the student identity and excludes cancelled and self-hosted records', async () => {
  const rows = [row()]; const query = mock.method(db, 'query', async () => ({ rows }));
  const student = "student' OR 1=1 --";
  assert.equal(await repository.findGuestDinners(student), rows);
  const [sql, params] = query.mock.calls[0].arguments;
  assert.deepEqual(params, [student]); assert.equal(sql.includes(student), false);
  for (const expression of [/r\.student_id = \$1/, /d\.host_id <> \$1/]) assert.match(sql, expression);
});

test('dinner details preserve access after a guest attendance status is recorded', async () => {
  const query = mock.method(db, 'query', async () => ({ rows: [] }));
  await dinnersRepository.findDinnerById('dinner', STUDENT);
  const [sql, params] = query.mock.calls[0].arguments;
  assert.match(sql, /mine\.status <> 'cancelled'/);
  assert.deepEqual(params, ['dinner', STUDENT]);
});

async function get(t, url) {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`);
  return { response, body: await response.json() };
}

test('guest API authenticates, ignores supplied user IDs, disables caching and hides database errors', async t => {
  delete process.env.AUTH_MODE;
  assert.equal((await get(t, '/api/guest/dinners')).response.status, 401);
  process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = STUDENT;
  process.env.DEMO_HOST_ID = '22222222-2222-4222-8222-222222222222';
  const find = mock.method(repository, 'findGuestDinners', async () => []);
  const { response, body } = await get(t, '/api/guest/dinners?studentId=someone-else');
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(find.mock.calls[0].arguments, [STUDENT]);
  assert.deepEqual(body, { upcoming: [], past: [], other: [] });
  mock.method(repository, 'findGuestDinners', async () => { throw new Error('private database password'); });
  mock.method(console, 'error', () => {});
  const failure = await get(t, '/api/guest/dinners');
  assert.equal(failure.response.status, 500); assert.doesNotMatch(failure.body.error, /private|password/);
});


test('a changed dinner reports its update time instead of the older notification baseline', () => {
  const updated = new Date('2030-06-14T12:00:00Z');
  const dinner = service.toGuestDinner(row({ updated_at: updated, notice_at: new Date('2030-01-01'),
    notice_body: JSON.stringify({ version: 1, text: 'Baseline', baseline: true }) }), NOW);
  assert.equal(dinner.detailsChanged, true);
  assert.equal(dinner.changedAt, updated.toISOString());
});
