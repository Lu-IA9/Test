# Cicero — mise en page pour iPad

Application web installable (PWA) de mise en page professionnelle, pensée pour l'iPad (tactile, Apple Pencil, clavier).
Elle reprend le **modèle de travail** des logiciels de PAO (blocs chaînés, gabarits, styles, calques, nuancier CMJN, export PDF), avec une interface et un code originaux.

![Capture](docs/capture.png)

Aucune dépendance à installer, aucune étape de build : des fichiers statiques à servir tels quels.

## Installer l'icône sur l'iPad

1. Héberger le dossier (GitHub Pages : *Settings → Pages → Deploy from branch → `main` / root*).
2. Sur l'iPad, ouvrir l'URL **dans Safari**.
3. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.

L'application s'ouvre ensuite en plein écran depuis son icône et fonctionne **hors ligne** (service worker). Les documents sont enregistrés automatiquement dans le stockage local de l'iPad (IndexedDB).

> ⚠️ Le stockage local d'une PWA peut être effacé par iPadOS (désinstallation de l'icône, nettoyage des données Safari). Utilise **Enregistrer** pour garder une copie `.cicero.json` dans Fichiers / iCloud Drive.

## Fonctions

| Domaine | Ce qui est disponible |
|---|---|
| Blocs | Texte, image, rectangle (coins arrondis), ellipse, trait ; déplacement, redimensionnement, magnétisme (marges, colonnes, centre, bords des autres blocs), flèches du clavier |
| Texte | Chaînage entre blocs et entre pages, colonnes et gouttière par bloc, marge intérieure, alignement vertical, indicateur de texte en excès, éditeur de texte avec collage en texte brut |
| Typographie | Styles de paragraphe (police, graisse, corps, interlignage, approche, alignement dont justifié, retraits, espaces avant/après, couleur) et styles de caractère (écarts au style de paragraphe) |
| Pages | Documents multipages, gabarits multiples, folio automatique (`<#>`), duplication / réordonnancement des pages, vignettes |
| Format | Formats prédéfinis (A4, A5, A3, Lettre US…), marges, colonnes, gouttière, fond perdu, repères affichables, mode aperçu |
| Calques | Ordre, visibilité, verrouillage, calque actif, déplacement de la sélection |
| Couleur | Nuancier CMJN (création, édition, suppression avec réaffectation) |
| Images | Import depuis Photos / Fichiers, ajustement remplir / ajuster / étirer, redimensionnement du bloc selon l'image |
| Export | PDF vectoriel (texte réel, couleurs CMJN natives, images), page courante ou toutes, fond perdu et traits de coupe en option |
| Fichiers | Plusieurs documents locaux, export / import `.cicero.json`, annuler / rétablir (120 niveaux) |

## Gestes et raccourcis

- **Toucher** un bloc : sélection · **double-toucher** un bloc de texte : édition · un bloc image : placer une image
- **Glisser dans le vide** ou outil Main : déplacer la vue · **pincer** : zoomer
- Clavier : `V` sélection, `T` texte, `F` bloc image, `M` rectangle, `L` ellipse, `\` trait, `H` main, `W` aperçu,
  `⌘Z` / `⇧⌘Z`, `⌘D` dupliquer, `⌘S` enregistrer, `⌘E` exporter, `⌘+` / `⌘−` / `⌘0` zoom, `Suppr` supprimer, `Maj` contraindre

## Limites connues (v1)

- **Polices** : Helvetica, Times et Courier uniquement (les 14 polices standard PDF, non incorporées). La composition utilise leurs métriques exactes, d'où un rendu identique écran / PDF. L'incorporation de polices TrueType/OpenType est la prochaine étape logique.
- Les caractères hors du jeu WinAnsi (flèches, emoji…) sont remplacés (`→` devient `->`, sinon `?`). L'espace fine insécable devient une espace insécable normale.
- Pas de césure, de crénage, de rotation, de sélection multiple, de groupes, d'habillage de texte, de remplacement local d'éléments de gabarit, ni de pages en vis-à-vis.
- Couleurs écran approximatives (pas de gestion ICC) ; le PDF contient les vraies valeurs CMJN.
- Pas d'import de fichiers InDesign (`.indd` est un format propriétaire non documenté ; l'IDML serait envisageable).

## Architecture

```
index.html            structure de l'interface
css/app.css           thème sombre, cibles tactiles ≥ 40 px
js/model.js           modèle de document (unités internes : points PostScript)
js/layout.js          moteur de composition (coupure de lignes, chaînage, colonnes, justification)
js/render.js          rendu SVG des pages et des vignettes
js/pdf.js             export PDF (jsPDF)
js/canvas.js          plan de travail : navigation, sélection, manipulation, magnétisme
js/panels.js          outils, panneau Contrôle, panneaux latéraux
js/editor.js          éditeur de texte
js/dialogs.js         boîtes de dialogue
js/state.js           état, historique, sauvegarde automatique
js/storage.js         IndexedDB
sw.js                 cache hors ligne
vendor/               jsPDF 2.5.2 (licence MIT)
```

Développement local : n'importe quel serveur statique, par exemple `python3 -m http.server`, puis http://localhost:8000.
