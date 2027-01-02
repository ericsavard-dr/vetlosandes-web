// Relación con los clientes: presupuestos (el tutor los acepta en su portal), peluquería (tablero del día),
// solicitudes de hora hechas desde el portal, campañas por WhatsApp con segmentos y fidelización con puntos.
// Se guarda con db.filas / db.guardarFila; cobra a través de gestion.cobrar.
import { pesos, totalItems } from './gestion.js';

export const ESTADOS_PRES = { borrador: 'Borrador', enviado: 'Enviado al tutor', aceptado: 'Aceptado', rechazado: 'Rechazado', convertido: 'Pasado a la cuenta' };
export const ESTADOS_PELU = { agendado: 'Agendado', en_proceso: 'En proceso', listo: 'Listo para retiro', entregado: 'Entregado', cancelado: 'Cancelado' };
export const SERVICIOS_PORTAL = ['Consulta', 'Control', 'Vacuna', 'Peluquería', 'Otro'];
const COMPORTAMIENTO = ['Tranquilo', 'Nervioso', 'Requiere bozal', 'Agresivo'];
const CHIP_PRES = { borrador: '', enviado: 'agendada', aceptado: 'confirmada', rechazado: 'cancelada', convertido: 'atendida' };
const CHIP_PELU = { agendado: 'agendada', en_proceso: 'confirmada', listo: 'vencida', entregado: 'atendida', cancelado: 'cancelada' };
const CANJE = 'Canje de puntos';
const nuevoId = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
const totalItem = i => Math.round((Number(i.cantidad) || 0) * (Number(i.precio) || 0) * (1 - (Number(i.descuento) || 0) / 100));

// Puntos de un tutor: un porcentaje de lo pagado, menos lo ya canjeado (1 punto = $1).
export function puntosDe(tutorId, cuentas, pct) {
  if (!pct) return 0;
  const suyas = cuentas.filter(c => c.tutor_id === tutorId && c.estado !== 'anulada');
  const ganados = Math.floor(suyas.reduce((s, c) => s + (Number(c.pagado) || 0), 0) * pct / 100);
  const usados = suyas.flatMap(c => c.items || []).filter(i => i.nombre === CANJE).reduce((s, i) => s - Number(i.precio) * Number(i.cantidad), 0);
  return Math.max(0, ganados - usados);
}
const nivelDe = gasto => gasto >= 300000 ? ['Oro', 'oro'] : gasto >= 100000 ? ['Plata', 'plata'] : ['Bronce', 'bronce'];

// Plantillas de mensajes para campañas. {tutor} {mascota} {clinica} {vacuna} {fecha} se reemplazan por cada destinatario.
const PLANTILLAS = {
  vacunas: 'Hola {tutor}, en {clinica} vimos que a {mascota} le corresponde {vacuna} ({fecha}). ¿Le agendamos una hora? Responde este mensaje y te ayudamos.',
  reactivar: 'Hola {tutor}, hace tiempo que no vemos a {mascota} en {clinica}. Un control al año ayuda a detectar problemas a tiempo. ¿Te reservamos una hora?',
  cumple: '¡Hola {tutor}! Este mes {mascota} está de cumpleaños 🎂. En {clinica} queremos celebrarlo: tiene un 10% de descuento en su próximo baño o control.',
  promo: 'Hola {tutor}, este mes en {clinica} tenemos una promoción para {mascota}: ',
  deuda: 'Hola {tutor}, te escribimos de {clinica}. Quedó un saldo pendiente de {fecha} por la atención de {mascota}. Puedes pagarlo en la clínica o por transferencia. ¡Gracias!'
};
const SEGMENTOS = [['vacunas', 'Vacuna o antiparasitario vencido o por vencer (30 días)'], ['reactivar', 'Sin visitas hace más de 12 meses'], ['cumple', 'Mascotas de cumpleaños este mes'],
  ['todos', 'Todos los pacientes'], ['deuda', 'Tutores con saldo pendiente']];

