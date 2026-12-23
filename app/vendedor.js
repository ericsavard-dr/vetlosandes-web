// Panel del vendedor de la app: clínicas clientes y cómo usan el servicio.
// Solo recibe cuentas y fechas (función metricas_plataforma); nunca fichas ni datos de tutores.
import { htmlInstrucciones } from './instrucciones.js';
import { ORDEN as PLANES, PERIODOS, precioMes, totalPeriodo } from './planes.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = n => Number(n || 0).toLocaleString('es-CL');
const fecha = iso => iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dias = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : Infinity;
const MESES = () => Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return d.toLocaleDateString('es-CL', { month: 'short' }).replace('.', ''); });

// Estado de uso según la última actividad.
function salud(c) {
  const d = dias(c.ultima_actividad);
  if (d <= 7) return ['activa', 'Activa'];
  if (d <= 30) return ['baja', 'Poco uso'];
  return ['inactiva', 'Sin uso'];
}

// Logo que sube cada clínica (en blanco hasta que su administrador lo suba).
const logoDe = c => c.logo ? `<img class="logo-clinica" src="${esc(c.logo)}" alt="">` : '<span class="logo-clinica sin-logo">Sin logo</span>';

function barras(valores, color = 'var(--calipso)') {
  const max = Math.max(1, ...valores);
  return `<span class="mini-barras" aria-label="Consultas por mes: ${valores.join(', ')}">${valores.map(v => `<i style="height:${Math.max(6, Math.round(v / max * 100))}%;background:${color}" title="${v}"></i>`).join('')}</span>`;
}

