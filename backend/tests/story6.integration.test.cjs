const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { PGlite } = require('@electric-sql/pglite');
const db = require('../src/config/database');
const guest = require('../src/services/guest-dinners.service');
const booking = require('../src/services/registrations.service');
const dinnerService = require('../src/services/dinners.service');
const hostService = require('../src/services/host-dinners.service');
const notices = require('../src/services/notifications.service');
const noticeRepo = require('../src/repositories/notifications.repository');
const { emailSettings, createSender } = require('../src/config/email');
const { createApp } = require('../src/app');
const NOW = new Date();
const HOUR = 3600000;

// Mirrors the existing v2 tables. No application SQL/RPC functions or triggers are installed.
const schema = `CREATE SCHEMA auth; CREATE SCHEMA dinner_app;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
CREATE TABLE dinner_app.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id), full_name text NOT NULL,
  account_status text NOT NULL DEFAULT 'active', suspended_until timestamptz);
CREATE TABLE dinner_app.dietary_preferences(profile_id uuid PRIMARY KEY, is_vegan boolean DEFAULT false,
  is_vegetarian boolean DEFAULT false, is_pescatarian boolean DEFAULT false, has_nut_allergy boolean DEFAULT false,
  has_dairy_allergy boolean DEFAULT false, has_gluten_restriction boolean DEFAULT false, other_notes text DEFAULT '');
CREATE TABLE dinner_app.dinners(id uuid PRIMARY KEY, host_id uuid REFERENCES dinner_app.profiles(id),
  title text, topic_category text DEFAULT 'Other', description text DEFAULT '', arrival_instructions text DEFAULT '',
  address text DEFAULT '123 Main St', street_number text DEFAULT '123', street_name text DEFAULT 'Main St',
  unit text DEFAULT 'Apt 4', city text DEFAULT 'Charlottesville', state text DEFAULT 'VA', zip text DEFAULT '22903',
  starts_at timestamptz, ends_at timestamptz, signup_deadline timestamptz, guest_capacity integer DEFAULT 8,
  status text DEFAULT 'open' CHECK(status IN('open','cancelled','completed')),
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE dinner_app.registrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), dinner_id uuid REFERENCES dinner_app.dinners(id),
  student_id uuid REFERENCES dinner_app.profiles(id), status text DEFAULT 'reserved' CHECK(status IN('reserved','cancelled','attended','no_show','excused')),
  family_seats integer DEFAULT 0 CHECK(family_seats>=0), dietary_notes text DEFAULT '', family_dietary_notes text DEFAULT '',
  created_at timestamptz DEFAULT now(), status_changed_at timestamptz DEFAULT now(), UNIQUE(dinner_id,student_id));
CREATE TABLE dinner_app.dinner_updates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), dinner_id uuid REFERENCES dinner_app.dinners(id),
  kind text CHECK(kind IN('comment','details_changed','cancelled')), body text CHECK(length(btrim(body)) BETWEEN 1 AND 5000), created_at timestamptz DEFAULT now());
CREATE TABLE dinner_app.email_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), update_id uuid REFERENCES dinner_app.dinner_updates(id),
  recipient_id uuid REFERENCES dinner_app.profiles(id), sent_at timestamptz, available_at timestamptz DEFAULT now(),
  lease_until timestamptz, lease_token uuid, attempt_count integer DEFAULT 0, last_error text, UNIQUE(update_id,recipient_id));`;

