// Tant que supabaseUrl n'est pas renseigné, l'app tourne en mode démo (données d'exemple dans le navigateur).
// Pour passer en réel : Supabase > Project Settings > API, copie l'URL et la clé "anon public".
// La clé anon est publique par nature : la sécurité repose sur les règles RLS de la base.
window.OYA_CONFIG = {
  supabaseUrl: "https://VOTRE-PROJET.supabase.co",
  supabaseAnonKey: "VOTRE_CLE_ANON",
};
