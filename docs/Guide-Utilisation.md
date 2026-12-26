# FMEA Risk Manager v4.1 — Guide d'utilisation

## Rôles
| Rôle | Droits |
|---|---|
| Administrateur | Tout : utilisateurs et leurs projets imposés, seuils IPR, entreprise (nom + logo), tous les projets, actions |
| Éditeur | Projets, lignes, actions, import / export |
| Lecteur | Consultation et export uniquement |

L'administrateur crée les comptes dans *Utilisateurs & réglages*. Mots de passe hachés, jamais en clair.

## Projets imposés par utilisateur (v4.3)
Comme les lignes imposées de Factory Dashboard : chaque éditeur ou lecteur est **imposé sur un ou plusieurs projets FMEA précis**, choisis par l'administrateur (cases à cocher *Projets FMEA imposés* dans la fiche utilisateur).
- **Éditeur imposé** : ne voit, ne modifie, n'exporte et n'extrait le plan que de ses projets imposés. Un projet qu'il crée lui est imposé automatiquement. Il ne peut ni voir ni toucher les autres projets (le serveur les préserve et refuse les exports hors périmètre, 403).
- **Lecteur imposé** : lecture seule, uniquement sur ses projets imposés (export autorisé sur ces projets).
- **Administrateur** : voit tout, affecte et réaffecte les projets à tout moment.
- Tableau de bord, actions correctives et liste des projets sont filtrés par le périmètre de l'utilisateur connecté. Sans aucun projet imposé, l'utilisateur voit un message l'invitant à demander une affectation.
- Migration v4.2 → v4.3 sans perte : les comptes existants gardent accès à tous les projets existants ; l'administrateur restreint ensuite chacun.

## Pages
- **Tableau de bord** : KPI (projets, modes de défaillance, risques critiques, actions en retard, IPR moyen), Pareto des IPR, répartition par zone, risques prioritaires avant → après action.
- **Projets FMEA** : projets multiples des 8 types (Design, Process, System, Machine, Software, Service, Safety, Maintenance), filtre par type, équipe, révision, description. Cliquez un projet pour ouvrir sa table.
- **Table FMEA** : zone, processus, mode de défaillance, effet, gravité, cause, fréquence, contrôles actuels, détection. **IPR = G × F × D**, calculé automatiquement, coloré selon les seuils (défaut : jaune dès 80, rouge dès 160, réglables par l'administrateur). Recherche, filtres zone et niveau de risque.
- **Guides de cotation** : échelles Gravité / Fréquence / Détection de 1 à 10 avec descriptions, FR/EN. Dans les formulaires, choisissez la note par sa description.
- **Actions correctives** : par ligne, responsable, échéance, statut À faire / En cours / Terminée, nouvelle cotation après action, comparaison IPR avant/après. Filtre **En retard** et badge d'alerte dans le menu.
- **Langue** : bascule Français / English complète, mémorisée par poste.

## Plan généré (règle de Kamel)
Chaque AMDEC génère son document : Plan de Surveillance pour Process, Plan de Validation et de Surveillance pour Design, Plan de Prévention pour Safety, Plan de Maintenance Préventive pour Maintenance, etc. (voir tableau des types). Le bouton d'extraction, libellé selon le type, reste **désactivé** tant que l'AMDEC est incomplète, avec la liste précise des manques et une barre de progression. Activation quand : au moins une ligne ; chaque ligne renseignée (zone, processus, mode de défaillance, effet, cause, contrôles actuels, cotations G/F/D) ; chaque ligne critique (IPR ≥ seuil rouge ou gravité ≥ 9) porte une action corrective avec responsable et échéance.

Le plan généré, ligne par ligne : étape processus, équipement, caractéristique à surveiller (classe **CC** si gravité ≥ 9, **SC** si IPR critique), spécification/tolérance, méthode de contrôle, fréquence et échantillon selon le risque, responsable, plan de réaction, lien ligne AMDEC et IPR. Tous les champs sont modifiables et sauvegardés par projet, exportables **Excel et PDF**. Le serveur refuse aussi l'export tant que l'AMDEC est incomplète.

Le projet de démonstration est volontairement incomplet (échéance manquante ligne 1, action manquante ligne 4) : complétez ces deux points pour activer le bouton.

## Types de FMEA (v3)
Huit types, chacun avec ses libellés de colonnes, ses lignes d'exemple et son document généré :

| Type | Colonnes adaptées | Document généré quand l'AMDEC est complète |
|---|---|---|
| **Design (DFMEA)** | Produit / Sous-ensemble, Fonction / Exigence, contrôles de conception | Plan de Validation et de Surveillance |
| **Process (PFMEA)** | Zone / Atelier, Étape processus / Caractéristique | Plan de Surveillance |
| **System FMEA** | Système / Sous-système, Fonction / Interface | Plan de Validation Système |
| **Machine / Equipment** | Machine / Équipement, Composant / Fonction, protections | Plan de Surveillance Machine |
| **Software** | Module, Fonction / Cas d'utilisation, tests actuels | Plan de Validation Logicielle |
| **Service** | Service / Point de contact, Étape du service / Prestation | Plan de Surveillance du Service |
| **Safety** | Zone / Poste, Activité / Danger, événement dangereux, prévention | Plan de Prévention et de Surveillance |
| **Maintenance** | Équipement / Zone, Composant / Tâche, usure | Plan de Maintenance Préventive |

À la création d'un projet, choisissez le type (la description et le document généré s'affichent) et gardez la case **« Démarrer avec les lignes d'exemple du type »** pour partir du gabarit. La page Projets se filtre par type. Au premier démarrage, un projet d'exemple par type est fourni. Les anciens projets « Produit » deviennent automatiquement **Design (DFMEA)**, sans perte de données. À l'import Excel, choisissez le type du nouveau projet.

