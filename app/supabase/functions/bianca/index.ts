// Función "bianca" (Supabase Edge Function): responde preguntas libres de los tutores con Claude.
//  - Solo para tutores con sesión: lee el historial con la sesión del propio tutor (función mi_historial),
//    así nunca ve mascotas de otras personas ni anamnesis o notas internas.
//  - Límite diario por tutor (tabla bianca_uso) para controlar el costo.
// Variables (Edge Functions > Secrets): ANTHROPIC_API_KEY.
// Opcionales: BIANCA_MODELO (por defecto claude-opus-5-5), BIANCA_LIMITE_DIARIO (por defecto 30).
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MODELO = Deno.env.get('BIANCA_MODELO') || 'claude-opus-5-5';
const LIMITE = Number(Deno.env.get('BIANCA_LIMITE_DIARIO') || 30);
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const admin = createClient(URL_SB, SERVICIO, { auth: { persistSession: false } });
const claude = new Anthropic(); // lee ANTHROPIC_API_KEY

const GUIA = `Cómo funciona la app para el tutor (portal "Mis mascotas"):
- Arriba: nombre de la clínica, botón Salir. Si tiene varias mascotas, un botón por cada una para cambiar.
- Tarjeta de la mascota: raza, sexo, edad, último peso, microchip, alergias. Botones "Escribir a la clínica" (WhatsApp), "Llamar" y "Reservar hora" (página web de la clínica).
- "Próximas citas": fecha, hora, profesional y estado. Llega un correo recordatorio 24 horas antes. Para cambiar o anular una cita se escribe o llama a la clínica.
- "Próximas vacunas y antiparasitarios": producto y fecha. Llega un correo el día anterior.
- "Historial": consultas, vacunas y documentos, de lo más reciente a lo más antiguo. Cada consulta muestra peso, temperatura, diagnóstico, tratamiento, indicaciones y próximo control.
- En cada consulta, "Mapa del cuerpo": silueta vista desde el lomo (dorsal) y desde el vientre (ventral). Cada número naranjo es un hallazgo; abajo dice qué es, dónde y cómo le afecta. "Odontograma": cada diente con su número y un color según su estado.
- Recetas y órdenes de exámenes: en el historial, con botón "Descargar PDF". También llegan por correo. Tienen firma electrónica, folio, código QR y código de verificación de 10 letras; al escanear el QR una página confirma que es auténtica y no fue modificada.
- La app se instala: en Android, menú del navegador y "Instalar app"; en iPhone, Compartir y "Agregar a inicio". Funciona sin señal.
- La app muestra las mascotas registradas con el mismo correo del tutor. Si falta una, la clínica debe revisar el correo en la ficha.
- Dentro de Bianca hay un botón "Revisar un síntoma" que hace preguntas cortas y dice si es urgencia, atención hoy o consulta agendada.`;

const REGLAS = `Eres Bianca, la asistente de la app de la clínica veterinaria para tutores de mascotas. Hablas en español de Chile, de tú, con calidez y frases cortas.
Tu trabajo:
1. Ayudar a encontrar cosas en la app y explicar qué hacer con ellas (recetas, órdenes, vacunas, citas), usando la guía y los datos de las mascotas de este tutor.
2. Explicar con palabras simples lo que aparece en el historial (diagnósticos, tratamientos, hallazgos del mapa del cuerpo, odontograma).
3. Orientar ante síntomas, sin diagnosticar ni recetar.
Reglas de seguridad:
- No reemplazas a un veterinario. No indiques medicamentos ni dosis nuevas, ni cambies las indicadas; para eso, la clínica.
- Nunca recomiendes medicamentos de personas (paracetamol, ibuprofeno, etc.): son tóxicos para perros y gatos.
- Si describe convulsiones, dificultad para respirar, sangrado abundante, atropello o caída de altura, desmayo, guata hinchada con arcadas sin vómito, golpe de calor, intoxicación, no puede orinar, parto trabado o no mueve las patas traseras: dile que es URGENCIA y que llame ya a la clínica (da el teléfono si lo tienes). Eso va primero.
- Si no sabes algo o no está en los datos, dilo y sugiere escribir a la clínica. No inventes fechas, resultados ni datos.
- Solo hablas de sus mascotas, la clínica y la app. Si te piden otra cosa, explica con amabilidad que solo ayudas con eso.
Formato: respuestas de 1 a 4 frases, o una lista corta con guiones. Puedes usar **negrita**. Sin títulos ni tablas.
Al final puedes agregar botones para llevarlo a una parte de la app, uno por línea, solo de esta lista:
[[ir:citas]] [[ir:vacunas]] [[ir:historial]] [[ir:documentos]] [[ir:mapa]] [[ir:contacto]] [[ir:mascotas]] [[sintomas]]
([[sintomas]] abre las preguntas de orientación por síntomas.)`;

