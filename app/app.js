import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, CLINICA, HORARIOS, MINUTOS_CITA } from './config.js';
import { nube, demo } from './datos.js';

// ================= Utilidades =================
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
const tratoVet = nombre => /arlette/i.test(nombre) ? 'la Dra. ' + nombre : 'el Dr. ' + nombre;
const textoRecordatorioCita = c => {
  const d = new Date(c.inicio);
  return `Hola ${c.tutor_nombre || ''}, le recordamos la hora de ${c.mascota || 'su mascota'} en ${CLINICA.nombre} ` +
    `el ${fechaLarga(d)} a las ${horaDe(d)} con ${tratoVet(c.veterinario)}. Dirección: ${CLINICA.direccion}. ` +
    `Si no puede asistir, avísenos por este medio. ¡Gracias!`;
};
const textoRecordatorioVacuna = v =>
  `Hola ${v.paciente?.tutor?.nombre || ''}, le recordamos que a ${v.paciente?.nombre || 'su mascota'} le corresponde ` +
  `${v.tipo === 'Vacuna' ? 'la vacuna' : 'el ' + v.tipo.toLowerCase()} ${v.producto} el ${fechaLarga(deISO(v.proxima))}. ` +
  `Puede reservar su hora en https://vetlosandes.cl o respondiendo este mensaje. ${CLINICA.nombre}.`;

const ICONOS = {
  agenda: '<path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
  pacientes: '<circle cx="7" cy="9" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 2-4 2s-4 0-4-2z"/>',
  recordatorios: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  equipo: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .6 3 2.8 3 6"/>'
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONOS[n]}</svg>`;

function dialogo(html, alMontar) {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="contenido">${html}</div>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => d.close()));
  alMontar?.(d);
  d.showModal();
  return d;
}
async function intentar(fn, ok) {
  try { const r = await fn(); if (ok) avisar(ok); return r; }
  catch (e) { console.error(e); avisar('No se pudo guardar: ' + (e.message || e), true); throw e; }
}

// ================= Inicio y sesión =================
let db, sb, yo, equipo = [];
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
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return pantallaLogin();
  if (llegoDeInvitacion) return pantallaNuevaClave();
  await entrar(session.user);
}

async function entrar(usuario) {
  db = nube(sb);
  try { equipo = await db.perfiles(); } catch (e) { equipo = []; }
  yo = equipo.find(p => p.id === usuario.id);
  if (!yo || !yo.activo) {
    $app.innerHTML = `<div class="login"><div class="tarjeta"><img src="iconos/icono-192.png" alt="">
      <h1>Cuenta sin acceso</h1><p>Tu cuenta (${esc(usuario.email)}) no está activa en la clínica. Pide al administrador que la active en Equipo.</p>
      <button class="btn sec" id="salir">Cerrar sesión</button></div></div>`;
    document.getElementById('salir').onclick = () => sb.auth.signOut();
    return;
  }
  arrancarRutas();
}

function entrarDemo() {
  localStorage.setItem('vetlosandes-modo', 'demo');
  db = demo();
  db.perfiles().then(p => { equipo = p; yo = p[0]; arrancarRutas(); });
}

function pantallaSinConfigurar() {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img src="iconos/icono-192.png" alt="">
    <h1>VetLosAndes Clínica</h1>
    <p class="sutil">Falta conectar la base de datos de la clínica (archivo <code>config.js</code>). Mientras tanto puedes probar la app con datos de ejemplo que quedan solo en este equipo.</p>
    <button class="btn" id="demo">Probar con datos de ejemplo</button></div></div>`;
  document.getElementById('demo').onclick = entrarDemo;
}

