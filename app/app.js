import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, PRODUCTO } from './config.js';
import { armarContenido, generarPDF, generarCarnet, nombreCarnet, huella, nuevoCodigo, nombreArchivo, EXAMENES } from './documentos.js';
import { demo, metricasDemo } from './datos.js';
import { abrirPanelVendedor } from './vendedor.js';
import { crearLocal } from './local.js';
import { crearGestion, pesos } from './gestion.js';
import { crearHospital } from './hospital.js';
import { crearClientes, SERVICIOS_PORTAL, ESTADOS_PRES } from './clientes.js';
import { crearAdmin } from './admin.js';
import { montarBianca } from './bianca.js';
import { htmlInstrucciones, NIVELES } from './instrucciones.js';
import { agregarMicrofonos, detenerDictado } from './voz.js';
import { planDe, incluye, limite, pantallaBloqueada, tarjetasPlanes, activarPeriodos, textoLimite, vencido, RESUMEN, MODULO } from './planes.js';
import { especieDiagrama, editorOdontograma, editorMapa, odontogramaSVG, mapaSVG, resumenOdontograma, textoHallazgo } from './diagramas.js';

// Muestra (solo lectura) el mapa del cuerpo y el odontograma guardados en una consulta.
function diagramasConsulta(c, especie) {
  const sp = especieDiagrama(especie);
  const hall = c.hallazgos || [], odo = c.odontograma || {};
  const rOdo = resumenOdontograma(odo);
  if (!hall.length && !rOdo) return '';
  return `<details class="diagramas"><summary>${hall.length ? `Mapa del cuerpo (${hall.length})` : ''}${hall.length && rOdo ? ' · ' : ''}${rOdo ? 'Odontograma' : ''}</summary>
    ${hall.length ? `${sp ? mapaSVG(sp, hall) : ''}<ol class="hallazgos">${hall.map(h => `<li>${esc(textoHallazgo(h))}</li>`).join('')}</ol>` : ''}
    ${rOdo ? `${sp ? odontogramaSVG(sp, odo) : ''}<p class="sutil">${esc(rOdo)}</p>
      ${Object.entries(odo).filter(([, v]) => v.nota).map(([n, v]) => `<p class="sutil" style="margin:2px 0">Pieza ${esc(n)}: ${esc(v.nota)}</p>`).join('')}` : ''}
  </details>`;
}

// ================= Utilidades =================
// Quita la animación de inicio cuando termina (dura 3,6 s; con movimiento reducido, menos).
setTimeout(() => document.getElementById('bienvenida')?.remove(), 4000);
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dos = n => String(n).padStart(2, '0');
const fechaISO = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const horaDe = d => `${dos(d.getHours())}:${dos(d.getMinutes())}`;
const deISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fechaLarga = d => d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const fechaCorta = s => s ? deISO(String(s).slice(0, 10)).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fechaHora = s => new Date(s).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const edad = nac => {
  if (!nac) return '';
  const n = deISO(nac), h = new Date(); let m = (h.getFullYear() - n.getFullYear()) * 12 + h.getMonth() - n.getMonth();
  if (h.getDate() < n.getDate()) m--;
  return m < 12 ? `${Math.max(m, 0)} meses` : `${Math.floor(m / 12)} año${m >= 24 ? 's' : ''}`;
};
const ESTADOS = { agendada: 'Agendada', confirmada: 'Confirmada', atendida: 'Atendida', no_asistio: 'No asistió', cancelada: 'Cancelada' };
const ESPECIES = ['Perro', 'Gato', 'Conejo', 'Ave', 'Roedor', 'Reptil', 'Hurón', 'Fauna silvestre', 'Otro'];
const TIPOS_VACUNA = ['Vacuna', 'Antiparasitario interno', 'Antiparasitario externo', 'Otro'];
const opciones = (lista, sel) => lista.map(o => `<option${o === sel ? ' selected' : ''}>${esc(o)}</option>`).join('');

function avisar(texto, mal = false) {
  const a = document.getElementById('aviso');
  a.textContent = texto; a.className = 'ver' + (mal ? ' mal' : '');
  clearTimeout(avisar.t); avisar.t = setTimeout(() => a.className = '', 3200);
}
function datosForm(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else { const v = el.value.trim(); o[el.name] = v === '' ? null : (el.type === 'number' ? Number(v) : v); }
  }
  return o;
}
// Teléfono chileno a formato internacional para WhatsApp.
function numeroWA(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.length === 8) d = '569' + d;
  else if (d.length === 9 && d[0] === '9') d = '56' + d;
  return d.length >= 11 ? d : '';
}
const enlaceWA = (tel, texto) => { const n = numeroWA(tel); return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : ''; };
const textoRecordatorioCita = c => {
  const d = new Date(c.inicio);
  return `Hola ${c.tutor_nombre || ''}, le recordamos la hora de ${c.mascota || 'su mascota'} en ${clinica.nombre} ` +
    `el ${fechaLarga(d)} a las ${horaDe(d)} con ${c.veterinario}.${clinica.direccion ? ' Dirección: ' + [clinica.direccion, clinica.ciudad].filter(Boolean).join(', ') + '.' : ''} ` +
    `Si no puede asistir, avísenos por este medio. ¡Gracias!`;
};
const textoRecordatorioVacuna = v =>
  `Hola ${v.paciente?.tutor?.nombre || ''}, le recordamos que a ${v.paciente?.nombre || 'su mascota'} le corresponde ` +
  `${v.tipo === 'Vacuna' ? 'la vacuna' : 'el ' + v.tipo.toLowerCase()} ${v.producto} el ${fechaLarga(deISO(v.proxima))}. ` +
  `Puede reservar su hora respondiendo este mensaje${clinica.sitio_web ? ' o en ' + clinica.sitio_web : ''}. ${clinica.nombre}.`;

const ICONOS = {
  agenda: '<path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
  pacientes: '<circle cx="7" cy="9" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 2-4 2s-4 0-4-2z"/>',
  recordatorios: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  equipo: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .6 3 2.8 3 6"/>',
  clinica: '<path d="M3 21h18M5 21V9l7-5 7 5v12M10 21v-5h4v5M12 9v4M10 11h4"/>',
  caja: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  inventario: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  panel: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  hospital: '<path d="M3 20h18M5 20V8h14v12M9 4h6v4H9zM12 11v6M9 14h6"/>',
  peluqueria: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  clientes: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  compras: '<path d="M3 4h2l2.4 11h11.2L21 7H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  turnos: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  auditoria: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  instrucciones: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>'
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONOS[n]}</svg>`;

function dialogo(html, alMontar) {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="contenido">${html}</div>`;
  document.body.append(d);
  d.addEventListener('close', () => { detenerDictado(); d.remove(); });
  d.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => d.close()));
  alMontar?.(d);
  agregarMicrofonos(d);
  // Si el diálogo cambia su contenido (cuentas, presupuestos…), los campos nuevos también reciben micrófono.
  new MutationObserver(() => agregarMicrofonos(d)).observe(d, { childList: true, subtree: true });
  d.showModal();
  return d;
}
async function intentar(fn, ok) {
  try { const r = await fn(); if (ok) avisar(ok); return r; }
  catch (e) { console.error(e); avisar('No se pudo guardar: ' + (e.message || e), true); throw e; }
}

// ================= Inicio y sesión =================
let db, sb, yo, clinica, equipo = [];
// Precios, inventario, caja y panel gerencial (gestion.js).
const gestion = crearGestion({ get db() { return db; }, get yo() { return yo; }, get clinica() { return clinica; }, get equipo() { return equipo; },
  esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones, mostrar: () => mostrar() });
// Hospitalización, UCI, cirugías y exámenes (hospital.js).
const hospital = crearHospital({ get db() { return db; }, get yo() { return yo; }, get clinica() { return clinica; }, get equipo() { return equipo; },
  esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones, gestion, mostrar: () => mostrar() });
// Presupuestos, peluquería, horas pedidas desde el portal, campañas y fidelización (clientes.js).
const clientes = crearClientes({ get db() { return db; }, get yo() { return yo; }, get clinica() { return clinica; }, get equipo() { return equipo; },
  esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones, gestion, numeroWA, mostrar: () => mostrar(),
  agendarCita: (c, alGuardar) => dialogoCita(c, alGuardar), refrescar: () => refrescarDatos() });
// Proveedores y compras, turnos del equipo y auditoría (admin.js).
const admin = crearAdmin({ get db() { return db; }, get yo() { return yo; }, get clinica() { return clinica; }, get equipo() { return equipo; },
  esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones, numeroWA, mostrar: () => mostrar() });
const configurado = SUPABASE_URL && SUPABASE_ANON_KEY;
const llegoDeInvitacion = /type=(invite|recovery)/.test(location.hash);

async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (localStorage.getItem('vetlosandes-modo') === 'demo' || !configurado) {
    if (localStorage.getItem('vetlosandes-modo') === 'demo') return entrarDemo();
    return pantallaSinConfigurar();
  }
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((evento) => { if (evento === 'PASSWORD_RECOVERY') pantallaNuevaClave(); if (evento === 'SIGNED_OUT') pantallaLogin(); });
  // Sin señal: se entra con la copia guardada en este equipo.
  const guardado = localStorage.getItem('app-vet-usuario');
  let session = null;
  try { session = (await sb.auth.getSession()).data.session; } catch (e) { /* sin red */ }
  if (!session && guardado && !navigator.onLine) return entrar({ id: guardado });
  if (!session) return pantallaLogin();
  if (llegoDeInvitacion) return pantallaNuevaClave();
  await entrar(session.user);
}

async function entrar(usuario) {
  db?.cerrar?.();
  db = await crearLocal(sb, usuario.id, { generarPDFBase64: async d => (await generarPDF(d, clinica?.logo)).output('datauristring').split(',')[1] });
  localStorage.setItem('app-vet-usuario', usuario.id);
  if (!(await db.tieneDatos())) {
    if (!navigator.onLine) { $app.innerHTML = '<div class="login"><div class="tarjeta"><h1>Sin conexión</h1><p>La primera vez en este equipo se necesita internet para descargar los datos de la clínica.</p></div></div>'; return; }
    $app.innerHTML = '<p class="cargando">Descargando los datos de la clínica a este equipo…</p>';
    await db.sincronizar();
  } else db.sincronizar();
  equipo = await db.perfiles();
  yo = equipo.find(p => p.id === usuario.id);
  // Vendedor de la app: entra a su panel de clientes (y puede pasar a su clínica si también tiene una).
  if (navigator.onLine && !sessionStorage.getItem('ver-clinica')) {
    const { data: vendedor } = await sb.rpc('soy_vendedor').then(r => r, () => ({}));
    if (vendedor) pedirManual();
    if (vendedor) return abrirPanelVendedor($app, {
      cargar: async () => { const { data, error } = await sb.rpc('metricas_plataforma'); if (error) throw error; return data; },
      cambiarPlan: async (id, plan, hasta) => { const { error } = await sb.rpc('cambiar_plan', { p_clinica: id, p_plan: plan, p_hasta: hasta }); if (error) throw error; },
      salir: () => sb.auth.signOut().then(() => location.reload()),
      irClinica: yo?.clinica_id ? () => { sessionStorage.setItem('ver-clinica', '1'); entrar(usuario); } : null
    });
  }
  if (yo && !yo.clinica_id) {
    // ¿Lo invitaron a una clínica? Si no, puede crear la suya.
    const { data: unida } = await sb.rpc('aceptar_invitacion');
    if (!unida) {
      const { data: tutor } = await sb.rpc('soy_tutor');
      if (tutor) pedirManual();
      if (tutor) return abrirPortalTutor(async () => (await sb.rpc('mi_historial')).data || [], () => sb.auth.signOut().then(() => location.reload()),
        async (mensajes, paciente_id) => { const { data, error } = await sb.functions.invoke('bianca', { body: { mensajes, paciente_id } }); if (error || !data?.texto) throw error || new Error('sin respuesta'); return data.texto; },
        async p => { const { error } = await sb.rpc('actualizar_mis_datos', { p }); if (error) throw error; },
        { pedirHora: async x => { const { error } = await sb.rpc('pedir_hora', { p_paciente: x.paciente_id, p_dia: x.dia, p_franja: x.franja, p_servicio: x.servicio, p_motivo: x.motivo }); if (error) throw error; },
          responderPresupuesto: async (id, acepta, nombre) => { const { error } = await sb.rpc('responder_presupuesto', { p_id: id, p_acepta: acepta, p_nombre: nombre }); if (error) throw error; } });
      return pantallaCrearClinica(usuario);
    }
    await db.sincronizar();
    equipo = await db.perfiles(); yo = equipo.find(p => p.id === usuario.id);
  }
  if (!yo || !yo.activo) {
    $app.innerHTML = `<div class="login"><div class="tarjeta"><img class="logo-marca" src="iconos/savetia-logo.svg" alt="${esc(PRODUCTO)}">
      <h1>Cuenta sin acceso</h1><p>Tu cuenta (${esc(usuario.email || '')}) no está activa en la clínica. Pide al administrador que la active en Equipo.</p>
      <button class="btn sec" id="salir">Cerrar sesión</button></div></div>`;
    document.getElementById('salir').onclick = () => sb.auth.signOut();
    return;
  }
  pedirManual();

  clinica = await db.clinica();
  db.alCambiar(e => {
    if (e.cambio) { if (!document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) refrescarDatos(); }
    else pintarEstado(e);
  });
  arrancarRutas();
}
async function refrescarDatos() { equipo = await db.perfiles(); yo = equipo.find(p => p.id === yo.id) || yo; clinica = await db.clinica(); mostrar(); }

// Indicador de conexión y cambios pendientes.
function pintarEstado(e) {
  const el = document.getElementById('estado-sync'); if (!el || !e) return;
  const hora = e.ultima ? new Date(e.ultima).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '';
  const txt = !e.enLinea ? `Sin conexión${e.pendientes ? ` · ${e.pendientes} cambio${e.pendientes > 1 ? 's' : ''} por subir` : ' · trabajando con la copia local'}`
    : e.sincronizando ? 'Sincronizando…'
    : e.pendientes ? `${e.pendientes} cambio${e.pendientes > 1 ? 's' : ''} por subir`
    : `Al día${hora ? ' · ' + hora : ''}`;
  el.className = 'estado-sync ' + (!e.enLinea ? 'offline' : e.pendientes || e.sincronizando ? 'pendiente' : 'ok');
  el.textContent = txt;
  el.title = e.errores?.length ? 'Cambios rechazados: ' + e.errores.map(x => `${x.tabla}: ${x.mensaje}`).join(' | ') : '';
}

