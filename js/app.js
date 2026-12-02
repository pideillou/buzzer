// Contrôleur : relie les actions de l'utilisateur, Supabase et l'affichage.
import * as api from './api.js';
import * as vue from './view.js';

const CLE_SESSION = 'buzzer-session';

const etat = {
  code: null,
  moi: null,
  salle: null,
  joueurs: new Map(),
  gagnantId: null,
  canal: null,
  minuteur: null,
};

function gererErreur(erreur) {
  console.error(erreur);
  vue.afficherAlerte(erreur && erreur.message ? erreur.message : 'Une erreur est survenue, réessaie.');
}

function rendre() {
  if (etat.salle) {
    vue.afficherPartie(etat);
  }
}

function annulerRearmement() {
  clearTimeout(etat.minuteur);
  etat.minuteur = null;
}

// En mode auto, chaque client lance le réarmement : la fonction SQL ne l'applique qu'une fois.
function programmerRearmement() {
  annulerRearmement();
  if (etat.salle.mode !== 'auto' || !etat.gagnantId) {
    return;
  }
  const { code } = etat;
  const manche = etat.salle.round;
  etat.minuteur = setTimeout(() => {
    api.rearmer(code, manche).catch(gererErreur);
  }, etat.salle.auto_delay * 1000);
}

async function rechargerJoueurs() {
  const joueurs = await api.lireJoueurs(etat.code);
  etat.joueurs = new Map(joueurs.map((joueur) => [joueur.id, joueur]));
}

function surSalle(salle) {
  if (!etat.salle) {
    return;
  }
  if (salle.round !== etat.salle.round) {
    etat.gagnantId = null;
    annulerRearmement();
  }
  etat.salle = salle;
  rendre();
}

function surJoueur(joueur) {
  if (!etat.salle) {
    return;
  }
  etat.joueurs.set(joueur.id, joueur);
  rendre();
}

async function surBuzz(buzz) {
  if (!etat.salle) {
    return;
  }
  if (buzz.round < etat.salle.round || (buzz.round === etat.salle.round && etat.gagnantId)) {
    return;
  }
  etat.salle = { ...etat.salle, round: buzz.round };
  etat.gagnantId = buzz.player_id;
  vue.signalerBuzz(buzz.player_id === etat.moi.id);
  rendre();
  programmerRearmement();
  if (!etat.joueurs.has(buzz.player_id)) {
    await rechargerJoueurs();
    rendre();
  }
}

async function entrerPartie(code, moi) {
  // On s'abonne avant de lire l'état pour ne rater aucun événement.
  etat.canal = api.ecouterSalle(code, {
    salle: surSalle,
    joueur: surJoueur,
    buzz: (buzz) => surBuzz(buzz).catch(gererErreur),
  });
  const salle = await api.lireSalle(code);
  if (!salle) {
    quitter();
    throw new Error('Cette partie n\'existe plus.');
  }
  etat.code = code;
  etat.moi = moi;
  etat.salle = salle;
  await rechargerJoueurs();
  const buzz = await api.lireBuzz(code, salle.round);
  etat.gagnantId = buzz ? buzz.player_id : null;

  sessionStorage.setItem(CLE_SESSION, JSON.stringify({ code, moi }));
  history.replaceState(null, '', `?code=${code}`);
  vue.afficherAlerte('');
  vue.afficherEcran('partie');
  rendre();
  programmerRearmement();
}

function quitter() {
  annulerRearmement();
  if (etat.canal) {
    etat.canal.unsubscribe();
  }
  Object.assign(etat, { code: null, moi: null, salle: null, joueurs: new Map(), gagnantId: null, canal: null });
  sessionStorage.removeItem(CLE_SESSION);
  history.replaceState(null, '', location.pathname);
  vue.afficherEcran('accueil');
}

function lireNom(formulaire) {
  return formulaire.elements.nom.value.trim();
}

