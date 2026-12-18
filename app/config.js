// Datos del proyecto Supabase de la clínica (Supabase > Project Settings > API).
// La clave "anon" es pública por diseño: los datos los protegen los permisos de la base (esquema.sql).
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

export const CLINICA = {
  nombre: 'Veterinaria Los Andes',
  direccion: "O'Higgins 178, Los Andes",
  telefono: '+56 9 7477 7300',
  zona: 'America/Santiago'
};

// Horario de atención por veterinario (mismo que las reservas web). 1 = lunes … 6 = sábado.
const H_ERIC = [['09:00','13:00'],['14:00','18:00']];
const H_ARL = [['13:00','20:00']];
export const HORARIOS = {
  'Eric Savard':   {1:H_ERIC, 2:H_ERIC, 3:H_ERIC, 4:H_ERIC, 5:H_ERIC, 6:[['09:00','13:00']]},
  'Arlette Borie': {1:H_ARL, 2:H_ARL, 3:H_ARL, 4:H_ARL, 5:H_ARL, 6:[['16:00','18:00']]}
};
export const MINUTOS_CITA = 30;
