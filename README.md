# allanchapuis.fr et allanchapuis.com

Portfolio d'Allan Chapuis, version 2. Site statique fait avec [Astro](https://astro.build) et Preact, prévu pour Cloudflare Pages.

Le même code produit deux sites :

| Site | Langues | Commande |
| --- | --- | --- |
| allanchapuis.fr | français seulement (aucune mention du Japon) | `npm run build:fr` |
| allanchapuis.com | anglais à la racine, `/fr/` et `/ja/` | `npm run build:com` |

## Travailler en local

Il faut Node 22.23.4 ou plus récent (voir `.node-version`).

```sh
npm install
npm run dev        # version .com sur http://localhost:4321
npm run dev:fr     # version .fr
npm run build:com  # ou build:fr, le résultat va dans dist/
npm run preview    # sert dist/
```

## Pages

| Adresse | Contenu |
| --- | --- |
| `/` | site principal (thème sombre ou estampe, bouton de thème) |
| `/ordi/` | mode ordi (CapyOS) |
| `/ordi/bloodhound/`, `/ordi/wireshark/`, `/ordi/rapport/` | les applis du mode ordi |
| `/kalilinux/` | l'easter egg Kali (taper « kalilinux » sur le site) |
| `404.html` | page 404 (et `/fr/404.html`, `/ja/404.html` sur le .com) |

Sur le .com, les mêmes pages existent sous `/fr/` et `/ja/`.

Les fichiers du CTF sont dans `public/` et sont copiés tels quels : `robots.txt`, `hidden/`, `hidden.html`, `hidden.js`, `megaSuperHidden/`, `ThisIsAnAdminFolderThatNoOneCanFind/`, le terrier `y/o/u/.../t/i/m/e/`, `icons/` et `assets/img/ctf/`.

## D'où viennent les pages

Les maquettes validées sont dans `design/mockups/*.dc.html` (copiées depuis le canevas de maquettes). `npm run import-mockups` les convertit en composants Preact dans `src/dc/` (fichiers `.jsx`, `.css` et `.fonts.js`). Les fichiers de `src/dc/` sont générés : pour changer un texte, modifier la maquette dans `design/mockups/` puis relancer `npm run import-mockups`. Les textes sont dans l'objet `T` de chaque maquette (`fr`, `en`, `ja`).

Ce qui est écrit à la main :

* `tools/dc2jsx.mjs` : le convertisseur (il retire aussi l'anglais et le japonais de la version .fr).
* `src/dc/runtime.js` : langue, adresses, thème sauvegardé, raccourcis clavier, zoom des grands écrans.
* `src/styles/*-fixes.css` : retouches pour mobile et tablette.
* `src/lib/site.js` et `src/layouts/Base.astro` : titres, descriptions, balises pour Google et les réseaux.
* `functions/_middleware.js` : les redirections (voir plus bas).

## Mise en ligne sur Cloudflare Pages

Il faut deux projets Pages branchés sur ce dépôt GitHub, un par domaine.

1. Dans Cloudflare : Workers et Pages, Créer, Pages, Importer un dépôt Git, choisir `Pixiel333/Portfolio`.
2. Premier projet, par exemple `allanchapuis-com` :
   * branche de production : la branche de ce code (pas `main`) ;
   * préréglage : Astro ;
   * commande de build : `npm run build:com` ;
   * dossier de sortie : `dist`.
3. Second projet, par exemple `allanchapuis-fr`, pareil avec `npm run build:fr`.
4. Dans chaque projet, Paramètres, Builds, contrôle des branches : désactiver les aperçus de la branche `main` (l'ancien site n'a pas de build).
5. Domaines personnalisés : ajouter `allanchapuis.com` et `www.allanchapuis.com` au premier projet, `allanchapuis.fr` et `www.allanchapuis.fr` au second. Pour un domaine nu, la zone DNS doit être gérée par Cloudflare (changer les serveurs DNS chez le registraire).

Tant que les domaines pointent vers GitHub Pages, l'ancien site reste en ligne. Les adresses `*.pages.dev` servent à tout tester avant la bascule.

## Redirections

Le fichier `functions/_middleware.js` tourne seulement sur les pages (liste dans `public/_routes.json`) :

* `www.` renvoie vers le domaine nu ;
* première visite seulement (cookie `ac_geo`) : un visiteur en France qui arrive sur le .com part sur le .fr, un visiteur hors de France qui arrive sur le .fr part sur le .com. Un lien `/ja/` ouvert depuis la France reste sur le .com ;
* sur le .com, une page en anglais est envoyée vers `/fr/` ou `/ja/` si la langue principale de l'appareil est le français ou le japonais, sauf si le visiteur a déjà choisi une langue avec le sélecteur (cookie `ac_lang`). Toute autre langue reste en anglais ;
* les robots des moteurs de recherche et des aperçus de liens ne sont jamais redirigés ;
* sur les adresses `*.pages.dev`, rien n'est redirigé.

`public/_headers` ajoute les en-têtes de sécurité et de cache, `public/_redirects` renvoie les anciennes pages (`veille.html`, `kalilinux.html`...) vers les nouvelles.
