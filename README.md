# Zetamieux : entraînement au calcul mental

Page web installable (PWA), hors ligne, sans serveur : Pixel (Chrome) et iPhone (Safari).
Les données restent sur le téléphone (IndexedDB) ; export CSV / JSON dans Réglages (roue dentée).

## Fichiers
- `ops.js` : générateurs de questions, réglages intégrés (BUILTIN), vérification des réponses
- `app.js` : interface (jeu, historique, stats, éditeur de réglages, fiches)
- `style.css`, `index.html`, `manifest.webmanifest`, `sw.js` (cache hors ligne), `icons/`

## Tester en local
    python3 -m http.server 8000   # puis http://localhost:8000

## Mise à jour
Après une modification, changer `VERSION` dans `sw.js` (calcul-v1 → calcul-v2) pour que les téléphones la récupèrent.

## Installer
- Pixel : ouvrir l'adresse dans Chrome → menu ⋮ → « Installer l'application ».
- iPhone : ouvrir dans **Safari** → Partager → « Sur l'écran d'accueil ».
  (Une fois installée, iOS ne purge plus les données ; exporter une sauvegarde de temps en temps quand même.)

## Réponses approchées
Chaque opération fixe son nombre de décimales ; la réponse est validée dès qu'elle vaut
l'arrondi **ou** la troncature (les deux conventions sont acceptées).
