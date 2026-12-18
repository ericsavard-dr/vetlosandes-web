// Conexión a Supabase (Project Settings > API Keys). La clave "anon / publishable" es pública por diseño:
// los datos los protegen los permisos de la base (supabase/esquema.sql). Cada clínica tiene sus datos aislados.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

// Nombre del producto (se mostrará en la app y en los correos).
export const PRODUCTO = 'App Veterinaria';
