/* Additional CI tests, grouped by responsibility. No live database credentials required. */
const { describe } = require('node:test');

describe('Runtime and database configuration', { concurrency: false }, () => {
  const { test, afterEach, mock } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const pg = require('pg');
  const databasePath = require.resolve('../src/config/database');
  const { loadEnvironment, serverSettings, startServer } = require('../src/server');
  const originalEnv = { ...process.env };
  afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; process.exitCode = 0; });
  
  test('runtime accepts hosting variables without a .env; other file errors fail', () => {
    loadEnvironment(() => {});
    loadEnvironment(() => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); });
    assert.throws(() => loadEnvironment(() => { throw new Error('unreadable'); }), /unreadable/);
    assert.deepEqual(serverSettings({}), { host: '127.0.0.1', port: 3000 });
    assert.deepEqual(serverSettings({ HOST: '0.0.0.0', PORT: '10000', NODE_ENV: 'production' }), { host: '0.0.0.0', port: 10000 });
    for (const PORT of ['0', '65536', 'abc', '1.5']) assert.throws(() => serverSettings({ PORT }), /PORT/);
  });
  
  test('demo cannot be exposed publicly or used in production', () => {
    assert.throws(() => serverSettings({ AUTH_MODE: 'demo', NODE_ENV: 'production' }), /production/);
    assert.throws(() => serverSettings({ AUTH_MODE: 'demo', HOST: '0.0.0.0' }), /loopback/);
    for (const HOST of ['localhost', '127.0.0.1', '::1']) assert.equal(serverSettings({ AUTH_MODE: 'demo', HOST }).host, HOST);
  });
  
  test('server listens on the configured interface and reports bind failures', () => {
    const logs = [], errors = [];
    const logger = { log: m => logs.push(m), error: m => errors.push(m) };
    const app = { listen(port, host, done) { assert.equal(port, 10000); assert.equal(host, '0.0.0.0'); done(); return 'server'; } };
    assert.equal(startServer({ PORT: '10000', HOST: '0.0.0.0' }, app, logger), 'server');
    assert.equal(logs.length, 1);
    for (const code of ['EADDRINUSE', 'EACCES']) {
      startServer({}, { listen(p, h, done) { done(Object.assign(new Error('private detail'), { code })); } }, logger);
      assert.equal(process.exitCode, 1);
    }
    assert.equal(errors.length, 2); assert.doesNotMatch(errors.join(), /private detail/);
  });
  
  function isolatedDatabase() {
    delete require.cache[databasePath];
    return require(databasePath);
  }
  
  test('database requires a URL and verified TLS configuration', async () => {
    delete process.env.DATABASE_URL;
    let db = isolatedDatabase();
    assert.throws(() => db.query('SELECT 1'), /DATABASE_URL/);
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test'; // synthetic local test credentials
    process.env.DATABASE_SSL = 'true'; delete process.env.DATABASE_CA_FILE;
    assert.throws(() => db.query('SELECT 1'), /DATABASE_CA_FILE/);
    process.env.DATABASE_CA_FILE = 'missing-test-certificate.crt';
    mock.method(fs, 'existsSync', () => false);
    assert.throws(() => db.query('SELECT 1'), /certificate not found/);
    process.env.DATABASE_SSL = 'no-verify'; process.env.NODE_ENV = 'production';
    assert.throws(() => db.query('SELECT 1'), /not allowed/);
    await db.close();
  });
  
  test('database reuses its pool, binds query values, closes and propagates failures', async () => {
    process.env.DATABASE_URL = 'postgres://test:test@localhost/test?sslmode=require';
    let options, constructions = 0, ends = 0;
    mock.method(pg, 'Pool', function (config) {
      options = config; constructions++;
      return { query: async (sql, params) => {
        if (sql === 'FAIL') throw new Error('database unavailable');
        return { rows: params };
      }, end: async () => { ends++; } };
    });
    for (const mode of ['false', 'no-verify', 'true']) {
      process.env.DATABASE_SSL = mode; process.env.NODE_ENV = 'test'; process.env.DATABASE_CA_FILE = 'test.crt';
      mock.method(fs, 'existsSync', () => true);
      mock.method(fs, 'readFileSync', (file, ...args) => String(file).endsWith('test.crt') ? 'synthetic CA' : originalRead(file, ...args));
      const db = isolatedDatabase();
      assert.deepEqual(await db.query('SELECT $1', ['bound value']), { rows: ['bound value'] });
      await db.query('SELECT 1');
      assert.equal(new URL(options.connectionString).searchParams.has('sslmode'), false);
      assert.deepEqual(options.ssl, mode === 'false' ? false : mode === 'no-verify' ? { rejectUnauthorized: false } : { ca: 'synthetic CA', rejectUnauthorized: true });
      await assert.rejects(db.query('FAIL'), /unavailable/);
      await db.close(); await db.close();
    }
    assert.equal(constructions, 3); assert.equal(ends, 3);
  });
  const originalRead = fs.readFileSync;
});

