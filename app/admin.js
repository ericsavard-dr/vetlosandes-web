// Administración de la clínica: proveedores y órdenes de compra (al recibir, entra al inventario con lote y vencimiento),
// turnos del equipo (semana por persona) y auditoría (quién hizo qué y cuándo; solo la ve el administrador).
import { pesos, stockPorProducto } from './gestion.js';

const ESTADOS_COMPRA = { borrador: 'Borrador', enviada: 'Enviada al proveedor', recibida: 'Recibida', anulada: 'Anulada' };
const CHIP_COMPRA = { borrador: '', enviada: 'agendada', recibida: 'confirmada', anulada: 'cancelada' };
const TIPOS_TURNO = ['Turno', 'Guardia', 'Libre', 'Vacaciones', 'Licencia', 'Capacitación'];
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const NOMBRES_TABLA = { clinicas: 'Datos de la clínica', perfiles: 'Equipo', tutores: 'Tutor', pacientes: 'Paciente', consultas: 'Consulta', vacunas: 'Vacuna',
  citas: 'Cita', documentos: 'Receta u orden', productos: 'Producto o precio', movimientos: 'Movimiento de stock', cuentas: 'Cuenta / cobro', cierres_caja: 'Cierre de caja',
  hospitalizaciones: 'Hospitalización', cirugias: 'Cirugía', examenes: 'Examen', presupuestos: 'Presupuesto', compras: 'Orden de compra', proveedores: 'Proveedor', turnos: 'Turno' };
const ACCIONES = { crear: 'creó', cambiar: 'cambió', borrar: 'borró' };
const nuevoId = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
const totalCompra = items => Math.round((items || []).reduce((s, i) => s + Number(i.cantidad || 0) * Number(i.costo || 0), 0));
const horas = (a, b) => { if (!a || !b) return 0; const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); let d = (h2 * 60 + m2) - (h1 * 60 + m1); if (d <= 0) d += 1440; return d / 60; };