function pantallaCrearClinica(usuario) {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img class="logo-marca" src="iconos/savetia-logo.svg" alt="${esc(PRODUCTO)}">
    <h1>Registra tu clínica</h1>
    <p class="sutil">Tu cuenta (${esc(usuario.email)}) aún no pertenece a ninguna clínica. Si te invitaron, pide que usen este mismo correo. Si no, crea la tuya: quedarás como administrador.</p>
    <p class="sutil"><b>¿Eres tutor de una mascota?</b> Pide a tu veterinaria que registre este correo en la ficha de tu mascota y vuelve a entrar para ver su historial.</p>
    <form id="f-clinica">
      <label>Nombre de la clínica<input name="nombre" required></label>
      <label>Ciudad<input name="ciudad"></label>
      <label>Teléfono<input name="telefono" type="tel"></label>
      <button class="btn">Crear clínica</button><p class="sutil" id="msg"></p>
      <a href="#" id="salir" class="sutil">Cerrar sesión</a>
    </form></div></div>`;
  document.getElementById('salir').onclick = e => { e.preventDefault(); sb.auth.signOut(); };
  const f = document.getElementById('f-clinica');
  f.onsubmit = async e => {
    e.preventDefault(); const v = datosForm(f);
    const { error } = await sb.rpc('crear_clinica', { p_nombre: v.nombre, p_ciudad: v.ciudad, p_telefono: v.telefono });
    if (error) { document.getElementById('msg').textContent = error.message; return; }
    entrar(usuario);
  };
}

function entrarDemo() {
  localStorage.setItem('vetlosandes-modo', 'demo');
  db = demo();
  Promise.all([db.perfiles(), db.clinica()]).then(([p, c]) => { equipo = p; yo = p[0]; clinica = c; arrancarRutas(); });
}

function pantallaSinConfigurar() {
  $app.innerHTML = `<div class="login"><div class="tarjeta ancha"><img class="logo-marca" src="iconos/savetia-logo.svg" alt="${esc(PRODUCTO)}">
    <p class="sutil" style="text-align:center">Prueba la app con datos de ejemplo que quedan solo en este equipo. Elige cómo quieres verla:</p>
    <div class="versiones">
      <button class="version" id="demo"><b>Clínica veterinaria</b><span>Administrador, veterinario o recepción: agenda, fichas, recetas y equipo.</span></button>
      <button class="version" id="demo-tutor"><b>Tutor de una mascota</b><span>Historial de sus mascotas, vacunas, citas, recetas, sus datos y Bianca.</span></button>
      <button class="version" id="demo-vendedor"><b>Vendedor de la app</b><span>Tus clínicas clientes, planes y cómo usan el servicio.</span></button>
    </div>
    <p style="text-align:center;margin:14px 0 0"><a href="#" id="ver-instalar">Cómo instalar la app en tu equipo</a></p></div></div>`;
  document.getElementById('demo').onclick = entrarDemo;
  document.getElementById('demo-tutor').onclick = portalDemo;
  document.getElementById('demo-vendedor').onclick = () => abrirPanelVendedor($app, { cargar: async () => metricasDemo(), cambiarPlan: async () => { }, salir: () => location.reload(), demo: true });
  document.getElementById('ver-instalar').onclick = e => { e.preventDefault(); dialogoInstalar(); };
}

// Cómo instalar la app en cada sistema. Siempre desde la dirección oficial con candado (https).
function dialogoInstalar() {
  const ua = navigator.userAgent;
  const so = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : /Mac/.test(ua) ? 'mac' : 'windows';
  const pasos = {
    windows: ['Windows', 'Abre la app en <b>Microsoft Edge</b> o <b>Google Chrome</b>.', 'Toca el ícono de instalar en la barra de direcciones (un monitor con una flecha), o el menú ⋯ → <b>Aplicaciones → Instalar esta aplicación</b>.', 'Queda en el menú Inicio y en la barra de tareas, en su propia ventana.'],
    mac: ['Mac', 'En <b>Safari</b> (macOS Sonoma o más nuevo): menú Archivo → <b>Agregar al Dock</b>.', 'En <b>Chrome</b> o <b>Edge</b>: ícono de instalar en la barra de direcciones.', 'Queda en el Dock y en Aplicaciones, en su propia ventana.'],
    android: ['Android', 'Abre la app en <b>Chrome</b>.', 'Toca <b>Instalar app</b> en el aviso de abajo, o el menú ⋮ → <b>Instalar app</b> / <b>Agregar a la pantalla principal</b>.', 'Queda como una app más, con su ícono, y funciona sin señal.'],
    ios: ['iPhone y iPad', 'Abre la app en <b>Safari</b>.', 'Toca <b>Compartir</b> (el cuadrado con la flecha) → <b>Agregar a inicio</b>.', 'Ábrela siempre desde ese ícono: así funciona sin señal y a pantalla completa.']
  };
  const bloque = k => `<details${k === so ? ' open' : ''}><summary>${pasos[k][0]}${k === so ? ' · este equipo' : ''}</summary><ol>${pasos[k].slice(1).map(x => `<li>${x}</li>`).join('')}</ol></details>`;
  dialogo(`<h2>Instalar la app</h2>
    <p class="sutil">No se descarga ningún archivo ni instalador: se instala desde el navegador, igual en todos los equipos, y se actualiza sola.</p>
    <div class="instalar">${['windows', 'mac', 'android', 'ios'].map(bloque).join('')}</div>
    <h3>Para instalarla de forma segura</h3>
    <ul class="seguro">
      <li>Instálala solo desde la dirección oficial que te dio tu clínica, con el <b>candado</b> en la barra (https).</li>
      <li>La app no pide permisos del equipo (cámara, contactos, archivos) y no instala programas.</li>
      <li>Cada persona entra con su propia cuenta. Si el equipo es compartido, usa <b>Cerrar sesión</b>: así se borra la copia de los datos guardada en ese equipo.</li>
      <li>Protege el equipo con clave o huella: la app guarda una copia para trabajar sin señal.</li>
    </ul>
    <div class="acciones"><button class="btn" data-cerrar>Entendido</button></div>`);
}

// Manual de bienvenida: el servidor envía por correo, una sola vez por tipo de cuenta, el manual que le corresponde.
function pedirManual() {
  if (!navigator.onLine || !sb) return;
  sb.functions.invoke('correo', { body: { accion: 'bienvenida' } }).catch(() => {});
}

// ===== Cuentas recordadas en este equipo =====
// Programa de Windows/Mac: correo y contraseña cifrada por el sistema (ver escritorio/preload.js).
// Navegador y app de Android: solo el correo aquí; la contraseña la guarda el gestor de contraseñas del navegador o de Google.
const puenteCuentas = window.savetiaCuentas || null;
const CLAVE_CUENTAS = 'savetia-cuentas';
const correosLocales = () => { try { return JSON.parse(localStorage.getItem(CLAVE_CUENTAS) || '[]'); } catch { return []; } };
async function cuentasRecordadas() {
  const locales = correosLocales();
  const prog = puenteCuentas ? await puenteCuentas.listar().catch(() => []) : [];
  return [...new Set([...prog, ...locales].map(c => c.toLowerCase()))].sort();
}
async function recordarCuenta(correo, clave) {
  correo = correo.trim().toLowerCase();
  localStorage.setItem(CLAVE_CUENTAS, JSON.stringify([...new Set([correo, ...correosLocales()])].slice(0, 8)));
  if (puenteCuentas) { if (await puenteCuentas.disponible().catch(() => false)) await puenteCuentas.guardar(correo, clave).catch(() => {}); return; }
  // Chrome y Edge (computador y Android): ofrece "¿Guardar contraseña?" del navegador.
  if (window.PasswordCredential && navigator.credentials?.store) {
    try { await navigator.credentials.store(new PasswordCredential({ id: correo, password: clave, name: correo })); } catch { /* el navegador decide */ }
  }
}
async function olvidarCuenta(correo) {
  localStorage.setItem(CLAVE_CUENTAS, JSON.stringify(correosLocales().filter(c => c !== correo)));
  if (puenteCuentas) await puenteCuentas.olvidar(correo).catch(() => {});
}
async function pintarCuentasRecordadas(f) {
  const caja = document.getElementById('cuentas-rec');
  const lista = await cuentasRecordadas().catch(() => []);
  if (!caja || !lista.length) { if (caja) caja.hidden = true; return; }
  caja.hidden = false;
  caja.innerHTML = `<p class="sutil">Entrar como</p>${lista.map(c => `<div class="cuenta-rec"><button type="button" class="crece" data-cuenta="${esc(c)}"><span class="avatar-cuenta">${esc(c[0].toUpperCase())}</span>${esc(c)}</button><button type="button" class="olvidar" data-olvidar="${esc(c)}" title="Olvidar esta cuenta en este equipo" aria-label="Olvidar ${esc(c)}">✕</button></div>`).join('')}`;
  caja.querySelectorAll('[data-cuenta]').forEach(b => b.onclick = async () => {
    const correo = b.dataset.cuenta;
    f.correo.value = correo; f.clave.value = '';
    const clave = puenteCuentas ? await puenteCuentas.clave(correo).catch(() => null) : null;
    if (clave) { f.clave.value = clave; f.requestSubmit(); } else f.clave.focus();
  });
  caja.querySelectorAll('[data-olvidar]').forEach(b => b.onclick = async () => {
    if (!confirm(`¿Olvidar ${b.dataset.olvidar} en este equipo? Tendrás que escribir el correo y la contraseña la próxima vez.`)) return;
    await olvidarCuenta(b.dataset.olvidar); pintarCuentasRecordadas(f);
  });
}

function pantallaLogin(mensaje = '') {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img class="logo-marca" src="iconos/savetia-logo.svg" alt="${esc(PRODUCTO)}">
    <div id="cuentas-rec" class="cuentas-rec" hidden></div>
    <form id="f-login">
      <label id="l-nombre" hidden>Tu nombre<input name="nombre" autocomplete="name"></label>
      <label>Correo<input name="correo" type="email" autocomplete="username" required></label>
      <label>Contraseña<input name="clave" type="password" autocomplete="current-password" minlength="8" required></label>
      <label class="check" id="l-recordar"><input type="checkbox" name="recordar" checked> Recordar mi cuenta en este equipo</label>
      <button class="btn" id="b-entrar">Entrar</button>
      <p class="sutil" id="msg">${esc(mensaje)}</p>
      <a href="#" id="olvide" class="sutil">Olvidé mi contraseña</a>
      <a href="#" id="registro" class="sutil">¿Primera vez? Crear una cuenta</a>
      <a href="#" id="ver-instalar" class="sutil">Cómo instalar la app</a>
    </form></div></div>`;
  document.getElementById('ver-instalar').onclick = e => { e.preventDefault(); dialogoInstalar(); };
  const f = document.getElementById('f-login'), msg = document.getElementById('msg');
  let creando = false;
  document.getElementById('registro').onclick = e => {
    e.preventDefault(); creando = !creando;
    document.getElementById('l-nombre').hidden = !creando;
    document.getElementById('l-recordar').hidden = creando;
    document.getElementById('b-entrar').textContent = creando ? 'Crear cuenta' : 'Entrar';
    e.target.textContent = creando ? 'Ya tengo cuenta' : '¿Primera vez? Crear una cuenta';
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const { correo, clave, nombre } = datosForm(f);
    if (creando) {
      msg.textContent = 'Creando cuenta…';
      const { data, error } = await sb.auth.signUp({ email: correo, password: clave,
        options: { data: { nombre: nombre || '' }, emailRedirectTo: location.href.split('#')[0] } });
      if (error) { msg.textContent = 'No se pudo crear: ' + error.message; return; }
      if (!data.session) { msg.textContent = 'Te enviamos un correo para confirmar tu cuenta. Ábrelo y vuelve a entrar.'; return; }
      return entrar(data.user);
    }
    msg.textContent = 'Entrando…';
    const { data, error } = await sb.auth.signInWithPassword({ email: correo, password: clave });
    if (error) { msg.textContent = 'Correo o contraseña incorrectos.'; return; }
    if (f.recordar.checked) await recordarCuenta(correo, clave);
    entrar(data.user);
  };
  pintarCuentasRecordadas(f);
  document.getElementById('olvide').onclick = async e => {
    e.preventDefault();
    const correo = f.correo.value.trim();
    if (!correo) { msg.textContent = 'Escribe tu correo arriba y vuelve a tocar "Olvidé mi contraseña".'; return; }
    const { error } = await sb.auth.resetPasswordForEmail(correo, { redirectTo: location.href.split('#')[0] });
    msg.textContent = error ? 'No se pudo enviar el correo.' : 'Te enviamos un correo para crear una nueva contraseña.';
  };
}

