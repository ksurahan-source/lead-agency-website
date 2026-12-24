import './helpers-route-loader.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, test } from 'node:test';

const leads = await import('../app/api/leads/route.js');
const adminLeads = await import('../app/api/admin/leads/route.js');
const overview = await import('../app/api/dashboard/overview/route.js');
const timeseries = await import('../app/api/dashboard/timeseries/route.js');
const sources = await import('../app/api/dashboard/sources/route.js');
const cron = await import('../app/api/cron/pull-meta-leads/route.js');

const PASSWORD = 'test-only-password';
const HEADER = 'x-admin-password';
const LEAD = { id: '1', name: 'Test Lead' };

const HANDLERS = [
  ['GET /api/leads', leads.GET, 'GET', '/api/leads'],
  ['PATCH /api/leads', leads.PATCH, 'PATCH', '/api/leads'],
  ['DELETE /api/leads', leads.DELETE, 'DELETE', '/api/leads?id=1'],
  ['GET /api/admin/leads', adminLeads.GET, 'GET', '/api/admin/leads'],
  ['GET /api/dashboard/overview', overview.GET, 'GET', '/api/dashboard/overview'],
  ['GET /api/dashboard/timeseries', timeseries.GET, 'GET', '/api/dashboard/timeseries'],
  ['GET /api/dashboard/sources', sources.GET, 'GET', '/api/dashboard/sources'],
];

let queries;
let upstreamCalls;
const realFetch = globalThis.fetch;

const fakeDb = () => {
  const statement = {
    bind: () => statement,
    all: async () => ({ results: [LEAD] }),
    run: async () => ({ changes: 1 }),
    first: async () => LEAD,
  };
  return {
    prepare: (sql) => {
      queries.push(sql);
      return statement;
    },
  };
};

const setEnv = (extra = {}) => {
  globalThis.__testEnv = {
    ADMIN_PASSWORD: PASSWORD,
    DB: fakeDb(),
    DASHBOARD_API_URL: 'https://dashboard.test',
    DASHBOARD_API_TOKEN: 'test-token',
    ...extra,
  };
};

const makeRequest = (method, path, headers = {}) =>
  new Request(`https://site.test${path}`, {
    method,
    headers,
    ...(method === 'PATCH' && { body: JSON.stringify({ id: '1', status: 'new' }) }),
  });

const withParam = (path, param) => `${path}${path.includes('?') ? '&' : '?'}${param}`;