async function creer(evenement) {
  evenement.preventDefault();
  const formulaire = evenement.currentTarget;
  const nom = lireNom(formulaire);
  if (!nom) {
    vue.afficherAlerte('Choisis un pseudo.');
    return;
  }
  const mode = formulaire.elements.mode.value;
  const delai = Math.min(30, Math.max(2, Number(formulaire.elements.delai.value) || 5));
  vue.occuper(formulaire, true);
  try {
    const code = await api.creerSalle(mode, delai);
    const id = await api.ajouterJoueur(code, nom, true);
    await entrerPartie(code, { id, estHote: true });
  } catch (erreur) {
    gererErreur(erreur);
  } finally {
    vue.occuper(formulaire, false);
  }
}

async function rejoindre(evenement) {
  evenement.preventDefault();
  const formulaire = evenement.currentTarget;
  const code = formulaire.elements.code.value.trim().toUpperCase();
  const nom = lireNom(formulaire);
  if (!/^[A-Z]{4}$/.test(code) || !nom) {
    vue.afficherAlerte('Entre un code de 4 lettres et un pseudo.');
    return;
  }
  vue.occuper(formulaire, true);
  try {
    const salle = await api.lireSalle(code);
    if (!salle) {
      throw new Error(`Aucune partie avec le code ${code}.`);
    }
    const id = await api.ajouterJoueur(code, nom, false);
    await entrerPartie(code, { id, estHote: false });
  } catch (erreur) {
    gererErreur(erreur);
  } finally {
    vue.occuper(formulaire, false);
  }
}

async function buzzer() {
  const bouton = vue.elements.boutonBuzzer;
  if (bouton.disabled) {
    return;
  }
  bouton.disabled = true; // Bloque le double appui pendant l'aller-retour réseau.
  try {
    const premier = await api.buzzer(etat.code, etat.moi.id);
    if (premier) {
      await surBuzz({ round: etat.salle.round, player_id: etat.moi.id });
    }
  } catch (erreur) {
    gererErreur(erreur);
    rendre();
  }
}

async function partager() {
  const lien = `${location.origin}${location.pathname}?code=${etat.code}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Buzzer', text: `Rejoins ma partie : ${etat.code}`, url: lien });
    } else {
      await navigator.clipboard.writeText(lien);
      vue.signalerLienCopie();
    }
  } catch (erreur) {
    if (erreur.name !== 'AbortError') {
      vue.afficherAlerte(`Copie impossible, partage ce lien : ${lien}`);
    }
  }
}

function brancherEvenements() {
  const { elements } = vue;
  elements.formRejoindre.addEventListener('submit', rejoindre);
  elements.formCreer.addEventListener('submit', creer);
  elements.formCreer.addEventListener('change', () => {
    vue.afficherDelai(elements.formCreer.elements.mode.value === 'auto');
  });
  elements.boutonVersCreer.addEventListener('click', () => vue.afficherEcran('creer'));
  elements.boutonRetour.addEventListener('click', () => vue.afficherEcran('accueil'));
  elements.boutonBuzzer.addEventListener('click', buzzer);
  elements.boutonRearmer.addEventListener('click', () => {
    elements.boutonRearmer.disabled = true;
    api.rearmer(etat.code, etat.salle.round).catch((erreur) => {
      gererErreur(erreur);
      rendre();
    });
  });
  elements.boutonPartager.addEventListener('click', partager);
  elements.boutonQuitter.addEventListener('click', quitter);
}

async function demarrer() {
  brancherEvenements();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(console.error);
  }

  if (!api.estConfigure) {
    vue.afficherAlerte('Supabase n\'est pas configuré : remplis js/config.js (voir le README).');
    return;
  }

  const codeLien = new URLSearchParams(location.search).get('code');
  if (codeLien) {
    vue.elements.inputCode.value = codeLien.toUpperCase().slice(0, 4);
  }

  const session = sessionStorage.getItem(CLE_SESSION);
  if (session) {
    try {
      const { code, moi } = JSON.parse(session);
      await entrerPartie(code, moi);
    } catch (erreur) {
      sessionStorage.removeItem(CLE_SESSION);
      gererErreur(erreur);
    }
  }
}

demarrer();
