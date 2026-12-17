/**
 * Appli chargeurs CMR – serveur (Google Apps Script)
 * À coller dans le script du Google Sheet « Appli chargeurs CMR ».
 * Onglets : Chargeurs, Chantiers, Destinations, Journal (créés par « Installer »).
 */
const DOSSIER_RECEPTION = '1iYVz8tQ14IIzXyD4PXEsPlh6vjPPXQzP'; // « - Reception » (Drive appli@)
const SOUS_DOSSIER = 'A TRAITER'; // les photos de l'appli arrivent dans « - Reception / A TRAITER »
const DUREE_SESSION_JOURS = 180;
const TZ = 'Europe/Paris';

// Colonnes de l'onglet Chargeurs
const C = { ID: 1, NOM: 2, ACTIF: 3, HASH: 4, SEL: 5, VERSION: 6, CREE: 7, DERNIER: 8, NB: 9 };

/* ---------------- Menu du tableau ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Appli chargeurs')
    .addItem('Ajouter un chargeur', 'ajouterChargeur')
    .addItem('Nouveau mot de passe pour un chargeur', 'reinitialiserMotDePasse')
    .addItem('Révoquer un chargeur', 'revoquerChargeur')
    .addSeparator()
    .addItem('Installer / réparer les onglets', 'installer')
    .addToUi();
}

function installer() {
  const ss = SpreadsheetApp.getActive();
  onglet_(ss, 'Chargeurs', ['Identifiant', 'Nom / transporteur', 'Actif', 'Hash (ne pas toucher)', 'Sel (ne pas toucher)', 'Version', 'Créé le', 'Dernier envoi', 'Nb photos']);
  onglet_(ss, 'Chantiers', ['Code chantier / pile', 'Nom du chantier', 'Latitude', 'Longitude', 'Actif']);
  onglet_(ss, 'Destinations', ['Destination']);
  onglet_(ss, 'Journal', ['Reçu le', 'Pris le', 'Chargeur', 'Nom', 'Chantier', 'Pile', 'Destination', 'Latitude', 'Longitude', 'Commentaire', 'Fichier', 'Lien']);
  const sh = ss.getSheetByName('Chargeurs');
  sh.hideColumns(C.HASH, 3);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  dossierArrivee_(); // vérifie l'accès et crée « A TRAITER » si besoin
  ss.toast('Onglets prêts. Dossier « - Reception / A TRAITER » accessible.');
}

function onglet_(ss, nom, entetes) {
  let sh = ss.getSheetByName(nom);
  if (!sh) sh = ss.insertSheet(nom);
  sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

function ajouterChargeur() {
  const ui = SpreadsheetApp.getUi();
  const r1 = ui.prompt('Ajouter un chargeur', 'Identifiant de connexion (ex. : dupont) :', ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  const id = normaliserId_(r1.getResponseText());
  if (!id) return ui.alert('Identifiant vide.');
  if (ligneChargeur_(id)) return ui.alert('L\'identifiant « ' + id + ' » existe déjà.');
  const r2 = ui.prompt('Ajouter un chargeur', 'Nom affiché (personne ou transporteur) :', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  const mdp = genererMotDePasse_();
  const sel = Utilities.getUuid();
  const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
  sh.appendRow([id, r2.getResponseText().trim(), true, hash_(mdp, sel), sel, 1, new Date(), '', 0]);
  sh.getRange(sh.getLastRow(), C.ACTIF).insertCheckboxes().setValue(true);
  ui.alert('Chargeur créé',
    'Identifiant : ' + id + '\nMot de passe : ' + mdp +
    '\n\nNotez-le maintenant et transmettez-le au chargeur : il ne sera plus affiché.', ui.ButtonSet.OK);
}

function reinitialiserMotDePasse() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Nouveau mot de passe', 'Identifiant du chargeur :', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const id = normaliserId_(r.getResponseText());
  const ligne = ligneChargeur_(id);
  if (!ligne) return ui.alert('Chargeur « ' + id + ' » introuvable.');
  const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
  const mdp = genererMotDePasse_();
  const sel = Utilities.getUuid();
  const version = Number(sh.getRange(ligne, C.VERSION).getValue() || 1) + 1;
  sh.getRange(ligne, C.HASH, 1, 3).setValues([[hash_(mdp, sel), sel, version]]);
  ui.alert('Nouveau mot de passe', 'Identifiant : ' + id + '\nMot de passe : ' + mdp +
    '\n\nL\'ancien mot de passe ne marche plus, et le téléphone du chargeur devra se reconnecter.', ui.ButtonSet.OK);
}

function revoquerChargeur() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Révoquer un chargeur', 'Identifiant du chargeur :', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const id = normaliserId_(r.getResponseText());
  const ligne = ligneChargeur_(id);
  if (!ligne) return ui.alert('Chargeur « ' + id + ' » introuvable.');
  SpreadsheetApp.getActive().getSheetByName('Chargeurs').getRange(ligne, C.ACTIF).setValue(false);
  ui.alert('« ' + id + ' » est révoqué : plus aucune photo de sa part n\'est acceptée. Recochez « Actif » pour le réactiver.');
}

/* ---------------- Web app (appelée par l'appli mobile) ---------------- */