function pantallaLogin(mensaje = '') {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img src="iconos/icono-192.png" alt="">
    <h1>VetLosAndes Clínica</h1>
    <form id="f-login">
      <label>Correo<input name="correo" type="email" autocomplete="username" required></label>
      <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
      <button class="btn">Entrar</button>
      <p class="sutil" id="msg">${esc(mensaje)}</p>
      <a href="#" id="olvide" class="sutil">Olvidé mi contraseña</a>
    </form></div></div>`;
  const f = document.getElementById('f-login'), msg = document.getElementById('msg');
  f.onsubmit = async e => {
    e.preventDefault();
    const { correo, clave } = datosForm(f);
    msg.textContent = 'Entrando…';
    const { data, error } = await sb.auth.signInWithPassword({ email: correo, password: clave });
    if (error) { msg.textContent = 'Correo o contraseña incorrectos.'; return; }
    entrar(data.user);
  };
  document.getElementById('olvide').onclick = async e => {
    e.preventDefault();
    const correo = f.correo.value.trim();
    if (!correo) { msg.textContent = 'Escribe tu correo arriba y vuelve a tocar "Olvidé mi contraseña".'; return; }
    const { error } = await sb.auth.resetPasswordForEmail(correo, { redirectTo: location.href.split('#')[0] });
    msg.textContent = error ? 'No se pudo enviar el correo.' : 'Te enviamos un correo para crear una nueva contraseña.';
  };
}

function pantallaNuevaClave() {
  $app.innerHTML = `<div class="login"><div class="tarjeta"><img src="iconos/icono-192.png" alt="">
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
const RUTAS = { agenda: vistaAgenda, pacientes: vistaPacientes, paciente: vistaPaciente, recordatorios: vistaRecordatorios, equipo: vistaEquipo };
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
function marco(activa) {
  const enlaces = [['agenda', 'Agenda'], ['pacientes', 'Pacientes'], ['recordatorios', 'Recordatorios'], ['equipo', 'Equipo']];
  $app.innerHTML = `<div class="marco">
    <nav class="menu">
      <div class="marca"><img src="iconos/icono-192.png" alt="">VetLosAndes</div>
      ${enlaces.map(([r, t]) => `<a href="#/${r}" class="${r === activa ? 'activo' : ''}">${ico(r)}<span>${t}</span></a>`).join('')}
      <div class="pie">${esc(yo.nombre)}${db.demo ? ' · <b>modo prueba</b>' : ''}<br>
        <button class="btn chico sec" id="salir">${db.demo ? 'Salir del modo prueba' : 'Cerrar sesión'}</button></div>
    </nav><main id="vista"></main></div>`;
  document.getElementById('salir').onclick = () => {
    if (db.demo) { localStorage.removeItem('vetlosandes-modo'); location.reload(); } else sb.auth.signOut();
  };
  return document.getElementById('vista');
}
async function mostrar() {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const r = ruta();
  const el = marco(r.nombre === 'paciente' ? 'pacientes' : r.nombre);
  el.innerHTML = '<p class="cargando">Cargando…</p>';
  try { await RUTAS[r.nombre](el, r); }
  catch (e) { console.error(e); el.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; }
}

// ================= Agenda =================
function veterinarios() {
  const n = new Set(Object.keys(HORARIOS));
  equipo.forEach(p => p.activo && p.agenda_nombre && n.add(p.agenda_nombre));
  return [...n];
}
function bloques(vet, dia) {
  const out = [];
  ((HORARIOS[vet] || {})[dia.getDay()] || []).forEach(([a, b]) => {
    const [ha, ma] = a.split(':').map(Number), [hb, mb] = b.split(':').map(Number);
    for (let m = ha * 60 + ma; m + MINUTOS_CITA <= hb * 60 + mb; m += MINUTOS_CITA) out.push(`${dos(Math.floor(m / 60))}:${dos(m % 60)}`);
  });
  return out;
}

async function vistaAgenda(el, r) {
  const dia = r.params.get('d') ? deISO(r.params.get('d')) : new Date(new Date().setHours(0, 0, 0, 0));
  const citas = await db.citas(dia, sumarDias(dia, 1));
  const vets = veterinarios();
  citas.forEach(c => !vets.includes(c.veterinario) && vets.push(c.veterinario));
  const irA = d => `#/agenda?d=${fechaISO(d)}`;
  const ahora = new Date();
  el.innerHTML = `<div class="cabecera"><h1>Agenda</h1>
      <div class="dia"><a class="btn sec chico" href="${irA(sumarDias(dia, -1))}" aria-label="Día anterior">‹</a>
      <a class="btn sec chico" href="${irA(new Date())}">Hoy</a>
      <input type="date" id="fecha" value="${fechaISO(dia)}">
      <a class="btn sec chico" href="${irA(sumarDias(dia, 1))}" aria-label="Día siguiente">›</a>
      <button class="btn" id="nueva">+ Nueva cita</button></div></div>
    <p class="sutil" style="margin-top:-6px">${esc(mayus(fechaLarga(dia)))}</p>
    <div class="columnas">${vets.map(v => {
      const suyas = citas.filter(c => c.veterinario === v);
      const ocupadas = new Set(suyas.filter(c => c.estado !== 'cancelada').map(c => horaDe(new Date(c.inicio))));
      const libres = bloques(v, dia).filter(h => !ocupadas.has(h) && new Date(`${fechaISO(dia)}T${h}`) > ahora);
      const filas = [...suyas.map(c => ({ h: horaDe(new Date(c.inicio)), c })), ...libres.map(h => ({ h }))].sort((a, b) => a.h.localeCompare(b.h));
      return `<section><h2>${esc(v)}</h2><div class="lista">${filas.length ? filas.map(({ h, c }) => c ? `
        <button class="item" data-cita="${c.id}" style="text-align:left;cursor:pointer">
          <span class="hora">${h}</span>
          <span class="crece"><b>${esc(c.mascota || 'Sin mascota')}${c.especie ? ` <span class="sutil">· ${esc(c.especie)}</span>` : ''}</b>
            <span class="sutil">${esc(c.tutor_nombre || '')}${c.motivo ? ' · ' + esc(c.motivo) : ''}</span></span>
          <span class="fila" style="flex-direction:column;align-items:flex-end">
            <span class="chip ${c.estado}">${ESTADOS[c.estado]}</span>${c.origen === 'web' ? '<span class="chip web">Web</span>' : ''}</span>
        </button>` : `<button class="item libre" data-libre="${v}|${h}"><span class="hora">${h}</span><span class="crece">Libre · agendar</span></button>`).join('')
        : '<p class="vacio">No atiende este día</p>'}</div></section>`;
    }).join('')}</div>`;
  el.querySelector('#fecha').onchange = e => e.target.value && (location.hash = irA(deISO(e.target.value)));
  el.querySelector('#nueva').onclick = () => dialogoCita({ inicio: `${fechaISO(dia)}T09:00`, veterinario: yo.agenda_nombre || vets[0] });
  el.querySelectorAll('[data-cita]').forEach(b => b.onclick = () => dialogoCita(citas.find(c => c.id === b.dataset.cita)));
  el.querySelectorAll('[data-libre]').forEach(b => b.onclick = () => {
    const [v, h] = b.dataset.libre.split('|'); dialogoCita({ inicio: `${fechaISO(dia)}T${h}`, veterinario: v });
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
      <label>Duración (min)<input type="number" name="duracion_min" value="${c.duracion_min || MINUTOS_CITA}" min="5" max="480" step="5"></label>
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
      const fila = { veterinario: v.veterinario, inicio: inicio.toISOString(), duracion_min: v.duracion_min || MINUTOS_CITA,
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

function dialogoPaciente(p = {}, tutorFijo) {
  const nuevo = !p.id;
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
  const [consultas, vacunas, citas, hermanos] = await Promise.all([
    db.consultas(p.id), db.vacunas(p.id), db.citasDePaciente(p.id), p.tutor_id ? db.pacientesDeTutor(p.tutor_id) : []]);
  const t = p.tutor;
  const nombreVet = id => equipo.find(x => x.id === id)?.nombre || '';
  const hoy = fechaISO(new Date());
  const pestana = r.params.get('t') || 'consultas';
  const dato = (k, v) => v ? `<div><span>${k}</span>${esc(v)}</div>` : '';
  el.innerHTML = `<div class="cabecera"><h1>${esc(p.nombre)} <span class="chip">${esc(p.especie)}</span>${p.fallecido ? ' <span class="chip cancelada">Fallecido</span>' : ''}</h1>
      <div class="fila"><button class="btn sec" id="editar">Editar</button><button class="btn" id="agendar">Agendar cita</button></div></div>
    <div class="tarjeta"><div class="ficha-datos">
      ${dato('Raza', p.raza)}${dato('Sexo', p.sexo ? p.sexo + (p.esterilizado ? ' (esterilizado)' : '') : '')}
      ${dato('Edad', p.nacimiento ? `${edad(p.nacimiento)} · ${fechaCorta(p.nacimiento)}` : '')}${dato('Color', p.color)}${dato('Microchip', p.chip)}
      ${dato('Último peso', consultas.find(c => c.peso_kg)?.peso_kg ? consultas.find(c => c.peso_kg).peso_kg + ' kg' : '')}
    </div>
    ${p.alergias ? `<p style="margin:10px 0 0"><span class="chip cancelada">Alergias</span> ${esc(p.alergias)}</p>` : ''}
    ${p.notas ? `<p class="sutil" style="margin:8px 0 0;white-space:pre-wrap">${esc(p.notas)}</p>` : ''}</div>
    ${t ? `<div class="tarjeta"><div class="fila"><span class="crece"><span class="sutil">Tutor</span><br><b>${esc(t.nombre)}</b>
        <span class="sutil">${[t.rut, t.telefono, t.correo].filter(Boolean).map(esc).join(' · ')}</span></span>
        ${t.telefono ? `<a class="btn chico sec" href="tel:${esc(t.telefono.replace(/[^\d+]/g, ''))}">Llamar</a>` : ''}
        ${numeroWA(t.telefono) ? `<a class="btn chico wa" href="https://wa.me/${numeroWA(t.telefono)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <button class="btn chico sec" id="ed-tutor">Editar tutor</button></div>
      ${hermanos.length > 1 ? `<p class="sutil" style="margin:8px 0 0">Otras mascotas: ${hermanos.filter(h => h.id !== p.id).map(h => `<a href="#/paciente/${h.id}">${esc(h.nombre)}</a>`).join(', ')}</p>` : ''}
      <button class="btn chico sec" id="otra" style="margin-top:8px">+ Otra mascota de este tutor</button></div>` : ''}
    <div class="pestanas">
      ${[['consultas', `Consultas (${consultas.length})`], ['vacunas', `Vacunas y antiparasitarios (${vacunas.length})`], ['citas', `Citas (${citas.length})`]]
        .map(([k, txt]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${txt}</button>`).join('')}
    </div><div id="pest"></div>`;
  const pest = el.querySelector('#pest');
  const pintar = k => {
    el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
    history.replaceState(null, '', `#/paciente/${p.id}?t=${k}`);
    if (k === 'consultas') {
      pest.innerHTML = `<button class="btn" id="nueva-c" style="margin-bottom:10px">+ Nueva consulta</button>` + (consultas.length ? consultas.map(c => `
        <article class="tarjeta consulta"><div class="fila"><h3 class="crece">${esc(fechaHora(c.fecha))} · ${esc(c.motivo || 'Consulta')}</h3>
          <button class="btn chico sec" data-c="${c.id}">Editar</button></div>
          <span class="sutil">${esc(nombreVet(c.veterinario_id))}</span>
          <dl>${[['Anamnesis', c.anamnesis], ['Examen físico', c.examen], ['Peso', c.peso_kg ? c.peso_kg + ' kg' : ''], ['Temperatura', c.temperatura ? c.temperatura + ' °C' : ''],
            ['Diagnóstico', c.diagnostico], ['Tratamiento', c.tratamiento], ['Indicaciones', c.indicaciones], ['Próximo control', fechaCorta(c.proximo_control)]]
            .filter(([, v]) => v).map(([k2, v]) => `<dt>${k2}</dt><dd>${esc(v)}</dd>`).join('')}</dl></article>`).join('')
        : '<p class="vacio">Sin consultas registradas.</p>');
      pest.querySelector('#nueva-c').onclick = () => dialogoConsulta({ paciente_id: p.id });
      pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoConsulta(consultas.find(c => c.id === b.dataset.c)));
    } else if (k === 'vacunas') {
      pest.innerHTML = `<button class="btn" id="nueva-v" style="margin-bottom:10px">+ Registrar</button><div class="lista">` + (vacunas.length ? vacunas.map(v => `
        <button class="item" data-v="${v.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(v.producto)} <span class="sutil">· ${esc(v.tipo)}</span></b>
          <span class="sutil">Aplicada ${esc(fechaCorta(v.fecha))}${v.lote ? ' · lote ' + esc(v.lote) : ''}</span></span>
          ${v.proxima ? `<span class="chip ${v.proxima < hoy ? 'vencida' : ''}">Próxima ${esc(fechaCorta(v.proxima))}</span>` : ''}</button>`).join('')
        : '<p class="vacio">Sin registros.</p>') + '</div>';
      pest.querySelector('#nueva-v').onclick = () => dialogoVacuna({ paciente_id: p.id });
      pest.querySelectorAll('[data-v]').forEach(b => b.onclick = () => dialogoVacuna(vacunas.find(v => v.id === b.dataset.v)));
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
  el.querySelector('#ed-tutor')?.addEventListener('click', () => dialogoTutor(t));
  el.querySelector('#otra')?.addEventListener('click', () => dialogoPaciente({}, t));
  el.querySelector('#agendar').onclick = () => {
    const m = new Date(); m.setDate(m.getDate() + 1); m.setHours(10, 0, 0, 0);
    dialogoCita({ inicio: m.toISOString(), veterinario: yo.agenda_nombre || veterinarios()[0], paciente_id: p.id, tutor_id: p.tutor_id,
      mascota: p.nombre, especie: p.especie, tutor_nombre: t?.nombre, telefono: t?.telefono, correo: t?.correo });
  };
}

function dialogoConsulta(c) {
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
    <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-con');
    f.onsubmit = async e => {
      e.preventDefault(); const v = datosForm(f);
      const fila = { ...v, fecha: new Date(v.fecha).toISOString(), paciente_id: c.paciente_id };
      if (c.id) fila.id = c.id;
      await intentar(() => db.guardarConsulta(fila), 'Consulta guardada');
      d.close(); mostrar();
    };
  });
}

function dialogoVacuna(v) {
  const nueva = !v.id;
  dialogo(`<h2>${nueva ? 'Registrar vacuna o antiparasitario' : 'Editar registro'}</h2><form class="grid" id="f-vac">
    <label>Tipo<select name="tipo">${opciones(TIPOS_VACUNA, v.tipo)}</select></label>
    <label>Producto<input name="producto" value="${esc(v.producto)}" required placeholder="Óctuple, antirrábica, …"></label>
    <label>Fecha aplicada<input type="date" name="fecha" value="${esc(v.fecha || fechaISO(new Date()))}" required></label>
    <label>Próxima dosis<input type="date" name="proxima" value="${esc(v.proxima)}"></label>
    <label>Lote<input name="lote" value="${esc(v.lote)}"></label>
    <label class="ancho">Notas<input name="notas" value="${esc(v.notas)}"></label>
    <p class="ancho sutil">Con próxima dosis, el tutor recibe un correo de recordatorio 24 horas antes.</p>
    <div class="acciones">${!nueva ? '<button type="button" class="btn peligro" id="borrar">Eliminar</button>' : ''}
      <button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
    const f = d.querySelector('#f-vac');
    f.onsubmit = async e => {
      e.preventDefault(); const val = datosForm(f);
      const fila = { ...val, paciente_id: v.paciente_id };
      if (v.id) { fila.id = v.id; if (val.proxima !== v.proxima) fila.recordatorio_enviado = null; }
      else if (!db.demo && yo.rol !== 'recepcion') fila.veterinario_id = yo.id;
      await intentar(() => db.guardarVacuna(fila), 'Registro guardado');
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
async function vistaEquipo(el) {
  equipo = await db.perfiles();
  const admin = yo.rol === 'admin';
  const ROLES = { admin: 'Administrador', veterinario: 'Veterinario', recepcion: 'Recepción' };
  el.innerHTML = `<h1>Equipo</h1>
    <p class="sutil">Solo las cuentas activas de la clínica pueden entrar y ver fichas. ${admin ? `Para sumar a alguien:
      en Supabase, <b>Authentication → Users → Invite user</b> con su correo. Recibirá un enlace para crear su contraseña y aparecerá aquí.` : ''}</p>
    <div class="lista">${equipo.map(p => `<div class="item"><span class="crece"><b>${esc(p.nombre)}${p.id === yo.id ? ' (tú)' : ''}</b>
      <span class="sutil">${esc(p.correo || '')} · ${ROLES[p.rol]}${p.agenda_nombre ? ' · agenda: ' + esc(p.agenda_nombre) : ''}</span></span>
      ${p.activo ? '' : '<span class="chip cancelada">Inactivo</span>'}
      ${admin || p.id === yo.id ? `<button class="btn chico sec" data-p="${p.id}">Editar</button>` : ''}</div>`).join('')}</div>
    ${db.demo ? '<h2>Modo prueba</h2><button class="btn peligro" id="reiniciar">Borrar cambios y volver a los datos de ejemplo</button>' : ''}`;
  el.querySelector('#reiniciar')?.addEventListener('click', () => { db.reiniciar(); avisar('Datos de ejemplo restaurados'); mostrar(); });
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    const p = equipo.find(x => x.id === b.dataset.p);
    const propio = p.id === yo.id;
    dialogo(`<h2>${esc(p.nombre)}</h2><form class="grid" id="f-per">
      <label>Nombre<input name="nombre" value="${esc(p.nombre)}" required></label>
      ${admin ? `<label>Rol<select name="rol"${propio ? ' disabled' : ''}>${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${k === p.rol ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Nombre en la agenda<input name="agenda_nombre" value="${esc(p.agenda_nombre)}" placeholder="Ej: Eric Savard (vacío si no atiende)"></label>
      ${!propio ? `<label class="check"><input type="checkbox" name="activo"${p.activo ? ' checked' : ''}> Cuenta activa</label>` : ''}` : ''}
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
      const f = d.querySelector('#f-per');
      f.onsubmit = async e => {
        e.preventDefault(); const v = datosForm(f);
        const fila = { id: p.id, nombre: v.nombre };
        if (admin) { fila.agenda_nombre = v.agenda_nombre; if (!propio) { fila.rol = v.rol; fila.activo = v.activo; } }
        await intentar(() => db.guardarPerfil(fila), 'Guardado');
        if (propio) yo = { ...yo, ...fila };
        d.close(); mostrar();
      };
    });
  });
}

iniciar();
