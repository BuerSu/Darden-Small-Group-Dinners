const { test, mock, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const db = require('../src/config/database');
const repo = require('../src/repositories/notifications.repository');
const notifications = require('../src/services/notifications.service');
const { emailSettings, createSender } = require('../src/config/email');
const { startEmailWorker } = require('../src/workers/email.worker');
const originalRepo = { ...repo }, originalNotices = { ...notifications };
afterEach(() => { mock.restoreAll(); Object.assign(repo, originalRepo); Object.assign(notifications, originalNotices); });
const env = { EMAIL_ENABLED: 'true', SMTP_HOST: 'smtp.example.test', EMAIL_FROM: 'sender@example.test', PUBLIC_APP_URL: 'https://dinners.example.test' };

test('SMTP settings require explicit enablement, valid ports, safe public URLs and paired credentials', () => {
  assert.equal(emailSettings({}), null);
  for (const extra of [{ SMTP_HOST: '' }, { EMAIL_FROM: '' }, { PUBLIC_APP_URL: '' }, { SMTP_PORT: '0' }, { SMTP_PORT: '65536' },
    { SMTP_PORT: '1.5' }, { PUBLIC_APP_URL: 'file:///tmp/test' }, { NODE_ENV: 'production', PUBLIC_APP_URL: 'http://example.test' },
    { SMTP_USER: 'user' }, { SMTP_PASSWORD: 'password' }]) assert.throws(() => emailSettings({ ...env, ...extra }));
  const standard = emailSettings(env); assert.equal(standard.transport.port, 587); assert.equal(standard.transport.requireTLS, true);
  const secure = emailSettings({ ...env, SMTP_PORT: '465', SMTP_USER: 'user', SMTP_PASSWORD: 'synthetic' });
  assert.equal(secure.transport.secure, true); assert.equal(secure.transport.requireTLS, false);
  assert.deepEqual(secure.transport.auth, { user: 'user', pass: 'synthetic' });
  const local = emailSettings({ ...env, SMTP_HOST: 'localhost', SMTP_LOCAL_TEST: 'true' });
  assert.equal(local.transport.ignoreTLS, true);
  assert.equal(emailSettings({ ...env, SMTP_HOST: 'localhost', SMTP_LOCAL_TEST: 'true', NODE_ENV: 'production' }).transport.requireTLS, true);
});

test('SMTP sender overrides the From identity and treats an unaccepted recipient as failure', async () => {
  let accepted = [];
  const sendMail = mock.fn(async () => ({ accepted }));
  mock.method(nodemailer, 'createTransport', () => ({ sendMail }));
  const send = createSender(emailSettings(env));
  await assert.rejects(send({ to: 'guest@darden.virginia.edu', from: 'spoof@example.test' }), /accept/);
  accepted = ['guest@darden.virginia.edu']; await send({ to: accepted[0], from: 'spoof@example.test' });
  assert.equal(sendMail.mock.calls[1].arguments[0].from, env.EMAIL_FROM);
});

test('notification parsing preserves legacy text and safely handles missing and non-versioned JSON', () => {
  assert.equal(notifications.parseNotice(null).baseline, true);
  assert.equal(notifications.parseNotice('A dinner changed').text, 'A dinner changed');
  assert.equal(notifications.parseNotice('{"unexpected":true}').text, '{"unexpected":true}');
  assert.equal(notifications.parseNotice('{"version":1,"text":"Changed"}').text, 'Changed');
});

test('tracking ignores missing, completed, or unbooked dinners; asks existing guests to review an unverified legacy baseline', async () => {
  mock.method(db, 'transaction', work => work({}));
  let dinner;
  mock.method(repo, 'lockDinner', async () => dinner);
  await notifications.trackDinner('missing');
  dinner = { status: 'completed' }; await notifications.trackDinner('completed');
  dinner = { id: 'd', status: 'open', title: 'Dinner', description: '', starts_at: new Date('2030-01-01'), updated_at: new Date('2029-01-01') };
  let recipients = []; mock.method(repo, 'findRecipients', async () => recipients);
  await notifications.trackDinner('empty');
  recipients = [{ student_id: 'u', status_changed_at: new Date('2029-01-02') }];
  mock.method(repo, 'latestUpdate', async () => ({ body: 'Legacy update', created_at: new Date('2029-01-03') }));
  const insert = mock.method(repo, 'insertUpdate', async () => 'update'); const queue = mock.method(repo, 'enqueue', async () => {});
  await notifications.trackDinner('legacy');
  assert.equal(JSON.parse(insert.mock.calls[0].arguments[3]).reviewRequired, true); assert.equal(queue.mock.calls.length, 1);
});

test('delivery suppresses missing recipients and retries send failures with bounded backoff', async () => {
  mock.method(db, 'transaction', work => work({}));
  mock.method(repo, 'claim', async () => ({ id: 'job', attempt_count: 50 }));
  let row;
  mock.method(repo, 'delivery', async () => row);
  const finish = mock.method(repo, 'finish', async () => {});
  await notifications.deliverNext(async () => {}, 'https://example.test');
  assert.match(finish.mock.calls[0].arguments[2], /Suppressed/);
  row = { email: 'u@darden.virginia.edu', email_confirmed_at: new Date(), registration_status: 'reserved', dinner_status: 'open', title: 'Changed dinner',
    dinner_id: 'd', full_name: 'Guest', body: '{"version":1,"text":"Changed"}', kind: 'details_changed' };
  const retry = mock.method(repo, 'retry', async () => {});
  await notifications.deliverNext(async () => { throw new Error('SMTP down'); }, 'https://example.test');
  assert.equal(retry.mock.calls[0].arguments[2], 3600);
  let sent;
  await notifications.deliverNext(async message => { sent = message; }, 'https://example.test');
  assert.match(sent.subject, /details changed/); assert.match(sent.text, /dinner-status/);
  row.kind = 'cancelled'; row.dinner_status = 'cancelled'; await notifications.deliverNext(async message => { sent = message; }, 'https://example.test');
  assert.match(sent.subject, /Dinner cancelled/);
});

test('notification worker scans while email is disabled, prevents overlapping scans and stops both timers', async () => {
  const callbacks = [], cleared = []; let release;
  const scan = mock.method(notifications, 'scanDinnerChanges', () => new Promise(resolve => { release = resolve; }));
  const deliver = mock.method(notifications, 'deliverNext', async () => false);
  const stop = startEmailWorker({ env: {}, schedule: callback => { const timer = { callback, unref() {} }; callbacks.push(timer); return timer; }, unschedule: value => cleared.push(value) });
  await callbacks[0].callback(); assert.equal(scan.mock.calls.length, 1);
  await callbacks[1].callback(); assert.equal(deliver.mock.calls.length, 0);
  release(); await new Promise(resolve => setTimeout(resolve, 0));
  stop(); assert.equal(cleared.length, 2);
  await callbacks[0].callback(); assert.equal(scan.mock.calls.length, 1);
});

test('email delivery proceeds during failed and still-running scans, guards overlap, and retries after errors', async () => {
  mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => ({ accepted: ['u'] }) }));
  let scanMode = 'fail', releaseScan, releaseDelivery, holdDelivery = false, failDelivery = false;
  mock.method(notifications, 'scanDinnerChanges', async () => {
    if (scanMode === 'fail') throw new Error('private password');
    if (scanMode === 'hold') await new Promise(resolve => { releaseScan = resolve; });
  });
  const delivery = mock.method(notifications, 'deliverNext', async () => {
    if (failDelivery) throw new Error('private delivery error');
    if (holdDelivery) await new Promise(resolve => { releaseDelivery = resolve; });
    return false;
  });
  const callbacks = [], logger = { error: mock.fn() };
  const stop = startEmailWorker({ env, logger, schedule: cb => { callbacks.push(cb); return {}; }, unschedule: () => {} });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(delivery.mock.calls.length, 1); assert.equal(logger.error.mock.calls.length, 1);
  scanMode = 'hold'; const pendingScan = callbacks[0]();
  await callbacks[1](); assert.equal(delivery.mock.calls.length, 2);
  holdDelivery = true; const pendingDelivery = callbacks[1]();
  await callbacks[1](); assert.equal(delivery.mock.calls.length, 3);
  releaseDelivery(); await pendingDelivery; releaseScan(); await pendingScan;
  holdDelivery = false; failDelivery = true; await callbacks[1](); assert.equal(logger.error.mock.calls.length, 2);
  for (const call of logger.error.mock.calls) assert.doesNotMatch(call.arguments[0], /password|private/);
  stop(); await callbacks[1]();
});

test('one failed dinner scan does not prevent other dinners from being examined', async () => {
  mock.method(repo, 'findTrackingIds', async () => [{ id: 'bad' }, { id: 'good' }]);
  mock.method(db, 'transaction', work => work({}));
  const examined = [];
  mock.method(repo, 'lockDinner', async (client, id) => {
    examined.push(id);
    if (id === 'bad') throw new Error('private record error');
    return { status: 'completed' };
  });
  await assert.rejects(notifications.scanDinnerChanges(), /Some dinner changes/);
  assert.deepEqual(examined, ['bad', 'good']);
});