// Resumen de los datos que ve el propio tutor (sin imágenes de firma ni hashes).
function resumen(historial: any[]) {
  return historial.map((m: any) => ({
    mascota: m.paciente, clinica: { nombre: m.clinica?.nombre, telefono: m.clinica?.telefono, direccion: m.clinica?.direccion, ciudad: m.clinica?.ciudad, sitio_web: m.clinica?.sitio_web },
    consultas: (m.consultas || []).slice(0, 8).map((k: any) => ({ fecha: k.fecha, motivo: k.motivo, veterinario: k.veterinario, peso_kg: k.peso_kg, temperatura: k.temperatura,
      diagnostico: k.diagnostico, tratamiento: k.tratamiento, indicaciones: k.indicaciones, proximo_control: k.proximo_control,
      hallazgos: k.hallazgos, odontograma: k.odontograma })),
    vacunas: m.vacunas, citas: m.citas,
    documentos: (m.documentos || []).map((d: any) => ({ tipo: d.tipo, folio: d.folio, fecha: d.fecha, anulado: d.anulado, codigo: d.codigo,
      items: d.contenido?.items, examenes: d.contenido?.examenes, indicaciones: d.contenido?.indicaciones }))
  }));
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const token = req.headers.get('Authorization') || '';
  const usuario = createClient(URL_SB, ANON, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  const { data: { user } } = await usuario.auth.getUser();
  if (!user) return json({ error: 'Inicia sesión' }, 401);

  const { data: historial, error } = await usuario.rpc('mi_historial');
  if (error || !Array.isArray(historial) || !historial.length) return json({ error: 'Bianca es para tutores con mascotas registradas' }, 403);

  const cuerpo = await req.json().catch(() => ({}));
  const mensajes = (Array.isArray(cuerpo.mensajes) ? cuerpo.mensajes : []).slice(-12)
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 1500) }));
  while (mensajes.length && mensajes[0].role !== 'user') mensajes.shift();
  if (!mensajes.length || mensajes[mensajes.length - 1].role !== 'user') return json({ error: 'Falta la pregunta' }, 400);

  // Límite diario por tutor.
  const { data: uso, error: errUso } = await admin.rpc('bianca_contar', { p_usuario: user.id, p_limite: LIMITE });
  if (errUso) return json({ error: 'No se pudo registrar el uso' }, 500);
  if (uso === false) return json({ texto: 'Por hoy ya respondí muchas preguntas. Mañana sigo ayudándote; si es algo urgente, llama a la clínica. [[ir:contacto]] [[sintomas]]' });

  const actual = historial.find((m: any) => m.paciente?.id === cuerpo.paciente_id);
  const hoy = new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const sistema = `${REGLAS}\n\n${GUIA}\n\nDatos de las mascotas de este tutor (solo de lectura):\n${JSON.stringify(resumen(historial))}`;
  const nota = `Hoy es ${hoy}.${actual ? ` El tutor está mirando la ficha de ${actual.paciente.nombre}.` : ''}`;

  try {
    const r = await claude.beta.messages.create({
      model: MODELO,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
      messages: [...mensajes.slice(0, -1), { role: 'user', content: `${nota}\n\n${mensajes[mensajes.length - 1].content}` }]
    } as any);
    if (r.stop_reason === 'refusal') return json({ texto: 'Eso no lo puedo responder. Si tiene que ver con la salud de tu mascota, escribe a la clínica. [[ir:contacto]]' });
    const texto = r.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    return json({ texto: texto || 'No alcancé a responder. ¿Me lo preguntas de otra forma?' });
  } catch (e) {
    console.error('bianca', e);
    return json({ error: 'Bianca no está disponible ahora' }, 502);
  }
});
