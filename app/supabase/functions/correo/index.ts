// Función "correo" (Supabase Edge Function).
//  - accion "documento": envía una receta u orden firmada en PDF. La llama la app con la sesión del usuario.
//  - accion "recordatorios": correos 24 h antes de cada cita y el día antes de cada próxima dosis, para todas las clínicas.
//    La llama pg_cron cada 15 minutos con CRON_SECRET (ver cron.sql).
// Variables (Edge Functions > Secrets): RESEND_API_KEY, CORREO_REMITENTE ("Agenda Vet <avisos@tudominio.cl>"), CRON_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY')!;
const REMITENTE = Deno.env.get('CORREO_REMITENTE')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const correoOk = (c?: string | null) => !!c && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c);
const admin = createClient(URL_SB, SERVICIO, { auth: { persistSession: false } });

async function enviar(m: { para: string[]; asunto: string; texto: string; responder?: string | null; nombre: string;
  adjunto?: { nombre: string; base64: string } }) {
  const de = REMITENTE.replace(/^[^<]*</, `${m.nombre.replace(/[<>"]/g, '')} <`);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: REMITENTE.includes('<') ? de : REMITENTE, to: m.para, subject: m.asunto, text: m.texto,
      reply_to: correoOk(m.responder) ? m.responder : undefined,
      attachments: m.adjunto ? [{ filename: m.adjunto.nombre, content: m.adjunto.base64 }] : undefined })
  });
  if (!r.ok) throw new Error('Resend ' + r.status + ': ' + await r.text());
}

const fechaLarga = (d: Date, zona: string) => d.toLocaleDateString('es-CL', { timeZone: zona, weekday: 'long', day: 'numeric', month: 'long' });
const hora = (d: Date, zona: string) => d.toLocaleTimeString('es-CL', { timeZone: zona, hour: '2-digit', minute: '2-digit', hour12: false });
const pie = (c: any) => `\n\n${c.nombre}${c.direccion ? '\n' + c.direccion + (c.ciudad ? ', ' + c.ciudad : '') : ''}${c.telefono ? ' · ' + c.telefono : ''}${c.sitio_web ? '\n' + c.sitio_web : ''}`;