function pantallaNuevaClave() {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img class="logo-marca" src="iconos/savetia-logo.svg" alt="${esc(PRODUCTO)}">
    <h1>Crea tu contraseña</h1>
    <form id="f-clave">
      <label>Tu nombre<input name="nombre" autocomplete="name"></label>
      <label>Nueva contraseña (mínimo 8 caracteres)<input name="clave" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="btn">Guardar y entrar</button><p class="sutil" id="msg"></p>
    </form></div></div>`;
  const f = document.getElementById('f-clave');
  f.onsubmit = async e => {
    e.preventDefault();
    const { nombre, clave } = datosForm(f);
    const { data, error } = await sb.auth.updateUser({ password: clave });
    if (error) { document.getElementById('msg').textContent = 'No se pudo guardar: ' + error.message; return; }
    if (nombre) await sb.from('perfiles').update({ nombre }).eq('id', data.user.id);
    history.replaceState(null, '', location.pathname + '#/agenda');
    entrar(data.user);
  };
}

// ================= Navegación =================
const RUTAS = { agenda: vistaAgenda, pacientes: vistaPacientes, paciente: vistaPaciente, recordatorios: vistaRecordatorios, equipo: vistaEquipo, clinica: vistaClinica,
  caja: (el, r) => gestion.vistaCaja(el, r), inventario: (el, r) => gestion.vistaInventario(el, r), panel: (el, r) => gestion.vistaPanel(el, r),
  hospital: (el, r) => hospital.vistaHospital(el, r),
  peluqueria: (el, r) => clientes.vistaPeluqueria(el, r), clientes: (el, r) => clientes.vistaClientes(el, r),
  compras: (el, r) => admin.vistaCompras(el, r), turnos: (el, r) => admin.vistaTurnos(el, r), auditoria: (el, r) => admin.vistaAuditoria(el, r),
  planes: vistaPlanes, instrucciones: vistaInstrucciones };
const plan = () => planDe(clinica, db.demo);
function arrancarRutas() {
  window.onhashchange = mostrar;
  if (!/^#\//.test(location.hash)) history.replaceState(null, '', '#/agenda');
  mostrar();
}
function ruta() {
  const [camino, qs] = location.hash.slice(2).split('?');
  const [nombre, id] = camino.split('/');
  return { nombre: RUTAS[nombre] ? nombre : 'agenda', id, params: new URLSearchParams(qs || '') };
}
// Logo de la clínica: lo sube su administrador en Clínica. Sin logo se muestra un espacio en blanco.
// El logo de SaVetia se usa solo en las pantallas de inicio.
function logoClinica(logo, tam = '') {
  return logo ? `<img class="logo-clinica ${tam}" src="${esc(logo)}" alt="Logo de la clínica">` : `<span class="logo-clinica sin-logo ${tam}">Tu logo</span>`;
}
function marco(activa) {
  const enlaces = [...(yo.rol === 'admin' ? [['panel', 'Panel']] : []), ['agenda', 'Agenda'], ['pacientes', 'Pacientes'], ['hospital', 'Hospital'], ['peluqueria', 'Peluquería'], ['caja', 'Caja'], ['inventario', 'Inventario'], ['compras', 'Compras'], ['clientes', 'Clientes'],
    ['recordatorios', 'Recordatorios'], ['turnos', 'Turnos'], ['equipo', 'Equipo'], ['clinica', 'Clínica'], ...(yo.rol === 'admin' ? [['auditoria', 'Auditoría']] : []), ['instrucciones', 'Instrucciones']];
  $app.innerHTML = `<div class="marco">
    <nav class="menu">
      <a class="marca" href="#/clinica" title="Logo y datos de la clínica">${logoClinica(clinica.logo)}<span>${esc(clinica.nombre)}</span></a>
      ${enlaces.map(([r, t]) => `<a href="#/${r}" class="${r === activa ? 'activo' : ''}${incluye(plan(), r) ? '' : ' bloqueado'}">${ico(r)}<span>${t}</span>${incluye(plan(), r) ? '' : '<i class="candado" aria-label="No incluido en tu plan">🔒</i>'}</a>`).join('')}
      ${plan() === 'Prueba' ? `<a href="#/planes" class="plan-menu${activa === 'planes' ? ' activo' : ''}"><b>${vencido(clinica) ? 'Tu plan venció' : 'Prueba gratis'}</b><span>Ver planes y desbloquear todo</span></a>` : ''}
      <div class="pie">${esc(yo.nombre)}${db.demo ? ' · <b>modo prueba</b>' : ''}<br>
        ${!db.demo && sessionStorage.getItem('ver-clinica') ? '<button class="btn chico sec" id="ir-vendedor">Panel del vendedor</button> ' : ''}<button class="btn chico sec" id="salir">${db.demo ? 'Salir del modo prueba' : 'Cerrar sesión'}</button></div>
    </nav><header class="barra-movil"><a class="marca" href="#/clinica">${logoClinica(clinica.logo)}<span>${esc(clinica.nombre)}</span></a></header><main id="vista"></main></div>${db.demo ? '' : '<button id="estado-sync" class="estado-sync"></button>'}`;
  document.getElementById('salir').onclick = async () => {
    if (db.demo) { localStorage.removeItem('vetlosandes-modo'); location.reload(); return; }
    const pend = await db.pendientes();
    if (pend && !confirm(`Hay ${pend} cambio(s) sin subir porque no hay conexión. Si cierras sesión se perderán. ¿Cerrar igual?`)) return;
    db.cerrar(); indexedDB.deleteDatabase('app-vet-' + yo.id); localStorage.removeItem('app-vet-usuario');
    await sb.auth.signOut().catch(() => {}); location.reload();
  };
  const irV = document.getElementById('ir-vendedor');
  if (irV) irV.onclick = () => { sessionStorage.removeItem('ver-clinica'); location.hash = ''; location.reload(); };
  const est = document.getElementById('estado-sync');
  if (est) { est.onclick = () => db.sincronizar(); db.estado().then(pintarEstado); }
  return document.getElementById('vista');
}
async function mostrar() {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const r = ruta();
  const el = marco(r.nombre === 'paciente' ? 'pacientes' : r.nombre);
  el.innerHTML = '<p class="cargando">Cargando…</p>';
  if (!incluye(plan(), r.nombre)) { await revisarPagos(); el.innerHTML = pantallaBloqueada(r.nombre, plan(), clinica, undefined, puedePagar); activarPeriodos(el, plan(), MODULO[r.nombre], clinica); return; }
  try { await RUTAS[r.nombre](el, r); }
  catch (e) { console.error(e); el.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; }
}

// ================= Instrucciones de uso =================
function vistaInstrucciones(el, r) {
  const propio = NIVELES[yo.rol] ? yo.rol : 'veterinario';
  // El administrador puede ver las instrucciones de cada nivel para explicárselas a su equipo y a los tutores.
  const nivel = yo.rol === 'admin' && NIVELES[r.params.get('n')] && r.params.get('n') !== 'vendedor' ? r.params.get('n') : propio;
  el.innerHTML = `<div class="cabecera"><h1>Instrucciones de uso</h1></div>
    ${yo.rol === 'admin' ? `<div class="pestanas">${['admin', 'veterinario', 'recepcion', 'tutor'].map(k => `<button data-n="${k}" class="${k === nivel ? 'activo' : ''}">${NIVELES[k].nombre}</button>`).join('')}</div>` : ''}
    ${htmlInstrucciones(nivel)}`;
  el.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { location.hash = '#/instrucciones?n=' + b.dataset.n; });
}

// ================= Planes =================
// Pago en línea con Mercado Pago (función "pagos"). El botón aparece solo si el servidor lo permite para esta cuenta.
let puedePagar = false, pagosRevisado = false;
async function revisarPagos() {
  if (pagosRevisado || db?.demo || !sb || !navigator.onLine || yo?.rol !== 'admin') return puedePagar;
  pagosRevisado = true;
  try { const { data } = await sb.functions.invoke('pagos', { body: { accion: 'estado' } }); puedePagar = !!data?.puede; } catch { puedePagar = false; }
  return puedePagar;
}
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-pagar]'); if (!b || b.disabled) return;
  b.disabled = true; const txt = b.innerHTML; b.textContent = 'Abriendo Mercado Pago…';
  try {
    const { data, error } = await sb.functions.invoke('pagos', { body: { accion: 'crear', plan: b.dataset.pagar, meses: Number(b.dataset.meses) } });
    if (error || !data?.url) throw new Error(data?.error || (await error?.context?.json?.().catch(() => null))?.error || 'No se pudo iniciar el pago.');
    location.href = data.url;
  } catch (err) { avisar(err.message, true); b.disabled = false; b.innerHTML = txt; }
});

async function vistaPlanes(el, r) {
  const resultado = r?.params?.get('pago');
  if (resultado === 'ok') { // vuelve de Mercado Pago: el aviso de pago activa el plan en segundos
    for (let i = 0; i < 6 && !db.demo; i++) { clinica = await db.clinica(); if (plan() !== 'Prueba') break; await new Promise(res => setTimeout(res, 2500)); }
    try { if (!db.demo) clinica = (await sb.from('clinicas').select('*').eq('id', clinica.id).single()).data || clinica; } catch { /* sin conexión */ }
  }
  await revisarPagos();
  const p = plan();
  const aviso = resultado === 'ok' ? '<div class="tarjeta plan-ok"><b>¡Pago recibido, gracias!</b> Tu plan queda activo en unos segundos. Si no ves el cambio, cierra y vuelve a abrir la app.</div>'
    : resultado === 'pendiente' ? '<div class="tarjeta plan-aviso"><b>Tu pago está en proceso.</b> Cuando Mercado Pago lo confirme, el plan se activa solo.</div>'
    : resultado === 'error' ? '<div class="tarjeta plan-error"><b>El pago no se completó.</b> No se hizo ningún cobro. Puedes intentarlo de nuevo.</div>' : '';
  el.innerHTML = `<div class="cabecera"><h1>Planes de SaVetia</h1></div>${aviso}
    <div class="tarjeta plan-aviso"><p><b>${p === 'Prueba' ? (vencido(clinica) ? `Tu plan ${esc(clinica.plan)} venció: la clínica volvió a la prueba gratis.` : 'Estás usando la prueba gratis.') : `Tu plan es ${esc(p)}${clinica.plan_hasta && !db.demo ? ', vigente hasta el ' + new Date(clinica.plan_hasta + 'T12:00').toLocaleDateString('es-CL') : ''}.`}</b></p>
      <p class="sutil">${p === 'Prueba' ? 'Incluye ' + RESUMEN.Prueba.join(', ').toLowerCase() + '. ' : ''}Al cambiar de plan se activa al tiro y tus datos se mantienen.</p></div>
    ${tarjetasPlanes(p, p === 'Prueba' ? 'Profesional' : null, clinica, 12, puedePagar)}
    <div id="mis-pagos"></div>
    ${db.demo ? `<h2>Modo prueba</h2><label style="max-width:320px">Ver la app como si la clínica tuviera el plan<select id="plan-demo">${['Prueba', 'Básico', 'Profesional', 'Clínica plus'].map(x => `<option${x === p ? ' selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}`;
  activarPeriodos(el, p, p === 'Prueba' ? 'Profesional' : null, clinica);
  el.querySelector('#plan-demo')?.addEventListener('change', e => { localStorage.setItem('savetia-plan-demo', e.target.value); mostrar(); });
  if (!db.demo && yo.rol === 'admin' && navigator.onLine) {
    const { data: pagos } = await sb.from('pagos').select('creado, plan, meses, total, estado, plan_hasta, prueba').order('creado', { ascending: false }).limit(12).then(x => x, () => ({}));
    const hechos = (pagos || []).filter(x => x.estado !== 'pendiente');
    if (hechos.length) el.querySelector('#mis-pagos').innerHTML = `<h2>Pagos de la clínica</h2><div class="lista">${hechos.map(x => `<div class="item"><span class="crece"><b>Plan ${esc(x.plan)} · ${x.meses} ${x.meses === 1 ? 'mes' : 'meses'}</b>
      <span class="sutil">${new Date(x.creado).toLocaleDateString('es-CL')} · ${pesos(x.total)} IVA incl.${x.plan_hasta ? ' · vigente hasta ' + new Date(x.plan_hasta + 'T12:00').toLocaleDateString('es-CL') : ''}${x.prueba ? ' · prueba' : ''}</span></span>
      <span class="chip ${x.estado === 'aprobado' ? 'confirmada' : 'cancelada'}">${x.estado === 'aprobado' ? 'Pagado' : x.estado === 'rechazado' ? 'Rechazado' : 'Anulado'}</span></div>`).join('')}</div>`;
  }
}

// ================= Agenda =================
const minutosCita = () => clinica?.minutos_cita || 30;
function veterinarios() {
  return [...new Set(equipo.filter(p => p.activo && p.agenda_nombre).map(p => p.agenda_nombre))];
}
function bloques(vet, dia) {
  const out = [], MINUTOS_CITA = minutosCita();
  const horario = equipo.find(p => p.agenda_nombre === vet)?.horario || {};
  (horario[dia.getDay()] || []).forEach(([a, b]) => {
    const [ha, ma] = a.split(':').map(Number), [hb, mb] = b.split(':').map(Number);
    for (let m = ha * 60 + ma; m + MINUTOS_CITA <= hb * 60 + mb; m += MINUTOS_CITA) out.push(`${dos(Math.floor(m / 60))}:${dos(m % 60)}`);
  });
  return out;
}

// Días cerrados: un cierre aplica si es de toda la clínica o del profesional, y cubre la fecha.
const MOTIVOS_CIERRE = ['Feriado', 'Vacaciones', 'Capacitación', 'Congreso', 'Licencia médica', 'Mantención', 'Otro'];
const cierresDe = (bloqueos, vet, dia) => { const f = fechaISO(dia); return bloqueos.filter(b => (!b.veterinario || b.veterinario === vet) && b.desde <= f && b.hasta >= f); };
const horaCerrada = (bloqueos, vet, dia, h, dur = minutosCita()) => cierresDe(bloqueos, vet, dia).find(b => {
  if (!b.hora_inicio) return true;
  const [ha, ma] = h.split(':').map(Number), ini = ha * 60 + ma, fin = ini + dur;
  const a = b.hora_inicio.slice(0, 5).split(':').map(Number), z = b.hora_fin.slice(0, 5).split(':').map(Number);
  return ini < z[0] * 60 + z[1] && fin > a[0] * 60 + a[1];
});
const diaCerrado = (bloqueos, vet, dia) => cierresDe(bloqueos, vet, dia).find(b => !b.hora_inicio);
const textoCierre = b => `${b.hora_inicio ? `Cerrado de ${b.hora_inicio.slice(0, 5)} a ${b.hora_fin.slice(0, 5)}` : 'Cerrado todo el día'}${b.motivo ? ' · ' + b.motivo : ''}`;
const rangoCierre = b => b.desde === b.hasta ? mayus(fechaLarga(deISO(b.desde))) : `Del ${fechaCorta(b.desde)} al ${fechaCorta(b.hasta)}`;

// Colores fijos por profesional (según su orden en el equipo).
const COLORES_VET = ['#3fb8b2', '#a08ae6', '#ec9ab2', '#7fb6e6', '#7cc08d', '#dcb05c', '#b39a87'];
const colorVet = v => { const i = veterinarios().indexOf(v); return COLORES_VET[(i < 0 ? 6 : i) % COLORES_VET.length]; };
const lunes = d => sumarDias(d, -((d.getDay() + 6) % 7));
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
// Preferencia de vista y profesional, recordada en el equipo.
const prefAgenda = () => { try { return JSON.parse(localStorage.getItem('agenda-vista') || '{}'); } catch { return {}; } };

async function vistaAgenda(el, r) {
  const pref = prefAgenda();
  const dia = r.params.get('d') ? deISO(r.params.get('d')) : new Date(new Date().setHours(0, 0, 0, 0));
  const modo = ['dia', 'semana', 'mes'].includes(r.params.get('v')) ? r.params.get('v') : (pref.v || 'dia');
  const todos = veterinarios();
  let quien = r.params.has('p') ? r.params.get('p') : (pref.p ?? '');
  if (quien && !todos.includes(quien)) quien = '';
  try { localStorage.setItem('agenda-vista', JSON.stringify({ v: modo, p: quien })); } catch { }
  const irA = (d, v = modo, p = quien) => `#/agenda?d=${fechaISO(d)}&v=${v}&p=${encodeURIComponent(p)}`;

  // Rango a cargar según la vista.
  let desde, hasta, paso;
  if (modo === 'dia') { desde = dia; hasta = sumarDias(dia, 1); paso = n => sumarDias(dia, n); }
  else if (modo === 'semana') { desde = lunes(dia); hasta = sumarDias(desde, 7); paso = n => sumarDias(dia, 7 * n); }
  else { const p1 = new Date(dia.getFullYear(), dia.getMonth(), 1); desde = lunes(p1); hasta = sumarDias(desde, 42); paso = n => new Date(dia.getFullYear(), dia.getMonth() + n, 1); }
  let citas = await db.citas(desde, hasta);
  const bloqueos = await db.bloqueos();
  const esAdmin = yo.rol === 'admin';
  const vets = quien ? [quien] : [...todos];
  if (!quien) citas.forEach(c => !vets.includes(c.veterinario) && vets.push(c.veterinario));
  if (quien) citas = citas.filter(c => c.veterinario === quien);
  const ahora = new Date();
  const libresDe = (v, d, suyas) => {
    const ocupadas = new Set(suyas.filter(c => c.estado !== 'cancelada').map(c => horaDe(new Date(c.inicio))));
    return bloques(v, d).filter(h => !ocupadas.has(h) && new Date(`${fechaISO(d)}T${h}`) > ahora && !horaCerrada(bloqueos, v, d, h));
  };
  // Cierre que afecta a lo que se está mirando (toda la clínica o el profesional filtrado).
  const cierreVista = d => quien ? cierresDe(bloqueos, quien, d) : bloqueos.filter(b => !b.veterinario && b.desde <= fechaISO(d) && b.hasta >= fechaISO(d));
  const etiquetaCierre = d => { const c = cierreVista(d); return c.length ? c.map(b => `<span class="cerrado-tag" title="${esc(textoCierre(b))}">${b.hora_inicio ? b.hora_inicio.slice(0, 5) + '–' + b.hora_fin.slice(0, 5) : 'Cerrado'}${b.motivo ? ' · ' + esc(b.motivo) : ''}</span>`).join('') : ''; };
  const avisoCierre = (b, conBoton = esAdmin) => `<div class="aviso-cierre"><span class="crece"><b>${esc(textoCierre(b))}</b>${b.veterinario ? ` <span class="sutil">· ${esc(b.veterinario)}</span>` : ' <span class="sutil">· toda la clínica</span>'}${b.desde !== b.hasta ? `<br><span class="sutil">${esc(rangoCierre(b))}</span>` : ''}</span>${conBoton ? `<button class="btn chico sec" data-reabrir="${b.id}">Reabrir</button>` : ''}</div>`;
  const delDia = d => citas.filter(c => fechaISO(new Date(c.inicio)) === fechaISO(d)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const libresDia = d => vets.reduce((n, v) => n + libresDe(v, d, delDia(d).filter(c => c.veterinario === v)).length, 0);

  const titulo = modo === 'dia' ? mayus(fechaLarga(dia))
    : modo === 'semana' ? `Semana del ${desde.getDate()} de ${desde.toLocaleDateString('es-CL', { month: 'long' })} al ${sumarDias(desde, 6).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}`
    : mayus(dia.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }));
  const pastilla = c => `<button class="cal-cita ${c.estado}" data-cita="${c.id}" style="--c:${colorVet(c.veterinario)}" title="${esc(c.veterinario)}">
      <b>${horaDe(new Date(c.inicio))}</b> ${esc(c.mascota || 'Sin mascota')}${modo === 'semana' ? `<span>${esc(quien ? (c.motivo || c.tutor_nombre || '') : c.veterinario)}</span>` : ''}</button>`;

  let cuerpo;
  if (modo === 'dia') {
    const generales = bloqueos.filter(b => !b.veterinario && b.desde <= fechaISO(dia) && b.hasta >= fechaISO(dia));
    cuerpo = `${generales.map(b => avisoCierre(b)).join('')}<div class="columnas">${vets.map(v => {
      const suyas = delDia(dia).filter(c => c.veterinario === v);
      const filas = [...suyas.map(c => ({ h: horaDe(new Date(c.inicio)), c })), ...libresDe(v, dia, suyas).map(h => ({ h }))].sort((a, b) => a.h.localeCompare(b.h));
      const susCierres = cierresDe(bloqueos, v, dia).filter(b => b.veterinario);
      return `<section><h2><span class="punto" style="background:${colorVet(v)}"></span>${esc(v)}</h2>${susCierres.map(b => avisoCierre(b)).join('')}<div class="lista">${filas.length ? filas.map(({ h, c }) => c ? `
        <button class="item" data-cita="${c.id}" style="text-align:left;cursor:pointer">
          <span class="hora">${h}</span>
          <span class="crece"><b>${esc(c.mascota || 'Sin mascota')}${c.especie ? ` <span class="sutil">· ${esc(c.especie)}</span>` : ''}</b>
            <span class="sutil">${esc(c.tutor_nombre || '')}${c.motivo ? ' · ' + esc(c.motivo) : ''}</span></span>
          <span class="fila" style="flex-direction:column;align-items:flex-end">
            <span class="chip ${c.estado}">${ESTADOS[c.estado]}</span>${c.origen === 'web' ? '<span class="chip web">Web</span>' : ''}</span>
        </button>` : `<button class="item libre" data-libre="${esc(v)}|${fechaISO(dia)}|${h}"><span class="hora">${h}</span><span class="crece">Libre · agendar</span></button>`).join('')
        : `<p class="vacio">${diaCerrado(bloqueos, v, dia) ? 'Agenda cerrada este día' : 'No atiende este día'}</p>`}</div></section>`;
    }).join('') || `<p class="vacio">Aún no hay profesionales con agenda. ${yo.rol === 'admin' ? 'Ve a <a href="#/equipo">Equipo</a> y asigna a cada uno su nombre en la agenda y su horario.' : ''}</p>`}</div>`;
  } else if (modo === 'semana') {
    cuerpo = `<div class="semana">${[0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = sumarDias(desde, i), lista = delDia(d), libres = libresDia(d), esHoy = fechaISO(d) === fechaISO(ahora);
      const cerr = cierreVista(d);
      return `<section class="${esHoy ? 'hoy' : ''}${cerr.some(b => !b.hora_inicio) ? ' cerrado' : ''}"><a class="cal-dia" href="${irA(d, 'dia')}"><span>${DIAS_CORTOS[i]}</span><b>${d.getDate()}</b></a>${etiquetaCierre(d)}
        <div class="cal-lista">${lista.map(pastilla).join('') || '<span class="sutil cal-nada">Sin citas</span>'}</div>
        ${libres ? `<a class="cal-libres" href="${irA(d, 'dia')}">${libres} libre${libres > 1 ? 's' : ''}</a>` : ''}</section>`;
    }).join('')}</div>`;
  } else {
    const mes = dia.getMonth();
    cuerpo = `<div class="mes"><div class="mes-cab">${DIAS_CORTOS.map(t => `<span>${t}</span>`).join('')}</div><div class="mes-grilla">${Array.from({ length: 42 }, (_, i) => {
      const d = sumarDias(desde, i), lista = delDia(d).filter(c => c.estado !== 'cancelada'), fuera = d.getMonth() !== mes, esHoy = fechaISO(d) === fechaISO(ahora);
      const libres = fuera || d < new Date(ahora.toDateString()) ? 0 : libresDia(d);
      const cerr = cierreVista(d);
      return `<a class="mes-dia${fuera ? ' fuera' : ''}${esHoy ? ' hoy' : ''}${cerr.some(b => !b.hora_inicio) ? ' cerrado' : ''}" href="${irA(d, 'dia')}"><b>${d.getDate()}</b>${etiquetaCierre(d)}
        <span class="mes-citas">${lista.slice(0, 3).map(c => `<span class="mes-cita" style="--c:${colorVet(c.veterinario)}"><i>${horaDe(new Date(c.inicio))}</i> ${esc(c.mascota || '')}</span>`).join('')}
        ${lista.length > 3 ? `<span class="sutil">+${lista.length - 3} más</span>` : ''}</span>
        <span class="mes-puntos">${lista.slice(0, 6).map(c => `<i style="background:${colorVet(c.veterinario)}"></i>`).join('')}${lista.length ? `<em>${lista.length}</em>` : ''}</span>
        ${libres ? `<span class="mes-libres">${libres} libre${libres > 1 ? 's' : ''}</span>` : ''}</a>`;
    }).join('')}</div></div>`;
  }

  const total = citas.filter(c => c.estado !== 'cancelada' && (modo !== 'mes' || new Date(c.inicio).getMonth() === dia.getMonth())).length;
  el.innerHTML = `<div class="cabecera"><h1>Agenda</h1>
      <div class="dia"><a class="btn sec chico" href="${irA(paso(-1))}" aria-label="Anterior">‹</a>
      <a class="btn sec chico" href="${irA(new Date())}">Hoy</a>
      <input type="date" id="fecha" value="${fechaISO(dia)}">
      <a class="btn sec chico" href="${irA(paso(1))}" aria-label="Siguiente">›</a>
      ${esAdmin ? '<button class="btn sec" id="cerrar-agenda">Cerrar agenda</button>' : ''}<button class="btn" id="nueva">+ Nueva cita</button></div></div>
    <div class="agenda-barra">
      <div class="segmento" role="group" aria-label="Vista">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']].map(([v, t]) => `<a href="${irA(dia, v)}" class="${v === modo ? 'activo' : ''}">${t}</a>`).join('')}</div>
      <div class="segmento vets" role="group" aria-label="Profesional"><a href="${irA(dia, modo, '')}" class="${quien ? '' : 'activo'}">Todos</a>${todos.map(v => `<a href="${irA(dia, modo, v)}" class="${v === quien ? 'activo' : ''}"><span class="punto" style="background:${colorVet(v)}"></span>${esc(v)}</a>`).join('')}</div>
    </div>
    <div id="aviso-sol"></div>
    <p class="sutil" style="margin:4px 0 12px">${esc(titulo)}${modo !== 'dia' ? ` · ${total} cita${total === 1 ? '' : 's'}${quien ? ' de ' + esc(quien) : ''}` : ''}</p>
    ${cuerpo}`;
  el.querySelector('#fecha').onchange = e => e.target.value && (location.hash = irA(deISO(e.target.value)));
  if (incluye(plan(), 'clientes')) clientes.pendientes().then(n => { if (n) el.querySelector('#aviso-sol').innerHTML = `<a class="aviso-sol" href="#/clientes?t=solicitudes"><b>${n} hora${n > 1 ? 's' : ''} pedida${n > 1 ? 's' : ''} desde el portal</b> · toca para agendar</a>`; }).catch(() => {});
  el.querySelector('#nueva').onclick = () => dialogoCita({ inicio: `${fechaISO(dia)}T09:00`, veterinario: quien || yo.agenda_nombre || vets[0] });
  el.querySelectorAll('[data-cita]').forEach(b => b.onclick = e => { e.preventDefault(); dialogoCita(citas.find(c => c.id === b.dataset.cita)); });
  el.querySelector('#cerrar-agenda')?.addEventListener('click', () => dialogoCierre({ desde: fechaISO(dia), hasta: fechaISO(dia), veterinario: quien || null }, bloqueos));
  el.querySelectorAll('[data-reabrir]').forEach(b => b.onclick = async () => {
    const x = bloqueos.find(y => y.id === b.dataset.reabrir);
    if (!confirm(`¿Reabrir la agenda? Se quita el cierre "${textoCierre(x)}" (${rangoCierre(x)}).`)) return;
    await intentar(() => db.borrar('bloqueos', x.id), 'Agenda reabierta'); mostrar();
  });
  el.querySelectorAll('[data-libre]').forEach(b => b.onclick = () => {
    const [v, f, h] = b.dataset.libre.split('|'); dialogoCita({ inicio: `${f}T${h}`, veterinario: v });
  });
}

// Cerrar la agenda: un día o varios, toda la clínica o un profesional, completo o algunas horas.
function dialogoCierre(b = {}, bloqueos = []) {
  const vets = veterinarios();
  const hoy = fechaISO(new Date());
  const proximos = bloqueos.filter(x => x.hasta >= hoy);
  dialogo(`<h2>Cerrar agenda</h2>
    <p class="sutil">En el tramo cerrado no se ofrecen horas libres en la app ni en la reserva de la página web.</p>
    <form class="grid" id="f-cierre">
      <label>Para<select name="veterinario"><option value="">Toda la clínica</option>${vets.map(v => `<option${v === b.veterinario ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Motivo<select name="motivo">${MOTIVOS_CIERRE.map(m => `<option>${m}</option>`).join('')}</select></label>
      <label>Desde<input type="date" name="desde" value="${esc(b.desde || hoy)}" required></label>
      <label>Hasta<input type="date" name="hasta" value="${esc(b.hasta || b.desde || hoy)}" required></label>
      <label class="check ancho"><input type="checkbox" name="todo" checked> Todo el día</label>
      <label class="horas-cierre" hidden>Desde la hora<input type="time" name="hora_inicio" value="13:00" step="900"></label>
      <label class="horas-cierre" hidden>Hasta la hora<input type="time" name="hora_fin" value="15:00" step="900"></label>
      <label class="ancho otro-motivo" hidden>Detalle<input name="detalle" maxlength="80" placeholder="Ej.: fumigación del local"></label>
      <div class="ancho" id="afectadas"></div>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Cerrar agenda</button></div>
    </form>
    ${proximos.length ? `<h3>Próximos cierres</h3><div class="lista">${proximos.map(x => `<div class="item"><span class="crece"><b>${esc(rangoCierre(x))}</b><span class="sutil">${esc(textoCierre(x))} · ${esc(x.veterinario || 'toda la clínica')}</span></span><button type="button" class="btn chico sec" data-quitar="${x.id}">Reabrir</button></div>`).join('')}</div>` : ''}`, d => {
    const f = d.querySelector('#f-cierre');
    let afectadas = [];
    const leer = () => { const v = datosForm(f); return { veterinario: v.veterinario || null, desde: v.desde, hasta: v.hasta < v.desde ? v.desde : v.hasta,
      hora_inicio: f.todo.checked ? null : v.hora_inicio, hora_fin: f.todo.checked ? null : v.hora_fin,
      motivo: v.motivo === 'Otro' ? (v.detalle || 'Otro') : v.motivo }; };
    const revisar = async () => {
      f.querySelectorAll('.horas-cierre').forEach(x => x.hidden = f.todo.checked);
      f.querySelector('.otro-motivo').hidden = f.motivo.value !== 'Otro';
      const x = leer(); if (!x.desde) return;
      const lista = await db.citas(deISO(x.desde), sumarDias(deISO(x.hasta || x.desde), 1));
      afectadas = lista.filter(c => c.estado !== 'cancelada' && (!x.veterinario || c.veterinario === x.veterinario) &&
        horaCerrada([{ ...x, id: 'nuevo' }], c.veterinario, new Date(c.inicio), horaDe(new Date(c.inicio)), c.duracion_min));
      const box = d.querySelector('#afectadas');
      box.innerHTML = afectadas.length ? `<div class="aviso-cierre"><span class="crece"><b>${afectadas.length} cita${afectadas.length > 1 ? 's' : ''} en ese tramo</b>
        <span class="sutil">Avísales para cambiar la hora:</span></span></div>
        <div class="lista">${afectadas.map(c => { const wa = enlaceWA(c.telefono, `Hola ${c.tutor_nombre || ''}, te escribimos de ${clinica?.nombre || 'la clínica'}. El ${fechaLarga(new Date(c.inicio))} a las ${horaDe(new Date(c.inicio))} la agenda estará cerrada${x.motivo ? ' (' + x.motivo.toLowerCase() + ')' : ''}. ¿Te acomoda otra hora para ${c.mascota || 'tu mascota'}?`);
          return `<div class="item"><span class="hora">${horaDe(new Date(c.inicio))}</span><span class="crece"><b>${esc(c.mascota || 'Sin mascota')}</b><span class="sutil">${esc(fechaCorta(c.inicio))} · ${esc(c.veterinario)} · ${esc(c.tutor_nombre || '')}</span></span>${wa ? `<a class="btn chico wa" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`; }).join('')}</div>
        <label class="check" style="margin-top:8px"><input type="checkbox" name="cancelar"> Marcar estas citas como canceladas</label>` : '<p class="sutil">No hay citas agendadas en ese tramo.</p>';
    };
    f.addEventListener('change', e => { if (e.target.name !== 'cancelar') revisar(); });
    revisar();
    f.onsubmit = async e => {
      e.preventDefault();
      const x = leer();
      if (x.hora_inicio && x.hora_fin <= x.hora_inicio) return avisar('La hora final debe ser después de la inicial', true);
      await intentar(() => db.guardarBloqueo(x), 'Agenda cerrada');
      if (f.cancelar?.checked) for (const c of afectadas) await db.guardarCita({ id: c.id, estado: 'cancelada' });
      d.close(); mostrar();
    };
    d.querySelectorAll('[data-quitar]').forEach(btn => btn.onclick = async () => {
      await intentar(() => db.borrar('bloqueos', btn.dataset.quitar), 'Agenda reabierta'); d.close(); mostrar();
    });
  });
}

function dialogoCita(c = {}, alGuardar = mostrar) {
  const ini = new Date(c.inicio || Date.now());
  const nueva = !c.id;
  let vinculo = c.paciente_id ? { id: c.paciente_id, tutor_id: c.tutor_id, nombre: c.mascota } : null;
  const vets = veterinarios();
  const wa = c.id ? enlaceWA(c.telefono, textoRecordatorioCita(c)) : '';
  dialogo(`<h2>${nueva ? 'Nueva cita' : 'Cita'}${c.origen === 'web' ? ' <span class="chip web">Reservada en la web</span>' : ''}</h2>
    <form class="grid" id="f-cita">
      <label>Veterinario<select name="veterinario">${opciones(vets, c.veterinario)}</select></label>
      <label>Día<input type="date" name="dia" value="${fechaISO(ini)}" required></label>
      <label>Hora<input type="time" name="hora" value="${horaDe(ini)}" step="300" required></label>
      <label>Duración (min)<input type="number" name="duracion_min" value="${c.duracion_min || minutosCita()}" min="5" max="480" step="5"></label>
      <div class="ancho tarjeta" style="margin:0" id="vinculo"></div>
      <label>Tutor<input name="tutor_nombre" value="${esc(c.tutor_nombre)}"></label>
      <label>Teléfono / WhatsApp<input name="telefono" type="tel" value="${esc(c.telefono)}"></label>
      <label>Correo<input name="correo" type="email" value="${esc(c.correo)}"></label>
      <label>Mascota<input name="mascota" value="${esc(c.mascota)}"></label>
      <label>Especie<select name="especie"><option></option>${opciones(ESPECIES, c.especie)}</select></label>
      <label>Estado<select name="estado">${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}"${k === (c.estado || 'agendada') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="ancho">Motivo<textarea name="motivo">${esc(c.motivo)}</textarea></label>
      ${c.recordatorio_enviado ? `<p class="ancho sutil">Recordatorio por correo enviado el ${esc(fechaHora(c.recordatorio_enviado))}.</p>` : ''}
      <div class="acciones">
        ${wa ? `<a class="btn wa" href="${wa}" target="_blank" rel="noopener">Recordar por WhatsApp</a>` : ''}
        <button type="button" class="btn sec" data-cerrar>Cerrar</button>
        <button class="btn">Guardar</button>
      </div>
    </form>`, d => {
    const f = d.querySelector('#f-cita');
    const caja = d.querySelector('#vinculo');
    const pintarVinculo = () => {
      if (vinculo) {
        caja.innerHTML = `<div class="fila"><span class="crece">Ficha: <b>${esc(vinculo.nombre)}</b></span>
          <a class="btn chico sec" href="#/paciente/${vinculo.id}" id="abrir">Abrir ficha</a>
          <button type="button" class="btn chico peligro" id="quitar">Desvincular</button></div>`;
        caja.querySelector('#abrir').onclick = () => d.close();
        caja.querySelector('#quitar').onclick = () => { vinculo = null; pintarVinculo(); };
      } else {
        caja.innerHTML = `<label>Vincular a una ficha (nombre de mascota, tutor o teléfono)<input id="busca" placeholder="Buscar…"></label>
          <div class="lista" id="res" style="margin-top:6px"></div>
          ${!nueva ? '<button type="button" class="btn chico sec" id="crear" style="margin-top:6px">Crear ficha con estos datos</button>' : ''}`;
        let t;
        caja.querySelector('#busca').oninput = e => { clearTimeout(t); t = setTimeout(async () => {
          const q = e.target.value; const res = caja.querySelector('#res');
          if (q.trim().length < 2) { res.innerHTML = ''; return; }
          const ps = (await db.buscarPacientes(q)).slice(0, 6);
          res.innerHTML = ps.map(p => `<button type="button" class="item" data-p="${p.id}" style="cursor:pointer;text-align:left">
            <span class="crece"><b>${esc(p.nombre)} <span class="sutil">· ${esc(p.especie)}</span></b><span class="sutil">${esc(p.tutor?.nombre || '')} ${esc(p.tutor?.telefono || '')}</span></span></button>`).join('') || '<p class="sutil">Sin resultados</p>';
          res.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
            const p = ps.find(x => x.id === b.dataset.p);
            vinculo = { id: p.id, tutor_id: p.tutor_id, nombre: p.nombre };
            f.mascota.value = p.nombre; f.especie.value = p.especie || '';
            if (p.tutor) { f.tutor_nombre.value = p.tutor.nombre || ''; f.telefono.value = p.tutor.telefono || ''; f.correo.value = p.tutor.correo || ''; }
            pintarVinculo();
          });
        }, 250); };
        caja.querySelector('#crear')?.addEventListener('click', async () => {
          const v = datosForm(f);
          if (!v.mascota || !v.tutor_nombre) return avisar('Completa tutor y mascota primero.', true);
          const tutor = await intentar(() => db.guardarTutor({ nombre: v.tutor_nombre, telefono: v.telefono, correo: v.correo }));
          const pac = await intentar(() => db.guardarPaciente({ nombre: v.mascota, especie: v.especie || 'Otro', tutor_id: tutor.id }), 'Ficha creada');
          vinculo = { id: pac.id, tutor_id: tutor.id, nombre: pac.nombre }; pintarVinculo();
        });
      }
    };
    pintarVinculo();
    f.onsubmit = async e => {
      e.preventDefault();
      const v = datosForm(f);
      const inicio = new Date(`${v.dia}T${v.hora}`);
      const fila = { veterinario: v.veterinario, inicio: inicio.toISOString(), duracion_min: v.duracion_min || minutosCita(),
        tutor_nombre: v.tutor_nombre, telefono: v.telefono, correo: v.correo, mascota: v.mascota, especie: v.especie,
        motivo: v.motivo, estado: v.estado, paciente_id: vinculo?.id || null, tutor_id: vinculo?.tutor_id || null };
      if (c.id) fila.id = c.id; else { fila.origen = 'app'; if (!db.demo) fila.creado_por = yo.id; }
      // Si cambia la hora, el recordatorio se vuelve a enviar 24 h antes de la nueva hora.
      if (c.id && c.inicio && new Date(c.inicio).getTime() !== inicio.getTime()) fila.recordatorio_enviado = null;
      if (fila.estado !== 'cancelada') {
        const delDia = await db.citas(deISO(v.dia), sumarDias(deISO(v.dia), 1));
        const fin = inicio.getTime() + fila.duracion_min * 60000;
        const choque = delDia.find(x => x.id !== c.id && x.veterinario === fila.veterinario && x.estado !== 'cancelada' &&
          new Date(x.inicio).getTime() < fin && new Date(x.inicio).getTime() + x.duracion_min * 60000 > inicio.getTime());
        if (choque && !confirm(`${fila.veterinario} ya tiene una cita a las ${horaDe(new Date(choque.inicio))} (${choque.mascota || ''}). ¿Guardar igual?`)) return;
        const cerrado = horaCerrada(await db.bloqueos(), fila.veterinario, deISO(v.dia), v.hora, fila.duracion_min);
        if (cerrado && !confirm(`Ese horario está cerrado (${textoCierre(cerrado)}). ¿Agendar igual?`)) return;
      }
      await intentar(() => db.guardarCita(fila), 'Cita guardada');
      d.close(); alGuardar();
    };
  });
}

// ================= Pacientes =================
async function vistaPacientes(el, r) {
  const q = r.params.get('q') || '';
  el.innerHTML = `<div class="cabecera"><h1>Pacientes</h1><button class="btn" id="nuevo">+ Nuevo paciente</button></div>
    <input id="buscar" type="search" placeholder="Buscar por mascota, tutor, teléfono o RUT" value="${esc(q)}" autofocus>
    <div class="lista" id="lista" style="margin-top:12px"></div>`;
  const lista = el.querySelector('#lista');
  const pintar = async texto => {
    const ps = await db.buscarPacientes(texto);
    lista.innerHTML = ps.length ? ps.map(p => `<a class="item" href="#/paciente/${p.id}">
      <span class="crece"><b>${esc(p.nombre)} <span class="sutil">· ${esc(p.especie)}${p.raza ? ' · ' + esc(p.raza) : ''}${p.fallecido ? ' · fallecido' : ''}</span></b>
      <span class="sutil">${esc(p.tutor?.nombre || 'Sin tutor')}${p.tutor?.telefono ? ' · ' + esc(p.tutor.telefono) : ''}</span></span>
      <span class="sutil">${esc(edad(p.nacimiento))}</span></a>`).join('')
      : `<p class="vacio">${texto ? 'Sin resultados.' : 'Aún no hay pacientes. Crea el primero.'}</p>`;
  };
  let t;
  el.querySelector('#buscar').oninput = e => { clearTimeout(t); t = setTimeout(() => {
    history.replaceState(null, '', '#/pacientes' + (e.target.value ? '?q=' + encodeURIComponent(e.target.value) : '')); pintar(e.target.value);
  }, 250); };
  el.querySelector('#nuevo').onclick = () => dialogoPaciente({}, null);
  await pintar(q);
}

function camposTutor(t = {}) {
  return `<label>Nombre del tutor<input name="t_nombre" value="${esc(t.nombre)}" required></label>
    <label>RUT<input name="t_rut" value="${esc(t.rut)}"></label>
    <label>Teléfono / WhatsApp<input name="t_telefono" type="tel" value="${esc(t.telefono)}"></label>
    <label>Correo<input name="t_correo" type="email" value="${esc(t.correo)}"></label>
    <label class="ancho">Dirección<input name="t_direccion" value="${esc(t.direccion)}"></label>
    <label class="check ancho"><input type="checkbox" name="t_acepta_ofertas"${t.acepta_ofertas ? ' checked' : ''}> Acepta recibir ofertas e información</label>`;
}
const tutorDe = v => ({ nombre: v.t_nombre, rut: v.t_rut, telefono: v.t_telefono, correo: v.t_correo, direccion: v.t_direccion, acepta_ofertas: v.t_acepta_ofertas });

// Función de un plan mayor: explica en qué plan viene.
function dialogoPlan(modulo, nombre) {
  dialogo(`<div class="plan-dialogo">${pantallaBloqueada(modulo, plan(), clinica, nombre, puedePagar).replace(/<div class="cabecera">.*?<\/div>/, '')}</div><div class="acciones"><button type="button" class="btn sec" data-cerrar>Cerrar</button></div>`, d => activarPeriodos(d, plan(), MODULO[modulo], clinica));
}
// Límite de la prueba gratis: muestra los planes en vez del formulario.
function dialogoLimite(que) {
  dialogo(`<h2>Llegaste al límite de tu plan</h2><p>${esc(textoLimite(que, plan()))}</p>
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Ahora no</button><a class="btn" href="#/planes" data-cerrar>Ver planes</a></div>`);
}
function dialogoPaciente(p = {}, tutorFijo, revisado = false) {
  const nuevo = !p.id;
  const tope = limite(plan(), 'pacientes');
  if (nuevo && !revisado && tope < Infinity) {
    db.filas('pacientes').then(ps => ps.length >= tope ? dialogoLimite('pacientes') : dialogoPaciente(p, tutorFijo, true)).catch(() => dialogoPaciente(p, tutorFijo, true));
    return;
  }
  let tutorElegido = tutorFijo;
  dialogo(`<h2>${nuevo ? 'Nuevo paciente' : 'Editar paciente'}</h2>
    <form class="grid" id="f-pac">
      ${nuevo && !tutorFijo ? `<div class="ancho"><label>Tutor existente (opcional)<input id="busca-tutor" placeholder="Buscar por nombre, teléfono o RUT"></label><div class="lista" id="res-tutor" style="margin-top:6px"></div></div>
        <div class="ancho" id="datos-tutor" style="display:contents">${camposTutor()}</div>` : ''}
      ${tutorFijo ? `<p class="ancho">Tutor: <b>${esc(tutorFijo.nombre)}</b></p>` : ''}
      <h2 class="ancho" style="margin:8px 0 0">Mascota</h2>
      <label>Nombre<input name="nombre" value="${esc(p.nombre)}" required></label>
      <label>Especie<select name="especie">${opciones(ESPECIES, p.especie || 'Perro')}</select></label>
      <label>Raza<input name="raza" value="${esc(p.raza)}"></label>
      <label>Sexo<select name="sexo"><option value=""></option>${opciones(['Macho', 'Hembra'], p.sexo)}</select></label>
      <label>Nacimiento (aprox.)<input type="date" name="nacimiento" value="${esc(p.nacimiento)}"></label>
      <label>Color<input name="color" value="${esc(p.color)}"></label>
      <label>Microchip<input name="chip" value="${esc(p.chip)}"></label>
      <label class="check"><input type="checkbox" name="esterilizado"${p.esterilizado ? ' checked' : ''}> Esterilizado</label>
      <label class="ancho">Alergias<input name="alergias" value="${esc(p.alergias)}"></label>
      <label class="ancho">Notas<textarea name="notas">${esc(p.notas)}</textarea></label>
      ${!nuevo ? `<label class="check ancho"><input type="checkbox" name="fallecido"${p.fallecido ? ' checked' : ''}> Fallecido</label>` : ''}
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div>
    </form>`, d => {
    const f = d.querySelector('#f-pac');
    const busca = d.querySelector('#busca-tutor');
    if (busca) {
      let t;
      busca.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const res = d.querySelector('#res-tutor');
        const ts = busca.value.trim().length >= 2 ? await db.buscarTutores(busca.value) : [];
        res.innerHTML = ts.map(x => `<button type="button" class="item" data-t="${x.id}" style="cursor:pointer;text-align:left"><span class="crece"><b>${esc(x.nombre)}</b><span class="sutil">${esc(x.telefono || '')} ${esc(x.rut || '')}</span></span></button>`).join('');
        res.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
          tutorElegido = ts.find(x => x.id === b.dataset.t);
          d.querySelector('#datos-tutor').innerHTML = '';
          res.innerHTML = `<p>Tutor: <b>${esc(tutorElegido.nombre)}</b></p>`; busca.value = '';
        });
      }, 250); };
    }
    f.onsubmit = async e => {
      e.preventDefault();
      const v = datosForm(f);
      let tutorId = p.tutor_id || tutorElegido?.id;
      if (nuevo && !tutorElegido) tutorId = (await intentar(() => db.guardarTutor(tutorDe(v)))).id;
      const fila = { nombre: v.nombre, especie: v.especie, raza: v.raza, sexo: v.sexo, nacimiento: v.nacimiento, color: v.color,
        chip: v.chip, esterilizado: v.esterilizado, alergias: v.alergias, notas: v.notas, tutor_id: tutorId };
      if (!nuevo) { fila.id = p.id; fila.fallecido = v.fallecido; }
      const g = await intentar(() => db.guardarPaciente(fila), 'Paciente guardado');
      d.close();
      if (nuevo) location.hash = `#/paciente/${g.id}`; else mostrar();
    };
  });
}

