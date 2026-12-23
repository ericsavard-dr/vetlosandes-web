// Función "pagos" (Supabase Edge Function): cobro de suscripciones de SaVetia con Mercado Pago (Checkout Pro).
//  - accion "crear" (la llama la app con la sesión del administrador de la clínica): calcula el precio AQUÍ
//    (nunca el que manda la app), guarda el intento en la tabla pagos y devuelve el enlace de pago de Mercado Pago.
//  - Aviso de Mercado Pago (webhook, ?aviso=mp): valida la firma x-signature, consulta el pago a Mercado Pago
//    y, si está aprobado, activa el plan de la clínica y extiende su vigencia. Es idempotente.
// Secrets (Edge Functions > Secrets): MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET.
//   Opcional, para el modo de prueba: MP_PRUEBA_CORREOS = correos (separados por coma) que pueden pagar
//   mientras el token sea de prueba (empieza con TEST-). Así nadie activa un plan con tarjetas de prueba.
// Al desplegar: desactivar "Verify JWT" (Mercado Pago no manda sesión); "crear" valida la sesión por su cuenta.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MP_TOKEN = Deno.env.get('MP_ACCESS_TOKEN') || '';
const MP_SECRETO = Deno.env.get('MP_WEBHOOK_SECRET') || '';
const PRUEBA = MP_TOKEN.startsWith('TEST-');
const CORREOS_PRUEBA = (Deno.env.get('MP_PRUEBA_CORREOS') || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const APP = 'https://ericsavard-dr.github.io/savetia/';
const IVA = 0.19;

// Igual que app/planes.js (precio por mes, neto). El servidor manda: si se cambian aquí, cambiarlos también allá.
const PRECIO_MES: Record<string, Record<number, number>> = {
  'Básico': { 1: 14990, 3: 13490, 6: 12490, 12: 10990 },
  'Profesional': { 1: 24990, 3: 22490, 6: 20990, 12: 18990 },
  'Clínica plus': { 1: 39990, 3: 35990, 6: 33490, 12: 29990 }
};
const NOMBRE_PERIODO: Record<number, string> = { 1: 'mensual', 3: 'trimestral', 6: 'semestral', 12: 'anual' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const admin = createClient(URL_SB, SERVICIO, { auth: { persistSession: false } });
const mp = (ruta: string, init: RequestInit = {}) => fetch('https://api.mercadopago.com' + ruta, {
  ...init, headers: { Authorization: `Bearer ${MP_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });

async function crear(req: Request, cuerpo: any) {
  if (!MP_TOKEN) return json({ ok: false, error: 'Los pagos aún no están activados.' }, 503);
  const token = req.headers.get('Authorization') || '';
  const usuario = createClient(URL_SB, ANON, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  const { data: { user } } = await usuario.auth.getUser((req.headers.get('Authorization') || '').replace(/^Bearer /i, ''));
  if (!user) return json({ ok: false, error: 'Inicia sesión de nuevo.' }, 401);
  const { data: perfil } = await admin.from('perfiles').select('clinica_id, rol, activo, nombre').eq('id', user.id).single();
  if (!perfil?.clinica_id || !perfil.activo || perfil.rol !== 'admin') return json({ ok: false, error: 'Solo el administrador de la clínica puede pagar el plan.' }, 403);
  if (PRUEBA && !CORREOS_PRUEBA.includes((user.email || '').toLowerCase()))
    return json({ ok: false, error: 'Los pagos están en modo de prueba. Escribe a savetia.app@gmail.com para contratar.' }, 403);
  const plan = String(cuerpo.plan || ''), meses = Number(cuerpo.meses);
  const precio = PRECIO_MES[plan]?.[meses];
  if (!precio) return json({ ok: false, error: 'Plan o período no válido.' }, 400);
  const neto = precio * meses, total = Math.round(neto * (1 + IVA));
  const { data: clinica } = await admin.from('clinicas').select('id, nombre').eq('id', perfil.clinica_id).single();
  const { data: pago, error } = await admin.from('pagos').insert({ clinica_id: perfil.clinica_id, usuario: user.id, plan, meses, neto, total, prueba: PRUEBA }).select().single();
  if (error || !pago) throw error || new Error('No se pudo registrar el pago');
  const titulo = `SaVetia plan ${plan} · pago ${NOMBRE_PERIODO[meses]}`;
  const r = await mp('/checkout/preferences', { method: 'POST', body: JSON.stringify({
    items: [{ id: `${plan}-${meses}`, title: titulo, description: `${clinica?.nombre || 'Clínica'} · ${meses} ${meses === 1 ? 'mes' : 'meses'} (IVA incluido)`,
      quantity: 1, currency_id: 'CLP', unit_price: total }],
    payer: { email: user.email },
    external_reference: pago.id,
    statement_descriptor: 'SAVETIA',
    notification_url: `${URL_SB}/functions/v1/pagos?aviso=mp`,
    back_urls: { success: APP + '#/planes?pago=ok', pending: APP + '#/planes?pago=pendiente', failure: APP + '#/planes?pago=error' },
    auto_return: 'approved',
    expires: true, expiration_date_to: new Date(Date.now() + 48 * 3600e3).toISOString()
  }) });
  if (!r.ok) { console.error('MP preferencia', r.status, await r.text()); return json({ ok: false, error: 'Mercado Pago no respondió. Intenta de nuevo.' }, 502); }
  const pref = await r.json();
  await admin.from('pagos').update({ mp_preferencia: pref.id }).eq('id', pago.id);
  return json({ ok: true, url: pref.init_point, total, prueba: PRUEBA });
}

// Firma de Mercado Pago: x-signature "ts=...,v1=..." = HMAC-SHA256(secreto, "id:<data.id>;request-id:<x-request-id>;ts:<ts>;")
async function firmaValida(req: Request, idDato: string) {
  if (!MP_SECRETO) return false;
  const partes = Object.fromEntries((req.headers.get('x-signature') || '').split(',').map(p => p.trim().split('=') as [string, string]));
  const rid = req.headers.get('x-request-id') || '';
  if (!partes.ts || !partes.v1) return false;
  const manifiesto = (idDato ? `id:${idDato.toLowerCase()};` : '') + (rid ? `request-id:${rid};` : '') + `ts:${partes.ts};`;
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(MP_SECRETO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(manifiesto)));
  const hex = [...firma].map(b => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== partes.v1.length) return false;
  let dif = 0; for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ partes.v1.charCodeAt(i);
  return dif === 0;
}

// ¿Puede esta persona pagar desde la app? (la app muestra el botón solo si sí)
async function estado(req: Request) {
  if (!MP_TOKEN) return json({ ok: true, puede: false });
  const usuario = createClient(URL_SB, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
  const { data: { user } } = await usuario.auth.getUser((req.headers.get('Authorization') || '').replace(/^Bearer /i, ''));
  if (!user) return json({ ok: true, puede: false });
  const { data: perfil } = await admin.from('perfiles').select('clinica_id, rol, activo').eq('id', user.id).single();
  const esAdmin = !!perfil?.clinica_id && perfil.activo && perfil.rol === 'admin';
  return json({ ok: true, puede: esAdmin && (!PRUEBA || CORREOS_PRUEBA.includes((user.email || '').toLowerCase())), prueba: PRUEBA });
}

const sumarMeses = (d: Date, m: number) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };

async function aviso(req: Request) {
  const url = new URL(req.url);
  let cuerpo: any = {}; try { cuerpo = await req.json(); } catch { /* sin cuerpo */ }
  const tipo = url.searchParams.get('type') || url.searchParams.get('topic') || cuerpo.type || cuerpo.topic;
  const idDato = url.searchParams.get('data.id') || url.searchParams.get('id') || String(cuerpo?.data?.id || '');
  if (tipo !== 'payment' || !idDato) return json({ ok: true, ignorado: true });
  if (!(await firmaValida(req, idDato))) { console.warn('Aviso de pago con firma inválida', idDato); return json({ ok: false }, 401); }
  // No se confía en el aviso: se consulta el pago directo a Mercado Pago.
  const r = await mp('/v1/payments/' + encodeURIComponent(idDato));
  if (!r.ok) { console.error('MP pago', r.status, await r.text()); return json({ ok: false }, 502); }
  const p = await r.json();
  const { data: pago } = await admin.from('pagos').select('*').eq('id', p.external_reference).maybeSingle();
  if (!pago) return json({ ok: true, ignorado: 'sin referencia' });
  if (pago.estado === 'aprobado') return json({ ok: true, ya: true });
  if (p.status === 'approved') {
    if (Number(p.transaction_amount) < pago.total || p.currency_id !== 'CLP') { console.error('Monto distinto', pago.id, p.transaction_amount); return json({ ok: true, revisar: true }); }
    // Marca primero (solo si seguía pendiente) para no activar dos veces si Mercado Pago avisa en paralelo.
    const { data: marcado } = await admin.from('pagos').update({ estado: 'aprobado', mp_pago: String(p.id), pagado_en: new Date().toISOString() })
      .eq('id', pago.id).neq('estado', 'aprobado').select('id');
    if (!marcado?.length) return json({ ok: true, ya: true });
    const { data: cl } = await admin.from('clinicas').select('plan, plan_hasta').eq('id', pago.clinica_id).single();
    // Si renueva el mismo plan o uno mayor y aún está vigente, suma desde su fecha actual; si no, desde hoy.
    const hoy = new Date();
    const vigente = cl?.plan_hasta && new Date(cl.plan_hasta + 'T12:00:00') > hoy ? new Date(cl.plan_hasta + 'T12:00:00') : hoy;
    const base = cl?.plan === pago.plan ? vigente : hoy;
    const hasta = sumarMeses(base, pago.meses).toISOString().slice(0, 10);
    await admin.from('clinicas').update({ plan: pago.plan, plan_hasta: hasta }).eq('id', pago.clinica_id);
    await admin.from('pagos').update({ plan_hasta: hasta }).eq('id', pago.id);
    return json({ ok: true, activado: hasta });
  }
  if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(p.status))
    await admin.from('pagos').update({ estado: p.status === 'rejected' ? 'rechazado' : 'anulado', mp_pago: String(p.id) }).eq('id', pago.id).eq('estado', 'pendiente');
  return json({ ok: true, estado: p.status });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  try {
    if (new URL(req.url).searchParams.get('aviso') === 'mp') return await aviso(req);
    const cuerpo = await req.json();
    if (cuerpo.accion === 'crear') return await crear(req, cuerpo);
    if (cuerpo.accion === 'estado') return await estado(req);
    return json({ ok: false, error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
