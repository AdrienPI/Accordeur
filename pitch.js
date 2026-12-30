// Détection de hauteur (algorithme YIN) et calculs d'accordage.
(function (root) {
  const F_MIN = 65;
  const F_MAX = 400;
  const SEUIL = 0.15;
  const RMS_MIN = 0.006; // en dessous : silence ou bruit de fond

  function detectPitch(buf, sampleRate) {
    const n = buf.length;
    let moyenne = 0;
    for (let i = 0; i < n; i++) moyenne += buf[i];
    moyenne /= n;
    let energie = 0;
    for (let i = 0; i < n; i++) energie += (buf[i] - moyenne) ** 2;
    if (Math.sqrt(energie / n) < RMS_MIN) return null;

    const tauMin = Math.floor(sampleRate / F_MAX);
    const tauMax = Math.ceil(sampleRate / F_MIN);
    const w = Math.min(n - tauMax - 1, 4096);
    if (w < tauMax) return null;

    // Différence moyenne normalisée cumulée
    const d = new Float64Array(tauMax + 2);
    d[0] = 1;
    let somme = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let s = 0;
      for (let i = 0; i < w; i++) {
        const e = buf[i] - buf[i + tau];
        s += e * e;
      }
      somme += s;
      d[tau] = somme > 0 ? (s * tau) / somme : 1;
    }

    // Premier creux sous le seuil : évite les erreurs d'octave
    let tau = tauMin;
    while (tau <= tauMax && d[tau] >= SEUIL) tau++;
    if (tau > tauMax) return null;
    while (tau < tauMax && d[tau + 1] < d[tau]) tau++;

    // Interpolation parabolique pour la précision
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const den = a - 2 * b + c;
    const decalage = den !== 0 ? (0.5 * (a - c)) / den : 0;
    const freq = sampleRate / (tau + decalage);
    if (freq < F_MIN || freq > F_MAX) return null;
    return { freq, clarte: 1 - b };
  }

  const AIGUES = [
    { nom: 'La', octave: 2, freq: 110.0 },
    { nom: 'Ré', octave: 3, freq: 146.83 },
    { nom: 'Sol', octave: 3, freq: 196.0 },
    { nom: 'Si', octave: 3, freq: 246.94 },
    { nom: 'Mi', octave: 4, freq: 329.63 }
  ];
  const ACCORDAGES = {
    standard: [{ nom: 'Mi', octave: 2, freq: 82.41 }, ...AIGUES],
    dropD: [{ nom: 'Ré', octave: 2, freq: 73.42 }, ...AIGUES]
  };

  const cents = (freq, cible) => 1200 * Math.log2(freq / cible);

  function cordeProche(freq, cordes) {
    let index = 0;
    for (let i = 1; i < cordes.length; i++) {
      if (Math.abs(cents(freq, cordes[i].freq)) < Math.abs(cents(freq, cordes[index].freq))) index = i;
    }
    return { index, corde: cordes[index], ecart: cents(freq, cordes[index].freq) };
  }

  // Conseil et niveau de risque. « verrou » : la corde est choisie par l'utilisateur.
  // En automatique, on ne dit JAMAIS de tendre : la corde a pu être mal reconnue.
  function conseil(ecart, verrou, juste) {
    if (!verrou) {
      if (juste) return { action: 'juste', risque: 'inconnu' };
      if (ecart > 0) return { action: 'detendre', risque: 'inconnu' };
      return { action: 'choisir', risque: 'inconnu' };
    }
    const risque = ecart > 150 ? 'danger' : ecart > 50 ? 'attention' : 'normal';
    if (juste) return { action: 'juste', risque };
    if (ecart > 0) return { action: 'detendre', risque };
    // Très loin en dessous : mauvaise corde, mauvaise mécanique ou mauvaise lecture
    if (ecart < -500) return { action: 'verifier', risque };
    return { action: 'tendre', risque };
  }

  const api = { detectPitch, cordeProche, cents, conseil, ACCORDAGES };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Accordeur = api;
})(this);
