const { detectPitch, cordeProche, cents, conseil, ACCORDAGES } = window.Accordeur;
const $ = (id) => document.getElementById(id);

let accordage = 'standard';
try { if (localStorage.getItem('accordage') === 'dropD') accordage = 'dropD'; } catch {}

let historique = [];
let dernierSon = 0;
let juste = false;
let cordeAffichee = -1;
let verrou = -1; // corde choisie à la main, -1 = automatique

const TEXTES = {
  juste: '✓ Accordé',
  tendre: '▲ Tends doucement',
  detendre: '▼ Détends la corde',
  choisir: 'Clique sur ta corde',
  verifier: 'STOP : vérifie la corde'
};
const RISQUES = {
  inconnu: 'Choisis ta corde pour surveiller la tension',
  normal: 'Tension : pas d’excès détecté',
  attention: '⚠ Attention : corde au-dessus de sa note, détends',
  danger: '⛔ DANGER : risque de casse, détends tout de suite'
};

function afficherRisque(niveau) {
  $('risque').textContent = RISQUES[niveau];
  $('risque').className = niveau;
}

function verrouiller(i) {
  verrou = verrou === i ? -1 : i;
  attente();
  marquerVerrou();
}

function marquerVerrou() {
  [...$('cordes').children].forEach((li, i) => {
    li.classList.toggle('choisie', i === verrou);
    li.firstElementChild.setAttribute('aria-pressed', String(i === verrou));
  });
  $('mode').textContent = verrou < 0
    ? 'Automatique · clique sur la corde que tu règles'
    : 'Corde choisie · reclique dessus pour revenir en automatique';
}

// Jauge : -50..+50 cents répartis sur -75°..+75°
const angle = (c) => Math.max(-50, Math.min(50, c)) * 1.5;
const point = (deg, r) => {
  const a = (deg * Math.PI) / 180;
  return [200 + r * Math.sin(a), 190 - r * Math.cos(a)];
};
function dessinerJauge() {
  const [x1, y1] = point(angle(-5), 170);
  const [x2, y2] = point(angle(5), 170);
  $('zone').setAttribute('d', `M ${x1} ${y1} A 170 170 0 0 1 ${x2} ${y2}`);
  let svg = '';
  for (let c = -50; c <= 50; c += 10) {
    const [a, b] = point(angle(c), 150);
    const [d, e] = point(angle(c), 138);
    svg += `<line x1="${a}" y1="${b}" x2="${d}" y2="${e}"/>`;
    if (c % 50 === 0 || c === -20 || c === 20) {
      const [tx, ty] = point(angle(c), 122);
      svg += `<text x="${tx}" y="${ty + 4}">${c > 0 ? '+' : ''}${c}</text>`;
    }
  }
  $('graduations').innerHTML = svg;
}

function afficherCordes() {
  $('cordes').innerHTML = ACCORDAGES[accordage]
    .map((c) => `<li><button type="button"><span class="nom">${c.nom}<sub>${c.octave}</sub></span>` +
      '<span class="fil"></span><span class="etat">entendue</span></button></li>').join('');
  [...$('cordes').children].forEach((li, i) =>
    li.firstElementChild.addEventListener('click', () => verrouiller(i)));
  marquerVerrou();
  for (const nom of Object.keys(ACCORDAGES)) {
    $(nom).setAttribute('aria-pressed', String(nom === accordage));
  }
}

function attente() {
  historique = [];
  juste = false;
  cordeAffichee = -1;
  document.body.className = 'silence';
  $('note').textContent = '–';
  $('detail').textContent = 'Joue une corde';
  $('cents').innerHTML = '&nbsp;';
  $('message').innerHTML = '&nbsp;';
  $('aiguille').style.transform = 'rotate(0deg)';
  afficherRisque(verrou < 0 ? 'inconnu' : 'normal');
  for (const li of $('cordes').children) li.classList.remove('active');
}

function choisir(nom) {
  accordage = nom;
  verrou = -1;
  try { localStorage.setItem('accordage', nom); } catch {}
  afficherCordes();
  attente();
}

