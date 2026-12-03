import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTES, isIndexable, sitemapXml, robotsTxt, indexablePaths } from '../sitemap.mjs';

test('ROUTES mirrors every page build.mjs copies', () => {
  const build = readFileSync('build.mjs', 'utf8');
  const copies = [...build.matchAll(/copyFileSync\('([^']+)', 'dist\/(?:(.*)\/)?index\.html'\)/g)]
    .map(([, src, dir]) => [dir ? '/' + dir : '/', src]);
  assert.deepEqual(copies.sort(), ROUTES.map(r => [...r]).sort());
});

test('noindex detection', () => {
  assert.equal(isIndexable('<meta name="robots" content="noindex, nofollow">'), false);
  assert.equal(isIndexable("<meta content='none' name='robots'>"), false);
  assert.equal(isIndexable('<meta name="robots" content="index, follow">'), true);
  assert.equal(isIndexable('<title>x</title>'), true);
});

test('sitemap lists exactly the indexable pages', () => {
  const paths = indexablePaths(f => readFileSync(f, 'utf8'));
  assert.deepEqual(paths, ['/', '/connect/about', '/privacy', '/terms']);
  const xml = sitemapXml(paths);
  assert.match(xml, /<loc>https:\/\/fattailads\.com\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/fattailads\.com\/privacy<\/loc>/);
  assert.doesNotMatch(xml, /meet|chartwatch|admin/);
  assert.match(robotsTxt(), /^Sitemap: https:\/\/fattailads\.com\/sitemap\.xml$/m);
});
