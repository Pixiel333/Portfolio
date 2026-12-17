/* Site settings shared by the pages (build time). */
/* global __IS_COM__ */
export const IS_COM = __IS_COM__;
export const SITE = IS_COM ? 'https://allanchapuis.com' : 'https://allanchapuis.fr';
/** Language served without prefix: French on .fr, English on .com. */
export const DEFAULT_LANG = IS_COM ? 'en' : 'fr';
/** Languages that live under /fr/ or /ja/ (only on .com). */
export const PREFIXED_LANGS = IS_COM ? ['fr', 'ja'] : [];
export const LANGS = IS_COM ? ['en', 'fr', 'ja'] : ['fr'];

export const basePath = (lang) => (lang === DEFAULT_LANG ? '/' : `/${lang}/`);
export const urlFor = (lang, page) => SITE + basePath(lang) + page;

const NAME = 'Allan Chapuis';

// Titles and descriptions reuse the validated texts of the mockups (tagline and intro).
const HOME = {
  fr: { title: `${NAME} · Systèmes, réseaux et cybersécurité`, description: 'Plus de trois ans en informatique, d’abord comme administrateur systèmes et réseaux, puis en cybersécurité : tests d’intrusion, analyse de logiciels, gestion des risques. Je cherche aujourd’hui un poste en cybersécurité, d’administrateur systèmes et réseaux ou de technicien informatique.' },
  en: { title: `${NAME} · Systems, networks and cybersecurity`, description: 'Over three years in IT, first as a systems and network administrator, then in cybersecurity: penetration testing, software analysis and risk management. I am now looking for a role in cybersecurity, systems and network administration or IT support, in France, in Japan or anywhere else in the world.' },
  ja: { title: `${NAME} · システム、ネットワーク、そしてサイバーセキュリティ`, description: 'IT業界での経験は3年以上。システム・ネットワーク管理者としてキャリアを始め、その後はサイバーセキュリティの分野で、ペネトレーションテスト、ソフトウェア解析、リスク管理に携わってきました。現在、日本でサイバーセキュリティ、システム・ネットワーク管理、またはITサポートの仕事を探しています。' },
};

const APP = {
  ordi: { fr: 'CapyOS', en: 'CapyOS', ja: 'CapyOS' },
  'ordi/bloodhound': { fr: 'BloodHound', en: 'BloodHound', ja: 'BloodHound' },
  'ordi/wireshark': { fr: 'Wireshark', en: 'Wireshark', ja: 'Wireshark' },
  'ordi/rapport': { fr: 'Rapport', en: 'Report', ja: '報告書' },
  kalilinux: { fr: 'Kali Linux', en: 'Kali Linux', ja: 'Kali Linux' },
  404: { fr: 'Page introuvable', en: 'Page not found', ja: 'ページが見つかりません' },
};

/** Title and description of a page, for every language of the build. */
export function meta(page) {
  const out = {};
  for (const l of LANGS) {
    if (!page) out[l] = HOME[l];
    else out[l] = { title: `${APP[page][l]} · ${NAME}`, description: HOME[l].description };
  }
  return out;
}

export const SAME_AS = [
  'https://github.com/Pixiel333',
  'https://www.linkedin.com/in/allan-chapuis-05031b1b7/',
  'https://tryhackme.com/p/Pixiel333',
  'https://app.hackthebox.com/profile/281391',
];
