# Publier une version

## Une fois pour toutes

1. **Rendre le dépôt public** : GitHub → Settings → General → Danger Zone → Change visibility.
2. **Signature Firefox (recommandé)** : Firefox n'installe durablement que des extensions signées par
   Mozilla. La signature « unlisted » est gratuite et ne publie rien sur addons.mozilla.org.
   1. Créer un compte sur https://addons.mozilla.org/ (bouton « Se connecter »).
   2. Ouvrir https://addons.mozilla.org/developers/addon/api/key/ et générer des identifiants
      (« JWT issuer » et « JWT secret »).
   3. Dans GitHub → Settings → Secrets and variables → Actions, créer les secrets
      `AMO_JWT_ISSUER` et `AMO_JWT_SECRET`.

   Sans ces secrets, la release contient un `.xpi` non signé, utilisable seulement en module temporaire.

## À chaque version

1. Mettre à jour `version` dans `package.json` (ex. `0.5.0`) et pousser sur `main`.
2. Sur GitHub : onglet **Actions** → **Publier** → **Run workflow** (branche `main`).
   Ou, en ligne de commande : `git tag v0.5.0 && git push origin v0.5.0`.
3. L'action « Publier » lance les tests, construit les deux extensions, signe celle de Firefox,
   et crée la release avec les deux fichiers.

Mozilla refuse de signer deux fois le même numéro de version : toujours l'augmenter.

## Chrome Web Store (facultatif)

Pour une installation d'un clic dans Chrome, il faut publier sur le Chrome Web Store : compte
développeur (frais uniques de 5 $), puis envoi du fichier `a11y-checker-chrome-X.Y.Z.zip` et
examen par Google. Firefox peut aussi être publié en « listed » sur addons.mozilla.org, gratuitement.
