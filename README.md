# Planning

Planning public façon Google Agenda : les autres voient quand je suis occupé ou dispo.
Même DA et même logique d'admin que le portfolio.

- **Page publique** : `index.html` (lecture seule). Vues jour / semaine / mois, statut « Dispo / Occupé » en direct, fiche détail au clic. Elle recharge le planning toute seule toutes les 2 minutes.
- **Admin** : `admin.html`, à ouvrir avec **Ouvrir-admin.bat**.

## Modifier le planning

1. Double-clic sur `Ouvrir-admin.bat` (il faut Python et Git installés).
2. Dans l'admin :
   - **Glisser** sur une zone vide crée un bloc (cases de 15 min). Un simple clic crée un bloc d'1 h.
   - **Glisser un bloc** le déplace, même vers un autre jour. **Tirer le bas d'un bloc** change sa durée.
   - **Cliquer un bloc** ouvre sa fiche : titre, date, heures, lieu, petite explication, couleur (n'importe quel HEX), répétition chaque semaine, privé.
   - `Ctrl + Z` annule, `Ctrl + S` enregistre, `N` crée un bloc, `←` `→` changent de semaine, `T` revient à aujourd'hui.
3. **Enregistrer** écrit les fichiers dans le dossier. **Publier en ligne** les envoie sur GitHub : le site est à jour 1 à 2 minutes après.

## Événements privés

Si « Privé » est coché, le public voit seulement un créneau « Occupé », sans titre, lieu ni explication.
Le détail reste dans `agenda.local.js`, qui ne quitte jamais ton PC (il est dans `.gitignore`).
Seul `agenda.js`, qui contient la version publique, est envoyé en ligne.

Attention : tout ce qui n'est pas privé est lisible par n'importe qui qui a le lien.

## Première installation sur un nouveau PC

```
git clone https://github.com/ultra-iridescent/planning.github.io.git
```

Puis double-clic sur `Ouvrir-admin.bat`. Comme `agenda.local.js` n'existe pas encore sur ce PC, les détails des événements privés n'y apparaissent pas : seule la version publique est chargée.