## Entreprise et logo (v4, administrateur seulement)
Dans *Utilisateurs & réglages*, panneau **Entreprise (en-tête des exports)** : saisissez le nom de l'entreprise, choisissez le logo (**PNG ou JPG, 1,5 Mo maximum**), vérifiez l'aperçu, puis **Enregistrer l'entreprise**. Le bouton **Retirer le logo** enlève le logo (pensez à enregistrer ensuite). Seul l'administrateur peut modifier ces paramètres ; ils sont conservés dans la base locale et repris automatiquement dans tous les exports.

## Import / Export
- Import `.xls`, `.xlsx`, `.csv` : l'en-tête FMEA FR ou EN est reconnu (y compris fonction/exigence, composant, module, danger…) ; choisissez le type du nouveau projet, ou ajoutez au projet ouvert.
- **Export Excel mis en page (v4)**, FMEA et Plan de Surveillance, dans la langue affichée : en-tête avec **logo et nom de l'entreprise**, titre du document, projet, type, révision, date, équipe et approbations ; tableau stylé (thème ambre/navy, bordures, lignes alternées), **IPR colorés** selon les seuils (vert/jaune/rouge), classes **CC** (rouge) et **SC** (ambre) en évidence, gravité ≥ 9 signalée, largeurs de colonnes adaptées, retour à la ligne automatique, volets gelés sous l'en-tête du tableau, filtres activés, impression **paysage A3 ajustée en largeur** avec ligne d'en-tête répétée et pied de page (document, projet, révision, date, page). Exemples fournis dans le pack : `Exemple-FMEA-Export.xlsx` et `Exemple-Plan-de-Surveillance.xlsx` (logo fictif « Atelier Démo Industrie »).
- Export PDF A4 paysage (synthèse) : bandeau aux couleurs du thème avec le nom de l'entreprise, pied de page avec pagination. Le logo image est intégré aux exports Excel ; en PDF, le nom de l'entreprise apparaît dans le bandeau.

## Sauvegarde
- Base locale : `data\fmea.json` dans le dossier d'installation.
- Sauvegarde automatique quotidienne dans `data\backups\` (14 derniers jours).
- Copiez régulièrement le dossier `data\` sur un support externe.

## Dépannage
- **Page inaccessible** : le raccourci a-t-il été lancé ? Le serveur tourne-t-il sur le PC hôte ? Essayez http://localhost:4410/ sur le PC hôte.
- **Autre poste bloqué** : même réseau ? Pare-feu Windows : autoriser le port 4410 en réseau privé. Vérifiez l'IP avec `ipconfig`.
- **Node.js introuvable** : installez Node.js LTS depuis https://nodejs.org, puis relancez le raccourci.
- **Mot de passe oublié** : l'administrateur réinitialise les comptes dans *Utilisateurs & réglages* ; gardez toujours un compte admin de secours.
- **Import refusé** : le fichier doit contenir un en-tête FMEA reconnaissable (FR ou EN).

## Limites
- Le PC hôte doit rester allumé pour l'accès réseau.
- Le PDF est une synthèse sans logo image (nom de l'entreprise dans le bandeau) ; l'Excel contient toutes les colonnes et le logo.
- Les spécifications du Plan de Surveillance démarrent à définir : à renseigner avant diffusion.
