// Build app.js from src/ — mirrors the hand pipeline exactly.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { indexablePaths, sitemapXml, robotsTxt } from './sitemap.mjs';

const order = ['1', '2', '3', '4', '5', '6', '7', '8_inline'];
const concat = order.map(n => readFileSync(`src/${n}.jsx`, 'utf8') + '\n;\n').join('');
writeFileSync('concat.jsx', concat);
mkdirSync('dist', { recursive: true });
execSync('./node_modules/.bin/esbuild concat.jsx --loader:.jsx=jsx --jsx=transform --minify --target=es2018 --outfile=dist/app.js', { stdio: 'inherit' });
copyFileSync('index.html', 'dist/index.html');
// Standalone, unlisted booking page → served at /meet (dist/meet/index.html).
mkdirSync('dist/meet', { recursive: true });
copyFileSync('meet.html', 'dist/meet/index.html');
// Unlisted client-access page → /connect serves the FTA Connect wizard (Leadsie was cancelled;
// its subscription ended 2026-11-23). Rollback: copy connect.html (the old Leadsie embed) here.
mkdirSync('dist/connect', { recursive: true });
copyFileSync('connect-v2.html', 'dist/connect/index.html');
// Beta client-access wizard (Google sign-in for GA4/GTM) → /connect/beta. Unlisted, noindex.
mkdirSync('dist/connect/beta', { recursive: true });
copyFileSync('connect-beta.html', 'dist/connect/beta/index.html');
// Phase 1 client-access wizard (all platforms, agency + guided) → /connect/v2 (unlisted, noindex),
// and the admin dashboard → /connect/admin (noindex, frame-denied via vercel.json).
mkdirSync('dist/connect/v2', { recursive: true });
copyFileSync('connect-v2.html', 'dist/connect/v2/index.html');
mkdirSync('dist/connect/admin', { recursive: true });
copyFileSync('connect-admin.html', 'dist/connect/admin/index.html');
// Public page describing FTA Connect and its Google API use → /connect/about (crawlable;
// the Google Cloud branding "home page" for the FTA ops app).
mkdirSync('dist/connect/about', { recursive: true });
copyFileSync('connect-about.html', 'dist/connect/about/index.html');
// Standalone legal pages → /privacy and /terms (crawlable; linked from the site footer).
mkdirSync('dist/privacy', { recursive: true });
copyFileSync('privacy.html', 'dist/privacy/index.html');
mkdirSync('dist/terms', { recursive: true });
copyFileSync('terms.html', 'dist/terms/index.html');
// Chart Watcher (private family Epic FHIR app) terms -> /chartwatch/terms. The URL Epic shows
// patients before they authorize the app. noindex, and deliberately no GTM/analytics.
mkdirSync('dist/chartwatch/terms', { recursive: true });
copyFileSync('chartwatch-terms.html', 'dist/chartwatch/terms/index.html');
// sitemap.xml (indexable pages only) + robots.txt pointing at it. See sitemap.mjs.
// Unlisted offer + proof page for warm outreach -> /work (noindex), plus its one-page PDF
// (work/fat-tail-ads.pdf, exported from the page's print styles by scripts/export-work-pdf.sh).
mkdirSync('dist/work', { recursive: true });
copyFileSync('work.html', 'dist/work/index.html');
copyFileSync('work/fat-tail-ads.pdf', 'dist/work/fat-tail-ads.pdf');
const indexable = indexablePaths(f => readFileSync(f, 'utf8'));
writeFileSync('dist/sitemap.xml', sitemapXml(indexable));
writeFileSync('dist/robots.txt', robotsTxt());
console.log('build complete: dist/app.js + dist/index.html + dist/{meet,connect,connect/beta,connect/v2,connect/admin,connect/about,privacy,terms,chartwatch/terms,work}/index.html + dist/sitemap.xml (' + indexable.length + ' URLs) + dist/robots.txt');