export function crearAdmin(h) {
  const { esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones } = h;
  const db = () => h.db, yo = () => h.yo, clinica = () => h.clinica || {}, equipo = () => h.equipo || [];
  const esAdmin = () => yo()?.rol === 'admin';
  const filas = t => db().filas(t).catch(() => []);

  // ---------------- Compras y proveedores ----------------
  async function vistaCompras(el, r) {
    const pestana = r.params.get('t') || 'ordenes';
    const [compras, proveedores, productos, movimientos] = await Promise.all(['compras', 'proveedores', 'productos', 'movimientos'].map(filas));
    const stock = stockPorProducto(movimientos);
    const bajo = productos.filter(p => p.activo !== false && p.controla_stock && (stock.get(p.id) || 0) <= Number(p.stock_minimo || 0));
    const mes = new Date().toISOString().slice(0, 7);
    const delMes = compras.filter(c => c.estado === 'recibida' && String(c.recibida_en || c.fecha).slice(0, 7) === mes);
    const porRecibir = compras.filter(c => c.estado === 'enviada');
    el.innerHTML = `<div class="cabecera"><h1>Compras</h1><div class="fila"><button class="btn sec" id="nprov">+ Proveedor</button><button class="btn" id="ncomp">+ Orden de compra</button></div></div>
      <div class="v-kpis"><div class="v-kpi"><span>Compras del mes</span><b>${pesos(delMes.reduce((s, c) => s + Number(c.total || 0), 0))}</b><small>${delMes.length} recibida(s)</small></div>
        <div class="v-kpi"><span>Órdenes por recibir</span><b>${porRecibir.length}</b><small>${pesos(porRecibir.reduce((s, c) => s + Number(c.total || 0), 0))}</small></div>
        <div class="v-kpi"><span>Productos bajo el mínimo</span><b>${bajo.length}</b><small>${bajo.length ? 'hay que reponer' : 'todo en orden'}</small></div>
        <div class="v-kpi"><span>Proveedores</span><b>${proveedores.filter(p => p.activo !== false).length}</b></div></div>
      <div class="pestanas">${[['ordenes', 'Órdenes de compra'], ['sugerido', `Qué comprar (${bajo.length})`], ['proveedores', 'Proveedores']]
        .map(([k, t]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div><div id="pest"></div>`;
    const pest = el.querySelector('#pest');
    const nombreProv = id => proveedores.find(p => p.id === id)?.nombre || 'Sin proveedor';
    const pintar = k => {
      el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
      history.replaceState(null, '', '#/compras?t=' + k);
      if (k === 'ordenes') {
        const lista = compras.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 150);
        pest.innerHTML = `<div class="lista">${lista.map(c => `<button class="item" data-c="${c.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(nombreProv(c.proveedor_id))}</b>
          <span class="sutil">${esc(fechaCorta(String(c.fecha).slice(0, 10)))} · ${(c.items || []).length} ítem(s)${c.factura ? ' · factura ' + esc(c.factura) : ''}</span></span>
          <span style="text-align:right"><b>${pesos(c.total)}</b><br><span class="chip ${CHIP_COMPRA[c.estado]}">${ESTADOS_COMPRA[c.estado]}</span></span></button>`).join('') || '<p class="vacio">Aún no hay órdenes de compra.</p>'}</div>`;
        pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoCompra(lista.find(c => c.id === b.dataset.c)));
      } else if (k === 'sugerido') {
        pest.innerHTML = `<p class="sutil">Productos con stock igual o menor al mínimo. La cantidad sugerida deja el stock en el doble del mínimo.</p>
          <div class="v-tabla"><table><thead><tr><th><input type="checkbox" id="todos" checked></th><th>Producto</th><th>Stock</th><th>Mínimo</th><th>Sugerido</th><th>Costo</th></tr></thead><tbody>
          ${bajo.map(p => { const s = stock.get(p.id) || 0, sug = Math.max(1, Math.ceil(Number(p.stock_minimo || 0) * 2 - s)); return `<tr><td><input type="checkbox" data-s="${p.id}" data-q="${sug}" checked></td>
            <td><b>${esc(p.nombre)}</b><br><span class="sutil">${esc(p.tipo)}</span></td><td data-l="Stock" class="${s <= 0 ? 'malo' : ''}">${s}</td><td data-l="Mínimo">${p.stock_minimo}</td><td data-l="Sugerido"><b>${sug}</b></td><td data-l="Costo">${pesos(p.costo)}</td></tr>`; }).join('')
            || '<tr><td colspan="6" class="sutil">Ningún producto está bajo el mínimo.</td></tr>'}</tbody></table></div>
          ${bajo.length ? '<div class="acciones"><button class="btn" id="crear-sug">Crear orden de compra con los marcados</button></div>' : ''}`;
        pest.querySelector('#todos')?.addEventListener('change', e => pest.querySelectorAll('[data-s]').forEach(c => c.checked = e.target.checked));
        pest.querySelector('#crear-sug')?.addEventListener('click', () => {
          const items = [...pest.querySelectorAll('[data-s]:checked')].map(c => { const p = productos.find(x => x.id === c.dataset.s);
            return { id: nuevoId(), producto_id: p.id, nombre: p.nombre, cantidad: Number(c.dataset.q), costo: Number(p.costo || 0), lote: '', vence: '' }; });
          if (!items.length) return avisar('Marca al menos un producto', true);
          dialogoCompra({ id: nuevoId(), fecha: new Date().toISOString(), estado: 'borrador', items, total: totalCompra(items) }, true);
        });
      } else {
        pest.innerHTML = `<div class="lista">${proveedores.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(p => `<button class="item" data-p="${p.id}" style="text-align:left;cursor:pointer">
          <span class="crece"><b>${esc(p.nombre)}</b>${p.activo === false ? ' <span class="chip cancelada">Inactivo</span>' : ''}<span class="sutil">${esc([p.contacto, p.telefono, p.correo].filter(Boolean).join(' · '))}</span>
          ${p.condiciones ? `<span class="sutil">${esc(p.condiciones)}</span>` : ''}</span>
          <span class="sutil">${compras.filter(c => c.proveedor_id === p.id && c.estado === 'recibida').length} compra(s)</span></button>`).join('') || '<p class="vacio">Agrega tus proveedores (laboratorios, distribuidoras, alimento).</p>'}</div>`;
        pest.querySelectorAll('[data-p]').forEach(b => b.onclick = () => dialogoProveedor(proveedores.find(p => p.id === b.dataset.p)));
      }
    };
    el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
    pintar(pestana);
    el.querySelector('#nprov').onclick = () => dialogoProveedor();
    el.querySelector('#ncomp').onclick = () => dialogoCompra();
  }

  function dialogoProveedor(p = {}) {
    dialogo(`<h2>${p.id ? 'Proveedor' : 'Nuevo proveedor'}</h2><form class="grid" id="f-prov">
      <label>Nombre o razón social<input name="nombre" value="${esc(p.nombre)}" required></label>
      <label>RUT<input name="rut" value="${esc(p.rut)}"></label>
      <label>Contacto (vendedor)<input name="contacto" value="${esc(p.contacto)}"></label>
      <label>Teléfono / WhatsApp<input name="telefono" type="tel" value="${esc(p.telefono)}"></label>
      <label>Correo<input name="correo" type="email" value="${esc(p.correo)}"></label>
      <label>Condiciones<input name="condiciones" value="${esc(p.condiciones)}" placeholder="Ej: pago a 30 días, despacho martes"></label>
      <label class="ancho">Notas<input name="notas" value="${esc(p.notas)}"></label>
      ${p.id ? `<label class="check ancho"><input type="checkbox" name="activo" ${p.activo !== false ? 'checked' : ''}> Activo</label>` : ''}
      <div class="acciones">${p.id && esAdmin() ? '<button type="button" class="btn peligro" id="pv-borrar">Eliminar</button>' : ''}<button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
      const f = d.querySelector('#f-prov');
      f.onsubmit = async e => {
        e.preventDefault(); const v = datosForm(f);
        await intentar(() => db().guardarFila('proveedores', { ...(p.id ? { id: p.id } : {}), ...v, activo: p.id ? !!v.activo : true }), 'Proveedor guardado');
        d.close(); h.mostrar();
      };
      d.querySelector('#pv-borrar')?.addEventListener('click', async () => { if (!confirm('¿Eliminar este proveedor? Sus órdenes quedan sin proveedor.')) return; await intentar(() => db().borrar('proveedores', p.id), 'Eliminado'); d.close(); h.mostrar(); });
    });
  }

  async function dialogoCompra(compra, nueva = false) {
    const [proveedores, productos] = await Promise.all([filas('proveedores'), filas('productos')]);
    let x = compra ? JSON.parse(JSON.stringify(compra)) : { id: nuevoId(), fecha: new Date().toISOString(), estado: 'borrador', items: [], total: 0 };
    const esNueva = nueva || !compra;
    const d = dialogo('<div id="oc"></div>');
    const caja = d.querySelector('#oc');
    const editable = () => ['borrador', 'enviada'].includes(x.estado);
    const prov = () => proveedores.find(p => p.id === x.proveedor_id);
    const guardar = async (msg = 'Orden guardada') => { x.total = totalCompra(x.items); if (!x.creado_por && !db().demo) x.creado_por = yo()?.id || null; x = await intentar(() => db().guardarFila('compras', x), msg); pintar(); };
    const texto = () => `Hola${prov()?.contacto ? ' ' + prov().contacto : ''}, de ${clinica().nombre || 'la clínica'} queremos hacer el siguiente pedido:\n` +
      x.items.map(i => `• ${i.nombre}: ${i.cantidad}`).join('\n') + `\n${x.notas ? x.notas + '\n' : ''}Por favor confirmar disponibilidad, precio y fecha de despacho. ¡Gracias!`;
    const pintar = () => {
      const p = prov();
      const wa = p?.telefono && h.numeroWA(p.telefono) ? `https://wa.me/${h.numeroWA(p.telefono)}?text=${encodeURIComponent(texto())}` : '';
      const mail = p?.correo ? `mailto:${encodeURIComponent(p.correo)}?subject=${encodeURIComponent('Pedido ' + (clinica().nombre || ''))}&body=${encodeURIComponent(texto())}` : '';
      caja.innerHTML = `<div class="fila"><h2 class="crece" style="margin:0">Orden de compra</h2><span class="chip ${CHIP_COMPRA[x.estado]}">${ESTADOS_COMPRA[x.estado]}</span></div>
        <p class="sutil" style="margin:4px 0 10px">${esc(fechaHora(x.fecha))}${x.recibida_en ? ' · recibida ' + esc(fechaHora(x.recibida_en)) : ''}</p>
        <form class="grid" id="oc-cab"><label>Proveedor<select name="proveedor_id" ${editable() ? '' : 'disabled'}><option value="">Elegir…</option>${proveedores.filter(y => y.activo !== false || y.id === x.proveedor_id).map(y => `<option value="${y.id}"${y.id === x.proveedor_id ? ' selected' : ''}>${esc(y.nombre)}</option>`).join('')}</select></label>
          <label>N° de factura o guía<input name="factura" value="${esc(x.factura)}" ${x.estado === 'anulada' ? 'disabled' : ''}></label>
          <label class="ancho">Notas<input name="notas" value="${esc(x.notas)}" ${editable() ? '' : 'disabled'}></label></form>
        <div class="v-tabla"><table><thead><tr><th>Producto</th><th>Cant.</th><th>Costo unit.</th><th>Lote</th><th>Vence</th><th>Total</th><th></th></tr></thead><tbody>
          ${x.items.map((i, k) => `<tr><td><b>${esc(i.nombre)}</b></td>
            <td data-l="Cant."><input type="number" min="0.01" step="0.01" data-k="cantidad" data-i="${k}" value="${i.cantidad}" ${editable() ? '' : 'disabled'} style="width:80px"></td>
            <td data-l="Costo"><input type="number" min="0" step="1" data-k="costo" data-i="${k}" value="${i.costo}" ${editable() ? '' : 'disabled'} style="width:100px"></td>
            <td data-l="Lote"><input data-k="lote" data-i="${k}" value="${esc(i.lote)}" ${editable() ? '' : 'disabled'} style="width:90px"></td>
            <td data-l="Vence"><input type="date" data-k="vence" data-i="${k}" value="${esc(i.vence)}" ${editable() ? '' : 'disabled'}></td>
            <td data-l="Total"><b>${pesos(Number(i.cantidad) * Number(i.costo))}</b></td>
            <td>${editable() ? `<button class="btn chico peligro" data-q="${k}">✕</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="sutil">Agrega productos abajo.</td></tr>'}
        </tbody></table></div>
        ${editable() ? '<div class="agregar-item"><input id="oc-busca" placeholder="Agregar producto…" autocomplete="off"><div id="oc-ops" class="lista"></div></div>' : ''}
        <div class="totales"><div><span>Total neto</span><b>${pesos(totalCompra(x.items))}</b></div></div>
        <div class="acciones" style="margin-top:12px;flex-wrap:wrap">
          ${esAdmin() && !esNueva && x.estado !== 'anulada' && x.estado !== 'recibida' ? '<button type="button" class="btn peligro" id="oc-anular">Anular</button>' : ''}
          ${x.items.length ? '<button type="button" class="btn sec" id="oc-pdf">PDF</button>' : ''}
          ${editable() && x.items.length && wa ? `<a class="btn wa" id="oc-wa" href="${esc(wa)}" target="_blank" rel="noopener">Pedir por WhatsApp</a>` : ''}
          ${editable() && x.items.length && mail ? `<a class="btn sec" id="oc-mail" href="${esc(mail)}">Pedir por correo</a>` : ''}
          ${editable() && x.items.length ? '<button type="button" class="btn sec" id="oc-recibir">Recibir mercadería</button>' : ''}
          ${editable() || x.estado === 'recibida' ? '<button type="button" class="btn" id="oc-guardar">Guardar</button>' : ''}
          <button type="button" class="btn sec" data-cerrar>Cerrar</button></div>`;
      caja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => d.close());
      const cab = caja.querySelector('#oc-cab');
      cab.onchange = () => { Object.assign(x, datosForm(cab)); if (x.proveedor_id === '') x.proveedor_id = null; pintar(); };
      caja.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => { const it = x.items[Number(inp.dataset.i)]; it[inp.dataset.k] = inp.type === 'number' ? Number(inp.value) : inp.value; pintar(); });
      caja.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { x.items.splice(Number(b.dataset.q), 1); pintar(); });
      const ib = caja.querySelector('#oc-busca');
      if (ib) {
        const ops = () => {
          const q = ib.value.trim().toLowerCase();
          const l = productos.filter(p => p.activo !== false && p.tipo !== 'Servicio' && (!q || p.nombre.toLowerCase().includes(q))).slice(0, 8);
          caja.querySelector('#oc-ops').innerHTML = q || document.activeElement === ib ? l.map(p => `<button type="button" class="item" data-a="${p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(p.nombre)}</b><span class="sutil">${esc(p.tipo)}</span></span><span class="sutil">costo ${pesos(p.costo)}</span></button>`).join('') || '<p class="sutil">Sin resultados. Créalo en Inventario y precios.</p>' : '';
          caja.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const p = productos.find(y => y.id === b.dataset.a); x.items.push({ id: nuevoId(), producto_id: p.id, nombre: p.nombre, cantidad: 1, costo: Number(p.costo || 0), lote: '', vence: '' }); pintar(); caja.querySelector('#oc-busca')?.focus(); });
        };
        ib.oninput = ops; ib.onfocus = ops;
      }
      caja.querySelector('#oc-guardar')?.addEventListener('click', () => guardar());
      const marcarEnviada = () => { if (x.estado === 'borrador') { x.estado = 'enviada'; guardar('Orden marcada como enviada'); } };
      caja.querySelector('#oc-wa')?.addEventListener('click', marcarEnviada);
      caja.querySelector('#oc-mail')?.addEventListener('click', marcarEnviada);
      caja.querySelector('#oc-anular')?.addEventListener('click', () => { if (confirm('¿Anular esta orden?')) { x.estado = 'anulada'; guardar('Orden anulada'); } });
      caja.querySelector('#oc-pdf')?.addEventListener('click', () => pdfCompra(x, prov()).catch(e => avisar('No se pudo generar: ' + e.message, true)));
      caja.querySelector('#oc-recibir')?.addEventListener('click', async () => {
        if (!x.factura && !confirm('No anotaste el N° de factura o guía. ¿Recibir igual?')) return;
        if (!confirm(`Se suman al inventario ${x.items.length} producto(s), con su lote y vencimiento, y se actualiza el costo de cada uno. ¿Confirmar recepción?`)) return;
        const ahora = new Date().toISOString();
        await intentar(async () => {
          for (const i of x.items) {
            await db().guardarFila('movimientos', { producto_id: i.producto_id, fecha: ahora, cantidad: Number(i.cantidad), tipo: 'Compra', lote: i.lote || null, vence: i.vence || null,
              costo_unit: Number(i.costo) || null, nota: `Orden de compra${x.factura ? ' · factura ' + x.factura : ''}${prov() ? ' · ' + prov().nombre : ''}` });
            const p = productos.find(y => y.id === i.producto_id);
            if (p && Number(i.costo) && Number(i.costo) !== Number(p.costo)) await db().guardarFila('productos', { id: p.id, costo: Number(i.costo) });
          }
        });
        x.estado = 'recibida'; x.recibida_en = ahora; await guardar('Mercadería recibida e ingresada al inventario');
      });
    };
    pintar();
    d.addEventListener('close', () => h.mostrar());
  }

  async function pdfCompra(x, prov) {
    const { jsPDF } = await import('./vendor/pdf.js');
    const cl = clinica(), pdf = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = 215.9, M = 18, azul = [22, 96, 126], gris = [107, 103, 119];
    let y = M;
    pdf.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...azul).text(cl.nombre || '', M, y + 6);
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text([[cl.direccion, cl.ciudad].filter(Boolean).join(', '), [cl.telefono, cl.correo].filter(Boolean).join(' · '), cl.rut ? 'RUT ' + cl.rut : ''].filter(Boolean), M, y + 12);
    pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...azul).text('Orden de compra', W - M, y + 6, { align: 'right' });
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text(new Date(x.fecha).toLocaleDateString('es-CL'), W - M, y + 12, { align: 'right' });
    y += 32;
    pdf.setFontSize(10).setTextColor(30, 30, 30).text(`Proveedor: ${prov?.nombre || '—'}${prov?.rut ? ' (' + prov.rut + ')' : ''}`, M, y); y += 8;
    pdf.setFillColor(238, 248, 251).rect(M, y, W - 2 * M, 8, 'F');
    pdf.setFont('helvetica', 'bold').setTextColor(...azul).text('Producto', M + 2, y + 5.5); pdf.text('Cant.', 140, y + 5.5, { align: 'right' }); pdf.text('Costo', 168, y + 5.5, { align: 'right' }); pdf.text('Total', W - M - 2, y + 5.5, { align: 'right' });
    y += 12; pdf.setFont('helvetica', 'normal').setTextColor(30, 30, 30);
    for (const i of x.items) { pdf.text(pdf.splitTextToSize(i.nombre, 105), M + 2, y); pdf.text(String(i.cantidad), 140, y, { align: 'right' }); pdf.text(pesos(i.costo), 168, y, { align: 'right' }); pdf.text(pesos(i.cantidad * i.costo), W - M - 2, y, { align: 'right' }); y += 7; if (y > 245) { pdf.addPage(); y = M; } }
    y += 3; pdf.setDrawColor(220).line(120, y, W - M, y); y += 7;
    pdf.setFont('helvetica', 'bold').text('Total neto', 168, y, { align: 'right' }); pdf.text(pesos(totalCompra(x.items)), W - M - 2, y, { align: 'right' });
    if (x.notas) { y += 10; pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text(pdf.splitTextToSize(x.notas, W - 2 * M), M, y); }
    pdf.save(`orden-compra-${(prov?.nombre || 'proveedor').replace(/[^\w-]+/g, '_')}-${String(x.fecha).slice(0, 10)}.pdf`);
  }

  // ---------------- Turnos ----------------
  const lunesDe = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  async function vistaTurnos(el, r) {
    const lunes = lunesDe(r.params.get('s') ? new Date(r.params.get('s') + 'T12:00') : new Date());
    const dias = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = new Date(lunes); d.setDate(d.getDate() + i); return fechaISO(d); });
    const mover = n => { const d = new Date(lunes); d.setDate(d.getDate() + 7 * n); return fechaISO(d); };
    const turnos = await filas('turnos');
    const gente = equipo().filter(p => p.activo !== false);
    const de = (pid, dia) => turnos.filter(t => t.perfil_id === pid && t.fecha === dia).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    const hoy = fechaISO(new Date());
    const total = pid => dias.reduce((s, dia) => s + de(pid, dia).filter(t => ['Turno', 'Guardia', 'Capacitación'].includes(t.tipo)).reduce((a, t) => a + horas(t.inicio, t.fin), 0), 0);
    el.innerHTML = `<div class="cabecera"><h1>Turnos del equipo</h1><div class="dia">
        <a class="btn sec chico" href="#/turnos?s=${mover(-1)}">‹</a><a class="btn sec chico" href="#/turnos">Esta semana</a><a class="btn sec chico" href="#/turnos?s=${mover(1)}">›</a>
        ${esAdmin() ? '<button class="btn sec" id="copiar">Copiar semana anterior</button>' : ''}</div></div>
      <p class="sutil">Semana del ${esc(fechaCorta(dias[0]))} al ${esc(fechaCorta(dias[6]))}.${esAdmin() ? ' Toca un casillero para asignar turno, guardia, libre o vacaciones.' : ''}</p>
      <div class="v-tabla turnos"><table><thead><tr><th>Persona</th>${dias.map((d, i) => `<th class="${d === hoy ? 'hoy' : ''}">${DIAS[i]} ${Number(d.slice(8))}</th>`).join('')}<th>Horas</th></tr></thead><tbody>
        ${gente.map(p => `<tr><td><b>${esc(p.nombre)}</b><br><span class="sutil">${esc(p.rol === 'admin' ? 'Administrador' : p.rol === 'veterinario' ? 'Veterinario/a' : 'Recepción')}</span></td>
          ${dias.map(dia => `<td class="celda${dia === hoy ? ' hoy' : ''}" data-p="${p.id}" data-d="${dia}">${de(p.id, dia).map(t => `<span class="turno t-${t.tipo.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}" data-t="${t.id}">${t.inicio && ['Turno', 'Guardia', 'Capacitación'].includes(t.tipo) ? `${String(t.inicio).slice(0, 5)}–${String(t.fin).slice(0, 5)}` : esc(t.tipo)}${t.tipo === 'Guardia' ? ' 🌙' : ''}</span>`).join('') || (esAdmin() ? '<span class="sutil mas">+</span>' : '')}</td>`).join('')}
          <td data-l="Horas"><b>${Math.round(total(p.id) * 10) / 10}</b></td></tr>`).join('')}
      </tbody></table></div>
      <div class="fila leyenda">${TIPOS_TURNO.map(t => `<span class="turno t-${t.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}">${t}</span>`).join('')}</div>`;
    if (!esAdmin()) return;
    el.querySelectorAll('td.celda').forEach(td => td.onclick = e => {
      const tid = e.target.closest('[data-t]')?.dataset.t;
      dialogoTurno(tid ? turnos.find(t => t.id === tid) : { perfil_id: td.dataset.p, fecha: td.dataset.d }, gente);
    });
    el.querySelector('#copiar').onclick = async () => {
      const antes = turnos.filter(t => t.fecha >= mover(-1) && t.fecha < dias[0]);
      if (!antes.length) return avisar('La semana anterior no tiene turnos', true);
      if (turnos.some(t => t.fecha >= dias[0] && t.fecha <= dias[6]) && !confirm('Esta semana ya tiene turnos. ¿Agregar igual los de la semana anterior?')) return;
      await intentar(async () => { for (const t of antes) { const f = new Date(t.fecha + 'T12:00'); f.setDate(f.getDate() + 7);
        await db().guardarFila('turnos', { perfil_id: t.perfil_id, fecha: fechaISO(f), tipo: t.tipo, inicio: t.inicio, fin: t.fin, nota: t.nota }); } }, `${antes.length} turno(s) copiados`);
      h.mostrar();
    };
  }

  function dialogoTurno(t, gente) {
    const p = gente.find(x => x.id === t.perfil_id);
    dialogo(`<h2>${esc(p?.nombre || '')} · ${esc(fechaCorta(t.fecha))}</h2><form class="grid" id="f-turno">
      <label>Tipo<select name="tipo">${opciones(TIPOS_TURNO, t.tipo || 'Turno')}</select></label>
      <label>Desde<input type="time" name="inicio" value="${esc(String(t.inicio || '09:00').slice(0, 5))}"></label>
      <label>Hasta<input type="time" name="fin" value="${esc(String(t.fin || '18:00').slice(0, 5))}"></label>
      <label class="ancho">Nota<input name="nota" value="${esc(t.nota)}"></label>
      ${!t.id ? '<label class="check ancho"><input type="checkbox" name="semana"> Repetir de lunes a viernes de esta semana</label>' : ''}
      <div class="acciones">${t.id ? '<button type="button" class="btn peligro" id="t-borrar">Quitar</button>' : ''}<button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, d => {
      const f = d.querySelector('#f-turno');
      f.onsubmit = async e => {
        e.preventDefault(); const v = datosForm(f);
        const sinHora = !['Turno', 'Guardia', 'Capacitación'].includes(v.tipo);
        const base = { perfil_id: t.perfil_id, tipo: v.tipo, inicio: sinHora ? null : v.inicio, fin: sinHora ? null : v.fin, nota: v.nota };
        const fechas = v.semana ? [0, 1, 2, 3, 4].map(i => { const l = lunesDe(new Date(t.fecha + 'T12:00')); l.setDate(l.getDate() + i); return fechaISO(l); }) : [t.fecha];
        await intentar(async () => { for (const fecha of fechas) await db().guardarFila('turnos', { ...(t.id ? { id: t.id } : {}), ...base, fecha }); }, 'Turno guardado');
        d.close(); h.mostrar();
      };
      d.querySelector('#t-borrar')?.addEventListener('click', async () => { await intentar(() => db().borrar('turnos', t.id), 'Turno quitado'); d.close(); h.mostrar(); });
    });
  }

  // ---------------- Auditoría ----------------
  async function vistaAuditoria(el, r) {
    if (!esAdmin()) { el.innerHTML = '<p class="vacio">Solo el administrador puede ver la auditoría.</p>'; return; }
    const diasAtras = Number(r.params.get('d') || 7);
    const desde = new Date(Date.now() - diasAtras * 864e5).toISOString();
    let reg;
    try { reg = await db().auditoria(desde); } catch (e) { el.innerHTML = `<div class="cabecera"><h1>Auditoría</h1></div><p class="vacio">${esc(e.message)}</p>`; return; }
    const nombre = id => equipo().find(p => p.id === id)?.nombre || (id ? 'Tutor desde su portal' : 'Sistema');
    const tablas = [...new Set(reg.map(a => a.tabla))].sort();
    el.innerHTML = `<div class="cabecera"><h1>Auditoría</h1><div class="fila"><button class="btn sec" id="csv">Descargar planilla</button></div></div>
      <p class="sutil">Registro automático de todo lo que se crea, cambia o borra, con la persona y la hora. Nadie lo puede editar.</p>
      <form class="fila filtros" id="f-aud">
        <label>Período<select name="d">${[[1, 'Hoy y ayer'], [7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [90, 'Últimos 90 días']].map(([v, t]) => `<option value="${v}"${v === diasAtras ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Persona<select name="u"><option value="">Todas</option>${equipo().map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></label>
        <label>Qué<select name="t"><option value="">Todo</option>${tablas.map(t => `<option value="${t}">${esc(NOMBRES_TABLA[t] || t)}</option>`).join('')}</select></label>
        <label>Acción<select name="a"><option value="">Todas</option><option value="crear">Creó</option><option value="cambiar">Cambió</option><option value="borrar">Borró</option></select></label>
        <label class="crece">Buscar<input name="q" placeholder="Nombre, paciente, monto…"></label></form>
      <div id="aud"></div>`;
    const f = el.querySelector('#f-aud'), caja = el.querySelector('#aud');
    let vista = reg;
    const pintar = () => {
      const v = datosForm(f), q = (v.q || '').toLowerCase();
      vista = reg.filter(a => (!v.u || a.usuario === v.u) && (!v.t || a.tabla === v.t) && (!v.a || a.accion === v.a) && (!q || String(a.resumen || '').toLowerCase().includes(q)));
      const borrados = vista.filter(a => a.accion === 'borrar').length;
      caja.innerHTML = `<div class="v-kpis"><div class="v-kpi"><span>Registros</span><b>${vista.length}</b></div><div class="v-kpi"><span>Borrados</span><b>${borrados}</b></div>
          <div class="v-kpi"><span>Cambios en cobros</span><b>${vista.filter(a => a.tabla === 'cuentas' && a.accion !== 'crear').length}</b></div></div>
        <div class="v-tabla"><table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué hizo</th><th>Detalle</th></tr></thead><tbody>
        ${vista.slice(0, 500).map(a => `<tr class="${a.accion === 'borrar' ? 'malo' : ''}"><td>${esc(fechaHora(a.en))}</td><td data-l="Quién">${esc(nombre(a.usuario))}</td>
          <td data-l="Qué">${ACCIONES[a.accion]} <b>${esc(NOMBRES_TABLA[a.tabla] || a.tabla)}</b></td>
          <td data-l="Detalle">${esc(a.resumen || '')}${a.campos?.length ? `<br><span class="sutil">campos: ${esc(a.campos.join(', '))}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="sutil">Sin registros en este período.</td></tr>'}
        </tbody></table></div>${vista.length > 500 ? '<p class="sutil">Se muestran los 500 más recientes. Descarga la planilla para verlos todos.</p>' : ''}`;
    };
    f.oninput = e => { if (e.target.name === 'd') location.hash = '#/auditoria?d=' + e.target.value; else pintar(); };
    pintar();
    el.querySelector('#csv').onclick = () => {
      const c = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
      const csv = '\ufeff' + ['Fecha;Persona;Acción;Qué;Detalle;Campos', ...vista.map(a => [new Date(a.en).toLocaleString('es-CL'), nombre(a.usuario), ACCIONES[a.accion], NOMBRES_TABLA[a.tabla] || a.tabla, a.resumen, (a.campos || []).join(', ')].map(c).join(';'))].join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const l = document.createElement('a'); l.href = url; l.download = `auditoria-${fechaISO(new Date())}.csv`; l.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
  }

  return { vistaCompras, vistaTurnos, vistaAuditoria, dialogoCompra };
}
