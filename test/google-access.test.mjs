// node --test — run-time Google Ads route resolution (no network, no DB).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidateRoutes, pickRoute, buildRouteMap, discoverRoutes, isRouteFailure, clearDiscoveryCache } from '../api/_lib/ingest/google-access.mjs';

const denied = () => Object.assign(new Error("PERMISSION_DENIED: The caller does not have permission — USER_PERMISSION_DENIED: User doesn't have permission to access customer."), { code: 'google_ads', status: 403 });

test('google-access: route failures vs real errors', () => {
  assert.ok(isRouteFailure(denied()));
  assert.ok(isRouteFailure(Object.assign(new Error('no google_personal credential'), { code: 'not_connected' })));
  assert.ok(isRouteFailure(Object.assign(new Error('refresh failed: invalid_grant'), { code: 'invalid_grant' })));
  assert.ok(!isRouteFailure(Object.assign(new Error('INVALID_ARGUMENT: bad GAQL'), { code: 'google_ads', status: 400 })));
  assert.ok(!isRouteFailure(Object.assign(new Error('HTTP 503'), { status: 503 })));
});

test('google-access: candidate order and de-duplication', () => {
  const discovered = new Map([['9507239294', [{ credential: 'google_personal', login_customer_id: '6528579941', level: 1 }, { credential: 'google', login_customer_id: '6733110705', level: 1 }]]]);
  const acct = { account_id: '9507239294', parent_id: null, config: {} };
  const c = candidateRoutes(acct, { defaultMcc: '673-311-0705', discovered });
  assert.deepEqual(c.map((r) => `${r.source}:${r.credential}@${r.login_customer_id}`), [
    'configured:google@6733110705', 'discovered:google_personal@6528579941',
  ]);
  const remembered = { ...acct, config: { google_route: { credential: 'google_personal', login_customer_id: '6528579941' } } };
  assert.deepEqual(candidateRoutes(remembered, { defaultMcc: '6733110705', discovered }).map((r) => r.source), ['last_good', 'configured']);
  const fixed = { ...acct, config: { fixed_route: true, credential: 'google_personal', google_route: { credential: 'google', login_customer_id: '1' } } };
  assert.deepEqual(candidateRoutes(fixed, { defaultMcc: '6733110705', discovered }).map((r) => `${r.source}:${r.credential}@${r.login_customer_id}`), ['configured:google_personal@6733110705']);
});

test('google-access: pickRoute falls back, aggregates, rethrows real errors', async () => {
  const routes = [{ credential: 'google', login_customer_id: '6733110705', source: 'configured' }, { credential: 'google_personal', login_customer_id: '6528579941', source: 'discovered' }];
  const ok = await pickRoute(routes, async (r) => { if (r.credential === 'google') throw denied(); });
  assert.equal(ok.route.credential, 'google_personal');
  assert.equal(ok.attempts.length, 1);
  await assert.rejects(pickRoute(routes, async () => { throw denied(); }), (e) => e.code === 'no_route' && e.attempts.length === 2 && /google@6733110705/.test(e.message));
  await assert.rejects(pickRoute(routes, async () => { throw Object.assign(new Error('bad query'), { status: 400 }); }), /bad query/);
});

test('google-access: discovery walks every identity, tolerates dead roots', async () => {
  clearDiscoveryCache();
  const deps = {
    async listAccessible(cred) {
      if (cred === 'google') return ['6733110705', '6407447337'];
      if (cred === 'google_personal') return ['6528579941', '7895929855', '5316942167'];
      throw Object.assign(new Error('no credential'), { code: 'not_connected' });
    },
    async listClients(cred, root) {
      const tree = {
        6733110705: [{ id: '6733110705', level: 0, manager: true }, { id: '9700431393', level: 1 }],
        6407447337: [{ id: '6407447337', level: 0, manager: true }, { id: '2868659744', level: 1 }],
        6528579941: [{ id: '6528579941', level: 0, manager: true }, { id: '9507239294', level: 1 }, { id: '7874361905', level: 1 }],
        7895929855: [{ id: '7895929855', level: 0, manager: true }, { id: '5819308150', level: 1 }, { id: '5316942167', level: 2 }],
      };
      if (!tree[root]) throw denied();
      return tree[root];
    },
  };
  const d = await discoverRoutes(deps, { identities: ['google', 'google_personal', 'google_other'], force: true });
  assert.deepEqual(d.map.get('9507239294'), [{ credential: 'google_personal', login_customer_id: '6528579941', level: 1 }]);
  assert.equal(d.map.get('9700431393')[0].credential, 'google');
  assert.ok(d.errors.some((e) => e.credential === 'google_other'));
  assert.equal(d.identities.find((i) => i.credential === 'google_personal').roots, 2);
  const again = await discoverRoutes({ listAccessible: () => { throw new Error('should be cached'); } });
  assert.equal(again, d);
});

test('google-access: buildRouteMap prefers identity order then nearest manager', () => {
  const m = buildRouteMap([
    { credential: 'google', roots: [{ root: '1', clients: [{ id: '9', level: 2 }] }, { root: '2', clients: [{ id: '9', level: 1 }] }] },
    { credential: 'google_personal', roots: [{ root: '3', clients: [{ id: '9', level: 1 }] }] },
  ]);
  assert.deepEqual(m.get('9').map((r) => `${r.credential}@${r.login_customer_id}`), ['google@2', 'google@1', 'google_personal@3']);
});