export function crearClientes(h) {
  const { esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones } = h;
  const db = () => h.db, yo = () => h.yo, clinica = () => h.clinica || {}, equipo = () => h.equipo || [];
  const esAdmin = () => yo()?.rol === 'admin';
  const wa = (tel, texto) => { const n = h.numeroWA(tel); return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : ''; };
  const filas = t => db().filas(t).catch(() => []);
  const ordenar = (l, k) => l.slice().sort((a, b) => String(b[k]).localeCompare(String(a[k])));

  // ---------------- Presupuestos ----------------
  async function dialogoPresupuesto(pres, paciente) {
    const productos = (await filas('productos')).filter(p => p.activo !== false);
    const pac = paciente || await db().paciente(pres.paciente_id);
    let x = pres ? JSON.parse(JSON.stringify(pres)) : { id: nuevoId(), fecha: new Date().toISOString(), paciente_id: pac.id, tutor_id: pac.tutor_id || null, titulo: '', items: [], validez_dias: 15, estado: 'borrador' };
    const d = dialogo('<div id="pres"></div>');
    const caja = d.querySelector('#pres');
    const editable = () => ['borrador', 'enviado'].includes(x.estado);
    const guardar = async (msg = 'Presupuesto guardado') => {
      x.total = totalItems(x.items);
      if (!x.titulo?.trim()) x.titulo = x.items[0]?.nombre || 'Presupuesto';
      if (!x.creado_por && !db().demo) x.creado_por = yo()?.id || null;
      x = await intentar(() => db().guardarFila('presupuestos', x), msg); pintar();
    };
    const vence = () => { const v = new Date(x.fecha); v.setDate(v.getDate() + Number(x.validez_dias || 15)); return v; };
    const texto = () => `Hola ${pac.tutor?.nombre || ''}, te enviamos el presupuesto "${x.titulo}" para ${pac.nombre} de ${clinica().nombre || 'la clínica'}:\n` +
      x.items.map(i => `• ${i.nombre}${Number(i.cantidad) !== 1 ? ' x' + i.cantidad : ''}: ${pesos(totalItem(i))}`).join('\n') +
      `\nTotal: ${pesos(totalItems(x.items))}. Válido hasta el ${fechaCorta(fechaISO(vence()))}.` + (pac.tutor?.correo ? '\nTambién puedes revisarlo y aceptarlo en tu portal de la app.' : '');
    const pintar = () => {
      const tot = totalItems(x.items);
      caja.innerHTML = `<div class="fila"><h2 class="crece" style="margin:0">Presupuesto · ${esc(pac.nombre)}</h2><span class="chip ${CHIP_PRES[x.estado]}">${ESTADOS_PRES[x.estado]}</span></div>
        <p class="sutil" style="margin:4px 0 10px">${esc(pac.tutor?.nombre || '')} · ${esc(fechaHora(x.fecha))}${x.respuesta_nombre ? ` · respondió ${esc(x.respuesta_nombre)} el ${esc(fechaHora(x.respondido))}` : ''}</p>
        <form class="grid" id="p-cab"><label class="ancho">Título<input name="titulo" value="${esc(x.titulo)}" placeholder="Ej: Cirugía de rodilla (TPLO)" ${editable() ? '' : 'disabled'}></label>
          <label>Válido por (días)<input type="number" name="validez_dias" min="1" max="180" value="${x.validez_dias || 15}" ${editable() ? '' : 'disabled'}></label>
          <label>Notas para el tutor<input name="notas" value="${esc(x.notas)}" placeholder="Incluye controles, no incluye exámenes…" ${editable() ? '' : 'disabled'}></label></form>
        <div class="v-tabla"><table><thead><tr><th>Detalle</th><th>Cant.</th><th>Precio</th><th>Desc.</th><th>Total</th><th></th></tr></thead><tbody>
          ${x.items.map(i => `<tr><td><b>${esc(i.nombre)}</b><br><span class="sutil">${esc(i.area || '')}</span></td><td data-l="Cant.">${i.cantidad}</td><td data-l="Precio">${pesos(i.precio)}</td>
            <td data-l="Desc.">${i.descuento ? i.descuento + '%' : '—'}</td><td data-l="Total"><b>${pesos(totalItem(i))}</b></td>
            <td>${editable() ? `<button class="btn chico peligro" data-q="${i.id}" title="Quitar">✕</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="sutil">Agrega servicios, productos o días de hospitalización.</td></tr>'}
        </tbody></table></div>
        ${editable() ? `<div class="agregar-item"><input id="p-busca" placeholder="Agregar servicio o producto…" autocomplete="off"><div id="p-ops" class="lista"></div>
          <form class="fila mini-form" id="p-libre"><input name="nombre" placeholder="O escribe un ítem libre" required><input name="precio" type="number" min="0" step="1" placeholder="Precio" required><button class="btn chico sec">Agregar</button></form></div>` : ''}
        <div class="totales"><div><span>Total</span><b>${pesos(tot)}</b></div><div><span>Válido hasta</span><b>${esc(fechaCorta(fechaISO(vence())))}</b></div></div>
        <div class="acciones" style="margin-top:12px;flex-wrap:wrap">
          ${esAdmin() && pres?.id ? '<button type="button" class="btn peligro" id="p-borrar">Eliminar</button>' : ''}
          ${x.items.length ? '<button type="button" class="btn sec" id="p-pdf">PDF</button>' : ''}
          ${x.items.length && pac.tutor?.telefono ? `<a class="btn wa" id="p-wa" href="${esc(wa(pac.tutor.telefono, texto()))}" target="_blank" rel="noopener">Enviar por WhatsApp</a>` : ''}
          ${x.estado === 'borrador' && x.items.length ? '<button type="button" class="btn sec" id="p-enviar">Publicar en el portal del tutor</button>' : ''}
          ${['borrador', 'enviado'].includes(x.estado) && x.items.length ? '<button type="button" class="btn sec" id="p-acepta">Marcar aceptado</button><button type="button" class="btn sec" id="p-rechaza">Marcar rechazado</button>' : ''}
          ${['enviado', 'aceptado'].includes(x.estado) ? '<button type="button" class="btn" id="p-cuenta">Pasar a la cuenta</button>' : ''}
          ${editable() ? '<button type="button" class="btn" id="p-guardar">Guardar</button>' : ''}
          <button type="button" class="btn sec" data-cerrar>Cerrar</button></div>`;
      caja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => d.close());
      const cab = caja.querySelector('#p-cab');
      cab.oninput = () => Object.assign(x, datosForm(cab));
      const ib = caja.querySelector('#p-busca');
      if (ib) {
        const ops = () => {
          const q = ib.value.trim().toLowerCase();
          const l = productos.filter(p => !q || p.nombre.toLowerCase().includes(q) || p.area.toLowerCase().includes(q)).slice(0, 8);
          caja.querySelector('#p-ops').innerHTML = q || document.activeElement === ib ? l.map(p => `<button type="button" class="item" data-a="${p.id}" style="text-align:left;cursor:pointer">
            <span class="crece"><b>${esc(p.nombre)}</b><span class="sutil">${esc(p.area)}</span></span><b>${pesos(p.precio)}</b></button>`).join('') : '';
          caja.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
            const p = productos.find(y => y.id === b.dataset.a);
            const cant = Number(prompt(`Cantidad de "${p.nombre}"`, '1') || 0);
            if (!cant) return;
            x.items.push({ id: nuevoId(), producto_id: p.id, nombre: p.nombre, area: p.area, cantidad: cant, precio: Number(p.precio), descuento: 0 }); pintar();
          });
        };
        ib.oninput = ops; ib.onfocus = ops;
        caja.querySelector('#p-libre').onsubmit = e => { e.preventDefault(); const v = datosForm(e.target); x.items.push({ id: nuevoId(), producto_id: null, nombre: v.nombre, area: 'Otro', cantidad: 1, precio: Number(v.precio), descuento: 0 }); pintar(); };
      }
      caja.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { x.items = x.items.filter(i => i.id !== b.dataset.q); pintar(); });
      caja.querySelector('#p-guardar')?.addEventListener('click', () => guardar());
      caja.querySelector('#p-wa')?.addEventListener('click', () => { if (x.estado === 'borrador') { x.estado = 'enviado'; guardar('Marcado como enviado'); } });
      caja.querySelector('#p-enviar')?.addEventListener('click', () => { x.estado = 'enviado'; guardar('Publicado: el tutor lo verá en su portal'); });
      caja.querySelector('#p-acepta')?.addEventListener('click', () => { x.estado = 'aceptado'; x.respondido = new Date().toISOString(); x.respuesta_nombre = x.respuesta_nombre || 'Registrado por la clínica'; guardar('Marcado como aceptado'); });
      caja.querySelector('#p-rechaza')?.addEventListener('click', () => { x.estado = 'rechazado'; x.respondido = new Date().toISOString(); guardar('Marcado como rechazado'); });
      caja.querySelector('#p-cuenta')?.addEventListener('click', async () => {
        if (!confirm('Se agregan todos los ítems a la cuenta abierta del paciente (y se descuenta del inventario lo que corresponda). ¿Seguir?')) return;
        const c = await intentar(() => h.gestion.cobrar(pac, x.items.map(i => ({ producto_id: i.producto_id, nombre: i.nombre, area: i.area, cantidad: i.cantidad, precio: i.precio, descuento: i.descuento }))));
        x.estado = 'convertido'; x.cuenta_id = c.id; await guardar('Agregado a la cuenta');
      });
      caja.querySelector('#p-borrar')?.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este presupuesto?')) return;
        await intentar(() => db().borrar('presupuestos', x.id), 'Eliminado'); d.close();
      });
      caja.querySelector('#p-pdf')?.addEventListener('click', () => pdfPresupuesto(x, pac).catch(e => avisar('No se pudo generar: ' + e.message, true)));
    };
    pintar();
    d.addEventListener('close', () => h.mostrar());
  }

  async function pdfPresupuesto(x, pac) {
    const { jsPDF } = await import('./vendor/pdf.js');
    const cl = clinica(), pdf = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = 215.9, M = 18, azul = [22, 96, 126], gris = [107, 103, 119];
    let y = M, x0 = M;
    if (cl.logo) { try { const p = pdf.getImageProperties(cl.logo); const e = Math.min(36 / p.width, 22 / p.height); pdf.addImage(cl.logo, p.fileType || 'PNG', M, y, p.width * e, p.height * e); x0 = M + p.width * e + 6; } catch { /* logo inválido */ } }
    pdf.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...azul).text(cl.nombre || '', x0, y + 6);
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris);
    [[cl.direccion, cl.ciudad].filter(Boolean).join(', '), [cl.telefono, cl.correo].filter(Boolean).join(' · ')].filter(Boolean).forEach((l, i) => pdf.text(l, x0, y + 12 + i * 4.5));
    pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...azul).text('Presupuesto', W - M, y + 6, { align: 'right' });
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text(new Date(x.fecha).toLocaleDateString('es-CL'), W - M, y + 12, { align: 'right' });
    y += 32;
    pdf.setFont('helvetica', 'bold').setFontSize(12).setTextColor(30, 30, 30).text(x.titulo || 'Presupuesto', M, y); y += 7;
    pdf.setFont('helvetica', 'normal').setFontSize(10).text(`Paciente: ${pac.nombre} (${pac.especie || ''})${pac.tutor ? '   ·   Tutor: ' + pac.tutor.nombre : ''}`, M, y); y += 8;
    pdf.setFillColor(238, 248, 251).rect(M, y, W - 2 * M, 8, 'F');
    pdf.setFont('helvetica', 'bold').setTextColor(...azul);
    pdf.text('Detalle', M + 2, y + 5.5); pdf.text('Cant.', 130, y + 5.5, { align: 'right' }); pdf.text('Precio', 158, y + 5.5, { align: 'right' }); pdf.text('Total', W - M - 2, y + 5.5, { align: 'right' });
    y += 12; pdf.setFont('helvetica', 'normal').setTextColor(30, 30, 30);
    for (const i of x.items) {
      const t = pdf.splitTextToSize(i.nombre + (i.descuento ? ` (−${i.descuento}%)` : ''), 95);
      pdf.text(t, M + 2, y); pdf.text(String(i.cantidad), 130, y, { align: 'right' }); pdf.text(pesos(i.precio), 158, y, { align: 'right' }); pdf.text(pesos(totalItem(i)), W - M - 2, y, { align: 'right' });
      y += 5 * t.length + 2; if (y > 235) { pdf.addPage(); y = M; }
    }
    y += 3; pdf.setDrawColor(220).line(110, y, W - M, y); y += 7;
    pdf.setFont('helvetica', 'bold').setFontSize(12).text('Total', 158, y, { align: 'right' }); pdf.text(pesos(totalItems(x.items)), W - M - 2, y, { align: 'right' }); y += 10;
    const v = new Date(x.fecha); v.setDate(v.getDate() + Number(x.validez_dias || 15));
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris);
    const notas = pdf.splitTextToSize([x.notas, `Valores referenciales, válidos hasta el ${v.toLocaleDateString('es-CL')}. El costo final puede variar según la evolución del paciente; cualquier cambio se informará antes.`].filter(Boolean).join('\n'), W - 2 * M);
    pdf.text(notas, M, y);
    pdf.save(`presupuesto-${pac.nombre.replace(/[^\w-]+/g, '_')}-${String(x.fecha).slice(0, 10)}.pdf`);
  }

  // Lista de presupuestos en la ficha del paciente.
  async function presupuestosDe(pid) { return ordenar((await filas('presupuestos')).filter(x => x.paciente_id === pid), 'fecha'); }

  // ---------------- Peluquería ----------------
  async function vistaPeluqueria(el, r) {
    const dia = r.params.get('d') || fechaISO(new Date());
    const todas = await filas('peluqueria');
    const delDia = todas.filter(x => fechaISO(new Date(x.fecha)) === dia && x.estado !== 'cancelado').sort((a, b) => a.fecha.localeCompare(b.fecha));
    const pacs = new Map(await Promise.all([...new Set(delDia.map(x => x.paciente_id))].map(async id => [id, await db().paciente(id).catch(() => null)])));
    const mover = n => { const x = new Date(dia + 'T12:00'); x.setDate(x.getDate() + n); return fechaISO(x); };
    const mes = todas.filter(x => x.estado === 'entregado' && String(x.fecha).slice(0, 7) === dia.slice(0, 7));
    el.innerHTML = `<div class="cabecera"><h1>Peluquería</h1><div class="dia">
        <a class="btn sec chico" href="#/peluqueria?d=${mover(-1)}">‹</a><a class="btn sec chico" href="#/peluqueria">Hoy</a>
        <input type="date" id="pf" value="${dia}"><a class="btn sec chico" href="#/peluqueria?d=${mover(1)}">›</a>
        <button class="btn" id="nuevo">+ Agendar baño o corte</button></div></div>
      <div class="v-kpis"><div class="v-kpi"><span>Mascotas del día</span><b>${delDia.length}</b></div>
        <div class="v-kpi"><span>Listas para retiro</span><b>${delDia.filter(x => x.estado === 'listo').length}</b></div>
        <div class="v-kpi"><span>Atenciones del mes</span><b>${mes.length}</b><small>${pesos(mes.reduce((s, x) => s + Number(x.precio || 0), 0))}</small></div></div>
      <div class="tablero">${['agendado', 'en_proceso', 'listo', 'entregado'].map(k => `<section><h2>${ESTADOS_PELU[k]} <span class="sutil">${delDia.filter(x => x.estado === k).length}</span></h2>
        ${delDia.filter(x => x.estado === k).map(x => { const p = pacs.get(x.paciente_id); return `<button class="item pelu" data-x="${x.id}">
          <span class="crece"><b>${new Date(x.fecha).toTimeString().slice(0, 5)} · ${esc(p?.nombre || 'Mascota')}</b>
          <span class="sutil">${esc((x.servicios || []).map(s => s.nombre).join(', '))}${x.peluquero ? ' · ' + esc(x.peluquero) : ''}</span>
          ${x.comportamiento && x.comportamiento !== 'Tranquilo' ? `<span class="chip vencida">${esc(x.comportamiento)}</span>` : ''}</span></button>`; }).join('') || '<p class="sutil">—</p>'}</section>`).join('')}</div>`;
    el.querySelector('#pf').onchange = e => e.target.value && (location.hash = '#/peluqueria?d=' + e.target.value);
    el.querySelector('#nuevo').onclick = () => dialogoPeluqueria(null, { dia });
    el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => dialogoPeluqueria(delDia.find(x => x.id === b.dataset.x)));
  }

  function achicar(archivo, max = 900) {
    return new Promise((ok, mal) => {
      const img = new Image(), url = URL.createObjectURL(archivo);
      img.onload = () => { const e = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * e; c.height = img.height * e;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8)); };
      img.onerror = mal; img.src = url;
    });
  }

  async function dialogoPeluqueria(reg, { dia, paciente, alGuardar } = {}) {
    const servicios = (await filas('productos')).filter(p => p.area === 'Peluquería' && p.activo !== false);
    let x = reg ? JSON.parse(JSON.stringify(reg)) : { id: nuevoId(), fecha: `${dia || fechaISO(new Date())}T10:00`, paciente_id: paciente?.id || null, servicios: [], precio: 0, estado: 'agendado', fotos: [] };
    let pac = paciente || (x.paciente_id ? await db().paciente(x.paciente_id).catch(() => null) : null);
    const f0 = new Date(x.fecha);
    const d = dialogo(`<h2>${reg ? 'Peluquería' : 'Agendar peluquería'}</h2><form class="grid" id="f-pelu">
      <div class="ancho" id="pp"></div>
      <label>Día<input type="date" name="dia" value="${fechaISO(f0)}" required></label>
      <label>Hora<input type="time" name="hora" value="${f0.toTimeString().slice(0, 5)}" step="300" required></label>
      <fieldset class="ancho"><legend>Servicios</legend><div class="mini-grid" style="display:grid">${servicios.map(s => `<label class="check"><input type="checkbox" name="s_${s.id}" ${x.servicios.some(y => y.producto_id === s.id) ? 'checked' : ''}> ${esc(s.nombre)} <span class="sutil">${pesos(s.precio)}</span></label>`).join('') || '<p class="sutil">Crea tus servicios de peluquería en Inventario y precios (área Peluquería).</p>'}</div></fieldset>
      <label>Precio total<input type="number" name="precio" min="0" step="1" value="${x.precio || 0}"></label>
      <label>Peluquero/a<input name="peluquero" list="pel-l" value="${esc(x.peluquero)}"><datalist id="pel-l">${equipo().map(p => `<option value="${esc(p.nombre)}">`).join('')}</datalist></label>
      <label>Comportamiento<select name="comportamiento"><option></option>${opciones(COMPORTAMIENTO, x.comportamiento)}</select></label>
      <label>Estado<select name="estado">${Object.entries(ESTADOS_PELU).map(([k, t]) => `<option value="${k}"${k === x.estado ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="ancho">Indicaciones del tutor<input name="indicaciones" value="${esc(x.indicaciones)}" placeholder="Corte, largo, shampoo, alergias…"></label>
      <label class="ancho">Observaciones al terminar<input name="observaciones" value="${esc(x.observaciones)}" placeholder="Nudos, pulgas, piel irritada, oídos…"></label>
      <div class="ancho"><b>Fotos antes y después</b><div class="adjuntos" id="fotos"></div>
        <div class="fila"><label class="btn chico sec">Foto antes<input type="file" accept="image/*" capture="environment" data-m="antes" hidden></label>
        <label class="btn chico sec">Foto después<input type="file" accept="image/*" capture="environment" data-m="despues" hidden></label></div></div>
      <div class="acciones" style="flex-wrap:wrap">
        ${reg && esAdmin() ? '<button type="button" class="btn peligro" id="pl-borrar">Eliminar</button>' : ''}
        <a class="btn wa" id="pl-wa" target="_blank" rel="noopener" hidden>Avisar que está listo</a>
        ${reg && !x.cobrado ? '<button type="button" class="btn sec" id="pl-cobrar">Cobrar</button>' : ''}
        <button type="button" class="btn sec" data-cerrar>Cerrar</button><button class="btn">Guardar</button></div></form>`, () => {});
    const f = d.querySelector('#f-pelu');
    const pintarPac = () => {
      const c = d.querySelector('#pp');
      if (pac) { c.innerHTML = `<div class="fila tarjeta" style="margin:0"><span class="crece"><b>${esc(pac.nombre)}</b> <span class="sutil">· ${esc(pac.especie)}${pac.raza ? ' · ' + esc(pac.raza) : ''} · ${esc(pac.tutor?.nombre || '')}</span></span>${reg ? '' : '<button type="button" class="btn chico sec" id="pp-c">Cambiar</button>'}</div>`;
        c.querySelector('#pp-c')?.addEventListener('click', () => { pac = null; pintarPac(); }); }
      else {
        c.innerHTML = '<label>Mascota<input id="pp-b" placeholder="Buscar mascota o tutor…" autocomplete="off"></label><div class="lista" id="pp-r"></div>';
        c.querySelector('#pp-b').oninput = async e => {
          const q = e.target.value.trim(), res = c.querySelector('#pp-r');
          if (q.length < 2) { res.innerHTML = ''; return; }
          const ps = (await db().buscarPacientes(q)).slice(0, 6);
          res.innerHTML = ps.map(p => `<button type="button" class="item" data-p="${p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(p.nombre)}</b><span class="sutil">${esc(p.tutor?.nombre || '')}</span></span></button>`).join('') || '<p class="sutil">Sin resultados</p>';
          res.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { pac = ps.find(p => p.id === b.dataset.p); pintarPac(); avisoWA(); });
        };
      }
    };
    const avisoWA = () => {
      const a = d.querySelector('#pl-wa'), link = pac?.tutor?.telefono && f.estado.value === 'listo'
        ? wa(pac.tutor.telefono, `Hola ${pac.tutor.nombre || ''}, ${pac.nombre} ya está listo/a y precioso/a 🐾. Puedes pasar a retirarlo/a a ${clinica().nombre || 'la clínica'}.${f.observaciones.value ? ' Nota: ' + f.observaciones.value : ''}`) : '';
      a.hidden = !link; if (link) a.href = link;
    };
    const pintarFotos = () => {
      d.querySelector('#fotos').innerHTML = x.fotos.map((p, i) => `<span class="adjunto"><img src="${p.data}" alt=""><span class="sutil">${p.momento === 'antes' ? 'Antes' : 'Después'} <button type="button" class="btn chico peligro" data-bf="${i}">✕</button></span></span>`).join('');
      d.querySelectorAll('[data-bf]').forEach(b => b.onclick = () => { x.fotos.splice(Number(b.dataset.bf), 1); pintarFotos(); });
    };
    pintarPac(); pintarFotos(); avisoWA();
    f.estado.onchange = avisoWA; f.observaciones.oninput = avisoWA;
    d.querySelector('#pl-wa').onclick = () => { x.avisado = new Date().toISOString(); };
    f.querySelectorAll('[name^=s_]').forEach(c => c.onchange = () => {
      f.precio.value = servicios.filter(s => f['s_' + s.id].checked).reduce((s, y) => s + Number(y.precio), 0);
    });
    f.querySelectorAll('input[type=file]').forEach(i => i.onchange = async () => {
      if (!i.files[0]) return;
      if (x.fotos.length >= 6) return avisar('Máximo 6 fotos', true);
      x.fotos.push({ nombre: i.files[0].name, data: await achicar(i.files[0]), momento: i.dataset.m }); i.value = ''; pintarFotos();
    });
    const leerForm = () => {
      const v = datosForm(f);
      if (!pac) throw new Error('Elige la mascota');
      return { ...x, paciente_id: pac.id, fecha: new Date(`${v.dia}T${v.hora}`).toISOString(), precio: Number(v.precio) || 0,
        servicios: servicios.filter(s => v['s_' + s.id]).map(s => ({ producto_id: s.id, nombre: s.nombre, precio: Number(s.precio) })),
        peluquero: v.peluquero, comportamiento: v.comportamiento, estado: v.estado, indicaciones: v.indicaciones, observaciones: v.observaciones };
    };
    f.onsubmit = async e => {
      e.preventDefault();
      let fila; try { fila = leerForm(); } catch (err) { return avisar(err.message, true); }
      if (!fila.servicios.length) fila.servicios = [{ producto_id: null, nombre: 'Peluquería', precio: fila.precio }];
      x = await intentar(() => db().guardarFila('peluqueria', fila), 'Guardado');
      if (fila.estado === 'entregado' && !x.cobrado && confirm('¿Agregar el cobro a la cuenta del paciente ahora?')) await cobrarPelu();
      if (alGuardar) await alGuardar(x).catch(() => {});
      d.close();
    };
    const cobrarPelu = async () => {
      const fila = leerForm();
      const items = fila.servicios.map(s => ({ producto_id: s.producto_id, nombre: s.nombre, area: 'Peluquería', cantidad: 1, precio: s.precio }));
      const suma = items.reduce((s, i) => s + i.precio, 0);
      if (fila.precio && fila.precio !== suma) items.push({ nombre: fila.precio > suma ? 'Adicional peluquería' : 'Descuento peluquería', area: 'Peluquería', cantidad: 1, precio: fila.precio - suma });
      await intentar(() => h.gestion.cobrar(pac, items), 'Agregado a la cuenta');
      x = await db().guardarFila('peluqueria', { ...fila, cobrado: true });
    };
    d.querySelector('#pl-cobrar')?.addEventListener('click', async () => { try { await cobrarPelu(); d.close(); } catch (err) { avisar(err.message, true); } });
    d.querySelector('#pl-borrar')?.addEventListener('click', async () => { if (!confirm('¿Eliminar este registro?')) return; await intentar(() => db().borrar('peluqueria', x.id), 'Eliminado'); d.close(); });
    d.addEventListener('close', () => h.mostrar());
  }

  // ---------------- Clientes: solicitudes, presupuestos, campañas, fidelización ----------------
  async function vistaClientes(el, r) {
    const pestana = r.params.get('t') || 'solicitudes';
    const [solicitudes, presupuestos, campanas] = await Promise.all(['solicitudes', 'presupuestos', 'campanas'].map(filas));
    const pend = solicitudes.filter(s => s.estado === 'pendiente');
    const presAbiertos = presupuestos.filter(x => ['enviado', 'aceptado'].includes(x.estado));
    el.innerHTML = `<div class="cabecera"><h1>Clientes</h1></div>
      <div class="v-kpis"><div class="v-kpi"><span>Horas pedidas desde el portal</span><b>${pend.length}</b><small>por responder</small></div>
        <div class="v-kpi"><span>Presupuestos por cerrar</span><b>${presAbiertos.length}</b><small>${pesos(presAbiertos.reduce((s, x) => s + Number(x.total || 0), 0))}</small></div>
        <div class="v-kpi"><span>Presupuestos aceptados</span><b>${presupuestos.length ? Math.round(100 * presupuestos.filter(x => ['aceptado', 'convertido'].includes(x.estado)).length / presupuestos.filter(x => x.estado !== 'borrador').length || 0) : 0}%</b><small>tasa de aceptación</small></div>
        <div class="v-kpi"><span>Campañas enviadas</span><b>${campanas.length}</b><small>${campanas.reduce((s, c) => s + (c.enviados || []).length, 0)} mensajes</small></div></div>
      <div class="pestanas">${[['solicitudes', `Horas pedidas (${pend.length})`], ['presupuestos', 'Presupuestos'], ['campanas', 'Campañas WhatsApp'], ['fidelizacion', 'Fidelización']]
        .map(([k, t]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div><div id="pest"><p class="cargando">Cargando…</p></div>`;
    const pest = el.querySelector('#pest');
    const pintar = async k => {
      el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
      history.replaceState(null, '', '#/clientes?t=' + k);
      if (k === 'solicitudes') await pestSolicitudes(pest, solicitudes);
      else if (k === 'presupuestos') await pestPresupuestos(pest, presupuestos);
      else if (k === 'campanas') await pestCampanas(pest, campanas);
      else await pestFidelizacion(pest);
    };
    el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
    await pintar(pestana);
  }

  async function pestSolicitudes(pest, solicitudes) {
    const lista = solicitudes.slice().sort((a, b) => (a.estado === 'pendiente' ? 0 : 1) - (b.estado === 'pendiente' ? 0 : 1) || String(a.dia).localeCompare(String(b.dia))).slice(0, 80);
    const pacs = new Map(await Promise.all([...new Set(lista.map(s => s.paciente_id))].map(async id => [id, await db().paciente(id).catch(() => null)])));
    pest.innerHTML = `<p class="sutil">Los tutores piden hora desde su portal indicando día y franja. Agenda la hora exacta y el tutor la verá en su portal (y le llega el recordatorio).</p>
      <div class="lista">${lista.map(s => { const p = pacs.get(s.paciente_id); return `<div class="item">
        <span class="crece"><b>${esc(p?.nombre || 'Mascota')} · ${esc(s.servicio)}</b>
        <span class="sutil">${esc(p?.tutor?.nombre || '')} ${esc(p?.tutor?.telefono || '')} · prefiere el ${esc(fechaCorta(s.dia))} (${esc(s.franja.toLowerCase())})${s.motivo ? ' · ' + esc(s.motivo) : ''}</span>
        ${s.respuesta ? `<span class="sutil">Respuesta: ${esc(s.respuesta)}</span>` : ''}</span>
        ${s.estado === 'pendiente' ? `<span class="fila">${p?.tutor?.telefono ? `<a class="btn chico wa" target="_blank" rel="noopener" href="${esc(wa(p.tutor.telefono, `Hola ${p.tutor.nombre || ''}, recibimos tu solicitud de hora para ${p.nombre} en ${clinica().nombre || 'la clínica'}. `))}">WhatsApp</a>` : ''}
          <button class="btn chico" data-ag="${s.id}">Agendar</button><button class="btn chico sec" data-rz="${s.id}">Rechazar</button></span>`
        : `<span class="chip ${s.estado === 'agendada' ? 'confirmada' : 'cancelada'}">${s.estado === 'agendada' ? 'Agendada' : 'Rechazada'}</span>`}</div>`; }).join('') || '<p class="vacio">No hay horas pedidas desde el portal.</p>'}</div>`;
    pest.querySelectorAll('[data-ag]').forEach(b => b.onclick = () => {
      const s = solicitudes.find(x => x.id === b.dataset.ag), p = pacs.get(s.paciente_id);
      const marcar = async () => { await db().guardarFila('solicitudes', { ...s, estado: 'agendada', respuesta: 'Hora agendada' }).catch(() => {}); h.mostrar(); };
      if (s.servicio === 'Peluquería') return dialogoPeluqueria(null, { dia: s.dia, paciente: p, alGuardar: () => db().guardarFila('solicitudes', { ...s, estado: 'agendada', respuesta: 'Hora de peluquería agendada' }) });
      h.agendarCita({ inicio: `${s.dia}T${s.franja === 'Tarde' ? '15:00' : '09:00'}`, paciente_id: p?.id, tutor_id: p?.tutor_id, mascota: p?.nombre, especie: p?.especie,
        tutor_nombre: p?.tutor?.nombre, telefono: p?.tutor?.telefono, correo: p?.tutor?.correo, motivo: [s.servicio, s.motivo].filter(Boolean).join(': ') }, marcar);
    });
    pest.querySelectorAll('[data-rz]').forEach(b => b.onclick = async () => {
      const s = solicitudes.find(x => x.id === b.dataset.rz);
      const r = prompt('Mensaje para el tutor (lo verá en su portal)', 'No tenemos horas ese día. Por favor elige otra fecha o escríbenos.');
      if (r === null) return;
      await intentar(() => db().guardarFila('solicitudes', { ...s, estado: 'rechazada', respuesta: r }), 'Respuesta guardada'); h.mostrar();
    });
  }

  async function pestPresupuestos(pest, presupuestos) {
    const lista = ordenar(presupuestos, 'fecha').slice(0, 150);
    const pacs = new Map(await Promise.all([...new Set(lista.map(s => s.paciente_id))].map(async id => [id, await db().paciente(id).catch(() => null)])));
    pest.innerHTML = `<p class="sutil">Crea presupuestos desde la ficha del paciente (botón Presupuesto). Al publicarlos, el tutor los ve en su portal y puede aceptarlos.</p>
      <div class="lista">${lista.map(x => { const p = pacs.get(x.paciente_id); return `<button class="item" data-p="${x.id}" style="text-align:left;cursor:pointer">
        <span class="crece"><b>${esc(x.titulo)}</b><span class="sutil">${esc(p?.nombre || '')} · ${esc(p?.tutor?.nombre || '')} · ${esc(fechaCorta(String(x.fecha).slice(0, 10)))}</span></span>
        <span style="text-align:right"><b>${pesos(x.total)}</b><br><span class="chip ${CHIP_PRES[x.estado]}">${ESTADOS_PRES[x.estado]}</span></span></button>`; }).join('') || '<p class="vacio">Aún no hay presupuestos.</p>'}</div>`;
    pest.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const x = lista.find(y => y.id === b.dataset.p); dialogoPresupuesto(x, pacs.get(x.paciente_id)); });
  }

  // Destinatarios de una campaña según el segmento.
  async function destinatarios(seg, { especie, soloOfertas }) {
    const [tutores, pacientes, vacunas, consultas, cuentas] = await Promise.all(['tutores', 'pacientes', 'vacunas', 'consultas', 'cuentas'].map(filas));
    const hoy = fechaISO(new Date()), en30 = fechaISO(new Date(Date.now() + 30 * 864e5)), hace12 = fechaISO(new Date(Date.now() - 365 * 864e5));
    const mes = new Date().getMonth();
    const T = new Map(tutores.map(t => [t.id, t]));
    const out = [];
    for (const p of pacientes) {
      const t = T.get(p.tutor_id);
      if (!t || p.fallecido || !h.numeroWA(t.telefono)) continue;
      if (especie && p.especie !== especie) continue;
      if (soloOfertas && !t.acepta_ofertas && seg !== 'deuda' && seg !== 'vacunas') continue;
      let extra = {};
      if (seg === 'vacunas') {
        const ultimas = new Map();
        vacunas.filter(v => v.paciente_id === p.id).sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(v => ultimas.set(v.producto, v));
        const toca = [...ultimas.values()].filter(v => v.proxima && v.proxima <= en30).sort((a, b) => a.proxima.localeCompare(b.proxima))[0];
        if (!toca) continue;
        extra = { vacuna: toca.producto, fecha: (toca.proxima < hoy ? 'venció el ' : 'vence el ') + fechaCorta(toca.proxima) };
      } else if (seg === 'reactivar') {
        const ult = consultas.filter(k => k.paciente_id === p.id).map(k => String(k.fecha).slice(0, 10)).sort().pop();
        if (!ult || ult > hace12) continue;
        extra = { fecha: fechaCorta(ult) };
      } else if (seg === 'cumple') {
        if (!p.nacimiento || new Date(p.nacimiento + 'T12:00').getMonth() !== mes) continue;
      } else if (seg === 'deuda') {
        const deudas = cuentas.filter(c => c.paciente_id === p.id && c.estado === 'abierta' && Number(c.total) > Number(c.pagado));
        if (!deudas.length) continue;
        extra = { fecha: fechaCorta(String(deudas[0].fecha).slice(0, 10)) };
      }
      out.push({ tutor: t, paciente: p, ...extra });
    }
    return out;
  }
  const rellenar = (txt, x) => txt.replace(/\{tutor\}/g, (x.tutor.nombre || '').split(' ')[0]).replace(/\{mascota\}/g, x.paciente.nombre).replace(/\{clinica\}/g, clinica().nombre || 'la clínica')
    .replace(/\{vacuna\}/g, x.vacuna || 'su vacuna').replace(/\{fecha\}/g, x.fecha || '');

  async function pestCampanas(pest, campanas) {
    let camp = null;
    const pintar = async () => {
      pest.innerHTML = `<form class="grid tarjeta" id="f-camp" style="margin-top:0">
          <label>A quién<select name="seg">${SEGMENTOS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
          <label>Especie<select name="especie"><option value="">Todas</option>${opciones(['Perro', 'Gato', 'Otro'])}</select></label>
          <label class="check ancho"><input type="checkbox" name="solo" checked> Solo tutores que aceptan recibir ofertas (las de vacunas y deudas se envían a todos)</label>
          <label class="ancho">Mensaje <span class="sutil">· usa {tutor} {mascota} {clinica} {vacuna} {fecha}</span><textarea name="mensaje" rows="4">${esc(PLANTILLAS.vacunas)}</textarea></label>
          <div class="acciones"><button class="btn">Ver destinatarios</button></div></form>
        <div id="dest"></div>
        <h2>Campañas anteriores</h2><div class="lista">${ordenar(campanas, 'creado').map(c => `<div class="item"><span class="crece"><b>${esc(c.nombre)}</b>
          <span class="sutil">${esc(fechaHora(c.creado))} · ${(c.enviados || []).length} enviados</span></span></div>`).join('') || '<p class="vacio">Aún no hay campañas.</p>'}</div>`;
      const f = pest.querySelector('#f-camp');
      f.seg.onchange = () => { f.mensaje.value = PLANTILLAS[f.seg.value] || PLANTILLAS.promo; };
      f.onsubmit = async e => {
        e.preventDefault();
        const v = datosForm(f);
        const lista = await destinatarios(v.seg, { especie: v.especie, soloOfertas: !!v.solo });
        const nombre = `${SEGMENTOS.find(s => s[0] === v.seg)[1]}${v.especie ? ' · ' + v.especie : ''} · ${new Date().toLocaleDateString('es-CL')}`;
        camp = { id: nuevoId(), nombre, segmento: { seg: v.seg, especie: v.especie || null, solo: !!v.solo }, mensaje: v.mensaje, enviados: [] };
        const caja = pest.querySelector('#dest');
        const pintarLista = () => {
          caja.innerHTML = `<h2>${lista.length} destinatario(s)</h2>
            <p class="sutil">Toca "Enviar" en cada uno: se abre WhatsApp con el mensaje listo y solo tienes que apretar enviar. Así cumple las reglas de WhatsApp y no bloquean tu número.</p>
            <div class="lista">${lista.map((x, i) => { const ya = camp.enviados.some(e => e.tutor_id === x.tutor.id && e.paciente_id === x.paciente.id); return `<div class="item${ya ? ' hecho' : ''}">
              <span class="crece"><b>${esc(x.tutor.nombre)} · ${esc(x.paciente.nombre)}</b><span class="sutil">${esc(rellenar(v.mensaje, x)).slice(0, 140)}…</span></span>
              ${ya ? '<span class="chip confirmada">Enviado</span>' : `<a class="btn chico wa" data-env="${i}" target="_blank" rel="noopener" href="${esc(wa(x.tutor.telefono, rellenar(v.mensaje, x)))}">Enviar</a>`}</div>`; }).join('') || '<p class="vacio">Nadie cumple este criterio por ahora.</p>'}</div>`;
          caja.querySelectorAll('[data-env]').forEach(a => a.onclick = async () => {
            const x = lista[Number(a.dataset.env)];
            camp.enviados.push({ tutor_id: x.tutor.id, paciente_id: x.paciente.id, fecha: new Date().toISOString() });
            if (!db().demo) camp.creado_por ||= yo()?.id || null;
            camp = await db().guardarFila('campanas', camp).catch(() => camp);
            setTimeout(pintarLista, 300);
          });
        };
        pintarLista();
      };
    };
    await pintar();
  }

  async function pestFidelizacion(pest) {
    const [tutores, cuentas, pacientes] = await Promise.all(['tutores', 'cuentas', 'pacientes'].map(filas));
    const pct = Number(clinica().puntos_pct || 0);
    const desde = new Date(Date.now() - 365 * 864e5).toISOString();
    const filasT = tutores.map(t => {
      const suyas = cuentas.filter(c => c.tutor_id === t.id && c.estado !== 'anulada');
      const gasto = suyas.filter(c => String(c.fecha) >= desde).reduce((s, c) => s + Number(c.pagado || 0), 0);
      const visitas = new Set(suyas.filter(c => String(c.fecha) >= desde).map(c => String(c.fecha).slice(0, 10))).size;
      return { t, gasto, visitas, puntos: puntosDe(t.id, cuentas, pct) };
    }).filter(x => x.gasto > 0).sort((a, b) => b.gasto - a.gasto);
    const niveles = { Oro: 0, Plata: 0, Bronce: 0 }; filasT.forEach(x => niveles[nivelDe(x.gasto)[0]]++);
    pest.innerHTML = `<div class="tarjeta" style="margin-top:0"><form class="fila" id="f-pts">
        <label class="crece">Puntos por cada compra (porcentaje de lo pagado que vuelve como puntos; 1 punto = $1)
          <select name="pct" ${esAdmin() ? '' : 'disabled'}>${[0, 1, 2, 3, 5].map(n => `<option value="${n}"${n === pct ? ' selected' : ''}>${n ? n + '%' : 'Desactivado'}</option>`).join('')}</select></label>
        ${esAdmin() ? '<button class="btn">Guardar</button>' : ''}</form>
        <p class="sutil" style="margin:6px 0 0">${pct ? `Cada $10.000 pagados suman ${pct * 100} puntos. El tutor ve sus puntos en su portal y los canjea en la clínica como descuento.` : 'Activa los puntos para premiar a tus clientes frecuentes.'}</p></div>
      <div class="v-kpis"><div class="v-kpi"><span>Clientes Oro</span><b>${niveles.Oro}</b><small>más de $300.000 al año</small></div>
        <div class="v-kpi"><span>Clientes Plata</span><b>${niveles.Plata}</b><small>$100.000 a $300.000</small></div>
        <div class="v-kpi"><span>Clientes Bronce</span><b>${niveles.Bronce}</b><small>menos de $100.000</small></div></div>
      <div class="v-tabla"><table><thead><tr><th>Tutor</th><th>Nivel</th><th>Gasto 12 meses</th><th>Días con compra</th><th>Puntos</th><th></th></tr></thead><tbody>
        ${filasT.slice(0, 100).map(x => { const [n, cl] = nivelDe(x.gasto); return `<tr><td><b>${esc(x.t.nombre)}</b><br><span class="sutil">${esc(x.t.telefono || '')}</span></td>
          <td data-l="Nivel"><span class="chip nivel ${cl}">${n}</span></td><td data-l="Gasto">${pesos(x.gasto)}</td><td data-l="Días">${x.visitas}</td>
          <td data-l="Puntos"><b>${pct ? x.puntos.toLocaleString('es-CL') : '—'}</b></td>
          <td>${pct && x.puntos > 0 ? `<button class="btn chico sec" data-canje="${x.t.id}">Canjear</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="sutil">Aún no hay compras registradas.</td></tr>'}
      </tbody></table></div>`;
    pest.querySelector('#f-pts').onsubmit = async e => {
      e.preventDefault();
      const v = Number(datosForm(e.target).pct);
      await intentar(() => db().guardarClinica({ id: clinica().id, puntos_pct: v }), 'Guardado');
      await h.refrescar();
    };
    pest.querySelectorAll('[data-canje]').forEach(b => b.onclick = async () => {
      const x = filasT.find(y => y.t.id === b.dataset.canje);
      const suyos = pacientes.filter(p => p.tutor_id === x.t.id);
      const monto = Math.round(Number(prompt(`${x.t.nombre} tiene ${x.puntos.toLocaleString('es-CL')} puntos ($${x.puntos.toLocaleString('es-CL')}). ¿Cuántos canjear como descuento en su cuenta?`, String(x.puntos)) || 0));
      if (!monto) return;
      if (monto > x.puntos) return avisar('No tiene tantos puntos', true);
      const pac = await db().paciente(suyos[0]?.id).catch(() => null);
      if (!pac) return avisar('El tutor no tiene mascotas registradas', true);
      await intentar(() => h.gestion.cobrar(pac, [{ nombre: CANJE, area: 'Otro', cantidad: 1, precio: -monto }]), `Descuento de ${pesos(monto)} agregado a la cuenta de ${pac.nombre}`);
      h.mostrar();
    });
  }

  // Lo que se muestra en la ficha: presupuestos y peluquería del paciente.
  async function pestanaFicha(pest, p) {
    const [pres, pelu] = await Promise.all([presupuestosDe(p.id), filas('peluqueria').then(l => ordenar(l.filter(x => x.paciente_id === p.id), 'fecha'))]);
    pest.innerHTML = `<div class="fila"><h2 class="crece" style="margin:8px 0">Presupuestos</h2><button class="btn chico" id="np">+ Presupuesto</button></div>
      <div class="lista">${pres.map(x => `<button class="item" data-p="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(x.titulo)}</b><span class="sutil">${esc(fechaCorta(String(x.fecha).slice(0, 10)))}</span></span>
        <span style="text-align:right"><b>${pesos(x.total)}</b><br><span class="chip ${CHIP_PRES[x.estado]}">${ESTADOS_PRES[x.estado]}</span></span></button>`).join('') || '<p class="vacio">Sin presupuestos.</p>'}</div>
      <div class="fila"><h2 class="crece" style="margin:16px 0 8px">Peluquería</h2><button class="btn chico sec" id="npl">+ Baño o corte</button></div>
      <div class="lista">${pelu.map(x => `<button class="item" data-pl="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(fechaHora(x.fecha))} · ${esc((x.servicios || []).map(s => s.nombre).join(', '))}</b>
        <span class="sutil">${esc(x.peluquero || '')}${x.comportamiento ? ' · ' + esc(x.comportamiento) : ''}${x.observaciones ? ' · ' + esc(x.observaciones) : ''}</span></span>
        <span class="chip ${CHIP_PELU[x.estado]}">${ESTADOS_PELU[x.estado]}</span></button>`).join('') || '<p class="vacio">Sin atenciones de peluquería.</p>'}</div>`;
    pest.querySelector('#np').onclick = () => dialogoPresupuesto(null, p);
    pest.querySelector('#npl').onclick = () => dialogoPeluqueria(null, { paciente: p });
    pest.querySelectorAll('[data-p]').forEach(b => b.onclick = () => dialogoPresupuesto(pres.find(x => x.id === b.dataset.p), p));
    pest.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => dialogoPeluqueria(pelu.find(x => x.id === b.dataset.pl), { paciente: p }));
  }

  async function pendientes() { return (await filas('solicitudes')).filter(s => s.estado === 'pendiente').length; }

  return { vistaClientes, vistaPeluqueria, dialogoPresupuesto, dialogoPeluqueria, pestanaFicha, pendientes };
}
