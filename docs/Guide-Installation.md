# FMEA Risk Manager v4.3 — Guide d'installation

Application locale AMDEC/FMEA, français et anglais uniquement. Elle tourne sur un PC Windows de l'usine et s'utilise depuis le navigateur, sur le réseau local. Aucun abonnement, données dans l'usine.

## Prérequis
- Windows 10/11
- Node.js LTS depuis https://nodejs.org (installer une seule fois si absent)

## Installation pas à pas
1. Décompressez `1-FMEA-Risk-Manager-v4.3.zip`.
2. Ouvrez le dossier décompressé, puis le dossier `installer`.
3. Double-cliquez **`INSTALLER.bat`**. Si Windows demande une autorisation, acceptez.
4. L'application s'installe dans `%LOCALAPPDATA%\FMEA-Risk-Manager`, avec un raccourci **FMEA Risk Manager** sur le Bureau et dans le menu Démarrer. Une règle pare-feu port **4410** (réseau privé) est ajoutée si vos droits le permettent.
5. Lancez le raccourci du Bureau : le serveur démarre **en arrière-plan, sans fenêtre Node dans la barre des tâches**, et le navigateur s'ouvre sur **http://localhost:4410/**. Raccourci **« FMEA Risk Manager - Arreter »** sur le Bureau pour arrêter le serveur proprement.
6. Première connexion : utilisateur **`admin`**, mot de passe **`admin123`**.
7. **Changez immédiatement ce mot de passe** dans *Utilisateurs & réglages*.

## Accès depuis un autre poste
Le PC hôte doit rester allumé et le serveur lancé. Depuis un autre poste du même réseau local : `http://ADRESSE-IP-DU-PC:4410/` (exemple : `http://192.168.1.50:4410/`). Pour trouver l'IP : sur le PC hôte, invite de commandes, tapez `ipconfig` et lisez l'adresse IPv4.

## Mise à jour (v4 → v4.3 : correctif du bouton *Utilisateurs & réglages*)
1. Fermez l'application (fenêtre du serveur) si elle tourne.
2. Décompressez `1-FMEA-Risk-Manager-v4.3.zip` et relancez `installer\INSTALLER.bat` : seuls `server.js` et `index.html` sont remplacés, vos données (`data\fmea.json` : projets, utilisateurs, entreprise, logo) ne sont jamais écrasées.
3. Relancez le raccourci Bureau (aucune fenêtre Node), puis faites **Ctrl+F5** dans le navigateur pour vider l'ancienne page en cache.

## Démarrage automatique avec Windows (optionnel)
L'installateur pose la question pendant l'installation. Répondez **O** pour que le serveur démarre tout seul à l'ouverture de session, en arrière-plan et sans ouvrir le navigateur ; **N** pour retirer ce démarrage automatique. Vous pouvez aussi vérifier dans le dossier Démarrage : **Win+R**, tapez `shell:startup`.

## Désinstallation
Supprimez les raccourcis et le dossier `%LOCALAPPDATA%\FMEA-Risk-Manager` (après sauvegarde de `data\` si besoin).