function afficher(freq) {
  const cordes = ACCORDAGES[accordage];
  const { index, corde } = verrou < 0
    ? cordeProche(freq, cordes)
    : { index: verrou, corde: cordes[verrou] };
  if (index !== cordeAffichee) { juste = false; cordeAffichee = index; }

  historique.push(freq);
  // Changement net de note : on repart de zéro pour rester réactif
  if (historique.length > 1 && Math.abs(cents(freq, historique.at(-2))) > 80) historique = [freq];
  if (historique.length > 7) historique.shift();
  if (verrou >= 0 && cents(freq, corde.freq) > 150) afficherRisque('danger');
  if (historique.length < 3) return;
  const tri = [...historique].sort((a, b) => a - b);
  const stable = tri[Math.floor(tri.length / 2)];
  const ecart = cents(stable, corde.freq);

  // Petite marge pour que « Accordé » ne clignote pas
  juste = Math.abs(ecart) <= (juste ? 6 : 5);

  const { action, risque } = conseil(ecart, verrou >= 0, juste);
  document.body.className = juste ? 'juste' : 'faux';
  if (risque === 'danger') document.body.classList.add('danger');
  afficherRisque(risque);
  $('note').innerHTML = `${corde.nom}<sub>${corde.octave}</sub>`;
  $('detail').textContent =
    `${stable.toFixed(1)} Hz · cible ${corde.freq.toFixed(2)} Hz`;
  const arrondi = Math.round(ecart);
  $('cents').textContent = `${arrondi > 0 ? '+' : ''}${arrondi} cents`;
  $('message').textContent = TEXTES[action];
  $('aiguille').style.transform = `rotate(${angle(ecart)}deg)`;
  [...$('cordes').children].forEach((li, i) => li.classList.toggle('active', i === index));
}

let flux, ctx, minuterie, veille;

function arreter() {
  clearInterval(minuterie);
  flux?.getTracks().forEach((t) => t.stop());
  ctx?.close();
  veille?.release().catch(() => {});
  flux = ctx = veille = null;
  attente();
  $('demarrer').hidden = false;
}

async function demarrer() {
  $('erreur').hidden = true;
  $('demarrer').hidden = true;
  try {
    // Sur iPhone, le contexte audio doit être créé pendant le toucher
    ctx = new AudioContext();
    ctx.resume();
    flux = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    const analyseur = ctx.createAnalyser();
    analyseur.fftSize = 8192;
    ctx.createMediaStreamSource(flux).connect(analyseur);
    const tampon = new Float32Array(analyseur.fftSize);
    flux.getAudioTracks()[0].addEventListener('ended', arreter);
    // Empêche l'écran de s'éteindre pendant l'accordage
    navigator.wakeLock?.request('screen').then((v) => { veille = v; }).catch(() => {});

    minuterie = setInterval(() => {
      analyseur.getFloatTimeDomainData(tampon);
      const r = detectPitch(tampon, ctx.sampleRate);
      const maintenant = performance.now();
      if (r && r.clarte > 0.85) {
        dernierSon = maintenant;
        afficher(r.freq);
      } else if (dernierSon && maintenant - dernierSon > 1500) {
        dernierSon = 0;
        attente();
      }
    }, 60);
  } catch (e) {
    arreter();
    $('texte-erreur').textContent =
      "Impossible d'accéder au micro. Autorise-le dans les réglages de Safari, puis réessaie.";
    $('erreur').hidden = false;
    console.error(e);
  }
}

// iOS coupe le micro quand on quitte l'app : on propose de le relancer
document.addEventListener('visibilitychange', () => { if (document.hidden && ctx) arreter(); });
$('demarrer').addEventListener('click', demarrer);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

$('standard').addEventListener('click', () => choisir('standard'));
$('dropD').addEventListener('click', () => choisir('dropD'));
$('reessayer').addEventListener('click', demarrer);
dessinerJauge();
afficherCordes();
attente();