describe('Database repository', { concurrency: false }, () => {
  const { test, mock, afterEach } = require('node:test');
  const assert = require('node:assert/strict');
  const db = require('../src/config/database');
  const repository = require('../src/repositories/dinners.repository');
  afterEach(() => mock.restoreAll());
  
  test('browse query binds the student and limit, counts only reserved seats and filters open future dinners', async () => {
    const rows = [{ id: 'dinner' }];
    const query = mock.method(db, 'query', async () => ({ rows }));
    const student = "student' OR 1=1 --";
    assert.equal(await repository.findAvailableDinners(student, 200), rows);
    const [sql, params] = query.mock.calls[0].arguments;
    assert.deepEqual(params, [student, 200]); assert.equal(sql.includes(student), false);
    for (const pattern of [/d\.status = 'open'/, /starts_at > now\(\)/, /signup_deadline > now\(\)/, /r\.status = 'reserved'/, /SUM\(1 \+ r.family_seats\)/, /LIMIT \$2/]) assert.match(sql, pattern);
  });
  
  test('create query binds all values and returns the saved row', async () => {
    const saved = { id: 'created' };
    const query = mock.method(db, 'query', async () => ({ rows: [saved] }));
    const values = Object.fromEntries(['title','topic_category','description','address','street_number','street_name','unit','city','state','zip','starts_at','ends_at','signup_deadline','guest_capacity'].map(key => [key, `${key}'` ]));
    assert.equal(await repository.insertDinner('host', values), saved);
    const [sql, params] = query.mock.calls[0].arguments;
    assert.deepEqual(params, ['host', ...Object.values(values)]);
    assert.match(sql, /\$15, 'open'/); assert.equal(sql.includes(values.title), false);
  });
  
  test('host and detail queries bind caller IDs; a missing dinner returns null', async () => {
    const found = { id: 'dinner' };
    const query = mock.method(db, 'query', async () => ({ rows: [found] }));
    assert.deepEqual(await repository.findDinnersHostedBy('host', 200), [found]);
    assert.match(query.mock.calls[0].arguments[0], /WHERE d\.host_id = \$1/);
    assert.deepEqual(query.mock.calls[0].arguments[1], ['host', 200]);
    assert.equal(await repository.findDinnerById('dinner', 'student'), found);
    assert.deepEqual(query.mock.calls[1].arguments[1], ['dinner', 'student']);
    assert.deepEqual(await repository.findRoster('dinner'), [found]);
    assert.deepEqual(query.mock.calls[2].arguments[1], ['dinner']);
    mock.method(db, 'query', async () => ({ rows: [] }));
    assert.equal(await repository.findDinnerById('missing', 'student'), null);
    assert.deepEqual(await repository.findRoster('missing'), []);
    assert.deepEqual(await repository.findDinnersHostedBy('host', 200), []);
    mock.method(db, 'query', async () => { throw new Error('offline'); });
    await assert.rejects(repository.findDinnerById('dinner', 'student'), /offline/);
    await assert.rejects(repository.findRoster('dinner'), /offline/);
    await assert.rejects(repository.findDinnersHostedBy('host', 200), /offline/);
  });

  test('profile check handles present and absent profiles; database errors propagate', async () => {
    mock.method(db, 'query', async (sql, params) => {
      assert.match(sql, /WHERE id = \$1/);
      if (params[0] === 'failed') throw new Error('offline');
      return { rows: params[0] === 'exists' ? [{}] : [] };
    });
    assert.equal(await repository.hostProfileExists('exists'), true);
    assert.equal(await repository.hostProfileExists('missing'), false);
    await assert.rejects(repository.hostProfileExists('failed'), /offline/);
  });
});

