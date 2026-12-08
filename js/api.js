// Accès aux données : toutes les communications avec Supabase passent par ce fichier.
// La bibliothèque Supabase est hébergée avec le site (js/vendor/supabase.js) : aucun CDN tiers.
const { createClient } = globalThis.supabase;
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const estConfigure = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const supabase = estConfigure ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// Lettres sans I ni O pour éviter la confusion avec 1 et 0.
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function genererCode() {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += LETTRES[Math.floor(Math.random() * LETTRES.length)];
  }
  return code;
}

export async function creerSalle(mode, delai) {
  for (let essai = 0; essai < 5; essai += 1) {
    const code = genererCode();
    const { error } = await supabase.from('rooms').insert({ code, mode, auto_delay: delai });
    if (!error) {
      return code;
    }
    if (error.code !== '23505') {
      throw error; // 23505 = code déjà pris, on réessaie avec un autre
    }
  }
  throw new Error('Impossible de créer une partie, réessaie.');
}

export async function lireSalle(code) {
  const { data, error } = await supabase.from('rooms').select('*').eq('code', code).maybeSingle();
  if (error) {
    throw error;
  }
  return data;
}

export async function ajouterJoueur(code, nom, estHote) {
  const id = crypto.randomUUID();
  const { error } = await supabase
    .from('players')
    .insert({ id, room_code: code, name: nom, is_host: estHote });
  if (error) {
    throw error;
  }
  return id;
}

export async function lireJoueurs(code) {
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .eq('room_code', code)
    .order('joined_at');
  if (error) {
    throw error;
  }
  return data;
}

export async function lireBuzz(code, manche) {
  const { data, error } = await supabase
    .from('buzzes')
    .select('*')
    .eq('room_code', code)
    .eq('round', manche)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data;
}

export async function buzzer(code, joueurId) {
  const { data, error } = await supabase.rpc('buzz', { p_code: code, p_player: joueurId });
  if (error) {
    throw error;
  }
  return data === true;
}

export async function rearmer(code, manche) {
  const { error } = await supabase.rpc('rearm', { p_code: code, p_round: manche });
  if (error) {
    throw error;
  }
}

export function ecouterSalle(code, rappels) {
  return supabase
    .channel(`salle-${code}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `code=eq.${code}` },
      (charge) => rappels.salle(charge.new)
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'players', filter: `room_code=eq.${code}` },
      (charge) => rappels.joueur(charge.new)
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'buzzes', filter: `room_code=eq.${code}` },
      (charge) => rappels.buzz(charge.new)
    )
    .subscribe();
}