async function documento(req: Request, cuerpo: any) {
  const token = req.headers.get('Authorization') || '';
  const usuario = createClient(URL_SB, ANON, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  // Leer con la sesión del usuario: si no es de la clínica, las políticas no le devuelven el documento.
  const { data: doc, error } = await usuario.from('documentos').select('*').eq('id', cuerpo.documento_id).single();
  if (error || !doc) return json({ ok: false, error: 'Documento no encontrado' }, 404);
  if (doc.anulado) return json({ ok: false, error: 'El documento está anulado' }, 400);
  const pdf = String(cuerpo.pdf_base64 || '');
  if (!pdf || pdf.length > 4_000_000) return json({ ok: false, error: 'PDF inválido' }, 400);
  const k = doc.contenido || {};
  const para = [...new Set([k.tutor?.correo, ...(cuerpo.extra || [])].filter(correoOk).map((c: string) => c.toLowerCase()))].slice(0, 4);
  if (!para.length) return json({ ok: false, error: 'No hay correo de destino' }, 400);
  const clinica = k.clinica || {};
  const nombreDoc = doc.tipo === 'receta' ? 'Receta' : 'Orden de exámenes';
  await enviar({
    para, nombre: clinica.nombre || 'Clínica veterinaria', responder: clinica.correo,
    asunto: `${nombreDoc} de ${k.paciente?.nombre || 'tu mascota'} · ${clinica.nombre || ''}`,
    texto: `Hola${k.tutor?.nombre ? ' ' + k.tutor.nombre : ''},\n\nAdjuntamos ${doc.tipo === 'receta' ? 'la receta' : 'la orden de exámenes'} ` +
      `de ${k.paciente?.nombre || 'tu mascota'}, firmada por ${k.firmante?.nombre || 'el veterinario tratante'}.\n` +
      `Folio ${doc.folio} · código de verificación ${doc.codigo}.` + pie(clinica),
    adjunto: { nombre: `${doc.tipo}-${doc.folio}-${(k.paciente?.nombre || 'paciente').replace(/[^\w-]+/g, '_')}.pdf`, base64: pdf }
  });
  await admin.from('documentos').update({ enviado_a: para, enviado_en: new Date().toISOString() }).eq('id', doc.id);
  return json({ ok: true, para });
}

async function recordatorios() {
  const ahora = new Date(), en24 = new Date(ahora.getTime() + 24 * 3600e3), hace2h = new Date(ahora.getTime() - 2 * 3600e3);
  const { data: clinicas } = await admin.from('clinicas').select('*');
  const porId = new Map((clinicas || []).map((c: any) => [c.id, c]));
  const { data: equipo } = await admin.from('perfiles').select('clinica_id, agenda_nombre, correo').not('agenda_nombre', 'is', null);
  let enviados = 0;

  const { data: citas } = await admin.from('citas').select('*').is('recordatorio_enviado', null).in('estado', ['agendada', 'confirmada'])
    .gt('inicio', ahora.toISOString()).lte('inicio', en24.toISOString()).limit(300);
  for (const c of citas || []) {
    const cl: any = porId.get(c.clinica_id); if (!cl) continue;
    // Agendada hace menos de 2 horas: el tutor la acaba de pedir, no hace falta recordarla.
    if (new Date(c.creado) > hace2h) { await admin.from('citas').update({ recordatorio_enviado: ahora.toISOString() }).eq('id', c.id); continue; }
    const ini = new Date(c.inicio), cuando = `${fechaLarga(ini, cl.zona)} a las ${hora(ini, cl.zona)}`;
    try {
      if (correoOk(c.correo)) {
        await enviar({ para: [c.correo], nombre: cl.nombre, responder: cl.correo,
          asunto: `Recordatorio: hora de ${c.mascota || 'tu mascota'} · ${cl.nombre}`,
          texto: `Hola${c.tutor_nombre ? ' ' + c.tutor_nombre : ''},\n\nTe recordamos la hora de ${c.mascota || 'tu mascota'} con ${c.veterinario} el ${cuando}.\n\n` +
            `Si no puedes asistir, avísanos respondiendo este correo${cl.telefono ? ' o al ' + cl.telefono : ''}.` + pie(cl) });
        enviados++;
      }
      const vet = (equipo || []).find((p: any) => p.clinica_id === c.clinica_id && p.agenda_nombre === c.veterinario);
      if (correoOk(vet?.correo)) {
        await enviar({ para: [vet.correo], nombre: 'Agenda ' + cl.nombre,
          asunto: `Mañana ${hora(ini, cl.zona)} · ${c.mascota || ''} (${c.tutor_nombre || ''})`,
          texto: `Cita del ${cuando}\nMascota: ${c.mascota || ''} (${c.especie || ''})\nTutor: ${c.tutor_nombre || ''}\nTeléfono: ${c.telefono || ''}\nMotivo: ${c.motivo || ''}` });
      }
      await admin.from('citas').update({ recordatorio_enviado: ahora.toISOString() }).eq('id', c.id);
    } catch (e) { console.error('cita', c.id, e); }
  }

  // Vacunas y antiparasitarios de mañana, desde las 9:00 hora de cada clínica.
  const { data: vacunas } = await admin.from('vacunas')
    .select('*, paciente:pacientes(nombre, fallecido, tutor:tutores(nombre, correo))').is('recordatorio_enviado', null)
    .gte('proxima', new Date(ahora.getTime() - 24 * 3600e3).toISOString().slice(0, 10))
    .lte('proxima', new Date(ahora.getTime() + 48 * 3600e3).toISOString().slice(0, 10)).limit(300);
  for (const v of vacunas || []) {
    const cl: any = porId.get(v.clinica_id); if (!cl) continue;
    const hoyLocal = ahora.toLocaleDateString('en-CA', { timeZone: cl.zona });
    const mananaLocal = new Date(ahora.getTime() + 24 * 3600e3).toLocaleDateString('en-CA', { timeZone: cl.zona });
    const horaLocal = Number(ahora.toLocaleTimeString('en-GB', { timeZone: cl.zona, hour: '2-digit', hour12: false }).slice(0, 2));
    if (v.proxima < hoyLocal) { await admin.from('vacunas').update({ recordatorio_enviado: ahora.toISOString() }).eq('id', v.id); continue; }
    if (v.proxima !== mananaLocal || horaLocal < 9) continue;
    const p = v.paciente || {}, t = p.tutor || {};
    try {
      if (!p.fallecido && correoOk(t.correo)) {
        const que = v.tipo === 'Vacuna' ? `la vacuna ${v.producto}` : `el ${String(v.tipo).toLowerCase()} (${v.producto})`;
        await enviar({ para: [t.correo], nombre: cl.nombre, responder: cl.correo,
          asunto: `Recordatorio: ${p.nombre || 'tu mascota'} tiene ${v.tipo === 'Vacuna' ? 'vacuna' : 'dosis'} mañana`,
          texto: `Hola${t.nombre ? ' ' + t.nombre : ''},\n\nTe recordamos que mañana a ${p.nombre || 'tu mascota'} le corresponde ${que}.\n\n` +
            `Escríbenos para reservar tu hora${cl.telefono ? ' al ' + cl.telefono : ''}.` + pie(cl) });
        enviados++;
      }
      await admin.from('vacunas').update({ recordatorio_enviado: ahora.toISOString() }).eq('id', v.id);
    } catch (e) { console.error('vacuna', v.id, e); }
  }
  return json({ ok: true, enviados });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  try {
    const cuerpo = await req.json();
    if (cuerpo.accion === 'recordatorios') {
      if (!CRON_SECRET || req.headers.get('Authorization') !== `Bearer ${CRON_SECRET}`) return json({ ok: false }, 401);
      return await recordatorios();
    }
    if (cuerpo.accion === 'documento') return await documento(req, cuerpo);
    return json({ ok: false, error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