describe('HTTP errors and validation', { concurrency: false }, () => {
  const { test, mock, afterEach } = require('node:test');
  const assert = require('node:assert/strict');
  const { createApp } = require('../src/app');
  const repository = require('../src/repositories/dinners.repository');
  const service = require('../src/services/dinners.service');
  const originalEnv = { ...process.env };
  afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
  
  test('HTTP rejects invalid demo identity, malformed and oversized JSON, and unknown endpoints', async t => {
    mock.method(console, 'error', () => {});
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}`;
    process.env.AUTH_MODE = 'demo'; delete process.env.DEMO_STUDENT_ID;
    assert.equal((await fetch(`${base}/api/dinners`)).status, 500);
    process.env.DEMO_STUDENT_ID = 'bad-id';
    assert.equal((await fetch(`${base}/api/dinners`)).status, 500);
    assert.equal((await fetch(`${base}/api/missing`)).status, 404);
    for (const [body, status] of [['{broken', 400], [JSON.stringify({ data: 'x'.repeat(70000) }), 413]]) {
      const res = await fetch(`${base}/api/dinners`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      assert.equal(res.status, status);
    }
    const root = await fetch(base, { redirect: 'manual' });
    assert.equal(root.status, 302); assert.equal(root.headers.get('location'), '/Guests/guest-dashboard.html');
    const page = await fetch(`${base}/Guests/guest-dashboard.html`);
    assert.equal(page.status, 200); assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await fetch(`${base}/.env`)).status, 404);
  });
  
  test('details HTTP response uses the signed-in user and disables caching', async t => {
    process.env.AUTH_MODE = 'demo';
    process.env.DEMO_STUDENT_ID = '11111111-1111-4111-8111-111111111111';
    const dinnerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const getDetails = mock.method(service, 'getDinnerDetails', async () => ({ id: dinnerId }));
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close());
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dinners/${dinnerId}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { dinner: { id: dinnerId } });
    assert.deepEqual(getDetails.mock.calls[0].arguments, [process.env.DEMO_STUDENT_ID, dinnerId]);
  });

  test('create validation covers missing fields, length limits and normalized optional unit', () => {
    const valid = { title: 'Dinner', category: 'Other', description: 'Discussion', startsAt: '2099-07-15T23:00:00Z', streetNumber: '1', streetName: 'Main', city: 'Charlottesville', state: ' va ', zip: '22903-1234', capacity: 3 };
    const now = new Date('2099-01-01');
    for (const input of [null, undefined, 'text', {...valid,title:'x'.repeat(201)}, {...valid,description:'x'.repeat(5001)}, {...valid,unit:'x'.repeat(51)}, {...valid,state: null}, {...valid,zip: null}, {...valid,city: null}, {...valid,streetNumber:'x'.repeat(21)}]) {
      assert.throws(() => service.validateCreateDinner(input, now), e => e.status === 400);
    }
    const values = service.validateCreateDinner(valid, now);
    assert.equal(values.unit, ''); assert.equal(values.state, 'VA'); assert.equal(values.zip, '22903-1234');
  });
  
  test('create service propagates insert failure instead of returning a false success', async () => {
    mock.method(repository, 'hostProfileExists', async () => true);
    mock.method(repository, 'insertDinner', async () => { throw new Error('offline'); });
    await assert.rejects(service.createDinner('host', { title:'Dinner', category:'Other', description:'Discussion', startsAt:'2099-07-15T23:00:00Z',streetNumber:'1',streetName:'Main',city:'City',state:'VA',zip:'22903',capacity:3 }), /offline/);
  });
});
