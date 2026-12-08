// sitemap.xml + robots.txt for fattailads.com, generated at build time.
// A page is listed only if its HTML does not carry a robots noindex meta tag,
// so pages marked noindex (/meet, /connect, /chartwatch/terms, ...) never leak in.
export const ORIGIN = 'https://fattailads.com';

// route -> source file. Must mirror the copyFileSync calls in build.mjs (a test checks this).
export const ROUTES = [
  ['/', 'index.html'],
  ['/meet', 'meet.html'],
  ['/connect', 'connect-v2.html'],
  ['/connect/beta', 'connect-beta.html'],
  ['/connect/v2', 'connect-v2.html'],
  ['/connect/admin', 'connect-admin.html'],
  ['/connect/about', 'connect-about.html'],
  ['/privacy', 'privacy.html'],
  ['/terms', 'terms.html'],
  ['/chartwatch/terms', 'chartwatch-terms.html'],
  ['/work', 'work.html'],
];

export function isIndexable(html) {
  const metas = html.match(/<meta\s[^>]*name=["'](?:robots|googlebot)["'][^>]*>/gi) || [];
  return !metas.some(m => /noindex|none/i.test((m.match(/content=["']([^"']*)["']/i) || [])[1] || ''));
}

export function sitemapXml(paths, origin = ORIGIN) {
  const urls = paths.map(p => `  <url><loc>${origin}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function robotsTxt(origin = ORIGIN) {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function indexablePaths(readFile) {
  return ROUTES.filter(([, src]) => isIndexable(readFile(src))).map(([route]) => route);
}
