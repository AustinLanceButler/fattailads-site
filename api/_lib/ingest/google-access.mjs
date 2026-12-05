// api/_lib/ingest/google-access.mjs — pick a working (identity, login-customer-id) pair
// for each Google Ads account at run time, instead of trusting the static
// ad_accounts.parent_id / config.credential alone.
//
// Order tried for an account:
//   1. config.google_route  — the route that last worked (written back by this module)
//   2. the configured route — config.credential (default 'google') + parent_id (default FTA MCC)
//   3. discovered routes    — every stored Google identity's listAccessibleCustomers,
//                             walked down each root's customer_client hierarchy
// Each candidate is checked with a one-row GAQL query. A route-level failure (no stored
// credential, refresh failed, HTTP 401/403 such as USER_PERMISSION_DENIED) moves on to the
// next candidate; anything else (bad query, 5xx) is a real error and is rethrown.
// Only when no candidate works does the run fail, with every attempt in the message, so
// feed-health raises an alert only when no identity can reach the account.
//
// Opt-out: config.fixed_route = true keeps an account on its configured route only.

import { exec } from '../warehouse.mjs';

export const GOOGLE_IDENTITIES = () => String(process.env.GOOGLE_ADS_IDENTITIES || 'google,google_personal')
  .split(',').map((s) => s.trim()).filter(Boolean);

const digits = (v) => String(v || '').replace(/\D/g, '');
const routeKey = (r) => `${r.credential}|${digits(r.login_customer_id)}`;

// A failure that means "this identity / login pair can't see the account", as opposed
// to a broken query or an outage.
export function isRouteFailure(err) {
  if (!err) return false;
  if (['not_connected', 'unreadable', 'invalid_grant', 'refresh_failed'].includes(err.code)) return true;
  if (err.status === 401 || err.status === 403) return true;
  return /USER_PERMISSION_DENIED|PERMISSION_DENIED|NOT_ADS_USER|CUSTOMER_NOT_FOUND|refresh failed/.test(String(err.message || ''));
}

// Ordered, de-duplicated candidate routes for one account.
//   discovered: Map customerId → [{ credential, login_customer_id, level }] or null
export function candidateRoutes(account, { defaultMcc, discovered = null } = {}) {
  const cfg = account.config || {};
  const configured = { credential: cfg.credential || 'google', login_customer_id: digits(account.parent_id || defaultMcc), source: 'configured' };
  const list = [];
  if (!cfg.fixed_route && cfg.google_route && cfg.google_route.credential && cfg.google_route.login_customer_id) {
    list.push({ credential: cfg.google_route.credential, login_customer_id: digits(cfg.google_route.login_customer_id), source: 'last_good' });
  }
  list.push(configured);
  if (!cfg.fixed_route && discovered) {
    for (const r of discovered.get(digits(account.account_id)) || []) list.push({ ...r, source: 'discovered' });
  }
  const seen = new Set();
  return list.filter((r) => { const k = routeKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Walk candidates in order; tryRoute(route) resolves on success and throws on failure.
// Returns { route, attempts }. Throws an aggregate error when every candidate fails with a
// route failure; rethrows the first non-route error as is.
export async function pickRoute(candidates, tryRoute) {
  const attempts = [];
  for (const route of candidates) {
    try {
      await tryRoute(route);
      return { route, attempts };
    } catch (err) {
      if (!isRouteFailure(err)) throw err;
      attempts.push({ ...route, error: String(err.message || err).slice(0, 200) });
    }
  }
  const summary = attempts.map((a) => `${a.credential}@${a.login_customer_id} (${a.source}): ${a.error}`).join(' | ');
  throw Object.assign(new Error(`no stored Google identity can reach this account — tried ${attempts.length} route(s): ${summary}`.slice(0, 900)),
    { code: 'no_route', status: 403, attempts });
}

// identityResults: [{ credential, roots: [{ root, clients: [{ id, level, manager }] }] }]
// → Map customerId → routes, identities in configured order, then the nearest manager (lowest level) first.
export function buildRouteMap(identityResults) {
  const map = new Map();
  for (const { credential, roots } of identityResults) {
    for (const { root, clients } of roots || []) {
      for (const c of clients || []) {
        const id = digits(c.id);
        const arr = map.get(id) || [];
        if (!arr.some((r) => r.credential === credential && r.login_customer_id === digits(root))) {
          arr.push({ credential, login_customer_id: digits(root), level: Number(c.level) || 0 });
        }
        map.set(id, arr);
      }
    }
  }
  const order = new Map(identityResults.map((r, i) => [r.credential, i]));
  for (const arr of map.values()) arr.sort((a, b) => (order.get(a.credential) - order.get(b.credential)) || (a.level - b.level));
  return map;
}

// Cache discovery per warm instance: it costs one call per accessible root.
let cache = null;
const CACHE_MS = 30 * 60 * 1000;
export function clearDiscoveryCache() { cache = null; }

// deps: { listAccessible(credential) → ['123', ...], listClients(credential, root) → [{ id, level, manager }] }
export async function discoverRoutes(deps, { identities = GOOGLE_IDENTITIES(), force = false } = {}) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache;
  const identityResults = [];
  const errors = [];
  for (const credential of identities) {
    let rootIds;
    try { rootIds = await deps.listAccessible(credential); } catch (err) {
      errors.push({ credential, error: String(err.message || err).slice(0, 200) });
      continue;
    }
    const roots = [];
    const covered = new Set();
    // Managers first would be ideal but status is unknown until queried; small pools keep
    // this cheap, and accounts already covered by an earlier root's walk are skipped.
    await mapLimit(rootIds, 5, async (root) => {
      if (covered.has(digits(root))) return;
      try {
        const clients = await deps.listClients(credential, root);
        for (const c of clients) covered.add(digits(c.id));
        roots.push({ root: digits(root), clients });
      } catch (err) {
        // Cancelled / closed direct-access accounts refuse queries; not an identity problem.
        errors.push({ credential, root: digits(root), error: String(err.message || err).slice(0, 160) });
      }
    });
    identityResults.push({ credential, roots });
  }
  cache = { at: Date.now(), map: buildRouteMap(identityResults), identities: identityResults.map((r) => ({ credential: r.credential, roots: r.roots.length, accounts: r.roots.reduce((s, x) => s + x.clients.length, 0) })), errors };
  return cache;
}

async function mapLimit(items, limit, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k]); }
  });
  await Promise.all(workers);
}

// Remember the route that worked so the next run tries it first. Only writes on change.
export async function rememberRoute(q, account, route) {
  const cur = (account.config && account.config.google_route) || {};
  if (cur.credential === route.credential && digits(cur.login_customer_id) === digits(route.login_customer_id)) return false;
  const value = { credential: route.credential, login_customer_id: digits(route.login_customer_id), source: route.source, at: new Date().toISOString() };
  await exec(q, `update ads.ad_accounts set config = coalesce(config, '{}'::jsonb) || jsonb_build_object('google_route', $3::jsonb)
    where platform = $1 and account_id = $2`, ['google', account.account_id, JSON.stringify(value)]);
  account.config = { ...(account.config || {}), google_route: value };
  return true;
}
