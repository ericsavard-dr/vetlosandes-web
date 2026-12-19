// Conexión a Supabase (Project Settings > API Keys). La clave "anon / publishable" es pública por diseño:
// los datos los protegen los permisos de la base (supabase/esquema.sql). Cada clínica tiene sus datos aislados.
export const SUPABASE_URL = 'https://wpsmlroumhjwpadnlkvr.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_LpAKt3Q9kTBawWWNzMpZBQ_O-I4IWRl';

// Nombre del producto (se mostrará en la app y en los correos).
export const PRODUCTO = 'App Veterinaria';