function dialogoTutor(t) {
  dialogo(`<h2>Editar tutor</h2><form class="grid" id="f-tut">${camposTutor(t)}
    <label class="ancho">Notas<textarea name="notas">${esc(t.notas)}</textarea></label>
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-tut');
    f.onsubmit = async e => {
      e.preventDefault(); const v = datosForm(f);
      await intentar(() => db.guardarTutor({ id: t.id, ...tutorDe(v), notas: v.notas }), 'Tutor guardado');
      d.close(); mostrar();
    };
  });
}

async function vistaPaciente(el, r) {
  const p = await db.paciente(r.id);
  const [consultas, vacunas, citas, hermanos, documentos] = await Promise.all([
    db.consultas(p.id), db.vacunas(p.id), db.citasDePaciente(p.id), p.tutor_id ? db.pacientesDeTutor(p.tutor_id) : [], db.documentos(p.id)]);
  const puedeFirmar = yo.rol !== 'recepcion';
  const t = p.tutor;
  const nombreVet = id => equipo.find(x => x.id === id)?.nombre || '';
  const hoy = fechaISO(new Date());
  const pestana = r.params.get('t') || 'consultas';
  const dato = (k, v) => v ? `<div><span>${k}</span>${esc(v)}</div>` : '';
  el.innerHTML = `<div class="cabecera"><h1>${esc(p.nombre)} <span class="chip">${esc(p.especie)}</span>${p.fallecido ? ' <span class="chip cancelada">Fallecido</span>' : ''}</h1>
      <div class="fila"><button class="btn sec" id="editar">Editar</button><button class="btn sec" id="cobrar">Cuenta<span id="saldo-pac"></span></button><button class="btn sec" id="presupuesto">Presupuesto</button><button class="btn" id="agendar">Agendar cita</button></div></div>
    <div class="tarjeta"><div class="ficha-datos">
      ${dato('Raza', p.raza)}${dato('Sexo', p.sexo ? p.sexo + (p.esterilizado ? ' (esterilizado)' : '') : '')}
      ${dato('Edad', p.nacimiento ? `${edad(p.nacimiento)} · ${fechaCorta(p.nacimiento)}` : '')}${dato('Color', p.color)}${dato('Microchip', p.chip)}
      ${dato('Último peso', consultas.find(c => c.peso_kg)?.peso_kg ? consultas.find(c => c.peso_kg).peso_kg + ' kg' : '')}
    </div>
    ${p.alergias ? `<p style="margin:10px 0 0"><span class="chip cancelada">Alergias</span> ${esc(p.alergias)}</p>` : ''}
    ${p.notas ? `<p class="sutil" style="margin:8px 0 0;white-space:pre-wrap">${esc(p.notas)}</p>` : ''}
    ${p.nota_tutor ? `<p class="nota-tutor"><span class="chip tutor">Dice el tutor</span> ${esc(p.nota_tutor)}</p>` : ''}
    ${p.actualizado_tutor ? `<p class="sutil" style="margin:6px 0 0">El tutor actualizó datos de esta mascota el ${esc(fechaCorta(p.actualizado_tutor))}.</p>` : ''}</div>
    ${t ? `<div class="tarjeta"><div class="fila"><span class="crece"><span class="sutil">Tutor</span><br><b>${esc(t.nombre)}</b>
        <span class="sutil">${[t.rut, t.telefono, t.correo, t.direccion].filter(Boolean).map(esc).join(' · ')}</span>
        ${t.actualizado_tutor ? `<span class="chip tutor" title="${esc(fechaCorta(t.actualizado_tutor))}">Actualizado por el tutor · ${esc(fechaCorta(t.actualizado_tutor))}</span>` : ''}</span>
        ${t.telefono ? `<a class="btn chico sec" href="tel:${esc(t.telefono.replace(/[^\d+]/g, ''))}">Llamar</a>` : ''}
        ${numeroWA(t.telefono) ? `<a class="btn chico wa" href="https://wa.me/${numeroWA(t.telefono)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <button class="btn chico sec" id="ed-tutor">Editar tutor</button></div>
      ${hermanos.length > 1 ? `<p class="sutil" style="margin:8px 0 0">Otras mascotas: ${hermanos.filter(h => h.id !== p.id).map(h => `<a href="#/paciente/${h.id}">${esc(h.nombre)}</a>`).join(', ')}</p>` : ''}
      <button class="btn chico sec" id="otra" style="margin-top:8px">+ Otra mascota de este tutor</button></div>` : ''}
    <div class="pestanas">
      ${[['consultas', `Consultas (${consultas.length})`], ['vacunas', `Vacunas y antiparasitarios (${vacunas.length})`], ['documentos', `Recetas y órdenes (${documentos.length})`], ['examenes', 'Exámenes'], ['hospital', 'Hospital y cirugías'], ['clientes', 'Presupuestos y peluquería'], ['citas', `Citas (${citas.length})`]]
        .map(([k, txt]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${txt}${incluye(plan(), k) ? '' : ' 🔒'}</button>`).join('')}
    </div><div id="pest"></div>`;
  const pest = el.querySelector('#pest');
  const pintar = k => {
    el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
    history.replaceState(null, '', `#/paciente/${p.id}?t=${k}`);
    if (k === 'consultas') {
      pest.innerHTML = `<button class="btn" id="nueva-c" style="margin-bottom:10px">+ Nueva consulta</button>` + (consultas.length ? consultas.map(c => `
        <article class="tarjeta consulta"><div class="fila"><h3 class="crece">${esc(fechaHora(c.fecha))} · ${esc(c.motivo || 'Consulta')}</h3>
          ${puedeFirmar ? `<button class="btn chico sec" data-rc="${c.id}">Receta</button><button class="btn chico sec" data-oc="${c.id}">Orden</button>` : ''}
          <button class="btn chico sec" data-c="${c.id}">Editar</button></div>
          <span class="sutil">${esc(nombreVet(c.veterinario_id))}</span>
          <dl>${[['Anamnesis', c.anamnesis], ['Examen físico', c.examen], ['Peso', c.peso_kg ? c.peso_kg + ' kg' : ''], ['Temperatura', c.temperatura ? c.temperatura + ' °C' : ''],
            ['Diagnóstico', c.diagnostico], ['Tratamiento', c.tratamiento], ['Indicaciones', c.indicaciones], ['Próximo control', fechaCorta(c.proximo_control)]]
            .filter(([, v]) => v).map(([k2, v]) => `<dt>${k2}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${diagramasConsulta(c, p.especie)}</article>`).join('')
        : '<p class="vacio">Sin consultas registradas.</p>');
      pest.querySelector('#nueva-c').onclick = () => dialogoConsulta({ paciente_id: p.id }, p);
      pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoConsulta(consultas.find(c => c.id === b.dataset.c), p));
      const desde = (tipo, id) => { const c = consultas.find(x => x.id === id); dialogoDocumento(tipo, p, { consulta_id: c.id, peso: c.peso_kg, notas: tipo === 'orden' ? c.diagnostico : c.indicaciones }); };
      pest.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => desde('receta', b.dataset.rc));
      pest.querySelectorAll('[data-oc]').forEach(b => b.onclick = () => desde('orden', b.dataset.oc));
    } else if (k === 'documentos') {
      const peso = consultas.find(c => c.peso_kg)?.peso_kg;
      pest.innerHTML = (puedeFirmar ? `<div class="fila" style="margin-bottom:10px"><button class="btn" id="n-receta">+ Receta</button><button class="btn" id="n-orden">+ Orden de exámenes</button></div>` :
        '<p class="sutil">Solo veterinarios pueden emitir recetas y órdenes.</p>') + '<div class="lista">' + (documentos.length ? documentos.map(d => `
        <div class="item"><span class="crece"><b>${d.tipo === 'receta' ? 'Receta' : 'Orden de exámenes'} ${d.folio != null ? 'N° ' + d.folio : '(folio al sincronizar)'}
          ${d.anulado ? '<span class="chip cancelada">Anulado</span>' : ''}</b>
          <span class="sutil">${esc(fechaHora(d.fecha))} · ${esc(d.contenido?.firmante?.nombre || '')} · ${esc(resumenDoc(d))}</span>
          ${d.enviado_en ? `<span class="sutil">Enviado a ${esc((d.enviado_a || []).join(', '))} el ${esc(fechaHora(d.enviado_en))}</span>` : ''}</span>
          <span class="fila"><button class="btn chico sec" data-pdf="${d.id}">PDF</button>
          ${!d.anulado ? `<button class="btn chico" data-env="${d.id}">Enviar</button>` : ''}
          ${!d.anulado && (yo.rol === 'admin' || d.firmado_por === yo.id) ? `<button class="btn chico peligro" data-anu="${d.id}">Anular</button>` : ''}</span></div>`).join('')
        : '<p class="vacio">Sin recetas ni órdenes.</p>') + '</div>';
      pest.querySelector('#n-receta')?.addEventListener('click', () => dialogoDocumento('receta', p, { peso }));
      pest.querySelector('#n-orden')?.addEventListener('click', () => dialogoDocumento('orden', p, { peso }));
      pest.querySelectorAll('[data-pdf]').forEach(b => b.onclick = () => descargarDocumento(documentos.find(d => d.id === b.dataset.pdf), b));
      pest.querySelectorAll('[data-env]').forEach(b => b.onclick = () => dialogoEnviar(documentos.find(d => d.id === b.dataset.env)));
      pest.querySelectorAll('[data-anu]').forEach(b => b.onclick = async () => {
        const motivo = prompt('Motivo de la anulación:'); if (!motivo) return;
        await intentar(() => db.anularDocumento(b.dataset.anu, motivo), 'Documento anulado'); mostrar();
      });
    } else if (k === 'vacunas') {
      pest.innerHTML = `<div class="fila" style="margin-bottom:10px"><button class="btn" id="nueva-v">+ Registrar</button>${vacunas.length ? '<button class="btn sec" id="carnet">Carnet de vacunas (PDF)</button>' : ''}</div><div class="lista">` + (vacunas.length ? vacunas.map(v => `
        <button class="item" data-v="${v.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(v.producto)} <span class="sutil">· ${esc(v.tipo)}</span></b>
          <span class="sutil">Aplicada ${esc(fechaCorta(v.fecha))}${v.lote ? ' · lote ' + esc(v.lote) : ''}</span></span>
          ${v.proxima ? `<span class="chip ${v.proxima < hoy ? 'vencida' : ''}">Próxima ${esc(fechaCorta(v.proxima))}</span>` : ''}</button>`).join('')
        : '<p class="vacio">Sin registros.</p>') + '</div>';
      pest.querySelector('#nueva-v').onclick = () => dialogoVacuna({ paciente_id: p.id });
      pest.querySelector('#carnet')?.addEventListener('click', async e => {
        e.target.disabled = true;
        try { (await generarCarnet({ clinica, paciente: p, tutor: t || {}, vacunas, nombreVet })).save(nombreCarnet(p)); }
        catch (err) { console.error(err); avisar('No se pudo generar el carnet: ' + err.message, true); }
        e.target.disabled = false;
      });
      pest.querySelectorAll('[data-v]').forEach(b => b.onclick = () => dialogoVacuna(vacunas.find(v => v.id === b.dataset.v)));
    } else if (!incluye(plan(), k)) {
      pest.innerHTML = pantallaBloqueada(k, plan(), clinica, k === 'hospital' ? 'Hospital y cirugías' : 'Presupuestos y peluquería', puedePagar).replace(/<div class="cabecera">.*?<\/div>/, '');
      activarPeriodos(pest, plan(), MODULO[k], clinica);
    } else if (k === 'clientes') {
      pest.innerHTML = '<p class="cargando">Cargando…</p>';
      clientes.pestanaFicha(pest, p).catch(e => { pest.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; });
    } else if (k === 'examenes' || k === 'hospital') {
      pest.innerHTML = '<p class="cargando">Cargando…</p>';
      hospital.pestanaFicha(pest, p, k).catch(e => { pest.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; });
    } else {
      pest.innerHTML = '<div class="lista">' + (citas.length ? citas.map(c => `<button class="item" data-ci="${c.id}" style="text-align:left;cursor:pointer">
        <span class="crece"><b>${esc(fechaHora(c.inicio))}</b><span class="sutil">${esc(c.veterinario)}${c.motivo ? ' · ' + esc(c.motivo) : ''}</span></span>
        <span class="chip ${c.estado}">${ESTADOS[c.estado]}</span></button>`).join('') : '<p class="vacio">Sin citas.</p>') + '</div>';
      pest.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => dialogoCita(citas.find(c => c.id === b.dataset.ci)));
    }
  };
  el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
  pintar(pestana);
  el.querySelector('#editar').onclick = () => dialogoPaciente(p);
  el.querySelector('#cobrar').onclick = async () => incluye(plan(), 'caja') ? gestion.dialogoCuenta(await gestion.cuentaDe(p), { paciente: p }) : dialogoPlan('caja', 'La cuenta y los cobros');
  el.querySelector('#presupuesto').onclick = () => incluye(plan(), 'clientes') ? clientes.dialogoPresupuesto(null, p) : dialogoPlan('clientes', 'Los presupuestos');
  if (incluye(plan(), 'caja')) gestion.saldoPaciente(p.id).then(n => { if (n > 0) el.querySelector('#saldo-pac').innerHTML = ` <span class="chip vencida">debe ${pesos(n)}</span>`; });
  el.querySelector('#ed-tutor')?.addEventListener('click', () => dialogoTutor(t));
  el.querySelector('#otra')?.addEventListener('click', () => dialogoPaciente({}, t));
  el.querySelector('#agendar').onclick = () => {
    const m = new Date(); m.setDate(m.getDate() + 1); m.setHours(10, 0, 0, 0);
    dialogoCita({ inicio: m.toISOString(), veterinario: yo.agenda_nombre || veterinarios()[0], paciente_id: p.id, tutor_id: p.tutor_id,
      mascota: p.nombre, especie: p.especie, tutor_nombre: t?.nombre, telefono: t?.telefono, correo: t?.correo });
  };
}

function dialogoConsulta(c, paciente = {}) {
  const sp = especieDiagrama(paciente.especie);
  const nueva = !c.id;
  const f0 = new Date(c.fecha || Date.now());
  const vets = equipo.filter(p => p.activo && p.rol !== 'recepcion');
  const vetSel = c.veterinario_id || (yo.rol !== 'recepcion' ? yo.id : vets[0]?.id);
  dialogo(`<h2>${nueva ? 'Nueva consulta' : 'Editar consulta'}</h2><form class="grid" id="f-con">
    <label>Fecha y hora<input type="datetime-local" name="fecha" value="${fechaISO(f0)}T${horaDe(f0)}" required></label>
    <label>Veterinario<select name="veterinario_id">${vets.map(v => `<option value="${v.id}"${v.id === vetSel ? ' selected' : ''}>${esc(v.nombre)}</option>`).join('')}</select></label>
    <label class="ancho">Motivo de consulta<input name="motivo" value="${esc(c.motivo)}"></label>
    <label class="ancho">Anamnesis<textarea name="anamnesis">${esc(c.anamnesis)}</textarea></label>
    <label class="ancho">Examen físico<textarea name="examen">${esc(c.examen)}</textarea></label>
    <label>Peso (kg)<input type="number" name="peso_kg" step="0.01" min="0" value="${esc(c.peso_kg)}"></label>
    <label>Temperatura (°C)<input type="number" name="temperatura" step="0.1" min="30" max="45" value="${esc(c.temperatura)}"></label>
    <label class="ancho">Diagnóstico<textarea name="diagnostico">${esc(c.diagnostico)}</textarea></label>
    <label class="ancho">Tratamiento<textarea name="tratamiento">${esc(c.tratamiento)}</textarea></label>
    <label class="ancho">Indicaciones al tutor<textarea name="indicaciones">${esc(c.indicaciones)}</textarea></label>
    <label>Próximo control<input type="date" name="proximo_control" value="${esc(c.proximo_control)}"></label>
    ${nueva ? '<label>Cobrar en caja<select id="cobro-con"><option value="">No cobrar ahora</option></select></label>' : ''}
    <details class="ancho diagramas"${c.hallazgos?.length ? ' open' : ''}><summary>Mapa del cuerpo: dónde le duele y qué tiene${c.hallazgos?.length ? ` (${c.hallazgos.length})` : ''}</summary>
      ${sp ? '<div id="ed-mapa"></div>' : '<p class="sutil">El mapa del cuerpo está disponible para perros y gatos.</p>'}</details>
    <details class="ancho diagramas"${resumenOdontograma(c.odontograma) ? ' open' : ''}><summary>Odontograma</summary>
      ${sp ? '<div id="ed-odo"></div>' : '<p class="sutil">El odontograma está disponible para perros y gatos.</p>'}</details>
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-con');
    const mapa = sp ? editorMapa(d.querySelector('#ed-mapa'), sp, c.hallazgos, { abrirDialogo: dialogo }) : null;
    const odo = sp ? editorOdontograma(d.querySelector('#ed-odo'), sp, c.odontograma) : null;
    if (!incluye(plan(), 'caja')) d.querySelector('#cobro-con')?.closest('label')?.remove();
    const selCobro = d.querySelector('#cobro-con');
    if (selCobro) db.filas('productos').then(ps => {
      const serv = ps.filter(x => x.activo !== false && !x.controla_stock && ['Consulta', 'Peluquería', 'Otro'].includes(x.area)).sort((a, b) => a.nombre.localeCompare(b.nombre));
      selCobro.insertAdjacentHTML('beforeend', serv.map((x, i) => `<option value="${x.id}"${i === 0 && /consulta/i.test(x.nombre) ? ' selected' : ''}>${esc(x.nombre)} · ${pesos(x.precio)}</option>`).join(''));
      const general = serv.find(x => /consulta general/i.test(x.nombre)); if (general) selCobro.value = general.id;
    }).catch(() => {});
    f.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.name) e.preventDefault(); });
    f.onsubmit = async e => {
      e.preventDefault(); const v = datosForm(f);
      const fila = { ...v, fecha: new Date(v.fecha).toISOString(), paciente_id: c.paciente_id };
      if (mapa) fila.hallazgos = mapa.valor();
      if (odo) fila.odontograma = odo.valor();
      if (c.id) fila.id = c.id;
      const guardada = await intentar(() => db.guardarConsulta(fila), 'Consulta guardada');
      if (selCobro?.value) await gestion.cobrar(paciente, [{ producto_id: selCobro.value, consulta_id: guardada.id, veterinario_id: fila.veterinario_id }]).catch(e => avisar('Consulta guardada, pero no se pudo cobrar: ' + e.message, true));
      d.close(); mostrar();
    };
  });
}