function doGet() {
  return json_({ ok: true, service: 'Appli chargeurs CMR' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    switch (req.action) {
      case 'login': return json_(login_(req));
      case 'config': return json_(config_(req));
      case 'upload': return json_(upload_(req));
      default: return json_({ ok: false, erreur: 'Action inconnue' });
    }
  } catch (err) {
    return json_({ ok: false, erreur: String(err.message || err) });
  }
}

function login_(req) {
  const id = normaliserId_(req.identifiant);
  const ligne = ligneChargeur_(id);
  Utilities.sleep(400); // freine les essais en série
  if (!ligne) return { ok: false, erreur: 'Identifiant ou mot de passe incorrect' };
  const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
  const v = sh.getRange(ligne, 1, 1, C.NB).getValues()[0];
  if (v[C.ACTIF - 1] !== true) return { ok: false, erreur: 'Accès désactivé. Contactez SB Forêts.' };
  if (hash_(String(req.motDePasse || ''), v[C.SEL - 1]) !== v[C.HASH - 1]) {
    return { ok: false, erreur: 'Identifiant ou mot de passe incorrect' };
  }
  const exp = Date.now() + DUREE_SESSION_JOURS * 86400000;
  const corps = [id, v[C.VERSION - 1] || 1, exp].join('|');
  return { ok: true, jeton: Utilities.base64EncodeWebSafe(corps) + '.' + signer_(corps), nom: v[C.NOM - 1], ...config_() };
}

function verifierJeton_(jeton) {
  const [b64, sig] = String(jeton || '').split('.');
  if (!b64 || !sig) throw new Error('SESSION');
  const corps = Utilities.newBlob(Utilities.base64DecodeWebSafe(b64)).getDataAsString();
  if (signer_(corps) !== sig) throw new Error('SESSION');
  const [id, version, exp] = corps.split('|');
  if (Date.now() > Number(exp)) throw new Error('SESSION');
  const ligne = ligneChargeur_(id);
  if (!ligne) throw new Error('REVOQUE');
  const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
  const v = sh.getRange(ligne, 1, 1, C.NB).getValues()[0];
  if (v[C.ACTIF - 1] !== true) throw new Error('REVOQUE');
  if (String(v[C.VERSION - 1] || 1) !== String(version)) throw new Error('SESSION');
  return { id, nom: v[C.NOM - 1], ligne };
}

function config_(req) {
  if (req) verifierJeton_(req.jeton);
  const ss = SpreadsheetApp.getActive();
  const ch = ss.getSheetByName('Chantiers');
  const chantiers = ch.getLastRow() < 2 ? [] : ch.getRange(2, 1, ch.getLastRow() - 1, 5).getValues()
    .filter(r => r[0] && r[4] !== false)
    .map(r => ({ code: String(r[0]), nom: String(r[1] || ''), lat: Number(r[2]) || null, lon: Number(r[3]) || null }));
  const de = ss.getSheetByName('Destinations');
  const destinations = de.getLastRow() < 2 ? [] : de.getRange(2, 1, de.getLastRow() - 1, 1).getValues()
    .map(r => String(r[0]).trim()).filter(String);
  return { ok: true, chantiers, destinations };
}

function upload_(req) {
  const u = verifierJeton_(req.jeton);
  const m = req.meta || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const journal = SpreadsheetApp.getActive().getSheetByName('Journal');
    // Évite les doublons si l'appli renvoie une photo déjà reçue
    if (m.uid) {
      const ids = journal.getLastRow() < 2 ? [] : journal.getRange(2, 11, journal.getLastRow() - 1, 2).getValues();
      const deja = ids.find(r => String(r[0]).indexOf(m.uid) >= 0);
      if (deja) return { ok: true, doublon: true, lien: deja[1] };
    }
    const prisLe = m.prisLe ? new Date(m.prisLe) : new Date();
    const nomFichier = [
      Utilities.formatDate(prisLe, TZ, 'yyyy-MM-dd_HHmm'),
      propre_(u.id), propre_(m.chantier), propre_(m.pile), m.uid
    ].filter(String).join('_') + '.jpg';
    const blob = Utilities.newBlob(Utilities.base64Decode(req.photo), 'image/jpeg', nomFichier);
    const fichier = dossierArrivee_().createFile(blob);
    fichier.setDescription([
      'Envoyé par l\'appli chargeurs',
      'Chargeur : ' + u.nom + ' (' + u.id + ')',
      'Pris le : ' + Utilities.formatDate(prisLe, TZ, 'dd/MM/yyyy HH:mm'),
      'Chantier : ' + (m.chantier || ''),
      'Pile : ' + (m.pile || ''),
      'Destination : ' + (m.destination || ''),
      'GPS : ' + (m.lat ? m.lat + ', ' + m.lon : ''),
      'Commentaire : ' + (m.commentaire || '')
    ].join('\n'));
    const lien = fichier.getUrl();
    journal.appendRow([new Date(), prisLe, u.id, u.nom, m.chantier || '', m.pile || '', m.destination || '',
      m.lat || '', m.lon || '', m.commentaire || '', nomFichier, lien]);
    const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
    const nb = Number(sh.getRange(u.ligne, C.NB).getValue() || 0) + 1;
    sh.getRange(u.ligne, C.DERNIER, 1, 2).setValues([[new Date(), nb]]);
    return { ok: true, lien };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Outils ---------------- */

function dossierArrivee_() {
  const parent = DriveApp.getFolderById(DOSSIER_RECEPTION);
  const it = parent.getFoldersByName(SOUS_DOSSIER);
  return it.hasNext() ? it.next() : parent.createFolder(SOUS_DOSSIER);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function normaliserId_(s) { return String(s || '').trim().toLowerCase(); }
function propre_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
function ligneChargeur_(id) {
  if (!id) return 0;
  const sh = SpreadsheetApp.getActive().getSheetByName('Chargeurs');
  if (sh.getLastRow() < 2) return 0;
  const ids = sh.getRange(2, C.ID, sh.getLastRow() - 1, 1).getValues();
  const i = ids.findIndex(r => normaliserId_(r[0]) === id);
  return i < 0 ? 0 : i + 2;
}
function hash_(mdp, sel) {
  let h = mdp + '|' + sel;
  for (let i = 0; i < 500; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sel));
  }
  return h;
}
function signer_(texte) {
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret) throw new Error('Serveur non installé (menu Appli chargeurs > Installer)');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texte, secret));
}
function genererMotDePasse_() {
  const car = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += car[Math.floor(Math.random() * car.length)];
  return s;
}
