// Astro configuration. Two builds share this code:
//   SITE_VARIANT=fr  -> allanchapuis.fr  (French only, the English and Japanese texts are left out of the build)
//   SITE_VARIANT=com -> allanchapuis.com (French, English, Japanese under /fr/, /en/, /ja/)
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';
import path from 'node:path';

const VARIANT = process.env.SITE_VARIANT === 'fr' ? 'fr' : 'com';
const SITE = VARIANT === 'fr' ? 'https://allanchapuis.fr' : 'https://allanchapuis.com';

// Cloudflare Pages serves the 404.html closest to the missing URL (/en/404.html for /en/...).
function nested404() {
  return {
    name: 'nested-404',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const out = dir instanceof URL ? dir.pathname : dir;
        for (const lang of ['fr', 'en', 'ja']) {
          const from = path.join(out, lang, '404', 'index.html');
          if (fs.existsSync(from)) {
            fs.renameSync(from, path.join(out, lang, '404.html'));
            fs.rmdirSync(path.dirname(from));
          }
        }
      },
    },
  };
}

// allanchapuis.fr only offers the French CV: the English and Japanese ones stay on .com.
function frenchCvOnly() {
  return {
    name: 'french-cv-only',
    hooks: {
      'astro:build:done': ({ dir }) => {
        if (VARIANT !== 'fr') return;
        const out = dir instanceof URL ? dir.pathname : dir;
        for (const f of ['CV_Allan_Chapuis_EN.pdf', 'CV_Allan_Chapuis_JP.pdf']) fs.rmSync(path.join(out, 'cv', f), { force: true });
      },
    },
  };
}

export default defineConfig({
  site: SITE,
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never' },
  integrations: [
    preact(),
    sitemap({ filter: (page) => !/\/404\/?$/.test(page) && !/\/kalilinux\/?$/.test(page) }),
    nested404(),
    frenchCvOnly(),
  ],
  vite: {
    define: {
      __IS_COM__: JSON.stringify(VARIANT === 'com'),
      'import.meta.env.SITE_VARIANT': JSON.stringify(VARIANT),
    },
  },
});