function dialogoVacuna(v) {
  const nueva = !v.id;
  dialogo(`<h2>${nueva ? 'Registrar vacuna o antiparasitario' : 'Editar registro'}</h2><form class="grid" id="f-vac">
    ${nueva ? `<label class="ancho">Del inventario<select id="inv"><option value="">Escribir a mano (no descuenta stock)</option></select></label>` : ''}
    <label>Tipo<select name="tipo">${opciones(TIPOS_VACUNA, v.tipo)}</select></label>
    <label>Producto<input name="producto" value="${esc(v.producto)}" required placeholder="Óctuple, antirrábica, …"></label>
    <label>Fecha aplicada<input type="date" name="fecha" value="${esc(v.fecha || fechaISO(new Date()))}" required></label>
    <label>Próxima dosis<input type="date" name="proxima" value="${esc(v.proxima)}"></label>
    <label>Lote<input name="lote" value="${esc(v.lote)}"></label>
    <label class="ancho">Notas<input name="notas" value="${esc(v.notas)}"></label>
    ${nueva ? '<label class="check ancho" id="cobrar-vac" hidden><input type="checkbox" id="cobrar-chk" checked> Cobrar en la cuenta del paciente (si no, se registra como uso clínico)</label>' : ''}
    <p class="ancho sutil">Con próxima dosis, el tutor recibe un correo de recordatorio 24 horas antes.</p>
    <div class="acciones">${!nueva ? '<button type="button" class="btn peligro" id="borrar">Eliminar</button>' : ''}
      <button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-vac');
    if (!incluye(plan(), 'inventario')) d.querySelector('#inv')?.closest('label')?.remove();
    const inv = d.querySelector('#inv'); let prods = [], movs = [];
    if (inv) Promise.all([db.filas('productos'), db.filas('movimientos')]).then(([ps, ms]) => {
      movs = ms; prods = ps.filter(x => x.activo !== false && x.controla_stock && ['Vacuna', 'Antiparasitario', 'Medicamento'].includes(x.tipo)).sort((a, b) => a.nombre.localeCompare(b.nombre));
      const st = gestion.stockPorProducto(ms);
      inv.insertAdjacentHTML('beforeend', prods.map(x => `<option value="${x.id}">${esc(x.nombre)} · stock ${st.get(x.id) || 0} · ${pesos(x.precio)}</option>`).join(''));
    }).catch(() => {});
    inv?.addEventListener('change', () => {
      const x = prods.find(p => p.id === inv.value);
      d.querySelector('#cobrar-vac').hidden = !x;
      if (!x) return;
      f.elements.producto.value = x.nombre;
      f.elements.tipo.value = x.tipo === 'Vacuna' ? 'Vacuna' : /extern|bravecto|nexgard|simparica|frontline/i.test(x.nombre) ? 'Antiparasitario externo' : x.tipo === 'Antiparasitario' ? 'Antiparasitario interno' : 'Otro';
      const lotes = gestion.lotesDe(x.id, movs);
      if (lotes[0]) f.elements.lote.value = lotes[0].lote;
    });
    f.onsubmit = async e => {
      e.preventDefault(); const val = datosForm(f);
      const fila = { ...val, paciente_id: v.paciente_id };
      if (v.id) { fila.id = v.id; if (val.proxima !== v.proxima) fila.recordatorio_enviado = null; }
      else if (!db.demo && yo.rol !== 'recepcion') fila.veterinario_id = yo.id;
      const guardada = await intentar(() => db.guardarVacuna(fila), 'Registro guardado');
      const x = prods.find(p => p.id === inv?.value);
      if (x) {
        const pac = await db.paciente(v.paciente_id);
        const accion = d.querySelector('#cobrar-chk').checked
          ? gestion.cobrar(pac, [{ producto_id: x.id, vacuna_id: guardada.id, lote: val.lote, veterinario_id: fila.veterinario_id }])
          : gestion.usar(x.id, 1, val.lote, pac);
        await accion.catch(err => avisar('Registro guardado, pero no se pudo descontar del inventario: ' + err.message, true));
      }
      d.close(); mostrar();
    };
    d.querySelector('#borrar')?.addEventListener('click', async () => {
      if (!confirm('¿Eliminar este registro?')) return;
      await intentar(() => db.borrar('vacunas', v.id), 'Registro eliminado'); d.close(); mostrar();
    });
  });
}

// ================= Recordatorios =================
async function vistaRecordatorios(el) {
  const ahora = new Date();
  const hoy0 = new Date(new Date().setHours(0, 0, 0, 0));
  const [citas, vacunas] = await Promise.all([
    db.citas(ahora, sumarDias(hoy0, 3)),
    db.vacunasPorVencer(fechaISO(sumarDias(hoy0, -30)), fechaISO(sumarDias(hoy0, 30)))]);
  const activas = citas.filter(c => !['cancelada', 'atendida', 'no_asistio'].includes(c.estado));
  const vac = vacunas.filter(v => !v.paciente?.fallecido);
  const hoy = fechaISO(hoy0);
  el.innerHTML = `<h1>Recordatorios</h1>
    <p class="sutil">Cada tutor recibe un correo automático 24 horas antes de su cita o de la próxima dosis, y el veterinario recibe copia de las citas.
      ${db.demo ? 'En el modo prueba no se envían correos.' : ''} Aquí puedes además enviarlo por WhatsApp con un toque.</p>
    <h2>Citas de los próximos días</h2><div class="lista">${activas.length ? activas.map(c => {
      const wa = enlaceWA(c.telefono, textoRecordatorioCita(c));
      return `<div class="item"><span class="hora">${horaDe(new Date(c.inicio))}</span>
        <span class="crece"><b>${esc(c.mascota || '')} · ${esc(c.tutor_nombre || '')}</b>
        <span class="sutil">${esc(mayus(fechaLarga(new Date(c.inicio))))} · ${esc(c.veterinario)}</span></span>
        <span class="chip ${c.recordatorio_enviado ? 'confirmada' : ''}">${c.recordatorio_enviado ? 'Correo enviado' : (c.correo ? 'Correo pendiente' : 'Sin correo')}</span>
        ${wa ? `<a class="btn chico wa" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
    }).join('') : '<p class="vacio">No hay citas próximas.</p>'}</div>
    <h2>Vacunas y antiparasitarios (vencidos y próximos 30 días)</h2><div class="lista">${vac.length ? vac.map(v => {
      const wa = enlaceWA(v.paciente?.tutor?.telefono, textoRecordatorioVacuna(v));
      return `<div class="item"><span class="crece"><b><a href="#/paciente/${v.paciente?.id}">${esc(v.paciente?.nombre || '')}</a> · ${esc(v.producto)}</b>
        <span class="sutil">${esc(v.paciente?.tutor?.nombre || '')} · ${esc(v.tipo)}</span></span>
        <span class="chip ${v.proxima < hoy ? 'vencida' : ''}">${v.proxima < hoy ? 'Venció' : 'Vence'} ${esc(fechaCorta(v.proxima))}</span>
        ${wa ? `<a class="btn chico wa" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
    }).join('') : '<p class="vacio">Nada pendiente.</p>'}</div>`;
}

// ================= Equipo =================
const ROLES = { admin: 'Administrador', veterinario: 'Veterinario', recepcion: 'Recepción' };
const DIAS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']];
const horarioTexto = h => (h || []).map(([a, b]) => `${a}-${b}`).join(', ');
function leerHorario(texto) {
  const tramos = String(texto || '').split(/[,;]/).map(t => t.trim()).filter(Boolean);
  return tramos.map(t => {
    const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/);
    if (!m) throw new Error(`Horario no válido: "${t}". Usa el formato 09:00-13:00`);
    return [`${dos(m[1])}:${m[2] || '00'}`, `${dos(m[3])}:${m[4] || '00'}`];
  });
}

async function vistaEquipo(el) {
  equipo = await db.perfiles();
  const admin = yo.rol === 'admin';
  const invitaciones = admin ? await db.invitaciones() : [];
  el.innerHTML = `<div class="cabecera"><h1>Equipo</h1>${admin ? '<button class="btn" id="invitar">+ Invitar</button>' : ''}</div>
    <p class="sutil">Solo las cuentas activas de ${esc(clinica.nombre)} pueden entrar y ver fichas.</p>
    <div class="lista">${equipo.map(p => `<div class="item"><span class="crece"><b>${esc(p.nombre)}${p.id === yo.id ? ' (tú)' : ''}</b>
      <span class="sutil">${esc(p.correo || '')} · ${ROLES[p.rol]}${p.agenda_nombre ? ' · agenda: ' + esc(p.agenda_nombre) : ''}${p.firma ? ' · firma registrada' : ''}</span></span>
      ${p.activo ? '' : '<span class="chip cancelada">Inactivo</span>'}
      ${admin || p.id === yo.id ? `<button class="btn chico sec" data-p="${p.id}">Editar</button>` : ''}</div>`).join('')}</div>
    ${invitaciones.length ? `<h2>Invitaciones pendientes</h2><div class="lista">${invitaciones.map(i => `<div class="item"><span class="crece"><b>${esc(i.correo)}</b>
      <span class="sutil">${ROLES[i.rol]} · debe crear su cuenta en esta app con ese correo</span></span>
      <button class="btn chico peligro" data-inv="${i.id}">Quitar</button></div>`).join('')}</div>` : ''}
    <h2>Este equipo</h2><div class="fila"><button class="btn sec" id="instalar">Cómo instalar la app</button></div>
    ${db.demo ? '<h2>Modo prueba</h2><div class="fila"><button class="btn sec" id="ver-tutor">Ver el portal del tutor de Camila Rojas</button><button class="btn peligro" id="reiniciar">Borrar cambios y volver a los datos de ejemplo</button></div>' : ''}`;
  el.querySelector('#instalar').onclick = dialogoInstalar;
  el.querySelector('#ver-tutor')?.addEventListener('click', portalDemo);
  el.querySelector('#reiniciar')?.addEventListener('click', () => { db.reiniciar(); avisar('Datos de ejemplo restaurados'); location.reload(); });
  el.querySelectorAll('[data-inv]').forEach(b => b.onclick = async () => { await intentar(() => db.borrar('invitaciones', b.dataset.inv), 'Invitación quitada'); mostrar(); });
  el.querySelector('#invitar')?.addEventListener('click', () => equipo.filter(p => p.activo).length + invitaciones.length >= limite(plan(), 'usuarios') ? dialogoLimite('usuarios') : dialogo(`<h2>Invitar al equipo</h2><form class="grid" id="f-inv">
      <label>Correo<input name="correo" type="email" required></label>
      <label>Rol<select name="rol">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${k === 'veterinario' ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <p class="ancho sutil">La persona entra a <b>${esc(location.href.split('#')[0])}</b>, toca "Crear una cuenta" con este correo y quedará en tu clínica.</p>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Invitar</button></div></form>`, d => {
    const f = d.querySelector('#f-inv');
    f.onsubmit = async e => { e.preventDefault(); const v = datosForm(f); await intentar(() => db.invitar(v.correo, v.rol), 'Invitación creada'); d.close(); mostrar(); };
  }));
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => dialogoPerfil(equipo.find(x => x.id === b.dataset.p)));
}

function dialogoPerfil(p) {
  const admin = yo.rol === 'admin', propio = p.id === yo.id;
  let firma = p.firma;
  dialogo(`<h2>${esc(p.nombre)}</h2><form class="grid" id="f-per">
    <label>Nombre<input name="nombre" value="${esc(p.nombre)}" required></label>
    <label>RUT<input name="rut" value="${esc(p.rut)}"></label>
    <label class="ancho">Título profesional (aparece en recetas)<input name="titulo" value="${esc(p.titulo)}" placeholder="Médico Veterinario · Universidad de Chile"></label>
    ${admin ? `<label>Rol<select name="rol"${propio ? ' disabled' : ''}>${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${k === p.rol ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${!propio ? `<label class="check"><input type="checkbox" name="activo"${p.activo ? ' checked' : ''}> Cuenta activa</label>` : ''}` : ''}
    ${admin || propio ? `<h2 class="ancho" style="margin:10px 0 0">Agenda</h2>
      <label class="ancho">Nombre en la agenda<input name="agenda_nombre" value="${esc(p.agenda_nombre)}" placeholder="Vacío si no atiende pacientes"></label>
      ${DIAS.map(([n, t]) => `<label>${t}<input name="h${n}" value="${esc(horarioTexto((p.horario || {})[n]))}" placeholder="09:00-13:00, 14:00-18:00"></label>`).join('')}` : ''}
    ${propio && p.rol !== 'recepcion' ? `<h2 class="ancho" style="margin:10px 0 0">Mi firma</h2>
      <div class="ancho"><canvas id="pad" width="600" height="200" style="width:100%;max-width:420px;aspect-ratio:3/1;border:1px dashed var(--borde);border-radius:10px;background:#fff;touch-action:none"></canvas>
      <div class="fila"><button type="button" class="btn chico sec" id="limpiar">Borrar</button>
        <label class="btn chico sec" style="flex-direction:row">Subir imagen<input type="file" accept="image/*" id="subir-firma" hidden></label>
        <span class="sutil">Firma con el dedo o el mouse. Solo tú puedes cambiarla.</span></div></div>` : ''}
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-per');
    const pad = d.querySelector('#pad');
    let rayado = false;
    if (pad) {
      const ctx = pad.getContext('2d');
      const pintarFirma = src => { ctx.clearRect(0, 0, pad.width, pad.height); if (!src) return; const im = new Image(); im.onload = () => {
        const e = Math.min(pad.width / im.width, pad.height / im.height); ctx.drawImage(im, (pad.width - im.width * e) / 2, (pad.height - im.height * e) / 2, im.width * e, im.height * e); }; im.src = src; };
      pintarFirma(firma);
      ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2d2b36';
      const punto = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
      let dibujando = false;
      pad.onpointerdown = e => { dibujando = true; rayado = true; pad.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...punto(e)); };
      pad.onpointermove = e => { if (dibujando) { ctx.lineTo(...punto(e)); ctx.stroke(); } };
      pad.onpointerup = () => { dibujando = false; };
      d.querySelector('#limpiar').onclick = () => { ctx.clearRect(0, 0, pad.width, pad.height); firma = null; rayado = false; };
      d.querySelector('#subir-firma').onchange = async e => { const a = e.target.files[0]; if (!a) return; firma = await imagenAchicada(a, 600, 200); rayado = false; pintarFirma(firma); };
    }
    f.onsubmit = async e => {
      e.preventDefault(); const v = datosForm(f);
      const fila = { id: p.id, nombre: v.nombre, rut: v.rut, titulo: v.titulo };
      try {
        if (admin || propio) {
          fila.agenda_nombre = v.agenda_nombre;
          const h = {}; DIAS.forEach(([n]) => { const t = leerHorario(v['h' + n]); if (t.length) h[n] = t; });
          fila.horario = h;
        }
      } catch (err) { return avisar(err.message, true); }
      if (admin && !propio) { fila.rol = v.rol; fila.activo = v.activo; }
      if (pad) fila.firma = rayado ? pad.toDataURL('image/png') : firma;
      await intentar(() => db.guardarPerfil(fila), 'Guardado');
      if (propio) yo = { ...yo, ...fila };
      equipo = await db.perfiles();
      d.close(); mostrar();
    };
  });
}

