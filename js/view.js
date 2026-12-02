// Vue : tout ce qui touche au DOM est regroupé ici.
const $ = (id) => document.getElementById(id);

export const elements = {
  formRejoindre: $('form-rejoindre'),
  formCreer: $('form-creer'),
  inputCode: $('rejoindre-code'),
  blocDelai: $('bloc-delai'),
  boutonVersCreer: $('bouton-vers-creer'),
  boutonRetour: $('bouton-retour'),
  boutonBuzzer: $('bouton-buzzer'),
  boutonRearmer: $('bouton-rearmer'),
  boutonPartager: $('bouton-partager'),
  boutonQuitter: $('bouton-quitter'),
};

export function afficherAlerte(message) {
  const alerte = $('alerte');
  alerte.textContent = message || '';
  alerte.hidden = !message;
}

export function afficherEcran(nom) {
  for (const ecran of ['accueil', 'creer', 'partie']) {
    $(`ecran-${ecran}`).hidden = ecran !== nom;
  }
  window.scrollTo(0, 0);
}

export function afficherDelai(visible) {
  elements.blocDelai.hidden = !visible;
}

export function occuper(formulaire, occupe) {
  formulaire.querySelector('[type="submit"]').disabled = occupe;
}

export function signalerLienCopie() {
  const bouton = elements.boutonPartager;
  bouton.textContent = 'Lien copié';
  setTimeout(() => {
    bouton.textContent = 'Copier le lien';
  }, 2000);
}

function roleDe(joueur, etat) {
  const roles = [];
  if (joueur.id === etat.moi.id) {
    roles.push('toi');
  }
  if (joueur.is_host) {
    roles.push(etat.salle.mode === 'auto' ? 'créateur' : 'animateur');
  }
  return roles.join(', ');
}

function sousTitre(etat, gagnant, hote) {
  const { salle, moi, gagnantId } = etat;
  if (!gagnantId) {
    return `Manche ${salle.round}`;
  }
  if (gagnantId === moi.id) {
    return 'Les autres buzzers sont bloqués.';
  }
  if (salle.mode === 'auto') {
    return `Réarmement dans ${salle.auto_delay} secondes.`;
  }
  if (moi.estHote) {
    return 'Valide sa réponse puis réarme.';
  }
  return hote ? `Attends que ${hote.name} réarme les buzzers.` : 'Attends le réarmement.';
}

// etat : { code, moi: { id, estHote }, salle, joueurs (Map), gagnantId }
export function afficherPartie(etat) {
  const { code, moi, salle, joueurs, gagnantId } = etat;
  const gagnant = gagnantId ? joueurs.get(gagnantId) : null;
  const nomGagnant = gagnant ? gagnant.name : 'Quelqu\'un';
  const hote = [...joueurs.values()].find((joueur) => joueur.is_host);
  const peutBuzzer = !(moi.estHote && salle.mode === 'host');
  const peutRearmer = moi.estHote && salle.mode !== 'auto';

  $('code-partie').textContent = code;

  let titre;
  if (!gagnantId) {
    titre = peutBuzzer ? 'Prêt ? Buzze !' : 'Les buzzers sont armés';
  } else if (gagnantId === moi.id) {
    titre = 'Tu as buzzé en premier !';
  } else {
    titre = `${nomGagnant} a buzzé en premier`;
  }
  $('statut-titre').textContent = titre;
  $('statut-sous').textContent = sousTitre(etat, gagnant, hote);

  const buzzer = elements.boutonBuzzer;
  buzzer.hidden = !peutBuzzer;
  buzzer.disabled = Boolean(gagnantId);
  if (!gagnantId) {
    buzzer.dataset.etat = 'arme';
    $('buzzer-libelle').textContent = 'Buzz';
  } else if (gagnantId === moi.id) {
    buzzer.dataset.etat = 'premier';
    $('buzzer-libelle').textContent = '1er !';
  } else {
    buzzer.dataset.etat = 'bloque';
    $('buzzer-libelle').textContent = 'Bloqué';
  }

  const panneau = $('panneau-gagnant');
  panneau.hidden = peutBuzzer;
  panneau.classList.toggle('rempli', Boolean(gagnantId));
  $('panneau-etiquette').textContent = gagnantId ? 'Premier' : 'En attente';
  $('panneau-nom').textContent = gagnantId ? nomGagnant : 'Personne';

  elements.boutonRearmer.hidden = !peutRearmer;
  elements.boutonRearmer.disabled = !gagnantId;

  $('titre-joueurs').textContent = `Joueurs (${joueurs.size})`;
  $('liste-joueurs').replaceChildren(
    ...[...joueurs.values()].map((joueur) => {
      const item = document.createElement('li');
      item.textContent = joueur.name;
      const role = roleDe(joueur, etat);
      if (role) {
        const badge = document.createElement('span');
        badge.textContent = role;
        item.append(badge);
      }
      item.classList.toggle('gagnant', joueur.id === gagnantId);
      return item;
    })
  );
}

let contexteAudio = null;

function jouerSon(frequence) {
  try {
    contexteAudio = contexteAudio || new AudioContext();
    const oscillateur = contexteAudio.createOscillator();
    const volume = contexteAudio.createGain();
    oscillateur.frequency.value = frequence;
    volume.gain.setValueAtTime(0.2, contexteAudio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, contexteAudio.currentTime + 0.3);
    oscillateur.connect(volume).connect(contexteAudio.destination);
    oscillateur.start();
    oscillateur.stop(contexteAudio.currentTime + 0.3);
  } catch {
    // Le son est un bonus : on ignore les navigateurs qui le refusent.
  }
}

export function signalerBuzz(estMoi) {
  if (estMoi && 'vibrate' in navigator) {
    navigator.vibrate(200);
  }
  jouerSon(estMoi ? 880 : 440);
}
