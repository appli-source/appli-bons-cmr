# Appli chargeurs « Bons CMR » – installation et gestion

L'appli a deux morceaux, tous deux gratuits :
- **le serveur** : un Google Sheet « Appli chargeurs CMR » avec un petit script, dans le Drive appli@sbforets.fr. Il vérifie les mots de passe et dépose les photos dans « - Reception / A TRAITER » ;
- **l'appli** : le dossier `site` du dépôt GitHub, publié gratuitement par Netlify. Les chargeurs l'ouvrent depuis un lien et l'ajoutent à leur écran d'accueil.

Comptez 20 minutes, une seule fois.

## 1. Le serveur (Google Sheet)

1. Connecté en **appli@sbforets.fr**, créez un Google Sheet vide nommé **Appli chargeurs CMR** (n'importe où dans ce Drive).
2. Menu **Extensions > Apps Script**. Effacez le contenu, collez tout le fichier `serveur/Code.gs`, puis cliquez sur la disquette (Enregistrer).
3. En haut, choisissez la fonction **installer** puis **Exécuter**. Google demande l'autorisation : acceptez (« Paramètres avancés > Accéder au projet » si un avertissement apparaît, c'est normal pour votre propre script).
4. **Déployer > Nouveau déploiement** > roue dentée > **Application Web** :
   - Exécuter en tant que : **Moi (appli@sbforets.fr)**
   - Qui a accès : **Tout le monde**
   - Cliquez sur **Déployer** et **copiez l'URL** qui se termine par `/exec`.

« Tout le monde » veut dire que l'appli peut joindre le serveur sans compte Google. Le serveur refuse tout envoi sans identifiant et mot de passe valides.

Rechargez le Google Sheet : le menu **Appli chargeurs** apparaît, avec les onglets Chargeurs, Chantiers, Destinations et Journal.

## 2. L'appli (Netlify relié au dépôt GitHub)

1. Dans le dépôt GitHub `appli-bons-cmr`, ouvrez `site/config.js`, cliquez sur le crayon, remplacez `COLLER_ICI_L_URL_EXEC` par l'URL `/exec` copiée (en gardant les apostrophes), puis *Commit changes*.
2. Sur **app.netlify.com**, connectez-vous avec votre compte GitHub (gratuit), puis *Add new project > Import an existing project > GitHub* et choisissez `appli-bons-cmr`. Laissez les réglages proposés (le fichier `netlify.toml` dit déjà de publier le dossier `site`) et cliquez sur *Deploy*.
3. Netlify donne une adresse du type `https://xxxx.netlify.app`. Dans *Project configuration > Change project name*, mettez par ex. `bons-sbforets` → `https://bons-sbforets.netlify.app`. C'est ce lien que vous envoyez aux chargeurs.

Ensuite, chaque modification poussée sur GitHub est mise en ligne toute seule en une minute environ.

## 3. Gérer les chargeurs (dans le Google Sheet)

- **Ajouter** : menu *Appli chargeurs > Ajouter un chargeur*. Saisissez un identifiant (ex. `martin`) et le nom affiché (ex. `Transports Martin`). Un mot de passe de 8 caractères est généré et affiché **une seule fois** : envoyez-le au chargeur par SMS avec le lien.
- **Révoquer** : décochez la case **Actif** de sa ligne (ou menu *Révoquer un chargeur*). Effet immédiat : plus aucune photo acceptée, même celles en attente sur son téléphone. Recochez pour réactiver.
- **Mot de passe oublié** : menu *Nouveau mot de passe pour un chargeur*. L'ancien ne marche plus.
- Les colonnes *Dernier envoi* et *Nb photos* montrent qui utilise l'appli. Ne touchez pas aux colonnes masquées.

## 4. Chantiers et destinations (facultatif mais utile)

- Onglet **Chantiers** : code (ex. `2704-3JF6`), nom, latitude, longitude (clic droit sur Google Maps pour les copier), Actif (FAUX pour masquer un chantier fini). L'appli propose les 4 chantiers les plus proches du chargeur.
- Onglet **Destinations** : une par ligne (Unilin, IDE Woods, PGS Demey…).
- Les téléphones récupèrent la liste à chaque envoi réussi et la gardent pour le hors réseau.

## 5. Côté chargeur

1. Ouvrir le lien, se connecter (il faut du réseau la première fois seulement ; la connexion dure 6 mois).
2. **Android/Chrome** : menu ⋮ > *Ajouter à l'écran d'accueil*. **iPhone/Safari** : bouton Partager > *Sur l'écran d'accueil*.
3. Photographier le bon, choisir chantier, pile, destination si besoin, **Envoyer**.
4. Hors réseau, les photos attendent sur le téléphone. Elles partent toutes seules quand le réseau revient **et que l'appli est ouverte** (il suffit de la rouvrir une fois en zone couverte).

## Ce que reçoit SB Forêts

- Photo en haute définition (3000 pixels de grand côté, ~0,5 à 1,5 Mo) dans **- Reception / A TRAITER**.
- Nom du fichier : `2026-12-17_1530_martin_2704-3JF6_P12_xxxx.jpg` (date, chargeur, chantier, pile).
- Description du fichier Drive : chargeur, date de prise, chantier, pile, destination, GPS, commentaire.
- Une ligne par photo dans l'onglet **Journal**, avec le lien.