// opciones: { cargar: async () => métricas, cambiarPlan: async (id, plan, hasta) => void, salir, irClinica?: () => void, demo?: boolean }
export async function abrirPanelVendedor($app, opciones) {
  $app.innerHTML = '<p class="cargando">Cargando tus clientes…</p>';
  let m;
  try { m = await opciones.cargar(); } catch (e) { $app.innerHTML = `<p class="vacio">No se pudo cargar: ${esc(e.message)}</p>`; return; }
  let orden = 'actividad', filtro = '';

  const pintar = () => {
    const cl = m.clinicas;
    const suma = k => cl.reduce((s, c) => s + Number(c[k] || 0), 0);
    const pagando = cl.filter(c => c.plan && c.plan !== 'Prueba');
    const ingreso = pagando.reduce((s, c) => s + precioMes(c.plan, 1), 0);
    const activas = cl.filter(c => salud(c)[0] === 'activa').length;
    const porVencer = cl.filter(c => c.plan_hasta && (new Date(c.plan_hasta) - Date.now()) / 864e5 <= 15);
    const totalMes = MESES().map((_, i) => cl.reduce((s, c) => s + Number(c.consultas_mes?.[i] || 0), 0));
    let lista = cl.filter(c => !filtro || (c.nombre + ' ' + (c.ciudad || '') + ' ' + c.plan).toLowerCase().includes(filtro.toLowerCase()));
    lista = [...lista].sort(orden === 'nombre' ? (a, b) => a.nombre.localeCompare(b.nombre)
      : orden === 'uso' ? (a, b) => (b.consultas_30 + b.citas_30) - (a.consultas_30 + a.citas_30)
      : orden === 'nuevas' ? (a, b) => String(b.creado).localeCompare(String(a.creado))
      : (a, b) => dias(a.ultima_actividad) - dias(b.ultima_actividad));
    const webTot = suma('citas_web_30'), citasTot = suma('citas_30');

    $app.innerHTML = `<div class="vendedor">
      <header class="v-cab"><div class="crece"><span class="sutil">Panel del vendedor${opciones.demo ? ' · datos de ejemplo' : ''}</span><h1>Tus clínicas clientes</h1></div>
        <button class="btn sec" id="v-actualizar" title="Volver a cargar logos y datos de las clínicas">Actualizar</button>${opciones.irClinica ? '<button class="btn sec" id="ir-clinica">Ir a mi clínica</button>' : ''}<button class="btn sec" id="v-ayuda">Instrucciones</button><button class="btn sec" id="salir">Salir</button></header>
      <section class="v-kpis">
        ${[['Clínicas', num(cl.length), `${activas} activas esta semana`],
           ['Pagando', num(pagando.length), `$${num(ingreso)} al mes (referencial)`],
           ['Consultas · 30 días', num(suma('consultas_30')), `${num(suma('pacientes'))} pacientes en total`],
           ['Citas · 30 días', num(citasTot), citasTot ? `${Math.round(webTot / citasTot * 100)}% reservadas por la web` : 'sin citas'],
           ['Recetas y órdenes · 30 días', num(suma('documentos_30')), 'firmadas'],
           ['Tutores en el portal', num(suma('tutores_portal')), `de ${num(suma('tutores'))} tutores registrados`],
           ['Preguntas a Bianca · 30 días', num(m.bianca_30), 'con IA'],
           ['Usuarios del equipo', num(suma('usuarios')), `${num(suma('veterinarios'))} con agenda`]]
          .map(([t, v, s]) => `<div class="v-kpi"><span>${t}</span><b>${v}</b><small>${esc(s)}</small></div>`).join('')}
      </section>
      <section class="v-fila">
        <div class="tarjeta v-grafico"><h2>Consultas registradas por mes</h2>
          <div class="v-barras">${totalMes.map((v, i) => `<div><span class="v-valor">${num(v)}</span><i style="height:${Math.max(4, Math.round(v / Math.max(1, ...totalMes) * 100))}%"></i><span>${MESES()[i]}</span></div>`).join('')}</div></div>
        <div class="tarjeta v-alertas"><h2>Para hacer</h2>
          ${[...cl.filter(c => salud(c)[0] === 'inactiva').map(c => `<p><span class="chip cancelada">Sin uso</span> <b>${esc(c.nombre)}</b> no registra actividad hace ${dias(c.ultima_actividad) === Infinity ? 'mucho' : dias(c.ultima_actividad) + ' días'}. Llámalos para ayudarlos a partir.</p>`),
             ...porVencer.map(c => `<p><span class="chip web">Plan</span> <b>${esc(c.nombre)}</b>: su plan ${esc(c.plan)} ${new Date(c.plan_hasta) < Date.now() ? 'venció' : 'vence'} el ${fecha(c.plan_hasta)}.</p>`),
             ...cl.filter(c => !c.logo && salud(c)[0] !== 'inactiva').map(c => `<p><span class="chip">Logo</span> <b>${esc(c.nombre)}</b> aún no sube su logo: su administrador lo hace en Clínica.</p>`),
             ...cl.filter(c => c.plan === 'Prueba' && salud(c)[0] === 'activa').map(c => `<p><span class="chip confirmada">Oportunidad</span> <b>${esc(c.nombre)}</b> usa la app en prueba: ofrécele un plan.</p>`)]
            .slice(0, 7).join('') || '<p class="sutil">Todo en orden.</p>'}</div>
      </section>
      <div class="cabecera" style="margin-top:18px"><h2 style="margin:0">Clínicas (${lista.length})</h2>
        <div class="fila"><input type="search" id="v-buscar" style="width:min(260px,100%)" placeholder="Buscar clínica, ciudad o plan" value="${esc(filtro)}">
        <select id="v-orden" style="width:auto">${[['actividad', 'Actividad reciente'], ['uso', 'Más uso'], ['nuevas', 'Más nuevas'], ['nombre', 'Nombre']].map(([k, t]) => `<option value="${k}"${k === orden ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <div class="v-tabla"><table class="stack"><thead><tr><th>Clínica</th><th>Plan</th><th>Uso</th><th>Equipo</th><th>Pacientes</th><th>Consultas 30 d</th><th>Citas 30 d</th><th>Documentos 30 d</th><th>Portal</th><th>Últimos 6 meses</th><th>Última actividad</th></tr></thead>
        <tbody>${lista.map(c => { const [k, t] = salud(c); return `<tr>
          <td data-l="Clínica"><div class="v-clinica">${logoDe(c)}<span><b>${esc(c.nombre)}</b><br><span class="sutil">${esc(c.ciudad || '')}${c.ciudad ? ' · ' : ''}desde ${fecha(c.creado)}${c.telefono || c.correo ? '<br>' + esc([c.telefono, c.correo].filter(Boolean).join(' · ')) : ''}</span></span></div></td>
          <td data-l="Plan"><button class="btn chico sec" data-plan="${esc(c.id)}">${esc(c.plan || 'Prueba')}</button>${c.plan_hasta ? `<br><span class="sutil">hasta ${fecha(c.plan_hasta)}</span>` : ''}</td>
          <td data-l="Uso"><span class="salud ${k}">${t}</span></td>
          <td data-l="Equipo">${num(c.usuarios)} <span class="sutil">(${num(c.veterinarios)} vet.)</span></td>
          <td data-l="Pacientes">${num(c.pacientes)}</td><td data-l="Consultas 30 d">${num(c.consultas_30)}</td>
          <td data-l="Citas 30 d">${num(c.citas_30)}${c.citas_web_30 ? ` <span class="sutil">(${num(c.citas_web_30)} web)</span>` : ''}</td>
          <td data-l="Documentos 30 d">${num(c.documentos_30)}</td>
          <td data-l="Portal">${num(c.tutores_portal)} <span class="sutil">de ${num(c.tutores)}</span></td>
          <td data-l="Últimos 6 meses">${barras(c.consultas_mes || [])}</td>
          <td data-l="Última actividad">${fecha(c.ultima_actividad)}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="sutil" style="margin-top:14px">Este panel muestra solo cantidades y fechas. Las fichas, los tutores y los datos clínicos de cada clínica no son visibles para el vendedor.</p>
    </div>`;
    $app.querySelector('#salir').onclick = opciones.salir;
    $app.querySelector('#v-ayuda').onclick = () => {
      const d = document.createElement('dialog');
      d.innerHTML = `<div class="contenido"><h2>Instrucciones del panel</h2>${htmlInstrucciones('vendedor')}<div class="acciones"><button class="btn" data-cerrar>Entendido</button></div></div>`;
      document.body.append(d); d.addEventListener('close', () => d.remove());
      d.querySelector('[data-cerrar]').onclick = () => d.close(); d.showModal();
    };
    $app.querySelector('#v-actualizar').onclick = recargar;
    $app.querySelector('#ir-clinica')?.addEventListener('click', opciones.irClinica);
    const buscar = $app.querySelector('#v-buscar');
    buscar.oninput = () => { filtro = buscar.value; const pos = buscar.selectionStart; pintar(); const b = $app.querySelector('#v-buscar'); b.focus(); b.setSelectionRange(pos, pos); };
    $app.querySelector('#v-orden').onchange = e => { orden = e.target.value; pintar(); };
    $app.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => dialogoPlan(cl.find(c => c.id === b.dataset.plan)));
  };

  // Vuelve a pedir los datos: logos, nombres y contactos son los que cada clínica tiene guardados ahora.
  async function recargar() {
    const b = $app.querySelector('#v-actualizar'); if (b) { b.disabled = true; b.textContent = 'Actualizando…'; }
    try { m = await opciones.cargar(); } catch (e) { /* se mantiene lo último cargado */ }
    pintar();
  }
  const alVolver = () => { if (document.visibilityState === 'visible' && $app.querySelector('.vendedor')) recargar(); };
  document.addEventListener('visibilitychange', alVolver);
  const auto = setInterval(() => { if (!$app.querySelector('.vendedor')) { clearInterval(auto); document.removeEventListener('visibilitychange', alVolver); return; }
    if (!document.querySelector('dialog[open]') && document.activeElement?.id !== 'v-buscar') recargar(); }, 120000);

  function dialogoPlan(c) {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="contenido"><h2>Plan de ${esc(c.nombre)}</h2><form class="grid" id="f-plan">
      <label>Plan<select name="plan">${PLANES.map(p => `<option${p === c.plan ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Período pagado<select name="meses"><option value="">Sin cambiar la fecha</option>${PERIODOS.map(x => `<option value="${x.meses}">${x.nombre}</option>`).join('')}</select></label>
      <label>Vigente hasta<input type="date" name="hasta" value="${esc(c.plan_hasta || '')}"></label>
      <p class="sutil ancho" id="v-precio">Vacío = sin fecha de término.</p>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form></div>`;
    document.body.append(d); d.addEventListener('close', () => d.remove());
    d.querySelector('[data-cerrar]').onclick = () => d.close();
    const fp = d.querySelector('form');
    const precio = () => { const pl = fp.plan.value, m = Number(fp.meses.value);
      d.querySelector('#v-precio').textContent = pl === 'Prueba' ? 'La prueba gratis no tiene costo.' : m ? `${pl} ${PERIODOS.find(x => x.meses === m).nombre.toLowerCase()}: $${num(precioMes(pl, m))} + IVA al mes · total $${num(totalPeriodo(pl, m))} + IVA.` : `${pl}: desde $${num(precioMes(pl, 12))} + IVA al mes (anual) hasta $${num(precioMes(pl, 1))} (mensual).`; };
    fp.meses.onchange = () => { const m = Number(fp.meses.value); if (m) { const base = fp.hasta.value && new Date(fp.hasta.value + 'T12:00') > new Date() ? new Date(fp.hasta.value + 'T12:00') : new Date(); base.setMonth(base.getMonth() + m); fp.hasta.value = base.toISOString().slice(0, 10); } precio(); };
    fp.plan.onchange = precio; precio();
    d.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await opciones.cambiarPlan(c.id, f.get('plan'), f.get('hasta') || null); c.plan = f.get('plan'); c.plan_hasta = f.get('hasta') || null; d.close(); pintar(); }
      catch (err) { alert('No se pudo guardar: ' + (err.message || err)); }
    };
    d.showModal();
  }
  pintar();
}
