# FMEA Risk Manager

**FR** — Application locale d'analyse des modes de défaillance (AMDEC / FMEA) pour l'usine, en français et en anglais. Zéro dépendance, serveur Node.js intégré, données locales.

**EN** — Local factory FMEA (Failure Mode and Effects Analysis) application, French/English. Zero dependencies, built-in Node.js server, local data.

## Fonctionnalités / Features

- **8 types de FMEA** : Design (DFMEA), Process (PFMEA), System, Machine/Equipment, Software, Service, Safety, Maintenance — chacun avec ses colonnes et exemples adaptés.
- **IPR / RPN = Gravité × Fréquence × Détection**, calculé et coloré automatiquement (seuils réglables, défaut jaune 80 / rouge 160).
- **Guides de cotation** S/O/D intégrés, choix par description FR/EN.
- **Actions correctives** : responsable, échéance, statut, alerte retard, comparaison IPR avant/après.
- **Plan généré par AMDEC** : chaque AMDEC complète génère son document (Plan de Surveillance, Plan de Validation, Plan de Prévention, Plan de Maintenance Préventive…). Le bouton d'extraction reste **désactivé** tant que les données sont incomplètes, avec la liste précise des manques.
- **Utilisateurs imposés** : chaque éditeur/lecteur ne voit et ne travaille que sur les projets FMEA que l'administrateur lui affecte.
- **Import Excel** (.xls/.xlsx/.csv) et **export Excel/PDF** mis en page professionnellement, avec nom et logo de l'entreprise.
- Tableau de bord risques : KPI, Pareto des IPR, répartition par zone, actions en retard.
- Comptes et rôles (admin / éditeur / lecteur), mots de passe hachés, sauvegarde locale quotidienne.

## Installation

Prérequis : [Node.js LTS](https://nodejs.org) sur le PC hôte.

1. Téléchargez le dépôt (Code → Download ZIP) ou clonez-le.
2. Double-cliquez `installer/INSTALLER.bat`.
3. Le navigateur s'ouvre sur `http://localhost:4410/` — connexion `admin` / `admin123`, **à changer dès la première connexion**.
4. Depuis un autre poste du réseau local : `http://IP-DU-PC:4410/`.

Le serveur tourne en arrière-plan sans fenêtre. Raccourci « FMEA Risk Manager - Arreter » sur le Bureau pour l'arrêter proprement. Mise à jour : relancer l'installateur, le dossier `data/` n'est jamais touché.

Guides complets : [docs/Guide-Installation.md](docs/Guide-Installation.md) · [docs/Guide-Utilisation.md](docs/Guide-Utilisation.md)

## Structure

```
app/        serveur Node.js + interface (aucune dépendance)
installer/  installateur Windows
docs/       guides installation et utilisation (FR)
```

## Licence

MIT — voir [LICENSE](LICENSE). Par Kamel Fredj.
