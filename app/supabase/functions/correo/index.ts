// Función "correo" (Supabase Edge Function).
//  - accion "documento": envía una receta u orden firmada en PDF. La llama la app con la sesión del usuario.
//  - accion "recordatorios": correos 24 h antes de cada cita y el día antes de cada próxima dosis, para todas las clínicas.
//    La llama pg_cron cada 15 minutos con CRON_SECRET (ver cron.sql).
//  - accion "bienvenida": envía a quien acaba de entrar el manual de SaVetia de su tipo de cuenta (una vez por tipo).
//    La llama la app con la sesión del usuario. Responde a: savetia.app@gmail.com.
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
  adjunto?: { nombre: string; base64: string }; html?: string }) {
  const de = REMITENTE.replace(/^[^<]*</, `${m.nombre.replace(/[<>"]/g, '')} <`);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: REMITENTE.includes('<') ? de : REMITENTE, to: m.para, subject: m.asunto, text: m.texto, html: m.html || undefined,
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

// ===== Manual de bienvenida según el tipo de cuenta =====
const APP = 'https://ericsavard-dr.github.io/savetia/';
const CONTACTO_SAVETIA = 'savetia.app@gmail.com';
const MANUALES: Record<string, { archivo: string; titulo: string; nivel: string; texto: string }> = {
  admin: { archivo: 'manual-administrador.pdf', titulo: 'Manual del Administrador', nivel: 'Administrador',
    texto: 'Ya tienes tu clínica en SaVetia. Te enviamos el manual para configurarla y sacarle partido: equipo, agenda, precios, cobros y más.' },
  veterinario: { archivo: 'manual-veterinario.pdf', titulo: 'Manual del Veterinario', nivel: 'Veterinario',
    texto: 'Ya eres parte del equipo de tu clínica en SaVetia. Te enviamos el manual para atender, registrar consultas y firmar recetas.' },
  recepcion: { archivo: 'manual-recepcion.pdf', titulo: 'Manual de Recepción', nivel: 'Recepción',
    texto: 'Ya eres parte del equipo de tu clínica en SaVetia. Te enviamos el manual para agendar, registrar pacientes y cobrar.' },
  tutor: { archivo: 'manual-tutor.pdf', titulo: 'Manual del Tutor', nivel: 'Tutor',
    texto: 'Ya tienes tu portal de SaVetia. Te enviamos el manual para ver a tus mascotas, sus vacunas, pedir horas y hablar con Bianca.' },
  vendedor: { archivo: 'manual-dueno.pdf', titulo: 'Manual del Dueño de SaVetia', nivel: 'Dueño de SaVetia',
    texto: 'Tu cuenta tiene el Panel del vendedor. Te enviamos el manual para administrar clínicas y planes.' }
};
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
function correoBienvenida(m: typeof MANUALES[string], nombre: string, clinica: string) {
  const saludo = `Hola${nombre ? ' ' + nombre : ''}:`;
  const html = `<div style="background:#f3faf9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#34323d">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dcf3ee">
    <div style="background:linear-gradient(135deg,#2ab7c4,#1b93b3 45%,#16607e);padding:22px 24px;text-align:center">
      <img src="${APP}iconos/icono-192.png" width="64" height="64" alt="SaVetia" style="border-radius:14px;background:#fff">
      <div style="color:#fff;font-size:22px;font-weight:bold;margin-top:8px">SaVetia</div>
      <div style="color:#dff6f8;font-size:12px;letter-spacing:2px">ADMINISTRACIÓN VETERINARIA</div></div>
    <div style="padding:24px">
      <p style="font-size:16px;margin:0 0 12px">${escHtml(saludo)}</p>
      <p style="line-height:1.55;margin:0 0 12px">${escHtml(m.texto)}${clinica ? ` Clínica: <b>${escHtml(clinica)}</b>.` : ''}</p>
      <p style="margin:0 0 18px"><span style="background:#eef8fb;color:#16607e;border-radius:99px;padding:4px 10px;font-size:13px;font-weight:bold">Tipo de cuenta: ${escHtml(m.nivel)}</span></p>
      <p style="line-height:1.55;margin:0 0 20px">Adjuntamos el <b>${escHtml(m.titulo)}</b> en PDF. Las mismas instrucciones están dentro de la app, en ${m.nivel === 'Tutor' ? '<b>Ayuda</b>' : '<b>Instrucciones</b>'}.</p>
      <p style="text-align:center;margin:0 0 22px"><a href="${APP}" style="background:#16607e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;display:inline-block">Abrir SaVetia</a></p>
      <p style="font-size:13px;color:#75717f;line-height:1.5;margin:0">¿Dudas? Responde este correo o escribe a ${CONTACTO_SAVETIA}.</p></div>
    <div style="background:#f8f4ee;color:#75717f;font-size:11px;text-align:center;padding:12px">SaVetia · Recibes este correo porque se creó tu cuenta en SaVetia.</div>
  </div></div>`;
  const texto = `${saludo}\n\n${m.texto}${clinica ? ' Clínica: ' + clinica + '.' : ''}\nTipo de cuenta: ${m.nivel}.\n\nAdjuntamos el ${m.titulo} en PDF. Abre SaVetia: ${APP}\n\n¿Dudas? Escribe a ${CONTACTO_SAVETIA}.`;
  return { html, texto };
}
async function bienvenida(req: Request) {
  const token = req.headers.get('Authorization') || '';
  const usuario = createClient(URL_SB, ANON, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  const { data: { user } } = await usuario.auth.getUser((req.headers.get('Authorization') || '').replace(/^Bearer /i, ''));
  if (!user?.email || !user.email_confirmed_at) return json({ ok: false, error: 'Sin sesión' }, 401);
  const { data: perfil } = await admin.from('perfiles').select('*').eq('id', user.id).single();
  if (!perfil) return json({ ok: false, error: 'Sin perfil' }, 404);
  // Tipo de cuenta: dueño de la plataforma, equipo de una clínica activo, o tutor con mascotas registradas.
  let tipo = '', clinica = '';
  const { data: vend } = await admin.from('plataforma_admins').select('usuario').eq('usuario', user.id).maybeSingle();
  if (vend) tipo = 'vendedor';
  else if (perfil.clinica_id && perfil.activo) {
    tipo = perfil.rol;
    const { data: c } = await admin.from('clinicas').select('nombre').eq('id', perfil.clinica_id).single(); clinica = c?.nombre || '';
  } else {
    const { data: t } = await admin.from('tutores').select('clinica_id').ilike('correo', user.email).limit(1);
    if (t?.length) { tipo = 'tutor'; const { data: c } = await admin.from('clinicas').select('nombre').eq('id', t[0].clinica_id).single(); clinica = c?.nombre || ''; }
  }
  const m = MANUALES[tipo];
  if (!m) { console.log('bienvenida: sin tipo de cuenta', user.email); return json({ ok: true, enviado: false, motivo: 'sin tipo de cuenta' }); }
  if (perfil.manual_enviado === tipo) return json({ ok: true, enviado: false, motivo: 'ya enviado' });
  // Marca antes de enviar para no mandar dos veces si la app llama en paralelo.
  const { data: marcado } = await admin.from('perfiles').update({ manual_enviado: tipo, manual_enviado_en: new Date().toISOString() })
    .eq('id', user.id).or(`manual_enviado.is.null,manual_enviado.neq.${tipo}`).select('id');
  if (!marcado?.length) return json({ ok: true, enviado: false, motivo: 'ya enviado' });
  try {
    const pdf = await fetch(APP + 'manuales/' + m.archivo);
    if (!pdf.ok) throw new Error('Manual no disponible: ' + pdf.status);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const { html, texto } = correoBienvenida(m, (perfil.nombre || '').split(' ')[0], clinica);
    await enviar({ para: [user.email], nombre: 'SaVetia', responder: CONTACTO_SAVETIA, asunto: `Bienvenido a SaVetia · ${m.titulo}`,
      texto, html, adjunto: { nombre: m.archivo.replace('.pdf', '-savetia.pdf'), base64: btoa(bin) } });
  } catch (e) {
    await admin.from('perfiles').update({ manual_enviado: perfil.manual_enviado, manual_enviado_en: perfil.manual_enviado_en }).eq('id', user.id);
    throw e;
  }
  console.log('bienvenida: manual enviado', tipo, user.email);
  return json({ ok: true, enviado: true, tipo });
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
    if (cuerpo.accion === 'bienvenida') return await bienvenida(req);
    return json({ ok: false, error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