// ================= Clínica =================
function imagenAchicada(archivo, maxW, maxH) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => { const im = new Image(); im.onload = () => {
      const e = Math.min(1, maxW / im.width, maxH / im.height), c = document.createElement('canvas');
      c.width = Math.round(im.width * e); c.height = Math.round(im.height * e);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/png'));
    }; im.onerror = mal; im.src = lector.result; };
    lector.onerror = mal; lector.readAsDataURL(archivo);
  });
}

async function vistaClinica(el) {
  clinica = await db.clinica();
  const admin = yo.rol === 'admin';
  let logo = clinica.logo;
  const campo = (n, t, tipo = 'text') => `<label>${t}<input name="${n}" type="${tipo}" value="${esc(clinica[n])}"${admin ? '' : ' disabled'}></label>`;
  el.innerHTML = `<h1>Clínica</h1>
    <a class="item plan-linea" href="#/planes"><span class="crece"><b>Plan ${esc(plan())}</b><span class="sutil">${plan() === 'Prueba' ? 'Prueba gratis · ver qué incluye cada plan' : clinica.plan_hasta && !db.demo ? 'Vigente hasta ' + new Date(clinica.plan_hasta + 'T12:00').toLocaleDateString('es-CL') : 'Ver qué incluye cada plan'}</span></span><span class="chip">Ver planes</span></a>
    <div class="solo-movil fila" style="margin-bottom:12px">${document.getElementById('ir-vendedor') ? '<button class="btn chico sec" data-pulsar="ir-vendedor">Panel del vendedor</button>' : ''}<button class="btn chico sec" data-pulsar="salir">${db.demo ? 'Salir del modo prueba' : 'Cerrar sesión'}</button></div>
    <form class="grid tarjeta" id="f-cli">
      <div class="ancho fila"><span id="logo-caja">${logoClinica(logo, 'grande')}</span>
        ${admin ? `<label class="btn sec chico" style="flex-direction:row">${logo ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" id="subir-logo" hidden></label>` : ''}
        <span class="sutil">Aparece en la app, en las recetas y en las órdenes.</span></div>
      ${campo('nombre', 'Nombre')}${campo('rut', 'RUT')}${campo('direccion', 'Dirección')}${campo('ciudad', 'Ciudad')}
      ${campo('telefono', 'Teléfono', 'tel')}${campo('correo', 'Correo de contacto', 'email')}${campo('sitio_web', 'Sitio web', 'url')}
      <label>Duración de cada cita (min)<input name="minutos_cita" type="number" min="5" max="240" step="5" value="${clinica.minutos_cita}"${admin ? '' : ' disabled'}></label>
      ${admin ? '<div class="acciones"><button class="btn">Guardar</button></div>' : '<p class="ancho sutil">Solo el administrador puede cambiar estos datos.</p>'}
    </form>`;
  el.querySelectorAll('[data-pulsar]').forEach(b => b.onclick = () => document.getElementById(b.dataset.pulsar)?.click());
  el.querySelector('#subir-logo')?.addEventListener('change', async e => {
    const a = e.target.files[0]; if (!a) return;
    logo = await imagenAchicada(a, 500, 300); el.querySelector('#logo-caja').innerHTML = logoClinica(logo, 'grande');
  });
  const f = el.querySelector('#f-cli');
  f.onsubmit = async e => {
    e.preventDefault(); const v = datosForm(f);
    clinica = await intentar(() => db.guardarClinica({ id: clinica.id, ...v, logo }), 'Datos de la clínica guardados');
    mostrar();
  };
}

// ================= Recetas y órdenes =================
const resumenDoc = d => d.tipo === 'receta' ? (d.contenido?.items || []).map(i => i.medicamento).join(', ') : (d.contenido?.examenes || []).join(', ');

function filaMedicamento(it = {}) {
  return `<div class="tarjeta med" style="margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">
    <label style="grid-column:1/-1">Medicamento<input data-k="medicamento" value="${esc(it.medicamento)}" required placeholder="Amoxicilina + ácido clavulánico"></label>
    <label>Presentación<input data-k="presentacion" value="${esc(it.presentacion)}" placeholder="Comprimidos 250 mg"></label>
    <label>Dosis<input data-k="dosis" value="${esc(it.dosis)}" placeholder="1 comprimido"></label>
    <label>Vía<input data-k="via" value="${esc(it.via)}" placeholder="Oral" list="vias"></label>
    <label>Frecuencia (cada)<input data-k="frecuencia" value="${esc(it.frecuencia)}" placeholder="12 horas"></label>
    <label>Duración<input data-k="duracion" value="${esc(it.duracion)}" placeholder="7 días"></label>
    <label>Cantidad a dispensar<input data-k="cantidad" value="${esc(it.cantidad)}" placeholder="1 caja"></label>
    <label style="grid-column:1/-1">Indicaciones<input data-k="indicaciones" value="${esc(it.indicaciones)}" placeholder="Dar con comida"></label>
    <div style="grid-column:1/-1;text-align:right"><button type="button" class="btn chico peligro quitar-med">Quitar</button></div></div>`;
}

function dialogoDocumento(tipo, paciente, { consulta_id = null, peso = null, notas = '' } = {}) {
  if (!yo.firma) {
    return dialogo(`<h2>Primero registra tu firma</h2><p>Para firmar ${tipo === 'receta' ? 'recetas' : 'órdenes'} necesitas tu firma, tu RUT y tu título profesional.</p>
      <div class="acciones"><button class="btn sec" data-cerrar>Cerrar</button><button class="btn" id="ir">Registrar mi firma</button></div>`, d => {
      d.querySelector('#ir').onclick = () => { d.close(); dialogoPerfil(equipo.find(p => p.id === yo.id) || yo); };
    });
  }
  const receta = tipo === 'receta';
  dialogo(`<h2>${receta ? 'Nueva receta' : 'Nueva orden de exámenes'} · ${esc(paciente.nombre)}</h2>
    <form class="grid" id="f-doc">
      ${receta ? `<div class="ancho lista" id="meds">${filaMedicamento()}</div>
        <datalist id="vias"><option>Oral</option><option>Subcutánea</option><option>Intramuscular</option><option>Endovenosa</option><option>Tópica</option><option>Oftálmica</option><option>Ótica</option></datalist>
        <div class="ancho"><button type="button" class="btn chico sec" id="mas">+ Otro medicamento</button></div>`
      : `<div class="ancho" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px">${EXAMENES.map(e => `<label class="check"><input type="checkbox" name="ex" value="${esc(e)}"> ${esc(e)}</label>`).join('')}</div>
        <label class="ancho">Otros exámenes (separados por coma)<input name="otros"></label>
        <label class="ancho">Laboratorio o destino<input name="destino" placeholder="Opcional"></label>`}
      <label class="ancho">${receta ? 'Indicaciones generales' : 'Antecedentes / sospecha diagnóstica'}<textarea name="notas">${esc(notas)}</textarea></label>
      <label>Peso del paciente (kg)<input type="number" name="peso" step="0.01" min="0" value="${esc(peso)}"></label>
      <p class="ancho sutil">Al firmar, el documento queda con folio, tu firma y un código de verificación, y ya no se puede editar (solo anular).</p>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn" id="firmar">Firmar y generar PDF</button></div>
    </form>`, d => {
    const f = d.querySelector('#f-doc');
    const enlazar = () => d.querySelectorAll('.quitar-med').forEach(b => b.onclick = () => { if (d.querySelectorAll('.med').length > 1) b.closest('.med').remove(); });
    d.querySelector('#mas')?.addEventListener('click', () => { d.querySelector('#meds').insertAdjacentHTML('beforeend', filaMedicamento()); enlazar(); });
    enlazar();
    f.onsubmit = async e => {
      e.preventDefault();
      const boton = d.querySelector('#firmar'); boton.disabled = true; boton.textContent = 'Firmando…';
      try {
        const v = datosForm(f);
        const items = receta ? [...d.querySelectorAll('.med')].map(m => Object.fromEntries([...m.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()]))).filter(i => i.medicamento) : undefined;
        const examenes = receta ? undefined : [...f.querySelectorAll('[name=ex]:checked')].map(i => i.value).concat(String(v.otros || '').split(',').map(x => x.trim()).filter(Boolean));
        if (receta && !items.length) throw new Error('Agrega al menos un medicamento');
        if (!receta && !examenes.length) throw new Error('Marca al menos un examen');
        const contenido = armarContenido({ tipo, clinica, paciente, tutor: paciente.tutor, firmante: yo, peso: v.peso, items, examenes, notas: v.notas, destino: v.destino });
        const codigo = nuevoCodigo();
        const base = { tipo, paciente_id: paciente.id, consulta_id, contenido, codigo, firma_img: yo.firma };
        base.hash = await huella(base);
        if (!db.demo) base.firmado_por = yo.id;
        const doc = await db.crearDocumento(base);
        avisar(`${receta ? 'Receta' : 'Orden'} ${doc.folio != null ? 'N° ' + doc.folio + ' ' : ''}firmada`);
        d.close();
        await descargarDocumento(doc);
        history.replaceState(null, '', `#/paciente/${paciente.id}?t=documentos`); mostrar();
        dialogoEnviar(doc);
      } catch (err) { avisar(err.message, true); boton.disabled = false; boton.textContent = 'Firmar y generar PDF'; }
    };
  });
}

