/* Appli chargeurs – Bons CMR (SB Forêts). Fonctionne hors réseau : les photos attendent sur le téléphone. */
'use strict';
const $ = id => document.getElementById(id);
const COTE_MAX = 3000;      // pixels du grand côté : assez pour la lecture IA
const QUALITE = 0.85;       // JPEG
const LS = { jeton: 'cmr_jeton', nom: 'cmr_nom', ident: 'cmr_ident', conf: 'cmr_config', dest: 'cmr_derniere_dest' };

let photos = [];            // { blob, url } en cours de préparation
let position = null;        // { lat, lon, precision }
let envoiEnCours = false;

/* ---------- Base locale (IndexedDB) pour la file d'attente ---------- */
const db = new Promise((ok, ko) => {
  const r = indexedDB.open('bons-cmr', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('file', { keyPath: 'uid' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
async function tx(mode, fn) {
  const d = await db;
  return new Promise((ok, ko) => {
    const t = d.transaction('file', mode);
    const res = fn(t.objectStore('file'));
    t.oncomplete = () => ok(res && res.result);
    t.onerror = () => ko(t.error);
  });
}
const fileAjouter = e => tx('readwrite', s => s.put(e));
const fileSupprimer = uid => tx('readwrite', s => s.delete(uid));
const fileTout = () => tx('readonly', s => s.getAll());

/* ---------- Serveur ---------- */
async function appel(action, donnees) {
  if (!window.SERVEUR || window.SERVEUR.indexOf('http') !== 0) throw new Error('Appli non configurée (adresse serveur manquante)');
  const r = await fetch(window.SERVEUR, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // évite la vérification CORS préalable
    body: JSON.stringify(Object.assign({ action }, donnees)),
    redirect: 'follow'
  });
  if (!r.ok) throw new Error('Serveur indisponible (' + r.status + ')');
  return r.json();
}

/* ---------- Connexion ---------- */
function afficher() {
  const connecte = !!localStorage.getItem(LS.jeton);
  $('ecranLogin').classList.toggle('cache', connecte);
  $('ecranBon').classList.toggle('cache', !connecte);
  $('btnDeco').classList.toggle('cache', !connecte);
  $('qui').textContent = connecte ? (localStorage.getItem(LS.nom) || localStorage.getItem(LS.ident)) : 'SB Forêts';
  if (connecte) { remplirListes(); localiser(); majFile(); }
  else $('ident').value = localStorage.getItem(LS.ident) || '';
}

$('btnLogin').onclick = async () => {
  const identifiant = $('ident').value.trim(), motDePasse = $('mdp').value;
  if (!identifiant || !motDePasse) return message('loginMsg', 'err', 'Saisissez l\'identifiant et le mot de passe.');
  $('btnLogin').disabled = true; $('btnLogin').textContent = 'Connexion…';
  try {
    const r = await appel('login', { identifiant, motDePasse });
    if (!r.ok) throw new Error(r.erreur);
    localStorage.setItem(LS.jeton, r.jeton);
    localStorage.setItem(LS.nom, r.nom || identifiant);
    localStorage.setItem(LS.ident, identifiant.toLowerCase());
    localStorage.setItem(LS.conf, JSON.stringify({ chantiers: r.chantiers, destinations: r.destinations }));
    $('mdp').value = ''; $('loginMsg').innerHTML = '';
    afficher();
  } catch (e) {
    message('loginMsg', 'err', navigator.onLine ? e.message : 'Pas de réseau. La première connexion demande du réseau.');
  } finally {
    $('btnLogin').disabled = false; $('btnLogin').textContent = 'Se connecter';
  }
};

$('btnDeco').onclick = async () => {
  const n = (await fileTout()).length;
  if (n && !confirm(n + ' photo(s) pas encore envoyée(s) seront perdues. Se déconnecter quand même ?')) return;
  if (n) for (const e of await fileTout()) await fileSupprimer(e.uid);
  deconnecter();
};
function deconnecter(raison) {
  localStorage.removeItem(LS.jeton); localStorage.removeItem(LS.nom);
  afficher();
  if (raison) message('loginMsg', 'err', raison);
}

/* ---------- Chantiers, destinations, GPS ---------- */
function config() { try { return JSON.parse(localStorage.getItem(LS.conf)) || {}; } catch (e) { return {}; } }

function remplirListes() {
  const c = config();
  const sel = $('chantier'), val = sel.value;
  sel.innerHTML = '<option value="">— Choisir —</option>';
  (c.chantiers || []).slice().sort((a, b) => a.nom.localeCompare(b.nom)).forEach(ch => {
    const o = document.createElement('option');
    o.value = ch.code; o.textContent = ch.nom ? ch.nom + ' (' + ch.code + ')' : ch.code;
    sel.appendChild(o);
  });
  sel.value = val;
  $('listeDest').innerHTML = (c.destinations || []).map(d => '<option value="' + echap(d) + '">').join('');
  if (!$('destination').value) $('destination').value = localStorage.getItem(LS.dest) || '';
  afficherProches();
}

function localiser() {
  if (!navigator.geolocation) return ($('gpsInfo').textContent = 'Position indisponible sur ce téléphone.');
  navigator.geolocation.getCurrentPosition(p => {
    position = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), precision: Math.round(p.coords.accuracy) };
    afficherProches();
  }, () => { $('gpsInfo').textContent = 'Position non disponible (GPS coupé ou refusé). Choisissez le chantier dans la liste.'; },
  { enableHighAccuracy: true, timeout: 20000, maximumAge: 120000 });
}

function distanceKm(a, b, c, d) {
  const R = 6371, r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function afficherProches() {
  const zone = $('proches'); zone.innerHTML = '';
  if (!position) return;
  const liste = (config().chantiers || []).filter(c => c.lat && c.lon)
    .map(c => Object.assign({ km: distanceKm(position.lat, position.lon, c.lat, c.lon) }, c))
    .sort((a, b) => a.km - b.km).slice(0, 4);
  $('gpsInfo').textContent = liste.length ? 'Chantiers les plus proches de vous :' : 'Position relevée (± ' + position.precision + ' m).';
  if (liste.length) zone.parentNode.insertBefore($('gpsInfo'), zone);
  liste.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = (c.nom || c.code) + ' · ' + (c.km < 1 ? Math.round(c.km * 1000) + ' m' : c.km.toFixed(1) + ' km');
    b.className = $('chantier').value === c.code ? 'actif' : '';
    b.onclick = () => { $('chantier').value = c.code; afficherProches(); };
    zone.appendChild(b);
  });
}
$('chantier').onchange = afficherProches;

/* ---------- Photos ---------- */
$('btnPhoto').onclick = () => $('inPhoto').click();
$('inPhoto').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  $('txtPhoto').textContent = 'Préparation…';
  try {
    const blob = await reduire(f);
    photos.push({ blob, url: URL.createObjectURL(blob) });
    if (!position) localiser();
  } catch (err) { message('etat', 'err', 'Photo illisible : ' + err.message); }
  majVignettes();
};

