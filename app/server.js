'use strict';
/* FMEA Risk Manager v4 — serveur local (aucune dépendance, Node >= 18)
   Données dans data/fmea.json, sauvegardes quotidiennes dans data/backups. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4410);
const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'fmea.json');

const uid = () => crypto.randomBytes(8).toString('hex');
const hashPw = (pw, salt) => crypto.createHash('sha256').update(salt + ':' + pw).digest('hex');
function makeUser(username, password, role, displayName) {
  const salt = crypto.randomBytes(8).toString('hex');
  return { id: uid(), username, salt, passHash: hashPw(password, salt), role, displayName: displayName || username, projectIds: [] };
}

/* ---------- Types FMEA (v3) : gabarits par type ----------
   Chaque type adapte les libellés de colonnes et le document généré
   (plan de surveillance / validation / prévention / maintenance). */
const L = (fr, en) => ({ fr, en });
const FMEA_TYPES = {
  design: { code: 'DFMEA',
    name: L('Design (DFMEA)', 'Design (DFMEA)'),
    desc: L('Conception du produit avant fabrication : fonctions, exigences, mécanismes de défaillance.',
            'Product design before manufacturing: functions, requirements, failure mechanisms.'),
    cols: { zone: L('Produit / Sous-ensemble', 'Product / Sub-assembly'),
      process: L('Fonction / Exigence', 'Function / Requirement'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet client / système', 'Customer / System Effect'),
      cause: L('Cause / Mécanisme', 'Cause / Mechanism'),
      controls: L('Contrôles de conception actuels', 'Current Design Controls') },
    plan: { title: L('Plan de Validation et de Surveillance', 'Design Validation & Control Plan'),
      short: L('Validation', 'Validation'),
      extract: L('Extraire le Plan de Validation et de Surveillance', 'Extract Design Validation & Control Plan'),
      step: L('Fonction / Exigence', 'Function / Requirement'), equipment: L('Prototype / Moyen d’essai', 'Prototype / Test Means'),
      characteristic: L('Caractéristique à valider', 'Characteristic to Validate'),
      spec: L('Critère d’acceptation / Tolérance', 'Acceptance Criterion / Tolerance'),
      method: L('Méthode de validation / contrôle', 'Validation / Control Method'),
      ref: L('Référence pièce', 'Part Number'), refName: L('Désignation pièce', 'Part Name'),
      customer: L('Client', 'Customer'), supplier: L('Fournisseur / Bureau d’études', 'Supplier / Engineering'),
      phase: L('Conception / Prototype', 'Design / Prototype'),
      freq: { red: L('Validation 100 % avant gel de conception', '100% validation before design freeze'),
        yellow: L('Essais renforcés sur prototypes', 'Reinforced prototype testing'),
        green: L('Revue de conception périodique', 'Periodic design review') },
      sample: { red: L('Tous prototypes', 'All prototypes'), yellow: L('5 prototypes', '5 prototypes'), green: L('3 prototypes', '3 prototypes') },
      reaction: L('Bloquer le gel de conception, corriger la conception, revalider',
                  'Block design freeze, fix the design, revalidate') } },
  process: { code: 'PFMEA',
    name: L('Process (PFMEA)', 'Process (PFMEA)'),
    desc: L('Processus de fabrication et d’assemblage : étapes, caractéristiques, contrôles en production.',
            'Manufacturing and assembly process: steps, characteristics, production controls.'),
    cols: { zone: L('Zone / Atelier', 'Zone / Workshop'),
      process: L('Étape processus / Caractéristique', 'Process Step / Characteristic'),
      failure: L('Mode de défaillance', 'Failure Mode'), effect: L('Effet', 'Effect'),
      cause: L('Cause', 'Cause'), controls: L('Contrôles processus actuels', 'Current Process Controls') },
    plan: { title: L('Plan de Surveillance', 'Control Plan'), short: L('Surveillance', 'Control Plan'),
      extract: L('Extraire le Plan de Surveillance', 'Extract Control Plan'),
      step: L('Étape processus', 'Process Step'), equipment: L('Équipement', 'Equipment'),
      characteristic: L('Caractéristique à surveiller', 'Characteristic to Monitor'),
      spec: L('Spécification / Tolérance', 'Specification / Tolerance'),
      method: L('Méthode de contrôle', 'Control Method'),
      ref: L('Référence pièce', 'Part Number'), refName: L('Désignation pièce', 'Part Name'),
      customer: L('Client', 'Customer'), supplier: L('Fournisseur / Usine', 'Supplier / Plant'),
      phase: L('Production', 'Production'),
      freq: { red: L('100 % — chaque pièce', '100% — every part'),
        yellow: L('Échantillonnage renforcé — 1 fois par équipe', 'Reinforced sampling — once per shift'),
        green: L('Échantillonnage — 1 fois par jour', 'Sampling — once per day') },
      sample: { red: L('100 %', '100%'), yellow: L('5 pièces', '5 parts'), green: L('5 pièces', '5 parts') },
      reaction: L("Arrêter, isoler les pièces suspectes, alerter le chef d'équipe, ouvrir une action corrective",
                  'Stop, segregate suspect parts, alert the team leader, open corrective action') } },
  system: { code: 'SFMEA',
    name: L('System FMEA', 'System FMEA'),
    desc: L('Système complet et interactions entre sous-systèmes et interfaces.',
            'Complete system and interactions between subsystems and interfaces.'),
    cols: { zone: L('Système / Sous-système', 'System / Subsystem'),
      process: L('Fonction / Interface', 'Function / Interface'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet système', 'System Effect'),
      cause: L('Cause / Interaction', 'Cause / Interaction'),
      controls: L('Contrôles système actuels', 'Current System Controls') },
    plan: { title: L('Plan de Validation Système', 'System Validation Plan'), short: L('Validation système', 'System Validation'),
      extract: L('Extraire le Plan de Validation Système', 'Extract System Validation Plan'),
      step: L('Fonction / Interface', 'Function / Interface'), equipment: L('Banc / Moyen d’intégration', 'Bench / Integration Means'),
      characteristic: L('Exigence système à vérifier', 'System Requirement to Verify'),
      spec: L('Critère d’acceptation', 'Acceptance Criterion'),
      method: L('Méthode d’essai / revue', 'Test / Review Method'),
      ref: L('Référence système', 'System Reference'), refName: L('Désignation système', 'System Name'),
      customer: L('Client / Utilisateur', 'Customer / User'), supplier: L('Fournisseur / Intégrateur', 'Supplier / Integrator'),
      phase: L('Intégration / Validation', 'Integration / Validation'),
      freq: { red: L('Essai système complet à chaque évolution', 'Full system test at every change'),
        yellow: L('Essais d’interface renforcés', 'Reinforced interface testing'),
        green: L('Revue système périodique', 'Periodic system review') },
      sample: { red: L('Système complet', 'Complete system'), yellow: L('Interfaces critiques', 'Critical interfaces'), green: L('Échantillon d’interfaces', 'Interface sample') },
      reaction: L('Bloquer la livraison système, analyser l’interface, revalider',
                  'Block system delivery, analyse the interface, revalidate') } },
  machine: { code: 'MFMEA',
    name: L('Machine / Equipment FMEA', 'Machine / Equipment FMEA'),
    desc: L('Machine et équipements : composants, fonctions, protections et disponibilité.',
            'Machine and equipment: components, functions, safeguards and availability.'),
    cols: { zone: L('Machine / Équipement', 'Machine / Equipment'),
      process: L('Composant / Fonction', 'Component / Function'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet production / sécurité', 'Production / Safety Effect'),
      cause: L('Cause', 'Cause'),
      controls: L('Contrôles / Protections actuels', 'Current Controls / Safeguards') },
    plan: { title: L('Plan de Surveillance Machine', 'Machine Control Plan'), short: L('Surveillance machine', 'Machine Control'),
      extract: L('Extraire le Plan de Surveillance Machine', 'Extract Machine Control Plan'),
      step: L('Composant / Fonction', 'Component / Function'), equipment: L('Machine / Équipement', 'Machine / Equipment'),
      characteristic: L('Paramètre à surveiller', 'Parameter to Monitor'),
      spec: L('Seuil / Tolérance', 'Threshold / Tolerance'),
      method: L('Méthode de contrôle / protection', 'Control / Safeguard Method'),
      ref: L('Référence machine', 'Machine Reference'), refName: L('Désignation machine', 'Machine Name'),
      customer: L('Atelier utilisateur', 'User Workshop'), supplier: L('Fournisseur / Maintenance', 'Supplier / Maintenance'),
      phase: L('Exploitation', 'Operation'),
      freq: { red: L('Surveillance continue / chaque cycle', 'Continuous / every cycle'),
        yellow: L('Contrôle à chaque équipe', 'Check every shift'),
        green: L('Contrôle hebdomadaire', 'Weekly check') },
      sample: { red: L('100 % des cycles', '100% of cycles'), yellow: L('1 contrôle / équipe', '1 check / shift'), green: L('1 contrôle / semaine', '1 check / week') },
      reaction: L('Arrêter la machine en sécurité, consigner, alerter la maintenance',
                  'Stop the machine safely, lock out, alert maintenance') } },
  software: { code: 'SW-FMEA',
    name: L('Software FMEA', 'Software FMEA'),
    desc: L('Logiciel : modules, fonctions, cas d’utilisation, données et interfaces.',
            'Software: modules, functions, use cases, data and interfaces.'),
    cols: { zone: L('Module / Composant logiciel', 'Module / Software Component'),
      process: L('Fonction / Cas d’utilisation', 'Function / Use Case'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet utilisateur / données', 'User / Data Effect'),
      cause: L('Cause', 'Cause'),
      controls: L('Tests / Contrôles actuels', 'Current Tests / Controls') },
    plan: { title: L('Plan de Validation Logicielle', 'Software Validation Plan'), short: L('Validation logicielle', 'Software Validation'),
      extract: L('Extraire le Plan de Validation Logicielle', 'Extract Software Validation Plan'),
      step: L('Module / Fonction', 'Module / Function'), equipment: L('Environnement de test', 'Test Environment'),
      characteristic: L('Exigence à vérifier', 'Requirement to Verify'),
      spec: L('Critère d’acceptation', 'Acceptance Criterion'),
      method: L('Test / Revue', 'Test / Review'),
      ref: L('Référence / Version', 'Reference / Version'), refName: L('Application / Module', 'Application / Module'),
      customer: L('Utilisateurs', 'Users'), supplier: L('Équipe de développement', 'Development Team'),
      phase: L('Développement / Recette', 'Development / Acceptance'),
      freq: { red: L('Tests automatisés à chaque version', 'Automated tests at every release'),
        yellow: L('Non-régression renforcée par version', 'Reinforced regression per release'),
        green: L('Tests périodiques', 'Periodic testing') },
      sample: { red: L('100 % des cas critiques', '100% of critical cases'), yellow: L('Cas critiques + échantillon', 'Critical cases + sample'), green: L('Échantillon de cas', 'Case sample') },
      reaction: L('Bloquer la mise en production, corriger, rejouer la non-régression',
                  'Block release, fix, rerun regression tests') } },
  service: { code: 'SV-FMEA',
    name: L('Service FMEA', 'Service FMEA'),
    desc: L('Services et relation client : étapes de prestation, points de contact, délais.',
            'Services and customer relationship: service steps, touchpoints, lead times.'),
    cols: { zone: L('Service / Point de contact', 'Service / Touchpoint'),
      process: L('Étape du service / Prestation', 'Service Step / Deliverable'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet sur le client', 'Customer Effect'),
      cause: L('Cause', 'Cause'),
      controls: L('Contrôles service actuels', 'Current Service Controls') },
    plan: { title: L('Plan de Surveillance du Service', 'Service Control Plan'), short: L('Surveillance service', 'Service Control'),
      extract: L('Extraire le Plan de Surveillance du Service', 'Extract Service Control Plan'),
      step: L('Étape du service', 'Service Step'), equipment: L('Outil / Canal', 'Tool / Channel'),
      characteristic: L('Engagement à surveiller', 'Commitment to Monitor'),
      spec: L('Niveau de service cible', 'Target Service Level'),
      method: L('Méthode de suivi', 'Monitoring Method'),
      ref: L('Référence service', 'Service Reference'), refName: L('Désignation service', 'Service Name'),
      customer: L('Client', 'Customer'), supplier: L('Prestataire / Service', 'Provider / Department'),
      phase: L('Exploitation du service', 'Service Operation'),
      freq: { red: L('Suivi en temps réel / chaque dossier', 'Real-time / every case'),
        yellow: L('Revue quotidienne des dossiers', 'Daily case review'),
        green: L('Revue hebdomadaire', 'Weekly review') },
      sample: { red: L('100 % des dossiers', '100% of cases'), yellow: L('Dossiers à risque', 'At-risk cases'), green: L('Échantillon de dossiers', 'Case sample') },
      reaction: L('Escalader, informer le client, rattraper le délai, ouvrir une action',
                  'Escalate, inform the customer, recover the delay, open an action') } },
  safety: { code: 'SAF-FMEA',
    name: L('Safety FMEA', 'Safety FMEA'),
    desc: L('Sécurité des personnes : dangers, événements dangereux, mesures de prévention.',
            'People safety: hazards, hazardous events, prevention measures.'),
    cols: { zone: L('Zone / Poste de travail', 'Zone / Workstation'),
      process: L('Activité / Danger', 'Activity / Hazard'),
      failure: L('Événement dangereux', 'Hazardous Event'),
      effect: L('Conséquence / Blessure', 'Consequence / Injury'),
      cause: L('Cause', 'Cause'),
      controls: L('Mesures de prévention actuelles', 'Current Prevention Measures') },
    plan: { title: L('Plan de Prévention et de Surveillance', 'Safety Prevention & Control Plan'),
      short: L('Prévention', 'Prevention'),
      extract: L('Extraire le Plan de Prévention et de Surveillance', 'Extract Safety Prevention & Control Plan'),
      step: L('Activité / Danger', 'Activity / Hazard'), equipment: L('Équipement / Protection', 'Equipment / Protection'),
      characteristic: L('Mesure / Paramètre de sécurité', 'Safety Measure / Parameter'),
      spec: L('Exigence de sécurité', 'Safety Requirement'),
      method: L('Méthode de vérification', 'Verification Method'),
      ref: L('Référence poste / zone', 'Workstation / Zone Reference'), refName: L('Désignation poste', 'Workstation Name'),
      customer: L('Personnel exposé', 'Exposed Personnel'), supplier: L('Responsable sécurité / Atelier', 'Safety Officer / Workshop'),
      phase: L('Exploitation', 'Operation'),
      freq: { red: L('Vérification avant chaque prise de poste', 'Check before every shift start'),
        yellow: L('Vérification quotidienne', 'Daily check'),
        green: L('Audit sécurité périodique', 'Periodic safety audit') },
      sample: { red: L('100 % des postes concernés', '100% of concerned workstations'), yellow: L('Postes à risque', 'At-risk workstations'), green: L('Échantillon de postes', 'Workstation sample') },
      reaction: L('Arrêter l’activité, sécuriser la zone, alerter le responsable sécurité',
                  'Stop the activity, secure the area, alert the safety officer') } },
  maintenance: { code: 'MT-FMEA',
    name: L('Maintenance FMEA', 'Maintenance FMEA'),
    desc: L('Maintenance : composants, tâches préventives, pièces de rechange, arrêts.',
            'Maintenance: components, preventive tasks, spare parts, downtime.'),
    cols: { zone: L('Équipement / Zone', 'Equipment / Zone'),
      process: L('Composant / Tâche de maintenance', 'Component / Maintenance Task'),
      failure: L('Mode de défaillance', 'Failure Mode'),
      effect: L('Effet disponibilité / production', 'Availability / Production Effect'),
      cause: L('Cause / Usure', 'Cause / Wear'),
      controls: L('Maintenance / Contrôles actuels', 'Current Maintenance / Controls') },
    plan: { title: L('Plan de Maintenance Préventive', 'Preventive Maintenance Plan'),
      short: L('Maintenance préventive', 'Preventive Maintenance'),
      extract: L('Extraire le Plan de Maintenance Préventive', 'Extract Preventive Maintenance Plan'),
      step: L('Composant / Tâche', 'Component / Task'), equipment: L('Équipement', 'Equipment'),
      characteristic: L('État / Paramètre à contrôler', 'Condition / Parameter to Check'),
      spec: L('Seuil d’intervention', 'Intervention Threshold'),
      method: L('Inspection / Tâche préventive', 'Inspection / Preventive Task'),
      ref: L('Référence équipement', 'Equipment Reference'), refName: L('Désignation équipement', 'Equipment Name'),
      customer: L('Production utilisatrice', 'User Production'), supplier: L('Service maintenance', 'Maintenance Department'),
      phase: L('Exploitation / Maintenance', 'Operation / Maintenance'),
      freq: { red: L('Inspection hebdomadaire ou selon compteur', 'Weekly inspection or by counter'),
        yellow: L('Inspection mensuelle', 'Monthly inspection'),
        green: L('Inspection trimestrielle', 'Quarterly inspection') },
      sample: { red: L('Tous équipements critiques', 'All critical equipment'), yellow: L('Équipements concernés', 'Concerned equipment'), green: L('Échantillon d’équipements', 'Equipment sample') },
      reaction: L('Planifier l’intervention, sécuriser la pièce de rechange, informer la production',
                  'Schedule the intervention, secure the spare part, inform production') } }
};
const TYPE_KEYS = Object.keys(FMEA_TYPES);
const normalizeType = ty => ty === 'product' ? 'design' : (FMEA_TYPES[ty] ? ty : 'process');
const typeCfg = projectOrType => FMEA_TYPES[normalizeType(
  typeof projectOrType === 'string' ? projectOrType : (projectOrType || {}).type)];
/* Exemples de lignes par type (projets de démonstration + gabarit nouveau projet) */
const EXAMPLE_ROWS = {
  design: [
    ['Boîtier', 'Étanchéité IP54', 'Infiltration d’eau par le joint', 'Court-circuit, retour client', 9,
      'Compression du joint insuffisante', 3, 'Essai pluie sur prototype', 3, [{ id: 'ex-Augmen', description: 'Augmenter compression joint + essai IP54 renforcé', owner: 'Bureau d’études', dueDate: '2027-01-15', status: 'open', newS: 9, newO: 2, newD: 2 }]],
    ['Connecteur', 'Tenue mécanique 50 N', 'Arrachement du connecteur', 'Perte de fonction', 8,
      'Verrouillage sous-dimensionné', 4, 'Calcul + essai traction', 4, []],
    ['Carte électronique', 'Dissipation thermique', 'Surchauffe composant', 'Durée de vie réduite', 6,
      'Surface de cuivre insuffisante', 4, 'Simulation thermique', 5, []]
  ],
  process: [
    ['Assemblage', 'Serrage couple', 'Couple de serrage insuffisant', 'Desserrage en service', 8,
      'Clé non étalonnée', 4, 'Contrôle couple par échantillonnage', 5, [{ id: 'ex-serrag', description: 'Étalonnage mensuel des clés', owner: 'Qualité', dueDate: '2027-01-15', status: 'open', newS: 8, newO: 2, newD: 3 }]],
    ['Assemblage', 'Pose connecteur', 'Connecteur mal encliqueté', 'Panne intermittente', 7,
      'Pas de détrompeur', 5, 'Test électrique final', 4, []],
    ['Contrôle final', 'Test fonctionnel', 'Défaut non détecté', 'Produit non conforme chez le client', 9,
      'Programme de test incomplet', 3, 'Test 100% automatisé', 3, [{ id: 'ex-Complé', description: 'Compléter programme de test + revue couverture', owner: 'Qualité', dueDate: '2027-01-15', status: 'open', newS: 9, newO: 2, newD: 2 }]]
  ],
  system: [
    ['Alimentation', 'Interface capteur → calculateur', 'Signal capteur perdu', 'Mode dégradé du système', 8,
      'Connectique / protocole instable', 3, 'Supervision diagnostic', 4, []],
    ['Commande', 'Boucle de régulation', 'Oscillation de la régulation', 'Instabilité du système', 7,
      'Paramètres PID inadaptés', 4, 'Essais d’intégration', 4, []],
    ['Communication', 'Bus de données', 'Trames corrompues', 'Données erronées', 6,
      'Perturbations CEM', 4, 'CRC + retransmission', 3, []]
  ],
  machine: [
    ['Presse 50T', 'Vérin principal', 'Fuite hydraulique', 'Arrêt machine, pollution', 7,
      'Joints usés', 4, 'Inspection visuelle hebdomadaire', 5, []],
    ['Presse 50T', 'Capteur de position', 'Signal absent', 'Cycle bloqué', 6,
      'Câble endommagé', 4, 'Autodiagnostic automate', 3, []],
    ['Four', 'Régulation température', 'Dérive de température', 'Pièces hors tolérance', 8,
      'Thermocouple vieillissant', 3, 'Étalonnage annuel', 4, []]
  ],
  software: [
    ['Authentification', 'Connexion utilisateur', 'Session non expirée', 'Accès non autorisé', 9,
      'Délai d’expiration absent', 3, 'Revue de code + tests sécurité', 4, [{ id: 'ex-Expira', description: 'Expiration session 30 min + tests sécurité', owner: 'Développement', dueDate: '2027-01-15', status: 'open', newS: 9, newO: 2, newD: 2 }]],
    ['Base de données', 'Enregistrement commande', 'Perte de données', 'Commande perdue', 8,
      'Transaction non atomique', 3, 'Tests d’intégration', 4, []],
    ['Interface', 'Saisie formulaire', 'Validation absente', 'Données incohérentes', 5,
      'Contrôles côté client seulement', 5, 'Tests unitaires', 4, []]
  ],
  service: [
    ['Accueil client', 'Prise en charge demande', 'Demande non enregistrée', 'Client sans réponse', 7,
      'Saisie manuelle oubliée', 4, 'Accusé de réception automatique', 4, []],
    ['Support', 'Délai de réponse 24 h', 'Dépassement du délai', 'Insatisfaction client', 6,
      'File d’attente non priorisée', 5, 'Revue quotidienne des tickets', 4, []],
    ['Facturation', 'Émission facture', 'Montant erroné', 'Litige client', 7,
      'Tarif non mis à jour', 3, 'Contrôle avant envoi', 4, []]
  ],
  safety: [
    ['Atelier assemblage', 'Manutention charges lourdes', 'Chute de charge', 'Blessure grave', 10,
      'Élingue usée non contrôlée', 2, 'Contrôle visuel des élingues', 5, [{ id: 'ex-Contrô', description: 'Contrôle périodique élingues + registre', owner: 'Sécurité', dueDate: '2027-01-15', status: 'open', newS: 10, newO: 1, newD: 3 }]],
    ['Poste soudure', 'Soudure à l’arc', 'Projection de particules', 'Brûlure / atteinte oculaire', 8,
      'EPI non porté', 4, 'Consigne + EPI obligatoires', 4, []],
    ['Magasin', 'Circulation chariots', 'Collision piéton', 'Blessure grave', 10,
      'Allées non séparées', 3, 'Marquage au sol', 5, [{ id: 'ex-Sépare', description: 'Séparer allées piétons / chariots', owner: 'Sécurité', dueDate: '2027-01-15', status: 'open', newS: 10, newO: 2, newD: 3 }]]
  ],
  maintenance: [
    ['Compresseur', 'Filtre à air', 'Colmatage du filtre', 'Chute de pression, arrêt ligne', 7,
      'Remplacement non planifié', 5, 'Inspection trimestrielle', 5, [{ id: 'ex-Planif', description: 'Planifier remplacement filtre + stock', owner: 'Maintenance', dueDate: '2027-01-15', status: 'open', newS: 7, newO: 2, newD: 3 }]],
    ['Convoyeur', 'Courroie d’entraînement', 'Rupture de courroie', 'Arrêt de ligne', 8,
      'Usure non surveillée', 3, 'Contrôle visuel mensuel', 5, []],
    ['Groupe froid', 'Circuit frigorifique', 'Fuite de fluide', 'Perte de froid, produit perdu', 9,
      'Raccords vieillissants', 2, 'Détection de fuite annuelle', 4, [{ id: 'ex-Rempla', description: 'Remplacer raccords + détection semestrielle', owner: 'Maintenance', dueDate: '2027-01-15', status: 'open', newS: 9, newO: 1, newD: 3 }]]
  ]
};
const EXAMPLE_PROJECT_NAMES = {
  design: 'Exemple DFMEA — Boîtier électronique / Electronic housing',
  system: 'Exemple System FMEA — Système de commande / Control system',
  machine: 'Exemple Machine FMEA — Presse / Press',
  software: 'Exemple Software FMEA — Application de gestion / Business app',
  service: 'Exemple Service FMEA — Support client / Customer support',
  safety: 'Exemple Safety FMEA — Atelier / Workshop',
  maintenance: 'Exemple Maintenance FMEA — Utilités / Utilities'
};

function seed() {
  const now = new Date().toISOString();
  const item = (zone, process, failureMode, effect, severity, cause, occurrence, controls, detection, actions) =>
    ({ id: uid(), zone, process, failureMode, effect, severity, cause, occurrence, controls, detection, actions: actions || [] });
  return {
    users: [makeUser('admin', 'admin123', 'admin', 'Administrateur')],
    settings: { thresholds: { yellow: 80, red: 160 }, company: { name: '', logo: '' } },
    projects: [{
      id: uid(), name: 'Exemple — Ligne de production / Sample production line', type: 'process',
      description: 'Projet de démonstration, à remplacer par vos analyses. / Demo project, replace with your own analyses.',
      team: ['Kamel Fredj'], revision: 'A', createdAt: now, updatedAt: now,
      items: [
        item('Assemblage', 'Serrage couple', 'Couple de serrage insuffisant', 'Desserrage en service, retour client', 8,
          'Clé dynamométrique non étalonnée', 4, 'Contrôle couple par échantillonnage', 5,
          [{ id: uid(), description: 'Étalonnage mensuel + clé à rupture contrôlée', owner: 'Qualité', dueDate: '', status: 'in_progress', newS: 8, newO: 2, newD: 3 }]),
        item('Assemblage', 'Pose connecteur', 'Connecteur mal encliqueté', 'Panne intermittente', 7,
          'Geste opérateur, pas de détrompeur', 5, 'Test électrique final', 4, []),
        item('Magasin', 'Préparation composants', 'Mauvais composant prélevé', 'Arrêt de ligne, rebut', 6,
          'Étiquettes similaires', 4, 'Contrôle visuel', 6,
          [{ id: uid(), description: 'Code-barres + pick-to-light', owner: 'Logistique', dueDate: '', status: 'open', newS: 6, newO: 2, newD: 2 }]),
        item('Contrôle final', 'Test fonctionnel', 'Défaut non détecté', 'Produit non conforme chez le client', 9,
          'Programme de test incomplet', 3, 'Test 100% automatisé', 3, []),
        item('Maintenance', 'Changement d’outil', 'Réglage incorrect après changement', 'Premières pièces hors tolérance', 5,
          'Pas de fiche de réglage à jour', 6, 'Contrôle première pièce', 4, [])
      ]
    }, ...Object.keys(EXAMPLE_PROJECT_NAMES).map(ty => ({
      id: uid(), name: EXAMPLE_PROJECT_NAMES[ty], type: ty,
      description: FMEA_TYPES[ty].desc.fr + ' / ' + FMEA_TYPES[ty].desc.en,
      team: ['Kamel Fredj'], revision: 'A', createdAt: now, updatedAt: now,
      items: EXAMPLE_ROWS[ty].map(r => item(...r))
    }))]
  };
}
let state;
try { state = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
catch { state = seed(); save(); }
/* Migration v3 sans perte : ancien type « product » -> « design » (DFMEA),
   types inconnus -> « process », structures manquantes complétées. */
(function migrate() {
  let changed = false;
  if (!state.settings || typeof state.settings !== 'object') { state.settings = {}; changed = true; }
  if (!state.settings.thresholds) { state.settings.thresholds = { yellow: 80, red: 160 }; changed = true; }
  if (!state.settings.company || typeof state.settings.company !== 'object') {
    state.settings.company = { name: '', logo: '' }; changed = true;
  }
  if (!Array.isArray(state.projects)) { state.projects = []; changed = true; }
  if (!Array.isArray(state.users)) { state.users = []; changed = true; }
  for (const u of state.users) {
    if (!Array.isArray(u.projectIds)) {
      /* Migration v4.3 sans perte : les comptes existants gardent acces a tous
         les projets existants ; l'admin restreint ensuite projet par projet. */
      u.projectIds = u.role === 'admin' ? [] : state.projects.map(p => p.id);
      changed = true;
    }
  }
  for (const p of state.projects) {
    const ty = normalizeType(p.type);
    if (ty !== p.type) { p.type = ty; changed = true; }
    if (!Array.isArray(p.items)) { p.items = []; changed = true; }
    if (!Array.isArray(p.team)) { p.team = []; changed = true; }
    for (const it of p.items) if (!Array.isArray(it.actions)) { it.actions = []; changed = true; }
  }
  if (changed) save();
})();
function save() {
  try {
    const dir = path.join(DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, 'fmea-' + new Date().toISOString().slice(0, 10) + '.json');
    if (!fs.existsSync(dest) && fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, dest);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
    while (files.length > 14) fs.unlinkSync(path.join(dir, files.shift()));
  } catch (e) { console.error('backup:', e.message); }
  fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 1));
}

const sessions = new Map(); // token -> userId
const publicUser = u => ({ id: u.id, username: u.username, role: u.role, displayName: u.displayName,
  projectIds: Array.isArray(u.projectIds) ? u.projectIds : [] });
/* Perimetre impose (v4.3) : comme les lignes imposees de Factory Dashboard.
   Admin = tous les projets. Editeur/lecteur = uniquement les projets que
   l'admin leur a imposes (projectIds), en lecture seule pour le lecteur. */
const scopeIds = u => new Set(Array.isArray(u.projectIds) ? u.projectIds : []);
const inScope = (u, projectId) => u.role === 'admin' || scopeIds(u).has(projectId);
const visibleProjects = u => u.role === 'admin' ? state.projects
  : state.projects.filter(p => scopeIds(u).has(p.id));
const validProjectIds = ids => Array.isArray(ids)
  ? [...new Set(ids.filter(id => state.projects.some(p => p.id === id)))] : [];
function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const id = sessions.get(t);
  return state.users.find(u => u.id === id) || null;
}
const canEdit = u => u && (u.role === 'admin' || u.role === 'editor');
/* Paramètres entreprise (v4) : nom + logo PNG/JPG en data URL, admin seulement.
   Le logo est intégré aux en-têtes des exports Excel (et nom en PDF). */
const LOGO_MAX_BYTES = 1500000;
function sanitizeCompany(input) {
  const c = input && typeof input === 'object' ? input : {};
  const name = String(c.name || '').trim().slice(0, 120);
  let logo = typeof c.logo === 'string' ? c.logo.trim() : '';
  if (logo) {
    const m = logo.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw new Error('logo_format');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > LOGO_MAX_BYTES) throw new Error('logo_too_large');
    const isPng = buf.length > 8 && buf.readUInt32BE(0) === 0x89504E47;
    const isJpeg = buf.length > 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    if ((m[1] === 'png' && !isPng) || (m[1] === 'jpeg' && !isJpeg)) throw new Error('logo_format');
    logo = 'data:image/' + m[1] + ';base64,' + buf.toString('base64');
  }
  return { name, logo };
}
function companyOf(company) {
  try { return sanitizeCompany(company || (state.settings && state.settings.company)); }
  catch { return { name: '', logo: '' }; }
}

/* ---------- Import Excel : .xls (BIFF8), .xlsx, .csv ---------- */
function parseCFB(buf) {
  if (buf.readUInt32LE(0) !== 0xE011CFD0) throw new Error('not OLE2');
  const secSize = 1 << buf.readUInt16LE(30), miniSize = 1 << buf.readUInt16LE(32);
  const firstDir = buf.readUInt32LE(48), miniCutoff = buf.readUInt32LE(56);
  const firstMiniFat = buf.readUInt32LE(60), firstDifat = buf.readUInt32LE(68);
  const sec = n => buf.subarray(512 + n * secSize, 512 + (n + 1) * secSize);
  const difat = [];
  for (let i = 0; i < 109; i++) { const v = buf.readUInt32LE(76 + i * 4); if (v < 0xFFFFFFFA) difat.push(v); }
  let d = firstDifat, guard = 0;
  while (d < 0xFFFFFFFA && guard++ < 100) {
    const s = sec(d), per = secSize / 4 - 1;
    for (let i = 0; i < per; i++) { const v = s.readUInt32LE(i * 4); if (v < 0xFFFFFFFA) difat.push(v); }
    d = s.readUInt32LE(per * 4);
  }
  const fat = [];
  for (const fs_ of difat) { const s = sec(fs_); for (let i = 0; i + 4 <= s.length; i += 4) fat.push(s.readUInt32LE(i)); }
  const chain = (start, table, size, base) => {
    const parts = []; let n = start, g = 0;
    while (n < 0xFFFFFFFA && g++ < 100000) { parts.push(base(n)); n = table[n]; }
    return Buffer.concat(parts);
  };
  const readRegular = (start, size) => chain(start, fat, secSize, sec).subarray(0, size);
  const dirBuf = readRegular(firstDir, 1 << 24);
  const entries = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const nameLen = dirBuf.readUInt16LE(off + 64);
    if (!nameLen) continue;
    entries.push({
      name: dirBuf.subarray(off, off + nameLen - 2).toString('utf16le'),
      type: dirBuf[off + 66], start: dirBuf.readUInt32LE(off + 116),
      size: dirBuf.readUInt32LE(off + 120)
    });
  }
  const root = entries.find(e => e.type === 5);
  let miniStream = Buffer.alloc(0), miniFat = [];
  if (root) {
    miniStream = readRegular(root.start, root.size);
    if (firstMiniFat < 0xFFFFFFFA) {
      const mf = readRegular(firstMiniFat, 1 << 24);
      for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mf.readUInt32LE(i));
    }
  }
  const streams = {};
  for (const e of entries) {
    if (e.type !== 2) continue;
    if (e.size < miniCutoff && miniFat.length) {
      streams[e.name] = chain(e.start, miniFat, miniSize,
        n => miniStream.subarray(n * miniSize, (n + 1) * miniSize)).subarray(0, e.size);
    } else streams[e.name] = readRegular(e.start, e.size);
  }
  return streams;
}
function rkValue(rk) {
  let v;
  if (rk & 2) v = (rk >> 2);
  else { const b = Buffer.alloc(8); b.writeUInt32LE(rk & 0xFFFFFFFC, 4); v = b.readDoubleLE(0); }
  return (rk & 1) ? v / 100 : v;
}
function parseBIFF(buf) {
  const sheets = []; const sst = [];
  let pos = 0, sstParts = null;
  const records = [];
  while (pos + 4 <= buf.length) {
    const id = buf.readUInt16LE(pos), len = buf.readUInt16LE(pos + 2);
    records.push({ id, data: buf.subarray(pos + 4, pos + 4 + len), offset: pos });
    pos += 4 + len;
  }
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.id === 0x0085) { // BOUNDSHEET
      const off = r.data.readUInt32LE(0), cch = r.data[6], flags = r.data[7];
      const name = flags & 1 ? r.data.subarray(8, 8 + cch * 2).toString('utf16le')
        : r.data.subarray(8, 8 + cch).toString('latin1');
      sheets.push({ name, offset: off });
    }
    if (r.id === 0x00FC) { // SST (+ CONTINUE)
      sstParts = [r.data];
      while (records[i + 1] && records[i + 1].id === 0x003C) sstParts.push(records[++i].data);
    }
  }
  if (sstParts) {
    // lecteur avec gestion des frontières CONTINUE (octet d'options en reprise de chaîne)
    let part = 0, p = 0;
    const nextByte = () => { while (part < sstParts.length && p >= sstParts[part].length) { part++; p = 0; } return part < sstParts.length ? sstParts[part][p++] : 0; };
    const readBytes = n => { const out = []; for (let k = 0; k < n; k++) out.push(nextByte()); return Buffer.from(out); };
    const u16 = () => { const b = readBytes(2); return b.readUInt16LE(0); };
    const u32 = () => { const b = readBytes(4); return b.readUInt32LE(0); };
    u32(); const unique = u32();
    for (let s = 0; s < unique; s++) {
      const cch = u16(); const flags = nextByte();
      let cRun = 0, cbExt = 0;
      if (flags & 8) cRun = u16();
      if (flags & 4) cbExt = u32();
      let uni = flags & 1, text = '';
      let remaining = cch;
      while (remaining > 0) {
        // octets disponibles dans la partie courante
        const avail = sstParts[part] ? sstParts[part].length - p : 0;
        const charBytes = uni ? 2 : 1;
        const take = Math.min(remaining, Math.floor(avail / charBytes));
        if (take > 0) {
          const raw = readBytes(take * charBytes);
          text += uni ? raw.toString('utf16le') : raw.toString('latin1');
          remaining -= take;
        }
        if (remaining > 0) { // frontière CONTINUE : nouvel octet d'options
          part++; p = 0;
          if (part >= sstParts.length) break;
          uni = nextByte() & 1;
        }
      }
      readBytes(cRun * 4 + cbExt);
      sst.push(text);
    }
  }
  const sheetRows = sheets.map(sh => {
    const rows = {};
    const put = (row, col, val) => { (rows[row] = rows[row] || {})[col] = val; };
    let lastFormula = null;
    for (const r of records) {
      if (r.offset < sh.offset) continue;
      const d = r.data;
      if (r.id === 0x000A) break; // EOF
      else if (r.id === 0x0203) put(d.readUInt16LE(0), d.readUInt16LE(2), d.readDoubleLE(6));
      else if (r.id === 0x027E) put(d.readUInt16LE(0), d.readUInt16LE(2), rkValue(d.readUInt32LE(6)));
      else if (r.id === 0x00BD) {
        const row = d.readUInt16LE(0), c0 = d.readUInt16LE(2);
        const c1 = d.readUInt16LE(d.length - 2);
        for (let c = c0; c <= c1; c++) put(row, c, rkValue(d.readUInt32LE(4 + (c - c0) * 6 + 2)));
      }
      else if (r.id === 0x00FD) put(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? '');
      else if (r.id === 0x0204) {
        const cch = d.readUInt16LE(6), flags = d[8];
        put(d.readUInt16LE(0), d.readUInt16LE(2),
          flags & 1 ? d.subarray(9, 9 + cch * 2).toString('utf16le') : d.subarray(9, 9 + cch).toString('latin1'));
      }
      else if (r.id === 0x0006) { // FORMULA
        lastFormula = [d.readUInt16LE(0), d.readUInt16LE(2)];
        const v = d.readDoubleLE(6);
        if (Number.isFinite(v)) put(lastFormula[0], lastFormula[1], v);
      }
      else if (r.id === 0x0207 && lastFormula) { // STRING result
        const cch = d.readUInt16LE(0), flags = d[2];
        put(lastFormula[0], lastFormula[1],
          flags & 1 ? d.subarray(3, 3 + cch * 2).toString('utf16le') : d.subarray(3, 3 + cch).toString('latin1'));
        lastFormula = null;
      }
    }
    return { name: sh.name, rows: Object.keys(rows).sort((a, b) => a - b).map(k => {
      const r = rows[k], max = Math.max(...Object.keys(r).map(Number));
      return Array.from({ length: max + 1 }, (_, i) => r[i] ?? '');
    }) };
  });
  return sheetRows;
}
function unzip(buf) {
  const files = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054B50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not zip');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    const method = buf.readUInt16LE(p + 10), compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const lNameLen = buf.readUInt16LE(localOff + 26), lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    files[name] = method === 8 ? zlib.inflateRawSync(comp) : Buffer.from(comp);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}
const xmlUnescape = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
function parseXLSX(buf) {
  const files = unzip(buf);
  const shared = [];
  if (files['xl/sharedStrings.xml']) {
    const xml = files['xl/sharedStrings.xml'].toString('utf8');
    for (const si of xml.match(/<si>[\s\S]*?<\/si>/g) || [])
      shared.push(xmlUnescape([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join('')));
  }
  const sheetNames = Object.keys(files).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort();
  return sheetNames.map((sn, idx) => {
    const xml = files[sn].toString('utf8'); const rows = [];
    for (const rowM of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = {};
      for (const c of rowM[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
        const attrs = c[1] || c[3] || '', inner = c[2] || '';
        const ref = (attrs.match(/r="([A-Z]+)\d+"/) || [])[1]; if (!ref) continue;
        let col = 0; for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64); col--;
        const t = (attrs.match(/t="([^"]+)"/) || [])[1];
        let val = '';
        if (t === 'inlineStr') val = xmlUnescape([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));
        else {
          const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          if (v !== undefined) val = t === 's' ? (shared[+v] ?? '') : (isNaN(+v) ? xmlUnescape(v) : +v);
        }
        cells[col] = val;
      }
      const max = Math.max(-1, ...Object.keys(cells).map(Number));
      rows.push(Array.from({ length: max + 1 }, (_, i) => cells[i] ?? ''));
    }
    return { name: 'Sheet' + (idx + 1), rows };
  });
}
function parseCSV(text) {
  const delim = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return [{ name: 'CSV', rows }];
}
const HEADER_MAP = [
  ['zone', /where|zone|area|département|departement|secteur|produit|sous-ensemble|système|systeme|machine|équipement|equipement|module|service|poste|atelier/i],
  ['process', /what\?|process|activité|activite|fonction|étape|etape|exigence|composant|interface|danger|tâche|tache|prestation|cas d'utilisation|caractéristique|caracteristique/i],
  ['failureMode', /failure mode|mode de défaillance|mode de defaillance|défaillance|defaillance|événement dangereux|evenement dangereux|hazardous event/i],
  ['effect', /effect|effet/i],
  ['severity', /severity|gravité|gravite|sévérité|severite/i],
  ['cause', /why|cause/i],
  ['occurrence', /occurrence|fréquence|frequence|probabilité|probabilite/i],
  ['controls', /control|contrôle|controle|maîtrise|maitrise|protection|prévention|prevention|test/i],
  ['detection', /detection|détection/i],
  ['action', /action/i],
  ['owner', /owner|responsable|pilote/i]
];
function rowsToItems(sheets) {
  // feuille contenant un en-tête FMEA reconnaissable, sinon première feuille
  let best = null;
  for (const sh of sheets) {
    for (let r = 0; r < Math.min(sh.rows.length, 15); r++) {
      const cells = sh.rows[r].map(c => String(c));
      const score = HEADER_MAP.filter(([, re]) => cells.some(c => re.test(c))).length;
      if (score >= 4 && (!best || score > best.score)) best = { sh, headerRow: r, score };
    }
  }
  if (!best) throw new Error('header_not_found');
  const header = best.sh.rows[best.headerRow].map(c => String(c));
  const colOf = {};
  for (const [field, re] of HEADER_MAP) {
    const idx = header.findIndex(c => re.test(c));
    if (idx >= 0) colOf[field] = idx;
  }
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? Math.min(10, Math.max(1, Math.round(n))) : 1; };
  const items = [];
  for (let r = best.headerRow + 1; r < best.sh.rows.length; r++) {
    const row = best.sh.rows[r];
    const get = f => colOf[f] !== undefined ? String(row[colOf[f]] ?? '').trim() : '';
    const failureMode = get('failureMode'), process = get('process'), zone = get('zone');
    if (!failureMode && !process && !zone) continue;
    // ligne de description des échelles (ex. "1=Insignificant...") : pas de mode de défaillance réel
    if (/^1\s*=/.test(get('severity')) || /potential/i.test(failureMode) && r === best.headerRow + 1 && !get('effect')) continue;
    const actions = [];
    if (get('action')) actions.push({ id: uid(), description: get('action'), owner: get('owner'), dueDate: '', status: 'open', newS: null, newO: null, newD: null });
    items.push({
      id: uid(), zone, process, failureMode, effect: get('effect'),
      severity: num(row[colOf.severity]), cause: get('cause'), occurrence: num(row[colOf.occurrence]),
      controls: get('controls'), detection: num(row[colOf.detection]), actions
    });
  }
  return items;
}
function importFile(buf, filename) {
  const lower = (filename || '').toLowerCase();
  let sheets;
  if (lower.endsWith('.csv')) sheets = parseCSV(buf.toString('utf8'));
  else if (lower.endsWith('.xlsx') || buf.readUInt32LE(0) === 0x04034B50) sheets = parseXLSX(buf);
  else {
    const streams = parseCFB(buf);
    const wb = streams['Workbook'] || streams['Book'];
    if (!wb) throw new Error('no_workbook');
    sheets = parseBIFF(wb);
  }
  return rowsToItems(sheets);
}

/* ---------- Export Excel (.xlsx minimal, sans dépendance) ---------- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(buf) { let c = -1; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function zipStore(files) {
  const parts = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const nameBuf = Buffer.from(name, 'utf8'), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034B50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014B50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBuf, end]);
}
const xmlEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; i++; while (i > 0) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; };
const rpn = it => it.severity * it.occurrence * it.detection;
const rpnAfter = it => {
  const done = (it.actions || []).filter(a => a.newS && a.newO && a.newD);
  if (!done.length) return null;
  const a = done[done.length - 1];
  return a.newS * a.newO * a.newD;
};
/* ---------- Plan de surveillance (Control Plan) ----------
   Règle métier : chaque AMDEC complète génère son plan de surveillance.
   Le bouton d'extraction ne s'active que si les données AMDEC sont complètes :
   - au moins une ligne ;
   - chaque ligne : zone, processus, mode de défaillance, effet, cause et
     contrôles actuels renseignés, cotations G/F/D entre 1 et 10 ;
   - chaque ligne critique (IPR >= seuil rouge OU gravité >= 9) porte au
     moins une action, et chaque action d'une ligne critique a un
     responsable et une échéance. */
const isCritical = (it, thresholds) => rpn(it) >= thresholds.red || it.severity >= 9;
function completeness(project, thresholds) {
  const th = thresholds || { yellow: 80, red: 160 };
  const issues = [];
  const items = project.items || [];
  if (!items.length) issues.push({ item: null, field: 'items', reason: 'no_items' });
  items.forEach((it, idx) => {
    const n = idx + 1;
    for (const f of ['zone', 'process', 'failureMode', 'effect', 'cause', 'controls'])
      if (!String(it[f] || '').trim()) issues.push({ item: n, field: f, reason: 'missing_field' });
    for (const f of ['severity', 'occurrence', 'detection'])
      if (!(Number.isInteger(it[f]) && it[f] >= 1 && it[f] <= 10))
        issues.push({ item: n, field: f, reason: 'missing_rating' });
    if (isCritical(it, th)) {
      const acts = it.actions || [];
      if (!acts.length) issues.push({ item: n, field: 'actions', reason: 'critical_no_action' });
      acts.forEach(a => {
        if (!String(a.owner || '').trim()) issues.push({ item: n, field: 'owner', reason: 'critical_action_no_owner' });
        if (!String(a.dueDate || '').trim()) issues.push({ item: n, field: 'dueDate', reason: 'critical_action_no_due' });
      });
    }
  });
  return { complete: issues.length === 0, issues };
}
function buildControlPlan(project, lang, thresholds) {
  const en = lang === 'en';
  const cfg = typeCfg(project);
  const th = thresholds || { yellow: 80, red: 160 };
  const saved = project.controlPlan || {};
  const header = Object.assign({
    partNumber: '', partName: '', customer: '', supplier: '',
    phase: cfg.plan.phase[lang] || cfg.plan.phase.fr,
    approvals: { quality: '', production: '', customer: '' }
  }, saved.header || {});
  const savedRows = saved.rows || {};
  const rows = (project.items || []).map((it, idx) => {
    const r = rpn(it);
    const level = r >= th.red ? 'red' : r >= th.yellow ? 'yellow' : 'green';
    const defaults = {
      step: (it.zone ? it.zone + ' — ' : '') + (it.process || ''),
      equipment: ['machine', 'maintenance', 'safety'].includes(normalizeType(project.type)) ? (it.zone || '') : '',
      characteristic: it.failureMode || '',
      class: it.severity >= 9 ? 'CC' : (level === 'red' ? 'SC' : ''),
      spec: '',
      method: it.controls || '',
      frequency: cfg.plan.freq[level][lang] || cfg.plan.freq[level].fr,
      sample: cfg.plan.sample[level][lang] || cfg.plan.sample[level].fr,
      owner: ((it.actions || []).find(a => a.owner) || {}).owner || (project.team || [])[0] || '',
      reaction: cfg.plan.reaction[lang] || cfg.plan.reaction.fr
    };
    return Object.assign({ no: idx + 1, itemId: it.id, rpn: r, rpnAfter: rpnAfter(it),
      severity: it.severity, effect: it.effect || '' }, defaults, savedRows[it.id] || {});
  });
  return { header, rows };
}
/* ---------- Export Excel mis en page (v4, sans dépendance) ----------
   En-tête entreprise (logo + nom), titre, métadonnées, tableau stylé
   thème Astryx atelier (ambre / navy), IPR colorés, CC/SC en évidence,
   largeurs adaptées, retour à la ligne, volets gelés, filtres,
   impression paysage A3 ajustée en largeur, pied de page. */
const XLSX_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="9">
<font><sz val="10"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF16263F"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FF16263F"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF5B6B82"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FF16263F"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FF137333"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FF7A4A00"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FFB3261E"/><name val="Calibri"/></font>
</fonts>
<fills count="11">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF3DC"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF16263F"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F5FA"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE6F4EA"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFCE8E6"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFB3261E"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF5A623"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border>
<left style="thin"><color rgb="FFD0D7E3"/></left><right style="thin"><color rgb="FFD0D7E3"/></right>
<top style="thin"><color rgb="FFD0D7E3"/></top><bottom style="thin"><color rgb="FFD0D7E3"/></bottom><diagonal/>
</border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="17">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="8" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="8" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
const XS = { title: 1, company: 2, subtitle: 3, metaLabel: 4, metaValue: 5, header: 6,
  cell: 7, cellAlt: 8, center: 9, centerAlt: 10, iprGreen: 11, iprYellow: 12, iprRed: 13,
  cc: 14, sc: 15, sevHigh: 16 };
function logoImage(company) {
  const c = companyOf(company);
  if (!c.logo) return null;
  const m = c.logo.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  let w = 0, h = 0;
  if (m[1] === 'png' && buf.length > 24) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
  else { // JPEG : segment SOF0/SOF2
    let p = 2;
    while (p + 9 < buf.length) {
      if (buf[p] !== 0xFF) break;
      const marker = buf[p + 1], len = buf.readUInt16BE(p + 2);
      if (marker === 0xC0 || marker === 0xC2) { h = buf.readUInt16BE(p + 5); w = buf.readUInt16BE(p + 7); break; }
      p += 2 + len;
    }
  }
  if (!w || !h) { w = 300; h = 100; }
  const scale = Math.min(185 / w, 58 / h, 1);
  return { ext: m[1] === 'png' ? 'png' : 'jpg', buf,
    pxW: Math.max(20, Math.round(w * scale)), pxH: Math.max(12, Math.round(h * scale)) };
}
function styledXLSX(spec) {
  const cols = spec.columns, nCols = cols.length;
  const company = companyOf(spec.company);
  const logo = logoImage(company);
  const grid = new Map(); // "r,c" (0-based) -> {v, s}
  const merges = [];
  const rowHeights = new Map();
  const set = (r, c, v, s) => grid.set(r + ',' + c, { v: v ?? '', s: s || 0 });
  const mergeRow = (r, c0, c1, v, s) => {
    for (let c = c0; c <= c1; c++) set(r, c, c === c0 ? v : '', s);
    if (c1 > c0) merges.push(colName(c0) + (r + 1) + ':' + colName(c1) + (r + 1));
  };
  const textCol = logo ? Math.min(2, nCols - 1) : 0;
  let r = 0;
  mergeRow(r, textCol, nCols - 1, company.name || spec.title, XS.company); rowHeights.set(r, 24); r++;
  mergeRow(r, textCol, nCols - 1, company.name ? spec.title : (spec.subtitle || ''), XS.title); rowHeights.set(r, 30); r++;
  if (company.name && spec.subtitle) { mergeRow(r, textCol, nCols - 1, spec.subtitle, XS.subtitle); rowHeights.set(r, 18); r++; }
  // Métadonnées : 2 paires étiquette/valeur par ligne
  const weights = [1, 2.2, 1, 2.2];
  const spans = weights.map(w => Math.max(1, Math.floor(w / 6.4 * nCols)));
  while (spans.reduce((a, b) => a + b, 0) > nCols) spans[spans.indexOf(Math.max(...spans))]--;
  while (spans.reduce((a, b) => a + b, 0) < nCols) spans[1]++;
  const meta = spec.meta || [];
  for (let i = 0; i < meta.length; i += 2) {
    let c = 0;
    for (let k = 0; k < 2; k++) {
      const pair = meta[i + k];
      mergeRow(r, c, c + spans[k * 2] - 1, pair ? pair[0] : '', XS.metaLabel); c += spans[k * 2];
      mergeRow(r, c, c + spans[k * 2 + 1] - 1, pair ? String(pair[1] ?? '') : '', XS.metaValue); c += spans[k * 2 + 1];
    }
    let metaLines = 1, cc = 0;
    for (let k = 0; k < 2; k++) {
      cc += spans[k * 2];
      const pair = meta[i + k];
      const wChars = cols.slice(cc, cc + spans[k * 2 + 1]).reduce((a, col) => a + col.width, 0);
      if (pair) metaLines = Math.max(metaLines, Math.ceil(String(pair[1] ?? '').length / Math.max(10, wChars)));
      cc += spans[k * 2 + 1];
    }
    rowHeights.set(r, Math.min(52, Math.max(19, metaLines * 14 + 5))); r++;
  }
  rowHeights.set(r, 8); r++; // ligne de séparation
  const headerRow = r;
  cols.forEach((col, c) => set(r, c, col.label, XS.header));
  rowHeights.set(r, 44); r++;
  spec.rows.forEach((row, ri) => {
    let lines = 1;
    row.forEach((cell, c) => {
      const obj = cell && typeof cell === 'object' ? cell : { v: cell };
      const alt = ri % 2 === 1;
      const style = obj.s !== undefined ? obj.s
        : (cols[c].align === 'center' ? (alt ? XS.centerAlt : XS.center) : (alt ? XS.cellAlt : XS.cell));
      set(r, c, obj.v, style);
      const len = String(obj.v ?? '').length;
      lines = Math.max(lines, Math.ceil(len / Math.max(4, cols[c].width * 1.02)));
    });
    rowHeights.set(r, Math.min(82, Math.max(17, lines * 13.5 + 5)));
    r++;
  });
  const lastRow = r;
  const rowsXml = [];
  for (let rr = 0; rr < lastRow; rr++) {
    let cells = '';
    for (let c = 0; c < nCols; c++) {
      const cell = grid.get(rr + ',' + c);
      if (!cell) continue;
      const ref = colName(c) + (rr + 1);
      cells += typeof cell.v === 'number'
        ? '<c r="' + ref + '" s="' + cell.s + '"><v>' + cell.v + '</v></c>'
        : '<c r="' + ref + '" s="' + cell.s + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(cell.v) + '</t></is></c>';
    }
    const ht = rowHeights.get(rr);
    rowsXml.push('<row r="' + (rr + 1) + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells + '</row>');
  }
  const sheetName = String(spec.sheetName || 'FMEA').replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'FMEA';
  const lastRef = colName(nCols - 1) + lastRow;
  const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    + '<sheetViews><sheetView workbookViewId="0" showGridLines="0">'
    + '<pane ySplit="' + (headerRow + 1) + '" topLeftCell="A' + (headerRow + 2) + '" activePane="bottomLeft" state="frozen"/>'
    + '<selection pane="bottomLeft" activeCell="A' + (headerRow + 2) + '" sqref="A' + (headerRow + 2) + '"/>'
    + '</sheetView></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + '<cols>' + cols.map((col, c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + col.width + '" customWidth="1"/>').join('') + '</cols>'
    + '<sheetData>' + rowsXml.join('') + '</sheetData>'
    + '<autoFilter ref="A' + (headerRow + 1) + ':' + lastRef + '"/>'
    + (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(m => '<mergeCell ref="' + m + '"/>').join('') + '</mergeCells>' : '')
    + '<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>'
    + '<pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
    + '<headerFooter><oddFooter>&amp;C&amp;8' + xmlEsc(spec.footer || '') + ' — &amp;P / &amp;N</oddFooter></headerFooter>'
    + (logo ? '<drawing r:id="rId1"/>' : '')
    + '</worksheet>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + (logo ? '<Default Extension="' + logo.ext + '" ContentType="image/' + (logo.ext === 'png' ? 'png' : 'jpeg') + '"/>' : '')
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + (logo ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : '')
      + '</Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<sheets><sheet name="' + xmlEsc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets>'
      + '<definedNames>'
      + '<definedName name="_xlnm.Print_Titles" localSheetId="0">\'' + xmlEsc(sheetName) + '\'!$' + (headerRow + 1) + ':$' + (headerRow + 1) + '</definedName>'
      + '<definedName name="_xlnm.Print_Area" localSheetId="0">\'' + xmlEsc(sheetName) + '\'!$A$1:$' + lastRef + '</definedName>'
      + '</definedNames></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      + '</Relationships>',
    'xl/styles.xml': XLSX_STYLES,
    'xl/worksheets/sheet1.xml': sheetXml
  };
  if (logo) {
    const emu = px => Math.round(px * 9525);
    files['xl/media/logo.' + logo.ext] = logo.buf;
    files['xl/drawings/drawing1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"'
      + ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
      + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>47625</xdr:colOff>'
      + '<xdr:row>0</xdr:row><xdr:rowOff>47625</xdr:rowOff></xdr:from>'
      + '<xdr:ext cx="' + emu(logo.pxW) + '" cy="' + emu(logo.pxH) + '"/>'
      + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo entreprise"/><xdr:cNvPicPr/></xdr:nvPicPr>'
      + '<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
      + '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(logo.pxW) + '" cy="' + emu(logo.pxH) + '"/></a:xfrm>'
      + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>';
    files['xl/drawings/_rels/drawing1.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.' + logo.ext + '"/></Relationships>';
    files['xl/worksheets/_rels/sheet1.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>';
  }
  return zipStore(files);
}
const iprStyle = (value, thresholds) => {
  if (value === null || value === undefined || value === '') return undefined;
  const th = thresholds || { yellow: 80, red: 160 };
  return value >= th.red ? XS.iprRed : value >= th.yellow ? XS.iprYellow : XS.iprGreen;
};
function exportControlPlanXLSX(project, lang, thresholds, company) {
  const en = lang === 'en';
  const cfg = typeCfg(project);
  const P = k => cfg.plan[k][lang] || cfg.plan[k].fr;
  const plan = buildControlPlan(project, lang, thresholds);
  const h = plan.header;
  const date = new Date().toISOString().slice(0, 10);
  return styledXLSX({
    sheetName: P('short'),
    company,
    title: P('title').toUpperCase() + ' — ' + cfg.code,
    subtitle: project.name,
    meta: [
      [en ? 'Project / FMEA' : 'Projet / AMDEC', project.name],
      [en ? 'Revision' : 'Révision', project.revision || 'A'],
      ['Date', date],
      [en ? 'Phase' : 'Phase', h.phase],
      [P('ref'), h.partNumber],
      [P('refName'), h.partName],
      [P('customer'), h.customer],
      [P('supplier'), h.supplier],
      [en ? 'Team' : 'Équipe', (project.team || []).join(', ')],
      [en ? 'Approval — Quality' : 'Approbation — Qualité', (h.approvals || {}).quality || ''],
      [en ? 'Approval — Production' : 'Approbation — Production', (h.approvals || {}).production || ''],
      [en ? 'Approval — Customer' : 'Approbation — Client', (h.approvals || {}).customer || '']
    ],
    columns: [
      { label: en ? 'No.' : 'N°', width: 6, align: 'center' },
      { label: P('step'), width: 26 },
      { label: P('equipment'), width: 18 },
      { label: P('characteristic'), width: 28 },
      { label: en ? 'Class' : 'Classe', width: 9, align: 'center' },
      { label: P('spec'), width: 22 },
      { label: P('method'), width: 28 },
      { label: en ? 'Frequency' : 'Fréquence', width: 24 },
      { label: en ? 'Sample' : 'Échantillon', width: 15, align: 'center' },
      { label: en ? 'Owner' : 'Responsable', width: 16 },
      { label: en ? 'Reaction plan' : 'Plan de réaction', width: 32 },
      { label: en ? 'FMEA row' : 'Ligne AMDEC', width: 11, align: 'center' },
      { label: en ? 'RPN' : 'IPR', width: 9, align: 'center' }
    ],
    rows: plan.rows.map(r => [
      r.no, r.step, r.equipment, r.characteristic,
      { v: r.class, s: r.class === 'CC' ? XS.cc : r.class === 'SC' ? XS.sc : undefined },
      r.spec, r.method, r.frequency, r.sample, r.owner, r.reaction, r.no,
      { v: r.rpn, s: iprStyle(r.rpn, thresholds) }
    ]),
    footer: P('title') + ' · ' + project.name + ' · ' + (en ? 'Rev. ' : 'Rév. ') + (project.revision || 'A') + ' · ' + date
  });
}
function makePDF(pages, W, H) {
  const objects = [];
  const addObj = body => { objects.push(body); return objects.length; };
  const font1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const font2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const contentIds = pages.map(pg => {
    const stream = Buffer.from(pg.join('\n'), 'latin1');
    return addObj('<< /Length ' + stream.length + ' >>\nstream\n' + stream.toString('latin1') + '\nendstream');
  });
  const pagesIdPlaceholder = objects.length + pages.length + 1;
  const pageIds = pages.map((pg, i) =>
    addObj('<< /Type /Page /Parent ' + pagesIdPlaceholder + ' 0 R /MediaBox [0 0 ' + W + ' ' + H +
      '] /Contents ' + contentIds[i] + ' 0 R /Resources << /Font << /F1 ' + font1 + ' 0 R /F2 ' + font2 + ' 0 R >> >> >>'));
  const pagesId = addObj('<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>');
  const catalogId = addObj('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>');
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(pdf, 'latin1')); pdf += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'; });
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';
  return Buffer.from(pdf, 'latin1');
}
function exportControlPlanPDF(project, lang, thresholds, company) {
  const en = lang === 'en';
  const cfg = typeCfg(project);
  const P = k => cfg.plan[k][lang] || cfg.plan[k].fr;
  const plan = buildControlPlan(project, lang, thresholds);
  const h = plan.header;
  const cols = [[en ? 'No.' : 'N°', 24], [P('step'), 96], [P('characteristic'), 116], ['Cls', 26], [P('spec'), 96],
      [P('method'), 116], [en ? 'Frequency' : 'Fréquence', 84], [en ? 'Sample' : 'Éch.', 46],
      [en ? 'Owner' : 'Responsable', 62], [en ? 'Reaction plan' : 'Plan de réaction', 104], [en ? 'RPN' : 'IPR', 30]];
  const W = 842, H = 595, margin = 20;
  const esc = s => String(s ?? '').replace(/[\u2014\u2013]/g, '-').replace(/\u2019/g, "'").replace(/[^\x20-\xFF]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const trunc = (s, w) => { s = String(s ?? ''); const max = Math.floor(w / 4.4); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
  const pages = []; let lines = [], y = 0;
  const newPage = () => { lines = []; pages.push(lines); y = H - margin; };
  const text = (x, yy, str, size, bold) =>
    lines.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x + ' ' + yy + ' Td (' + esc(str) + ') Tj ET');
  const comp = companyOf(company);
  const header = () => {
    lines.push('0.086 0.149 0.247 rg ' + margin + ' ' + (y - 8) + ' ' + (W - 2 * margin) + ' 30 re f');
    lines.push('0.961 0.651 0.137 rg ' + margin + ' ' + (y - 11) + ' ' + (W - 2 * margin) + ' 3 re f');
    lines.push('1 1 1 rg');
    text(margin + 8, y + 8, (comp.name ? comp.name + '  ·  ' : '') + P('title').toUpperCase() + ' — ' + project.name, 13, true);
    lines.push('0 0 0 rg'); y -= 26;
    text(margin, y, (en ? 'Revision ' : 'Révision ') + (project.revision || 'A') + ' · ' +
      new Date().toISOString().slice(0, 10) + ' · ' + P('refName') + ' : ' +
      [h.partNumber, h.partName].filter(Boolean).join(' ') + ' · ' + P('customer') + ' : ' +
      (h.customer || '—') + ' · ' + (en ? 'Phase: ' : 'Phase : ') + (h.phase || ''), 8.5, false); y -= 12;
    text(margin, y, (en ? 'Approvals — Quality: ' : 'Approbations — Qualité : ') + ((h.approvals || {}).quality || '—') +
      ' · Production: ' + ((h.approvals || {}).production || '—') +
      ' · ' + (en ? 'Customer: ' : 'Client : ') + ((h.approvals || {}).customer || '—') +
      ' · ' + (en ? 'Team: ' : 'Équipe : ') + (project.team || []).join(', '), 8.5, false); y -= 18;
    let x = margin;
    for (const [label, w] of cols) { text(x + 2, y, trunc(label, w - 3), 7.5, true); x += w; }
    y -= 5; lines.push(margin + ' ' + y + ' m ' + (W - margin) + ' ' + y + ' l S'); y -= 12;
  };
  newPage(); header();
  for (const r of plan.rows) {
    if (y < margin + 26) { newPage(); header(); }
    const vals = [r.no, r.step, r.characteristic, r.class, r.spec || '—', r.method, r.frequency,
      r.sample, r.owner, r.reaction, r.rpn];
    let x = margin;
    vals.forEach((v, c) => { text(x + 2, y, trunc(v, cols[c][1] - 4), 7.5, c === cols.length - 1); x += cols[c][1]; });
    y -= 13;
  }
  pages.forEach((pg, i) => pg.push('BT /F1 7.5 Tf ' + margin + ' 14 Td (' +
    esc(P('title') + ' · ' + project.name + ' · ' + new Date().toISOString().slice(0, 10) +
      ' · Page ' + (i + 1) + ' / ' + pages.length) + ') Tj ET'));
  return makePDF(pages, W, H);
}
function exportXLSX(project, lang, thresholds, company) {
  const en = lang === 'en';
  const cfg = typeCfg(project);
  const C = k => cfg.cols[k][lang] || cfg.cols[k].fr;
  const date = new Date().toISOString().slice(0, 10);
  const typeName = cfg.name[lang] || cfg.name.fr;
  return styledXLSX({
    sheetName: cfg.code,
    company,
    title: (en ? 'FMEA — ' : 'AMDEC — ') + typeName,
    subtitle: project.name,
    meta: [
      [en ? 'Project' : 'Projet', project.name],
      [en ? 'FMEA type' : 'Type de FMEA', typeName],
      [en ? 'Revision' : 'Révision', project.revision || 'A'],
      ['Date', date],
      [en ? 'Team' : 'Équipe', (project.team || []).join(', ')],
      [en ? 'Description' : 'Description', project.description || ''],
      [en ? 'Yellow threshold' : 'Seuil jaune', (thresholds || {}).yellow ?? 80],
      [en ? 'Red threshold' : 'Seuil rouge', (thresholds || {}).red ?? 160]
    ],
    columns: [
      { label: en ? 'No.' : 'N°', width: 6, align: 'center' },
      { label: C('zone'), width: 19 },
      { label: C('process'), width: 24 },
      { label: C('failure'), width: 27 },
      { label: C('effect'), width: 27 },
      { label: en ? 'Severity' : 'Gravité', width: 10, align: 'center' },
      { label: C('cause'), width: 27 },
      { label: en ? 'Occurrence' : 'Fréquence', width: 11, align: 'center' },
      { label: C('controls'), width: 27 },
      { label: en ? 'Detection' : 'Détection', width: 11, align: 'center' },
      { label: en ? 'RPN' : 'IPR', width: 9, align: 'center' },
      { label: 'Actions', width: 30 },
      { label: en ? 'Owner' : 'Responsable', width: 16 },
      { label: en ? 'Due Date' : 'Échéance', width: 13, align: 'center' },
      { label: en ? 'Status' : 'Statut', width: 13, align: 'center' },
      { label: en ? 'RPN after action' : 'IPR après action', width: 13, align: 'center' }
    ],
    rows: project.items.map((it, i) => {
      const acts = it.actions || [];
      const after = rpnAfter(it);
      return [i + 1, it.zone, it.process, it.failureMode, it.effect,
        { v: it.severity, s: it.severity >= 9 ? XS.sevHigh : undefined },
        it.cause, it.occurrence, it.controls, it.detection,
        { v: rpn(it), s: iprStyle(rpn(it), thresholds) },
        acts.map(a => a.description).join(' ; '), acts.map(a => a.owner).join(' ; '),
        acts.map(a => a.dueDate).join(' ; '), acts.map(a => a.status).join(' ; '),
        { v: after ?? '', s: iprStyle(after, thresholds) }];
    }),
    footer: cfg.code + ' · ' + project.name + ' · ' + (en ? 'Rev. ' : 'Rév. ') + (project.revision || 'A') + ' · ' + date
  });
}

/* ---------- Export PDF (générateur minimal, A4 paysage) ---------- */
function exportPDF(project, lang, company) {
  const en = lang === 'en';
  const cfg = typeCfg(project);
  const C = k => cfg.cols[k][lang] || cfg.cols[k].fr;
  const cols = [[en ? 'No.' : 'N°', 26], [C('zone'), 80], [C('process'), 100], [C('failure'), 140],
    [en ? 'S' : 'G', 22], [en ? 'O' : 'F', 22], [en ? 'D' : 'D', 22], [en ? 'RPN' : 'IPR', 36],
    ['Actions', 170], [en ? 'Owner' : 'Responsable', 80], [en ? 'Due' : 'Échéance', 62],
    [en ? 'RPN after' : 'IPR après', 52]];
  const W = 842, H = 595, margin = 24;
  const esc = s => String(s ?? '').replace(/[\u2014\u2013]/g, '-').replace(/\u2019/g, "'").replace(/[^\x20-\xFF]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const trunc = (s, w) => { s = String(s ?? ''); const max = Math.floor(w / 4.6); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
  const pages = [];
  let lines = [], y = 0;
  const newPage = () => { lines = []; pages.push(lines); y = H - margin; };
  const text = (x, yy, str, size, bold) =>
    lines.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x + ' ' + yy + ' Td (' + esc(str) + ') Tj ET');
  const comp = companyOf(company);
  const header = () => {
    lines.push('0.086 0.149 0.247 rg ' + margin + ' ' + (y - 8) + ' ' + (W - 2 * margin) + ' 30 re f');
    lines.push('0.961 0.651 0.137 rg ' + margin + ' ' + (y - 11) + ' ' + (W - 2 * margin) + ' 3 re f');
    lines.push('1 1 1 rg');
    text(margin + 8, y + 8, (comp.name ? comp.name + '  ·  ' : '') + cfg.code + ' — ' + project.name, 13, true);
    lines.push('0 0 0 rg'); y -= 27;
    text(margin, y, (en ? 'Revision ' : 'Révision ') + (project.revision || 'A') + ' · ' +
      new Date().toISOString().slice(0, 10) + ' · ' + (project.team || []).join(', '), 9, false); y -= 20;
    let x = margin;
    for (const [label, w] of cols) { text(x + 2, y, label, 8, true); x += w; }
    y -= 6; lines.push(margin + ' ' + y + ' m ' + (W - margin) + ' ' + y + ' l S'); y -= 13;
  };
  newPage(); header();
  project.items.forEach((it, i) => {
    if (y < margin + 30) { newPage(); header(); }
    const acts = it.actions || [];
    const vals = [i + 1, it.zone, it.process, it.failureMode, it.severity, it.occurrence, it.detection, rpn(it),
      acts.map(a => a.description).join(' ; '), acts.map(a => a.owner).join(' ; '),
      acts.map(a => a.dueDate).join(' ; '), rpnAfter(it) ?? '—'];
    let x = margin;
    vals.forEach((v, c) => { text(x + 2, y, trunc(v, cols[c][1] - 4), 8, c === 7); x += cols[c][1]; });
    y -= 14;
  });
  pages.forEach((pg, i) => pg.push('BT /F1 7.5 Tf ' + margin + ' 14 Td (' +
    esc(cfg.code + ' · ' + project.name + ' · ' + new Date().toISOString().slice(0, 10) +
      ' · Page ' + (i + 1) + ' / ' + pages.length) + ') Tj ET'));
  const objects = [];
  const addObj = body => { objects.push(body); return objects.length; };
  const font1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const font2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageIds = [];
  const contentIds = pages.map(pg => {
    const stream = Buffer.from(pg.join('\n'), 'latin1');
    return addObj('<< /Length ' + stream.length + ' >>\nstream\n' + stream.toString('latin1') + '\nendstream');
  });
  const pagesIdPlaceholder = objects.length + pages.length + 1;
  pages.forEach((pg, i) => {
    pageIds.push(addObj('<< /Type /Page /Parent ' + pagesIdPlaceholder + ' 0 R /MediaBox [0 0 ' + W + ' ' + H +
      '] /Contents ' + contentIds[i] + ' 0 R /Resources << /Font << /F1 ' + font1 + ' 0 R /F2 ' + font2 + ' 0 R >> >> >>'));
  });
  const pagesId = addObj('<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>');
  const catalogId = addObj('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>');
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(pdf, 'latin1')); pdf += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'; });
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';
  return Buffer.from(pdf, 'latin1');
}

/* ---------- HTTP ---------- */
function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
const sendJson = (res, code, obj) => send(res, code, JSON.stringify(obj));
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > (limit || 5e6)) { reject(new Error('too_large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/' || p === '/index.html')
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'index.html')), 'text/html; charset=utf-8');
    if (p === '/api/health') return sendJson(res, 200, { ok: true, app: 'FMEA Risk Manager', version: '4.3', types: TYPE_KEYS });
    if (p === '/api/login' && req.method === 'POST') {
      const { username, password } = JSON.parse((await readBody(req)).toString('utf8'));
      const u = state.users.find(x => x.username.toLowerCase() === String(username || '').toLowerCase());
      if (!u || hashPw(String(password || ''), u.salt) !== u.passHash)
        return sendJson(res, 401, { error: 'invalid_credentials' });
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, u.id);
      return sendJson(res, 200, { token, user: publicUser(u) });
    }
    const user = auth(req);
    if (!user) return sendJson(res, 401, { error: 'unauthorized' });
    if (p === '/api/templates' && req.method === 'GET')
      return sendJson(res, 200, { types: FMEA_TYPES, examples: EXAMPLE_ROWS });
    if (p === '/api/state' && req.method === 'GET')
      return sendJson(res, 200, {
        projects: visibleProjects(user), settings: state.settings,
        users: user.role === 'admin' ? state.users.map(publicUser) : [publicUser(user)],
        me: publicUser(user)
      });
    if (p === '/api/state' && req.method === 'PUT') {
      if (!canEdit(user)) return sendJson(res, 403, { error: 'forbidden' });
      const body = JSON.parse((await readBody(req, 20e6)).toString('utf8'));
      if (Array.isArray(body.projects)) {
        for (const pr of body.projects) pr.type = normalizeType(pr.type);
        if (user.role === 'admin') {
          state.projects = body.projects;
        } else {
          /* Editeur impose : il ne modifie/supprime que ses projets imposes ;
             les projets hors perimetre sont preserves tels quels cote serveur.
             Un projet qu'il cree lui est impose automatiquement. */
          const mine = scopeIds(user);
          const kept = state.projects.filter(p => !mine.has(p.id));
          const submitted = body.projects.filter(p =>
            mine.has(p.id) || !state.projects.some(x => x.id === p.id));
          const created = submitted.filter(p => !state.projects.some(x => x.id === p.id));
          state.projects = [...kept, ...submitted];
          if (created.length) user.projectIds = [...mine, ...created.map(p => p.id)];
        }
        const alive = new Set(state.projects.map(p => p.id));
        for (const u of state.users)
          if (Array.isArray(u.projectIds)) u.projectIds = u.projectIds.filter(id => alive.has(id));
      }
      if (body.settings && user.role === 'admin') {
        state.settings = body.settings;
        if (!state.settings.thresholds) state.settings.thresholds = { yellow: 80, red: 160 };
        try { state.settings.company = sanitizeCompany(body.settings.company); }
        catch { return sendJson(res, 400, { error: 'logo_invalid' }); }
      }
      save();
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/company' && req.method === 'POST') {
      if (user.role !== 'admin') return sendJson(res, 403, { error: 'forbidden' });
      const b = JSON.parse((await readBody(req, 4e6)).toString('utf8'));
      try { state.settings.company = sanitizeCompany(b); }
      catch (e) { return sendJson(res, 400, { error: e.message }); }
      save();
      return sendJson(res, 200, { company: state.settings.company });
    }
    if (p === '/api/users' && req.method === 'POST') {
      if (user.role !== 'admin') return sendJson(res, 403, { error: 'forbidden' });
      const b = JSON.parse((await readBody(req)).toString('utf8'));
      if (!b.username || !b.password) return sendJson(res, 400, { error: 'missing_fields' });
      if (state.users.some(x => x.username.toLowerCase() === b.username.toLowerCase()))
        return sendJson(res, 409, { error: 'user_exists' });
      const nu = makeUser(b.username, b.password, ['admin', 'editor', 'viewer'].includes(b.role) ? b.role : 'viewer', b.displayName);
      nu.projectIds = nu.role === 'admin' ? [] : validProjectIds(b.projectIds);
      state.users.push(nu); save();
      return sendJson(res, 200, { user: publicUser(nu) });
    }
    const userMatch = p.match(/^\/api\/users\/([a-f0-9]+)$/);
    if (userMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
      if (user.role !== 'admin') return sendJson(res, 403, { error: 'forbidden' });
      const target = state.users.find(x => x.id === userMatch[1]);
      if (!target) return sendJson(res, 404, { error: 'not_found' });
      if (req.method === 'DELETE') {
        if (target.id === user.id) return sendJson(res, 400, { error: 'cannot_delete_self' });
        state.users = state.users.filter(x => x.id !== target.id); save();
        return sendJson(res, 200, { ok: true });
      }
      const b = JSON.parse((await readBody(req)).toString('utf8'));
      if (b.role && ['admin', 'editor', 'viewer'].includes(b.role)) target.role = b.role;
      if (b.displayName) target.displayName = b.displayName;
      if (Array.isArray(b.projectIds))
        target.projectIds = target.role === 'admin' ? [] : validProjectIds(b.projectIds);
      if (b.password) { target.salt = crypto.randomBytes(8).toString('hex'); target.passHash = hashPw(b.password, target.salt); }
      save();
      return sendJson(res, 200, { user: publicUser(target) });
    }
    if (p === '/api/import' && req.method === 'POST') {
      if (!canEdit(user)) return sendJson(res, 403, { error: 'forbidden' });
      const buf = await readBody(req, 20e6);
      try {
        const items = importFile(buf, req.headers['x-filename'] || '');
        return sendJson(res, 200, { items, count: items.length });
      } catch (e) { return sendJson(res, 422, { error: 'import_failed', detail: e.message }); }
    }
    if (p === '/api/control-plan' && req.method === 'GET') {
      const project = state.projects.find(x => x.id === url.searchParams.get('project'));
      if (!project) return sendJson(res, 404, { error: 'project_not_found' });
      if (!inScope(user, project.id)) return sendJson(res, 403, { error: 'project_out_of_scope' });
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
      const check = completeness(project, state.settings.thresholds);
      return sendJson(res, 200, { complete: check.complete, issues: check.issues,
        plan: check.complete ? buildControlPlan(project, lang, state.settings.thresholds) : null });
    }
    if ((p === '/api/export/control-plan/xlsx' || p === '/api/export/control-plan/pdf') && req.method === 'GET') {
      const project = state.projects.find(x => x.id === url.searchParams.get('project'));
      if (!project) return sendJson(res, 404, { error: 'project_not_found' });
      if (!inScope(user, project.id)) return sendJson(res, 403, { error: 'project_out_of_scope' });
      const check = completeness(project, state.settings.thresholds);
      if (!check.complete)
        return sendJson(res, 422, { error: 'fmea_incomplete', issues: check.issues });
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
      const safe = project.name.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-') || 'fmea';
      const planTitle = typeCfg(project).plan.title[lang] || typeCfg(project).plan.title.fr;
      const base = planTitle.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-') + '-' + safe;
      if (p.endsWith('xlsx')) {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="' + base + '.xlsx"'
        });
        return res.end(exportControlPlanXLSX(project, lang, state.settings.thresholds, state.settings.company));
      }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="' + base + '.pdf"' });
      return res.end(exportControlPlanPDF(project, lang, state.settings.thresholds, state.settings.company));
    }
    if ((p === '/api/export/xlsx' || p === '/api/export/pdf') && req.method === 'GET') {
      const project = state.projects.find(x => x.id === url.searchParams.get('project'));
      if (!project) return sendJson(res, 404, { error: 'project_not_found' });
      if (!inScope(user, project.id)) return sendJson(res, 403, { error: 'project_out_of_scope' });
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
      const safe = project.name.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-') || 'fmea';
      if (p.endsWith('xlsx')) {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="FMEA-' + safe + '.xlsx"'
        });
        return res.end(exportXLSX(project, lang, state.settings.thresholds, state.settings.company));
      }
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="FMEA-' + safe + '.pdf"' });
      return res.end(exportPDF(project, lang, state.settings.company));
    }
    return sendJson(res, 404, { error: 'not_found' });
  } catch (e) {
    console.error(e);
    return sendJson(res, 500, { error: 'server_error', detail: e.message });
  }
});
if (require.main === module) server.listen(PORT, '0.0.0.0', () => {
  console.log('FMEA Risk Manager : http://localhost:' + PORT + '/');
  console.log('Compte par défaut : admin / admin123 (à changer dès la première connexion)');
});
module.exports = { importFile, exportXLSX, exportPDF, rpn, parseCFB, parseBIFF,
  completeness, buildControlPlan, exportControlPlanXLSX, exportControlPlanPDF,
  FMEA_TYPES, TYPE_KEYS, EXAMPLE_ROWS, normalizeType, typeCfg, sanitizeCompany, styledXLSX };