async function smtpSink(t) {
  const messages = []; const sockets = new Set(); let reject = false;
  const server = createServer(socket => {
    sockets.add(socket); socket.on('close', () => sockets.delete(socket));
    let buffer = '', data = false, message = [];
    socket.write('220 localhost SMTP test\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString();
      while (buffer.includes('\r\n')) {
        const end = buffer.indexOf('\r\n'), line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        if (data) {
          if (line === '.') { data = false; if (reject) socket.write('451 Try again later\r\n'); else { messages.push(message.join('\n')); socket.write('250 Message accepted\r\n'); } message = []; }
          else message.push(line.replace(/^\.\./, '.'));
        } else if (/^EHLO|^HELO/.test(line)) socket.write('250-localhost\r\n250 PIPELINING\r\n');
        else if (/^DATA/.test(line)) { data = true; socket.write('354 End with dot\r\n'); }
        else if (/^QUIT/.test(line)) socket.end('221 Goodbye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
    socket.on('error', () => {});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { for (const socket of sockets) socket.destroy(); server.close(); });
  return { port: server.address().port, messages, setReject: value => { reject = value; } };
}

test('Story 6: real table queries, HTTP, atomic cancellation and SMTP outbox', async t => {
  const engine = new PGlite(); await engine.exec(schema);
  const original = { query: db.query, transaction: db.transaction }, env = { ...process.env };
  db.query = engine.query.bind(engine); db.transaction = work => engine.transaction(client => work(client));
  t.after(async () => { Object.assign(db, original); process.env = env; mock.restoreAll(); await engine.close(); });
  async function profile(name = 'Student', verified = true) {
    const id = randomUUID();
    await engine.query('INSERT INTO auth.users VALUES ($1,$2,$3)', [id, `${id}@darden.virginia.edu`, verified ? NOW : null]);
    await engine.query('INSERT INTO dinner_app.profiles(id,full_name) VALUES($1,$2)', [id, name]); return id;
  }
  const host = await profile('Host'), a = await profile('Guest A'), b = await profile('Guest B');
  async function dinner(hours = 72, extra = {}) {
    const id = randomUUID(), starts = new Date(+NOW + hours * HOUR);
    await engine.query(`INSERT INTO dinner_app.dinners(id,host_id,title,starts_at,ends_at,signup_deadline,created_at,updated_at,status)
      VALUES($1,$2,'A dinner',$3,$4,$5,$6,$6,$7)`, [id, host, starts, new Date(+starts + 2 * HOUR), new Date(+starts - 24 * HOUR), new Date(+NOW - 30 * HOUR), extra.status || 'open']);
    return id;
  }
  async function reserve(student, id, family = 0, status = 'reserved') {
    await engine.query(`INSERT INTO dinner_app.registrations(dinner_id,student_id,family_seats,status,created_at,status_changed_at)
      VALUES($1,$2,$3,$4,$5,$5)`, [id, student, family, status, new Date(+NOW - 20 * HOUR)]);
  }
  const target = await dinner(36); await reserve(a, target, 2); await reserve(b, target, 1);
  await t.test('status counts students separately from family and enforces ownership', async () => {
    const status = await guest.getGuestDinner(a, target, NOW);
    assert.deepEqual(status.signups, { students: 2, familySeats: 3, seatsReserved: 5, capacity: 8, seatsLeft: 3, minimumMet: false });
    assert.equal(status.dinner.cancellation.allowed, true); assert.equal(status.dinner.location, '123 Main St, Apt 4, Charlottesville, VA 22903');
    await assert.rejects(guest.getGuestDinner(host, target, NOW), e => e.status === 404);
    await assert.rejects(guest.getGuestDinner(a, randomUUID(), NOW), e => e.status === 404);
    await assert.rejects(guest.getGuestDinner(a, 'invalid', NOW), e => e.status === 404);
    await assert.rejects(guest.cancelGuestRegistration(host, target, NOW), e => e.status === 404);
  });
  await t.test('36 hours is inclusive; one millisecond later blocks the whole cancellation', async () => {
    await assert.rejects(guest.cancelGuestRegistration(a, target, new Date(+NOW + 1)), e => e.status === 409);
    assert.equal((await guest.getGuestDinner(a, target, NOW)).dinner.attendanceStatus, 'reserved');
    const result = await guest.cancelGuestRegistration(a, target, NOW);
    assert.equal(result.seatsReleased, 3);
    assert.equal((await guest.getGuestDinner(b, target, NOW)).signups.seatsReserved, 2);
    const own = (await guest.getGuestDinner(a, target, NOW)).dinner;
    assert.equal(own.outcome, 'Registration cancelled'); assert.equal(own.location, 'Main St, Charlottesville, VA 22903');
    assert.equal(own.arrivalInstructions, '');
    assert.equal((await guest.cancelGuestRegistration(a, target, new Date(+NOW + HOUR))).alreadyCancelled, true);
    assert.equal((await engine.query('SELECT count(*)::int n FROM dinner_app.email_outbox')).rows[0].n, 1);
    assert.equal((await hostService.listHostedDinners(host, NOW)).upcoming.find(d => d.id === target).cancellationCount, 1);
    const details = await dinnerService.getDinnerDetails(host, target);
    assert.equal(details.cancelledRegistrations[0].name, 'Guest A');
    const guestDetails = await dinnerService.getDinnerDetails(b, target);
    assert.equal('cancelledRegistrations' in guestDetails, false);
    assert.equal(guestDetails.participants[0].name, undefined);
  });
  await t.test('cancelled dinners remain visible and cannot be manually cancelled again', async () => {
    const id = await dinner(90); await reserve(a, id);
    await engine.query("UPDATE dinner_app.dinners SET status='cancelled' WHERE id=$1", [id]);
    const dashboard = await guest.listGuestDinners(a, NOW);
    assert.ok(dashboard.other.some(d => d.id === id && d.outcome === 'Dinner cancelled'));
    const status = await guest.getGuestDinner(a, id, NOW); assert.match(status.dinner.notice, /Do not attend/);
    await assert.rejects(guest.cancelGuestRegistration(a, id, NOW), e => e.status === 409);
    const past = await dinner(-100, { status: 'completed' }); await reserve(a, past, 0, 'attended');
    assert.ok((await guest.listGuestDinners(a, NOW)).past.some(d => d.id === past));
    await assert.rejects(guest.cancelGuestRegistration(a, past, NOW), e => e.status === 409);
  });
  await t.test('failed notification write rolls back cancellation and capacity changes', async () => {
    const id = await dinner(100); await reserve(a, id, 1);
    const stub = mock.method(noticeRepo, 'enqueue', async () => { throw new Error('outbox unavailable'); });
    await assert.rejects(guest.cancelGuestRegistration(a, id, NOW), /outbox unavailable/); stub.mock.restore();
    assert.equal((await guest.getGuestDinner(a, id, NOW)).dinner.attendanceStatus, 'reserved');
    await engine.query("UPDATE dinner_app.profiles SET account_status='suspended',suspended_until=$2 WHERE id=$1", [a, new Date(+NOW + 50 * HOUR)]);
    assert.equal((await guest.cancelGuestRegistration(a, id, NOW)).cancelled, true);
  });
  await t.test('SMTP host cancellation email, durable failure/retry and suppression', async () => {
    const sink = await smtpSink(t);
    const settings = emailSettings({ EMAIL_ENABLED: 'true', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(sink.port), SMTP_LOCAL_TEST: 'true', EMAIL_FROM: 'Darden <sender@example.test>', PUBLIC_APP_URL: 'http://localhost:3000' });
    const send = createSender(settings);
    sink.setReject(true); assert.equal(await notices.deliverNext(send, settings.appUrl), true);
    const retry = (await engine.query('SELECT * FROM dinner_app.email_outbox WHERE attempt_count=1')).rows[0];
    assert.equal(retry.sent_at, null); assert.match(retry.last_error, /retry/); assert.equal(retry.lease_token, null);
    sink.setReject(false); await engine.query('UPDATE dinner_app.email_outbox SET available_at=now()');
    while (await notices.deliverNext(send, settings.appUrl)) { /* Drain only this isolated queue. */ }
    assert.ok(sink.messages.length >= 2); assert.match(sink.messages.join('\n'), /Guest cancellation/);
    const decoded = sink.messages.map(raw => /Content-Transfer-Encoding: base64/i.test(raw) ? Buffer.from(raw.slice(raw.indexOf('\n\n') + 2), 'base64').toString('utf8') : raw.replace(/=\n/g, ''));
    assert.ok(decoded.join('\n').includes('host-dashboard.html'));
    assert.equal((await engine.query('SELECT count(*)::int n FROM dinner_app.email_outbox WHERE sent_at IS NULL')).rows[0].n, 0);
    assert.equal(await notices.deliverNext(send, settings.appUrl), false);
    const unverified = await profile('Unverified', false), id = await dinner(120); await reserve(unverified, id);
    await notices.trackDinner(id); await engine.query("UPDATE dinner_app.dinners SET title='Changed event' WHERE id=$1", [id]);
    await notices.trackDinner(id);
    const before = sink.messages.length;
    while (await notices.deliverNext(send, settings.appUrl)) {}
    assert.equal(sink.messages.length, before);
  });
  await t.test('change detection uses a saved fingerprint even if updated_at is not manually bumped; no duplicate jobs', async () => {
    const id = await dinner(150); await reserve(b, id);
    await notices.trackDinner(id);
    const initial = (await engine.query('SELECT count(*)::int n FROM dinner_app.email_outbox')).rows[0].n;
    await notices.trackDinner(id); assert.equal((await engine.query('SELECT count(*)::int n FROM dinner_app.email_outbox')).rows[0].n, initial);
    await engine.query("UPDATE dinner_app.dinners SET title='New title',description='Changed description' WHERE id=$1", [id]);
    await notices.trackDinner(id); await notices.trackDinner(id);
    assert.equal((await engine.query('SELECT count(*)::int n FROM dinner_app.email_outbox')).rows[0].n, initial + 1);
    const status = await guest.getGuestDinner(b, id, NOW);
    assert.equal(status.dinner.detailsChanged, true); assert.equal(status.dinner.title, 'New title');
    const jobs = (await engine.query('SELECT * FROM dinner_app.email_outbox WHERE sent_at IS NULL')).rows;
    const lease1 = await db.transaction(c => noticeRepo.claim(c, randomUUID()));
    const lease2 = await db.transaction(c => noticeRepo.claim(c, randomUUID()));
    assert.ok(lease1); if (lease2) assert.notEqual(lease1.id, lease2.id);
    await engine.query('UPDATE dinner_app.email_outbox SET lease_until=NULL,lease_token=NULL WHERE sent_at IS NULL');
    await engine.query("UPDATE dinner_app.dinners SET status='cancelled' WHERE id=$1", [id]);
    await notices.trackDinner(id);
    assert.ok((await engine.query("SELECT * FROM dinner_app.dinner_updates WHERE dinner_id=$1 AND kind='cancelled'", [id])).rows.length);
    assert.ok(jobs.length > 0);
    await notices.scanDinnerChanges();
  });
  await t.test('rebooking restores seats and the hosting allowance after cancellation; baseline is transactional', async () => {
    await engine.query("UPDATE dinner_app.profiles SET account_status='active',suspended_until=NULL WHERE id=$1", [a]);
    const student = await profile('Rebooking guest'), id = await dinner(200);
    const result = await booking.registerForDinner(student, id, { bringingFamily: true, familySeats: 1 }, NOW);
    assert.equal(result.registration.seatsReserved, 2);
    assert.equal((await engine.query('SELECT count(*)::int n FROM dinner_app.dinner_updates WHERE dinner_id=$1', [id])).rows[0].n, 1);
    await guest.cancelGuestRegistration(student, id, NOW);
    const rebook = await booking.registerForDinner(student, id, { bringingFamily: false, familySeats: 0 }, NOW);
    assert.equal(rebook.registration.id, result.registration.id);
  });
  await t.test('a new booking sees current details while existing guests receive the change notice', async () => {
    const first = await profile('Existing guest'), second = await profile('New guest'), id = await dinner(220);
    await booking.registerForDinner(first, id, { bringingFamily: false, familySeats: 0 }, NOW);
    // Exercise the existing 5000-character body constraint even for text that expands when JSON-escaped.
    await engine.query('UPDATE dinner_app.dinners SET title=$2,description=$3 WHERE id=$1', [id, 'New discussion', '\u0001'.repeat(5000)]);
    await booking.registerForDinner(second, id, { bringingFamily: false, familySeats: 0 }, NOW);
    const existing = await guest.getGuestDinner(first, id);
    const newcomer = await guest.getGuestDinner(second, id);
    assert.equal(existing.dinner.detailsChanged, true);
    assert.equal(newcomer.dinner.detailsChanged, false);
    const queued = (await engine.query(`SELECT o.recipient_id FROM dinner_app.email_outbox o
      JOIN dinner_app.dinner_updates n ON n.id=o.update_id WHERE n.dinner_id=$1`, [id])).rows;
    assert.deepEqual(queued.map(r => r.recipient_id), [first]);
  });
  await t.test('saved dinner cancellation emails reach subscribed guests over SMTP', async () => {
    const sink = await smtpSink(t);
    const settings = emailSettings({ EMAIL_ENABLED: 'true', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(sink.port), SMTP_LOCAL_TEST: 'true', EMAIL_FROM: 'sender@example.test', PUBLIC_APP_URL: 'http://localhost:3000' });
    const send = createSender(settings);
    while (await notices.deliverNext(send, settings.appUrl)) {}
    assert.match(sink.messages.join('\n'), /Dinner cancelled/);
    assert.ok(sink.messages.length > 0);
  });
  await t.test('delayed older notices are suppressed after a newer change is sent', async () => {
    const id = await dinner(260), person = await profile('Email order guest'); await reserve(person, id);
    await notices.trackDinner(id);
    await engine.query('UPDATE dinner_app.dinners SET title=$2 WHERE id=$1', [id, 'Old details B']);
    await notices.trackDinner(id);
    const old = (await engine.query(`SELECT o.id FROM dinner_app.email_outbox o JOIN dinner_app.dinner_updates n ON n.id=o.update_id
      WHERE n.dinner_id=$1 ORDER BY n.created_at DESC LIMIT 1`, [id])).rows[0].id;
    await engine.query("UPDATE dinner_app.email_outbox SET available_at=now()+interval '1 hour' WHERE id=$1", [old]);
    await engine.query('UPDATE dinner_app.dinners SET title=$2 WHERE id=$1', [id, 'Current details C']);
    await notices.trackDinner(id);
    const messages = []; while (await notices.deliverNext(async m => messages.push(m), 'https://dinners.example.test')) {}
    assert.ok(messages.some(m => m.subject.includes('Current details C')));
    await engine.query('UPDATE dinner_app.email_outbox SET available_at=now() WHERE id=$1', [old]);
    const before = messages.length;
    await notices.deliverNext(async m => messages.push(m), 'https://dinners.example.test');
    assert.equal(messages.length, before);
    assert.ok(messages.every(m => !m.text.includes('Old details B')));
    assert.match((await engine.query('SELECT last_error FROM dinner_app.email_outbox WHERE id=$1', [old])).rows[0].last_error, /obsolete/);
  });
  await t.test('delivery uses current details even if scanning has not yet recorded the newest edit', async () => {
    const id = await dinner(270), person = await profile('Current detail guest'); await reserve(person, id);
    await notices.trackDinner(id);
    await engine.query('UPDATE dinner_app.dinners SET title=$2 WHERE id=$1', [id, 'Current unscanned details']);
    const sent = []; while (await notices.deliverNext(async m => sent.push(m), 'https://dinners.example.test')) {}
    assert.ok(sent.some(m => m.text.includes('Current unscanned details')));
  });
  await t.test('pre-existing bookings with unverifiable changes receive one review notice instead of silent baseline adoption', async () => {
    const id = await dinner(280), person = await profile('Existing booking guest'); await reserve(person, id);
    await engine.query('UPDATE dinner_app.dinners SET title=$2 WHERE id=$1', [id, 'Changed before first scan']);
    await notices.trackDinner(id); await notices.trackDinner(id);
    const status = (await guest.getGuestDinner(person, id)).dinner;
    assert.equal(status.reviewRequired, true); assert.equal(status.detailsChanged, false);
    assert.match(status.notice, /review the current details/i);
    const jobs = (await engine.query(`SELECT o.id FROM dinner_app.email_outbox o JOIN dinner_app.dinner_updates n ON n.id=o.update_id WHERE n.dinner_id=$1`, [id])).rows;
    assert.equal(jobs.length, 1);
    const sent = []; while (await notices.deliverNext(async m => sent.push(m), 'https://dinners.example.test')) {}
    assert.ok(sent.some(m => m.subject.startsWith('Review your dinner booking:')));
  });
  await t.test('cancellation rejects foreign Origins and form posts while accepting same-origin JSON', async () => {
    const id = await dinner(300); await reserve(b, id);
    const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close()); const base = `http://127.0.0.1:${server.address().port}`;
    process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = b; process.env.PUBLIC_APP_URL = base;
    const url = `${base}/api/guest/dinners/${id}/cancel`;
    for (const headers of [
      { Origin: 'https://unrelated.example.test', 'Content-Type': 'application/json' },
      { Origin: 'null', 'Content-Type': 'application/json' },
      { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
      { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' }
    ]) {
      const res = await fetch(url, { method: 'POST', headers, body: '{}' });
      assert.ok([403, 415].includes(res.status));
    }
    assert.equal((await guest.getGuestDinner(b, id)).dinner.attendanceStatus, 'reserved');
    const res = await fetch(url, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 200);
    delete process.env.PUBLIC_APP_URL;
  });
  await t.test('HTTP uses the signed-in student, returns no-store, validates IDs and never exposes another booking', async () => {
    const id = await dinner(250); await reserve(b, id);
    const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close()); const base = `http://127.0.0.1:${server.address().port}`;
    delete process.env.AUTH_MODE;
    assert.equal((await fetch(`${base}/api/guest/dinners/${id}`)).status, 401);
    process.env.AUTH_MODE = 'demo'; process.env.DEMO_STUDENT_ID = a;
    const quiet = mock.method(console, 'error', () => {});
    assert.equal((await fetch(`${base}/api/guest/dinners/${id}?studentId=${b}`)).status, 404);
    assert.equal((await fetch(`${base}/api/guest/dinners/${id}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
    assert.equal((await fetch(`${base}/api/guest/dinners/not-a-uuid`)).status, 404);
    process.env.DEMO_STUDENT_ID = b;
    const response = await fetch(`${base}/api/guest/dinners/${id}`); assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const cancel = await fetch(`${base}/api/guest/dinners/${id}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(cancel.status, 200); assert.equal((await cancel.json()).cancelled, true);
    quiet.mock.restore();
  });
});