async function descargarDocumento(doc, boton) {
  if (boton) { boton.disabled = true; }
  try {
    const pdf = await generarPDF(doc, clinica.logo);
    pdf.save(nombreArchivo(doc));
  } catch (e) { console.error(e); avisar('No se pudo generar el PDF: ' + e.message, true); }
  finally { if (boton) boton.disabled = false; }
}

function dialogoEnviar(doc) {
  const tutor = doc.contenido?.tutor || {};
  dialogo(`<h2>Enviar ${doc.tipo === 'receta' ? 'receta' : 'orden'}${doc.folio != null ? ' N° ' + doc.folio : ''} por correo</h2><form class="grid" id="f-env">
    <p class="ancho">${tutor.correo ? `Se enviará a <b>${esc(tutor.correo)}</b> (${esc(tutor.nombre)}).` : 'El tutor no tiene correo registrado.'}</p>
    <label class="ancho">También enviar a (opcional, separados por coma)<input name="extra" placeholder="laboratorio@ejemplo.cl"></label>
    ${db.demo ? '<p class="ancho sutil">En el modo prueba el envío se simula.</p>' : ''}
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Ahora no</button><button class="btn" id="enviar">Enviar PDF</button></div></form>`, d => {
    const f = d.querySelector('#f-env');
    f.onsubmit = async e => {
      e.preventDefault();
      const extra = String(datosForm(f).extra || '').split(',').map(x => x.trim()).filter(Boolean);
      if (!tutor.correo && !extra.length) return avisar('Escribe al menos un correo', true);
      const b = d.querySelector('#enviar'); b.disabled = true; b.textContent = 'Enviando…';
      try {
        const pdf = await generarPDF(doc, clinica.logo);
        const base64 = pdf.output('datauristring').split(',')[1];
        const r = await db.enviarDocumento(doc.id, base64, extra);
        avisar(r.enCola ? 'Sin conexión: se enviará apenas vuelva la señal' : 'Enviado a ' + r.para.join(', ')); d.close(); mostrar();
      } catch (err) { avisar('No se pudo enviar: ' + err.message, true); b.disabled = false; b.textContent = 'Enviar PDF'; }
    };
  });
}

// ================= Portal del tutor =================
// El tutor corrige sus datos de contacto y algunos datos de sus mascotas. La clínica lo ve marcado en la ficha.
function dialogoMisDatos(datos, guardar) {
  const t = datos[0]?.tutor || {};
  const v = (x) => esc(x ?? '');
  dialogo(`<h2>Mis datos</h2>
    <p class="sutil">Lo que cambies aquí le llega a ${datos.length > 1 || new Set(datos.map(m => m.clinica?.nombre)).size > 1 ? 'las clínicas que te atienden' : esc(datos[0]?.clinica?.nombre || 'tu clínica')} y queda marcado como actualizado por ti. Tu correo no se cambia aquí: es tu forma de entrar.</p>
    <form class="grid" id="f-mis">
      <label>Nombre<input name="nombre" value="${v(t.nombre)}" required maxlength="120"></label>
      <label>Teléfono<input name="telefono" type="tel" value="${v(t.telefono)}" maxlength="40" placeholder="+56 9 …"></label>
      <label class="ancho">Dirección<input name="direccion" value="${v(t.direccion)}" maxlength="200"></label>
      <label>RUT<input name="rut" value="${v(t.rut)}" maxlength="20"></label>
      <label class="check"><input type="checkbox" name="acepta_ofertas"${t.acepta_ofertas ? ' checked' : ''}> Quiero recibir novedades de la clínica</label>
      ${datos.map((m, i) => { const p = m.paciente; return `<fieldset class="ancho mascota-datos"><legend>${esc(p.nombre)} <span class="sutil">· ${esc(p.especie)}</span></legend><div class="grid-2">
        <label>Color<input name="color_${i}" value="${v(p.color)}" maxlength="60"></label>
        <label>Microchip<input name="chip_${i}" value="${v(p.chip)}" maxlength="40" inputmode="numeric"></label>
        <label>Fecha de nacimiento<input name="nacimiento_${i}" type="date" value="${v(p.nacimiento)}"></label>
        <label class="check"><input type="checkbox" name="esterilizado_${i}"${p.esterilizado ? ' checked' : ''}> Esterilizado</label>
        <label class="ancho">Algo que la clínica deba saber<textarea name="nota_tutor_${i}" maxlength="1000" placeholder="Ej.: come solo alimento seco, se pone nervioso con otros perros, toma un remedio…">${v(p.nota_tutor)}</textarea></label>
      </div></fieldset>`; }).join('')}
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div>
    </form>`, d => {
    const f = d.querySelector('#f-mis');
    f.onsubmit = async e => {
      e.preventDefault();
      const x = new FormData(f), b = f.querySelector('button:not([type=button])'); b.disabled = true;
      const payload = {
        tutor: { nombre: x.get('nombre'), telefono: x.get('telefono'), direccion: x.get('direccion'), rut: x.get('rut'), acepta_ofertas: x.get('acepta_ofertas') === 'on' },
        mascotas: datos.map((m, i) => ({ id: m.paciente.id, color: x.get('color_' + i), chip: x.get('chip_' + i), nacimiento: x.get('nacimiento_' + i),
          esterilizado: x.get('esterilizado_' + i) === 'on', nota_tutor: x.get('nota_tutor_' + i) }))
      };
      try { await guardar(payload); d.close(); avisar('Datos actualizados. La clínica ya los ve.'); }
      catch (err) { b.disabled = false; avisar('No se pudo guardar: ' + (err.message || err), true); }
    };
  });
}

