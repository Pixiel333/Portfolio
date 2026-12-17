/*
 * Cloudflare Pages middleware, shared by the two projects (allanchapuis.fr and
 * allanchapuis.com). It only runs on the page URLs listed in public/_routes.json.
 *
 * 1. www.<domain> goes to <domain>.
 * 2. First visit only (cookie ac_geo): a visitor in France who lands on .com is
 *    sent to .fr, a visitor outside France who lands on .fr is sent to .com.
 *    Pages opened on .com in English or Japanese on purpose (/ja/...) stay put.
 * 3. On .com, a page without language prefix (English) is sent to /fr/ or /ja/
 *    when the device prefers French or Japanese, unless the visitor already
 *    picked a language with the switcher (cookie ac_lang).
 * Search engines and link previews are never redirected.
 */
const FR_HOST = 'allanchapuis.fr';
const COM_HOST = 'allanchapuis.com';
const PAGE = /^\/(?:(fr|en|ja)(?:\/|$))?(?:(?:ordi(?:\/(?:bloodhound|wireshark|rapport))?|kalilinux)\/?)?$/;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|lighthouse|headless|curl|wget/i;
const YEAR = 60 * 60 * 24 * 365;

function cookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Main language of the device (first in Accept-Language): fr, ja, or en for anything else. */
function deviceLang(header) {
  const prefs = (header || '')
    .split(',')
    .map((s) => {
      const [tag, ...params] = s.trim().toLowerCase().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      return { lang: tag.split('-')[0], q: q ? parseFloat(q.slice(2)) || 0 : 1 };
    })
    .filter((p) => p.lang && p.q > 0)
    .sort((a, b) => b.q - a.q);
  // Only the device's main language counts: anything but French or Japanese gets English.
  const main = prefs[0] && prefs[0].lang;
  return main === 'fr' || main === 'ja' ? main : 'en';
}

function redirect(to, setGeo) {
  const headers = new Headers({ Location: to, 'Cache-Control': 'no-store', Vary: 'Accept-Language, Cookie' });
  if (setGeo) headers.append('Set-Cookie', `ac_geo=1; Max-Age=${YEAR}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);

  if (url.hostname === 'www.' + FR_HOST || url.hostname === 'www.' + COM_HOST) {
    url.hostname = url.hostname.slice(4);
    return Response.redirect(url.toString(), 301);
  }

  const onFr = url.hostname === FR_HOST;
  const onCom = url.hostname === COM_HOST;
  const match = url.pathname.match(PAGE);
  // previews (*.pages.dev), other methods and files: nothing to do
  if ((!onFr && !onCom) || request.method !== 'GET' || !match) return next();

  const prefix = match[1]; // 'fr' | 'en' | 'ja' | undefined
  const rest = url.pathname.replace(/^\/(fr|en|ja)(?=\/|$)/, '') || '/';
  const tail = rest + url.search;

  // language prefixes that do not exist on this domain
  if (onFr && prefix === 'fr') return Response.redirect(`https://${FR_HOST}${tail}`, 301);
  if (onFr && prefix) return Response.redirect(`https://${COM_HOST}${prefix === 'en' ? '' : '/' + prefix}${tail}`, 301);
  if (onCom && prefix === 'en') return Response.redirect(`https://${COM_HOST}${tail}`, 301);

  if (BOT.test(request.headers.get('user-agent') || '')) return next();

  const jar = cookies(request.headers.get('cookie'));
  const country = request.cf && request.cf.country;
  const firstVisit = !jar.ac_geo;

  if (firstVisit && country) {
    if (onCom && country === 'FR' && prefix !== 'ja') return redirect(`https://${FR_HOST}${tail}`, true);
    if (onFr && country !== 'FR') return redirect(`https://${COM_HOST}${tail}`, true);
  }

  if (onCom && !prefix) {
    const picked = ['fr', 'en', 'ja'].includes(jar.ac_lang) ? jar.ac_lang : null;
    const lang = picked || deviceLang(request.headers.get('accept-language'));
    if (lang !== 'en') return redirect(`/${lang}${tail}`, firstVisit);
  }

  const res = await next();
  if (!firstVisit) return res;
  const out = new Response(res.body, res);
  out.headers.append('Set-Cookie', `ac_geo=1; Max-Age=${YEAR}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  return out;
}