beforeEach(() => {
  queries = [];
  upstreamCalls = [];
  setEnv();
  globalThis.fetch = async (...args) => {
    upstreamCalls.push(args);
    return Response.json({ ok: true });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const assertNothingRead = () => {
  assert.deepEqual(queries, []);
  assert.deepEqual(upstreamCalls, []);
};

for (const [name, handler, method, path] of HANDLERS) {
  describe(name, () => {
    for (const [label, value] of [['missing', undefined], ['blank', '   ']]) {
      test(`refuses with 503 when ADMIN_PASSWORD is ${label}`, async () => {
        setEnv({ ADMIN_PASSWORD: value });
        for (const sent of [PASSWORD, '', 'undefined']) {
          const res = await handler(makeRequest(method, path, { [HEADER]: sent }));
          assert.equal(res.status, 503);
        }
        assertNothingRead();
      });
    }

    test('refuses a request without the header', async () => {
      assert.equal((await handler(makeRequest(method, path))).status, 401);
      assertNothingRead();
    });

    test('refuses wrong passwords, including a prefix and an extension', async () => {
      for (const sent of ['wrong', PASSWORD.slice(0, -1), `${PASSWORD}x`]) {
        assert.equal((await handler(makeRequest(method, path, { [HEADER]: sent }))).status, 401);
      }
      assertNothingRead();
    });

    test('refuses the correct password in the URL', async () => {
      const url = withParam(path, `pw=${PASSWORD}`);
      assert.equal((await handler(makeRequest(method, url))).status, 401);
      assertNothingRead();
    });

    test('accepts the correct header and is never cached', async () => {
      const res = await handler(makeRequest(method, path, { [HEADER]: PASSWORD }));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
    });
  });
}

describe('dashboard proxy', () => {
  test('never forwards the admin password upstream', async () => {
    const res = await overview.GET(
      makeRequest('GET', `/api/dashboard/overview?pw=${PASSWORD}&days=3`, { [HEADER]: PASSWORD }),
    );
    assert.equal(res.status, 200);
    assert.equal(upstreamCalls[0][0], 'https://dashboard.test/overview?days=3');
    assert.ok(!JSON.stringify(upstreamCalls).includes(PASSWORD));
  });
});

describe('GET /api/cron/pull-meta-leads', () => {
  const path = '/api/cron/pull-meta-leads';
  // Authorized requests stop at the missing DB, before any Meta call.
  const authorizedEnv = { CRON_SECRET: 'cron-test', DB: undefined };

  test('accepts the secret in the Authorization header', async () => {
    setEnv(authorizedEnv);
    const res = await cron.GET(makeRequest('GET', path, { authorization: 'Bearer cron-test' }));
    assert.deepEqual(await res.json(), { error: 'DB not configured' });
  });

  test('still accepts ?key= until the scheduler job is moved', async () => {
    setEnv(authorizedEnv);
    // The scheduler may attach its own Authorization token next to ?key=.
    const headers = { authorization: 'Bearer scheduler-token' };
    const res = await cron.GET(makeRequest('GET', `${path}?key=cron-test`, headers));
    assert.deepEqual(await res.json(), { error: 'DB not configured' });
  });

  test('refuses a wrong or absent secret', async () => {
    setEnv(authorizedEnv);
    assert.equal((await cron.GET(makeRequest('GET', path))).status, 403);
    const res = await cron.GET(makeRequest('GET', path, { authorization: 'Bearer nope' }));
    assert.equal(res.status, 403);
  });

  test('refuses everything when CRON_SECRET is missing', async () => {
    setEnv({ CRON_SECRET: undefined });
    const res = await cron.GET(makeRequest('GET', path, { authorization: 'Bearer undefined' }));
    assert.equal(res.status, 500);
    assertNothingRead();
  });
});

describe('admin screen client', () => {
  test('sends the password in a header, not in the URL', async () => {
    const { fetchAdminJson } = await import('../lib/adminApi.js');
    await fetchAdminJson('/api/leads', ` ${PASSWORD} `);
    const [url, init] = upstreamCalls[0];
    assert.equal(url, '/api/leads');
    assert.equal(init.headers[HEADER], PASSWORD);
    assert.equal(init.cache, 'no-store');
  });

  test('explains passwords a header cannot carry instead of calling the API', async () => {
    const { fetchAdminJson } = await import('../lib/adminApi.js');
    await assert.rejects(fetchAdminJson('/api/leads', '비밀번호'), /영문/);
    assert.deepEqual(upstreamCalls, []);
  });

  test('reports the server message on failure', async () => {
    const { fetchAdminJson } = await import('../lib/adminApi.js');
    globalThis.fetch = async () => Response.json({ message: '인증 실패' }, { status: 401 });
    await assert.rejects(fetchAdminJson('/api/leads', 'x'), /인증 실패/);
  });
});

test('no source file gives ADMIN_PASSWORD a default or reads ?pw=', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'app', 'lib'], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8',
  }).split('\n').filter((file) => /\.(js|jsx|mjs|ts|tsx)$/.test(file));
  assert.ok(files.length > 0);
  const offenders = files.filter((file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    return /ADMIN_PASSWORD\s*(\|\||\?\?)/.test(source)
      || /searchParams\.get\(\s*['"]pw['"]/.test(source)
      || /[?&]pw=|\}pw=/.test(source);
  });
  assert.deepEqual(offenders, []);
});