async function reduire(fichier) {
  // createImageBitmap applique l'orientation de la photo (téléphone tenu en portrait)
  const img = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  const k = Math.min(1, COTE_MAX / Math.max(img.width, img.height));
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(img, 0, 0, w, h);
  img.close && img.close();
  return new Promise((ok, ko) => cv.toBlob(b => b ? ok(b) : ko(new Error('conversion impossible')), 'image/jpeg', QUALITE));
}

function majVignettes() {
  $('vignettes').innerHTML = '';
  photos.forEach((p, i) => {
    const d = document.createElement('div');
    d.innerHTML = '<img alt="Photo ' + (i + 1) + '"><button type="button" aria-label="Retirer">×</button>';
    d.querySelector('img').src = p.url;
    d.querySelector('button').onclick = () => { URL.revokeObjectURL(p.url); photos.splice(i, 1); majVignettes(); };
    $('vignettes').appendChild(d);
  });
  $('txtPhoto').textContent = photos.length ? 'Ajouter une autre photo' : 'Photographier le bon';
  $('btnEnvoyer').disabled = !photos.length;
}

/* ---------- Envoi ---------- */
$('btnEnvoyer').onclick = async () => {
  if (!photos.length) return;
  const groupe = Date.now().toString(36);
  const meta = {
    chantier: $('chantier').value, pile: $('pile').value.trim().toUpperCase(),
    destination: $('destination').value.trim(), commentaire: $('commentaire').value.trim(),
    lat: position ? position.lat : '', lon: position ? position.lon : '',
    prisLe: new Date().toISOString()
  };
  if (meta.destination) localStorage.setItem(LS.dest, meta.destination);
  for (let i = 0; i < photos.length; i++) {
    const uid = groupe + (photos.length > 1 ? '-p' + (i + 1) : '') + '-' + Math.random().toString(36).slice(2, 6);
    await fileAjouter({ uid, blob: photos[i].blob, meta: Object.assign({ uid }, meta), essais: 0 });
    URL.revokeObjectURL(photos[i].url);
  }
  const n = photos.length;
  photos = []; majVignettes();
  $('pile').value = ''; $('commentaire').value = '';
  message('etat', 'att', n + ' photo(s) enregistrée(s) sur le téléphone. Envoi en cours…');
  await majFile();
  synchroniser();
};

