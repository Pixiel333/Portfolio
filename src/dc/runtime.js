/*
 * Small runtime shared by the components generated from the mockups.
 * It plays the role of the design canvas runtime: a React-style class
 * (`renderVals()` + template), plus what the real site needs: routes,
 * language in the URL, saved theme, big screens.
 */
import { Component } from 'preact';

/* global __IS_COM__ */
export const IS_COM = __IS_COM__;
export const LANGS = IS_COM ? ['fr', 'en', 'ja'] : ['fr'];
export const LANG_CHOICES = IS_COM ? [['fr', 'FR'], ['en', 'EN'], ['ja', '日本語']] : [['fr', 'FR']];

const ROUTES = {
  'OldSitePro.dc.html': '',
  'OldSiteEstampe.dc.html': '',
  'Desktop.dc.html': 'ordi/',
  'Main.dc.html': 'ordi/',
  'AttackPath.dc.html': 'ordi/bloodhound/',
  'Capture.dc.html': 'ordi/wireshark/',
  'Report.dc.html': 'ordi/rapport/',
  'Kali.dc.html': 'kalilinux/',
};

// language used to build links during the current render
const CUR = { lang: 'fr' };

export const pageLang = (props) => (props && LANGS.includes(props.lang) ? props.lang : 'fr');
/** French is the default on .fr, English on .com: the default has no /xx/ prefix. */
export const DEFAULT_LANG = IS_COM ? 'en' : 'fr';
export const basePath = (lang) => (lang === DEFAULT_LANG ? '/' : `/${lang}/`);

/** Mockup link ("Desktop.dc.html#x") -> real URL of the page in the current language. */
export function $$R(href) {
  if (typeof href !== 'string') return href;
  const m = href.match(/^([\w-]+\.dc\.html)(#.*)?$/);
  if (!m) return href;
  return basePath(CUR.lang) + (ROUTES[m[1]] ?? '') + (m[2] || '');
}

/** Array or nothing, for <sc-for>. */
export const $$L = (x) => (Array.isArray(x) ? x : []);
/** Value inside a text attribute. */
export const $$S = (x) => (x === undefined || x === null || x === false ? '' : String(x));

/**
 * Ratio between the pixels of a positioned style inside `el` and the pixels
 * of getBoundingClientRect(). It is 1 unless big screens zoom the page.
 */
export function zoomOf(el) {
  if (!el || typeof document === 'undefined') return 1;
  if (!el.__zprobe) {
    const p = document.createElement('div');
    p.setAttribute('aria-hidden', 'true');
    p.style.cssText = 'position:absolute;left:0;top:0;width:100px;height:0;visibility:hidden;pointer-events:none';
    el.appendChild(p);
    el.__zprobe = p;
  }
  const w = el.__zprobe.getBoundingClientRect().width;
  return w > 0 ? w / 100 : 1;
}

const THEME_KEY = 'ac_theme';
const THEMES = ['pro', 'light'];
/** Runs while the page loads, before the first paint: applies the saved theme. */
export const THEME_BOOT = {
  __html: "try{var t=localStorage.getItem('" + THEME_KEY + "'),r=document.currentScript.parentNode;if(t==='light'||t==='pro')r.className=r.className.replace(/\\bth-\\w+/,'th-'+t)}catch(e){}",
};

function onLangChange(lang) {
  if (!IS_COM || typeof window === 'undefined') return;
  const m = location.pathname.match(/^\/(fr|en|ja)(\/.*)?$/);
  const rest = (m ? m[2] || '/' : location.pathname).replace(/^\//, '');
  history.replaceState(history.state, '', basePath(lang) + rest + location.search + location.hash);
  document.documentElement.lang = lang;
  const titles = window.__AC_TITLES;
  if (titles && titles[lang]) document.title = titles[lang];
  try {
    document.cookie = 'ac_lang=' + lang + '; Max-Age=31536000; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  } catch (e) { /* cookies can be blocked */ }
}

/*
 * BloodHound, Wireshark and the report can be opened from CapyOS or from the
 * Kali desktop. The desktop last shown is kept for the tab, and the apps'
 * "Bureau" links (to /ordi/) lead back to Kali when that is where the visitor came from.
 */
const DESK_KEY = 'ac_desk';
function rememberDesk(kind) {
  try { sessionStorage.setItem(DESK_KEY, kind); } catch (e) { /* storage can be unavailable */ }
}
let deskLinksOn = false;
function deskLinks() {
  if (deskLinksOn) return;
  deskLinksOn = true;
  const fix = (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    let kali = false;
    try { kali = sessionStorage.getItem(DESK_KEY) === 'kali'; } catch (err) { /* ignore */ }
    if (!kali) return;
    const u = new URL(a.getAttribute('href'), location.href);
    if (u.origin === location.origin && /\/ordi\/$/.test(u.pathname)) a.setAttribute('href', u.pathname.replace(/ordi\/$/, 'kalilinux/') + u.search + u.hash);
  };
  document.addEventListener('click', fix, true);
  document.addEventListener('auxclick', fix, true);
}

function boot(c) {
  const st = c.state || {};
  const o = c.__opts || {};
  if (o.desk) rememberDesk(o.desk);
  if (o.deskLinks) deskLinks();
  if ('theme' in st) {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (THEMES.includes(t) && t !== st.theme) c.setState({ theme: t });
    } catch (e) { /* storage can be unavailable */ }
  }
  if (c.__opts && c.__opts.globalKeys && typeof c.onKey === 'function') {
    // the mockup listened on its own root; on the real page the focus starts on <body>
    c.__docKey = (e) => {
      const r = c.root;
      if (r && r.contains(e.target)) return;
      c.onKey(e);
    };
    document.addEventListener('keydown', c.__docKey);
  }
}

export class DCLogic extends Component {
  render() {
    CUR.lang = (this.state && this.state.lang) || pageLang(this.props);
    const v = (this.renderVals && this.renderVals()) || {};
    if (typeof window !== 'undefined' && !this.__booted) {
      this.__booted = true;
      setTimeout(() => boot(this), 0);
    }
    return this.__tpl(v);
  }

  setState(patch, cb) {
    if (patch && typeof patch === 'object' && this.state) {
      if ('lang' in patch && patch.lang !== this.state.lang) {
        const l = patch.lang;
        setTimeout(() => onLangChange(l), 0);
      }
      if ('theme' in patch && patch.theme !== this.state.theme && THEMES.includes(patch.theme)) {
        try { localStorage.setItem(THEME_KEY, patch.theme); } catch (e) { /* ignore */ }
      }
    }
    return super.setState(patch, cb);
  }
}

// keep the document listener tidy if a component is unmounted
const unmount = DCLogic.prototype.componentWillUnmount;
DCLogic.prototype.componentWillUnmount = function () {
  if (this.__docKey) document.removeEventListener('keydown', this.__docKey);
  if (unmount) unmount.call(this);
};