const pesosP = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
// El tutor pide una hora: elige qué necesita, el día y si prefiere mañana o tarde. La clínica confirma la hora exacta.
function dialogoPedirHora(p, enviar) {
  const manana = fechaISO(sumarDias(new Date(), 1));
  dialogo(`<h2>Pedir hora para ${esc(p.nombre)}</h2><form class="grid" id="f-hora">
    <label>¿Qué necesitas?<select name="servicio">${opciones(SERVICIOS_PORTAL, 'Consulta')}</select></label>
    <label>Día que prefieres<input type="date" name="dia" min="${manana}" value="${manana}" required></label>
    <label>Horario<select name="franja">${opciones(['Mañana', 'Tarde', 'Cualquiera'], 'Cualquiera')}</select></label>
    <label class="ancho">Cuéntanos el motivo (opcional)<textarea name="motivo" maxlength="500" placeholder="Ej: le toca la vacuna, cojea de la pata trasera…"></textarea></label>
    <p class="ancho sutil" style="margin:0">La clínica te confirmará la hora exacta y la verás aquí en tu portal.</p>
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Enviar solicitud</button></div></form>`, d => {
    const f = d.querySelector('#f-hora');
    f.onsubmit = async e => {
      e.preventDefault(); const v = datosForm(f);
      try { await enviar({ paciente_id: p.id, ...v }); d.close(); avisar('Solicitud enviada. La clínica te confirmará la hora.'); }
      catch (err) { avisar(err.message, true); }
    };
  });
}

function portalDemo() {
  const d = demo();
  abrirPortalTutor(async () => d.miHistorial('camila@example.com'), () => location.reload(), null, async p => d.actualizarMisDatos('camila@example.com', p),
    { pedirHora: async x => d.pedirHora('camila@example.com', x), responderPresupuesto: async (id, acepta, nombre) => d.responderPresupuesto('camila@example.com', id, acepta, nombre) });
}

async function abrirPortalTutor(cargar, salir, preguntarIA = null, guardarDatos = null, acc = {}) {
  $app.innerHTML = '<p class="cargando">Cargando el historial de tus mascotas…</p>';
  let datos;
  try { datos = await cargar(); } catch (e) { $app.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; return; }
  let actual = 0;
  const pintar = () => {
    const m = datos[actual];
    if (!m) { $app.innerHTML = '<div class="portal"><h1>Mis mascotas</h1><p class="vacio">Aún no hay mascotas asociadas a tu correo.</p><button class="btn sec" id="salir">Salir</button></div>'; document.getElementById('salir').onclick = salir; return; }
    const p = m.paciente, c = m.clinica || {};
    const hoy = fechaISO(new Date());
    const hitos = [
      ...m.consultas.map(k => ({ fecha: k.fecha, tipo: 'consulta', k })),
      ...m.vacunas.map(v => ({ fecha: v.fecha + 'T12:00', tipo: 'vacuna', v })),
      ...m.documentos.map(d => ({ fecha: d.fecha, tipo: 'doc', d }))
    ].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const proximas = m.vacunas.filter(v => v.proxima && v.proxima >= hoy).sort((a, b) => a.proxima.localeCompare(b.proxima));
    const wa = numeroWA(c.telefono);
    $app.innerHTML = `<div class="portal">
      <header>${c.logo ? `<img src="${esc(c.logo)}" alt="">` : ''}<div class="crece"><h1 style="margin:0">Mis mascotas</h1><span class="sutil">${esc(c.nombre || '')}</span></div>
        <button class="btn chico sec" id="ayuda-tutor">Ayuda</button>${guardarDatos ? '<button class="btn chico sec" id="mis-datos">Mis datos</button>' : ''}<button class="btn chico sec" id="salir">Salir</button></header>
      ${datos.length > 1 ? `<div class="mascotas">${datos.map((x, i) => `<button class="btn ${i === actual ? '' : 'sec'}" data-m="${i}">${esc(x.paciente.nombre)}</button>`).join('')}</div>` : ''}
      <div class="tarjeta"><h2 style="margin-top:0">${esc(p.nombre)} <span class="chip">${esc(p.especie)}</span>${p.fallecido ? ' <span class="chip cancelada">Fallecido</span>' : ''}</h2>
        <div class="ficha-datos">${[['Raza', p.raza], ['Sexo', p.sexo ? p.sexo + (p.esterilizado ? ' (esterilizado)' : '') : ''], ['Edad', p.nacimiento ? edad(p.nacimiento) : ''],
          ['Último peso', m.consultas.find(k => k.peso_kg)?.peso_kg ? m.consultas.find(k => k.peso_kg).peso_kg + ' kg' : ''], ['Microchip', p.chip]]
          .filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span>${esc(v)}</div>`).join('')}</div>
        ${p.alergias ? `<p style="margin:10px 0 0"><span class="chip cancelada">Alergias</span> ${esc(p.alergias)}</p>` : ''}
        <div class="fila" style="margin-top:10px">${wa ? `<a class="btn chico wa" href="https://wa.me/${wa}" target="_blank" rel="noopener">Escribir a la clínica</a>` : ''}
          ${c.telefono ? `<a class="btn chico sec" href="tel:${esc(c.telefono.replace(/[^\d+]/g, ''))}">Llamar</a>` : ''}
          ${acc.pedirHora && !p.fallecido ? '<button class="btn chico" id="p-hora">Pedir hora</button>' : c.sitio_web ? `<a class="btn chico sec" href="${esc(c.sitio_web)}" target="_blank" rel="noopener">Reservar hora</a>` : ''}
          ${m.vacunas.length ? '<button class="btn chico sec" id="p-carnet">Carnet de vacunas</button>' : ''}</div></div>
      ${m.citas.length ? `<h2>Próximas citas</h2><div class="lista">${m.citas.map(ci => `<div class="item"><span class="hora">${horaDe(new Date(ci.inicio))}</span>
        <span class="crece"><b>${esc(mayus(fechaLarga(new Date(ci.inicio))))}</b><span>${esc(ci.veterinario)}${ci.motivo ? ' · ' + esc(ci.motivo) : ''}</span></span>
        <span class="chip ${ci.estado}">${ESTADOS[ci.estado]}</span></div>`).join('')}</div>` : ''}
      ${proximas.length ? `<h2>Próximas vacunas y antiparasitarios</h2><div class="lista">${proximas.map(v => `<div class="item"><span class="crece"><b>${esc(v.producto)}</b><span>${esc(v.tipo)}</span></span>
        <span class="chip">${esc(fechaCorta(v.proxima))}</span></div>`).join('')}</div>` : ''}
      ${c.puntos_pct > 0 ? `<div class="tarjeta puntos"><b>${Number(m.puntos || 0).toLocaleString('es-CL')} puntos</b><span class="sutil">Equivalen a $${Number(m.puntos || 0).toLocaleString('es-CL')} de descuento. Cada compra suma el ${c.puntos_pct}%. Pídelo en tu próxima visita.</span></div>` : ''}
      ${(m.solicitudes || []).length ? `<h2>Horas que pediste</h2><div class="lista">${m.solicitudes.map(s => `<div class="item"><span class="crece"><b>${esc(s.servicio)} · ${esc(fechaCorta(s.dia))} (${esc(s.franja.toLowerCase())})</b>
        <span class="sutil">${s.estado === 'pendiente' ? 'La clínica te confirmará la hora exacta.' : esc(s.respuesta || '')}</span></span>
        <span class="chip ${s.estado === 'agendada' ? 'confirmada' : s.estado === 'rechazada' ? 'cancelada' : 'agendada'}">${s.estado === 'pendiente' ? 'Pendiente' : s.estado === 'agendada' ? 'Agendada' : 'No disponible'}</span></div>`).join('')}</div>` : ''}
      ${(m.presupuestos || []).length ? `<h2>Presupuestos</h2><div class="lista">${m.presupuestos.map((x, i) => `<div class="item pres-portal"><span class="crece"><b>${esc(x.titulo)} · ${pesosP(x.total)}</b>
        <span class="sutil">${esc(fechaCorta(String(x.fecha).slice(0, 10)))} · ${esc((x.items || []).map(it => it.nombre).join(', '))}</span>${x.notas ? `<span class="sutil">${esc(x.notas)}</span>` : ''}</span>
        ${x.estado === 'enviado' && acc.responderPresupuesto ? `<span class="fila"><button class="btn chico" data-pa="${i}">Aceptar</button><button class="btn chico sec" data-pr="${i}">Rechazar</button></span>`
          : `<span class="chip ${x.estado === 'rechazado' ? 'cancelada' : 'confirmada'}">${x.estado === 'convertido' ? 'Aceptado' : ESTADOS_PRES[x.estado]}</span>`}</div>`).join('')}</div>` : ''}
      ${(m.examenes || []).length ? `<h2>Resultados de exámenes</h2>${m.examenes.map(e => `<details class="tarjeta examen-portal"><summary><b>${esc(e.examen)}</b> <span class="sutil">· ${esc(fechaCorta(String(e.fecha).slice(0, 10)))}</span></summary>
        ${(e.resultados || []).filter(r => r.valor !== '' && r.valor != null).length ? `<div class="v-tabla"><table><thead><tr><th>Parámetro</th><th>Resultado</th><th>Referencia</th></tr></thead><tbody>${e.resultados.filter(r => r.valor !== '' && r.valor != null).map(r => {
          const fuera = r.min != null && r.max != null && !isNaN(Number(r.valor)) && (Number(r.valor) < r.min || Number(r.valor) > r.max);
          return `<tr class="${fuera ? 'malo' : ''}"><td>${esc(r.parametro)}</td><td>${esc(r.valor)} ${esc(r.unidad || '')}</td><td class="sutil">${r.min != null ? esc(r.min + ' – ' + r.max) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
        ${e.informe ? `<p style="white-space:pre-wrap">${esc(e.informe)}</p>` : ''}
        ${(e.adjuntos || []).length ? `<div class="adjuntos">${e.adjuntos.map(a => /^data:image/.test(a.data) ? `<a class="adjunto" href="${esc(a.data)}" download="${esc(a.nombre)}"><img src="${esc(a.data)}" alt=""></a>` : `<a class="btn chico sec" href="${esc(a.data)}" download="${esc(a.nombre)}">${esc(a.nombre)}</a>`).join('')}</div>` : ''}
        <p class="sutil">Tu veterinario te explicará estos resultados. Ante cualquier duda, escribe a la clínica.</p></details>`).join('')}` : ''}
      <h2>Historial</h2>
      ${hitos.length ? `<div class="linea">${hitos.map((h, i) => h.tipo === 'consulta' ? `<div class="hito tarjeta consulta"><h3>${esc(fechaHora(h.k.fecha))} · ${esc(h.k.motivo || 'Consulta')}</h3>
          <span class="sutil">${esc(h.k.veterinario || '')}</span>
          <dl>${[['Peso', h.k.peso_kg ? h.k.peso_kg + ' kg' : ''], ['Temperatura', h.k.temperatura ? h.k.temperatura + ' °C' : ''], ['Diagnóstico', h.k.diagnostico],
            ['Tratamiento', h.k.tratamiento], ['Indicaciones', h.k.indicaciones], ['Próximo control', fechaCorta(h.k.proximo_control)]]
            .filter(([, v]) => v).map(([k2, v]) => `<dt>${k2}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${diagramasConsulta(h.k, p.especie)}</div>`
        : h.tipo === 'vacuna' ? `<div class="hito vacuna tarjeta"><b>${esc(fechaCorta(h.v.fecha))} · ${esc(h.v.producto)}</b><br><span class="sutil">${esc(h.v.tipo)}${h.v.proxima ? ' · próxima ' + esc(fechaCorta(h.v.proxima)) : ''}</span></div>`
        : `<div class="hito doc tarjeta fila"><span class="crece"><b>${esc(fechaCorta(h.d.fecha))} · ${h.d.tipo === 'receta' ? 'Receta' : 'Orden de exámenes'} N° ${esc(h.d.folio)}</b>
            ${h.d.anulado ? ' <span class="chip cancelada">Anulada</span>' : ''}<br><span class="sutil">${esc(resumenDoc(h.d))}</span></span>
            <button class="btn chico sec" data-doc="${i}">Descargar PDF</button></div>`).join('')}</div>` : '<p class="vacio">Aún no hay registros.</p>'}
      <p class="sutil" style="text-align:center;margin-top:24px"><a href="#" id="p-instalar">Instalar la app en este equipo</a></p>
    </div>`;
    document.getElementById('p-instalar').onclick = e => { e.preventDefault(); dialogoInstalar(); };
    document.getElementById('salir').onclick = salir;
    document.getElementById('ayuda-tutor').onclick = () => dialogo(`<h2>Cómo usar tu portal</h2>${htmlInstrucciones('tutor')}<div class="acciones"><button class="btn" data-cerrar>Entendido</button></div>`);
    const bMis = document.getElementById('mis-datos');
    if (bMis) bMis.onclick = () => dialogoMisDatos(datos, async payload => { await guardarDatos(payload); datos = await cargar(); pintar(); });
    // Anclas para que Bianca lleve al tutor a cada parte.
    const marcar = (sel, id) => { const e = $app.querySelector(sel); if (e) e.id = id; };
    marcar('.portal .tarjeta .fila', 'b-contacto'); marcar('.mascotas', 'b-mascotas'); marcar('.hito.doc', 'b-documentos'); marcar('.linea details.diagramas', 'b-mapa');
    $app.querySelectorAll('.portal > h2').forEach(h => { const t = h.textContent; h.id = /citas/i.test(t) ? 'b-citas' : /vacunas/i.test(t) ? 'b-vacunas' : /Historial/.test(t) ? 'b-historial' : ''; });
    $app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { actual = Number(b.dataset.m); pintar(); });
    const recargar = async () => { datos = await cargar(); pintar(); };
    document.getElementById('p-hora')?.addEventListener('click', () => dialogoPedirHora(p, async x => { await acc.pedirHora(x); await recargar(); }));
    const responder = (i, acepta) => {
      const x = m.presupuestos[i];
      const nombre = prompt(`${acepta ? 'Aceptar' : 'Rechazar'} "${x.titulo}" por ${pesosP(x.total)}.\nEscribe tu nombre para confirmar:`, m.tutor?.nombre || '');
      if (!nombre) return;
      acc.responderPresupuesto(x.id, acepta, nombre).then(() => { avisar(acepta ? '¡Listo! La clínica verá que lo aceptaste.' : 'Respuesta enviada'); return recargar(); }).catch(e => avisar(e.message, true));
    };
    $app.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => responder(Number(b.dataset.pa), true));
    $app.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => responder(Number(b.dataset.pr), false));
    document.getElementById('p-carnet')?.addEventListener('click', async e => {
      e.target.disabled = true;
      try { (await generarCarnet({ clinica: c, paciente: p, tutor: m.tutor || {}, vacunas: m.vacunas, nombreVet: id => m.vacunas.find(v => v.veterinario_id === id)?.veterinario || '' })).save(nombreCarnet(p)); }
      catch (err) { avisar('No se pudo generar el carnet', true); }
      e.target.disabled = false;
    });
    $app.querySelectorAll('[data-doc]').forEach(b => b.onclick = async () => {
      const d = hitos[Number(b.dataset.doc)].d; b.disabled = true;
      try { (await generarPDF(d, c.logo)).save(nombreArchivo(d)); } catch (e) { avisar('No se pudo generar el PDF', true); }
      b.disabled = false;
    });
  };
  pintar();
  if (datos.length) montarBianca({
    datos: () => ({ m: datos[actual], total: datos.length }), preguntarIA,
    irA: lugar => {
      const e = document.getElementById('b-' + lugar) || document.getElementById('b-historial'); if (!e) return;
      if (e.tagName === 'DETAILS') e.open = true;
      e.scrollIntoView({ behavior: 'smooth', block: 'center' });
      e.classList.remove('destello'); void e.offsetWidth; e.classList.add('destello');
    }
  });
}

iniciar();