async function synchroniser() {
  if (envoiEnCours || !localStorage.getItem(LS.jeton)) return;
  const liste = await fileTout();
  if (!liste.length) return;
  if (!navigator.onLine) {
    message('etat', 'att', liste.length + ' photo(s) en attente sur le téléphone (hors réseau). Envoi automatique dès que le réseau revient, appli ouverte.');
    majFile(); return;
  }
  envoiEnCours = true;
  let envoyees = 0, erreur = '';
  try {
    for (const e of liste) {
      try {
        const photo = await enBase64(e.blob);
        const r = await appel('upload', { jeton: localStorage.getItem(LS.jeton), photo, meta: e.meta });
        if (!r.ok) {
          if (/REVOQUE/.test(r.erreur)) { erreur = 'REVOQUE'; break; }
          if (/SESSION/.test(r.erreur)) { erreur = 'SESSION'; break; }
          throw new Error(r.erreur);
        }
        await fileSupprimer(e.uid); envoyees++;
      } catch (err) {
        erreur = err.message; e.essais = (e.essais || 0) + 1; e.derniereErreur = err.message;
        await fileAjouter(e);
        break; // réseau faible : on réessaiera plus tard
      }
    }
  } finally { envoiEnCours = false; }
  const reste = (await fileTout()).length;
  if (erreur === 'REVOQUE') {
    message('etat', 'err', 'Votre accès a été désactivé par SB Forêts. ' + reste + ' photo(s) restent sur le téléphone.');
  } else if (erreur === 'SESSION') {
    message('etat', 'err', 'Session expirée : reconnectez-vous. Vos ' + reste + ' photo(s) en attente sont conservées.');
    localStorage.removeItem(LS.jeton); setTimeout(afficher, 2500);
  } else if (reste) {
    message('etat', 'att', (envoyees ? envoyees + ' envoyée(s). ' : '') + reste + ' photo(s) en attente : envoi automatique dès que le réseau revient.');
  } else if (envoyees) {
    message('etat', 'ok', '✓ ' + envoyees + ' photo(s) bien reçue(s) par SB Forêts.');
    rafraichirConfig();
  }
  majFile();
}

function enBase64(blob) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });
}

async function rafraichirConfig() {
  try {
    const r = await appel('config', { jeton: localStorage.getItem(LS.jeton) });
    if (r.ok) { localStorage.setItem(LS.conf, JSON.stringify({ chantiers: r.chantiers, destinations: r.destinations })); remplirListes(); }
    else if (/REVOQUE|SESSION/.test(r.erreur)) deconnecter(/REVOQUE/.test(r.erreur) ? 'Accès désactivé. Contactez SB Forêts.' : 'Session expirée : reconnectez-vous.');
  } catch (e) { /* hors réseau : on garde la liste en mémoire */ }
}

async function majFile() {
  const liste = await fileTout();
  $('reseau').innerHTML = navigator.onLine ? '· réseau disponible' : '· <b>hors réseau</b>';
  $('file').innerHTML = liste.length
    ? liste.map(e => '<li><span class="pastille">en attente</span> ' + new Date(e.meta.prisLe).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) +
        (e.meta.chantier ? ' · ' + echap(e.meta.chantier) : '') + (e.meta.pile ? ' · ' + echap(e.meta.pile) : '') + '</li>').join('')
    : '<li class="info">Aucune photo en attente.</li>';
  $('btnSync').classList.toggle('cache', !liste.length);
}
$('btnSync').onclick = synchroniser;

/* ---------- Divers ---------- */
function message(zone, type, texte) { $(zone).innerHTML = '<div class="msg ' + type + '">' + echap(texte) + '</div>'; }
function echap(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

window.addEventListener('online', () => { majFile(); synchroniser(); });
window.addEventListener('offline', majFile);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { synchroniser(); localiser(); } });
setInterval(synchroniser, 60000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); // évite que le téléphone efface la file d'attente

afficher();
if (localStorage.getItem(LS.jeton)) { synchroniser(); rafraichirConfig(); }
