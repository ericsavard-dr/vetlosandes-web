// Gestión de la clínica: lista de precios, inventario (stock por lote y vencimientos), caja (cuentas, pagos, cierre)
// y panel gerencial. Todo se guarda con db.filas / db.guardarFila, así funciona igual en la nube, sin internet y en modo prueba.
//
// Idea central: un solo registro hace todo. Al cobrar una vacuna se agrega a la cuenta del paciente
// y se descuenta del stock (por lote); al pagar, entra a la caja del día y al panel del dueño.

export const TIPOS_PRODUCTO = ['Servicio', 'Medicamento', 'Vacuna', 'Antiparasitario', 'Alimento', 'Accesorio', 'Insumo'];
export const AREAS = ['Consulta', 'Cirugía', 'Hospitalización', 'Laboratorio', 'Imagenología', 'Peluquería', 'Farmacia', 'Tienda', 'Otro'];
export const MEDIOS = ['Efectivo', 'Débito', 'Crédito', 'Transferencia', 'Otro'];
const TIPOS_MOV = { Compra: 1, Ajuste: 0, Merma: -1, Vencido: -1, 'Uso clínico': -1, Venta: -1, Devolución: 1 };

const corto = v => !v ? '0' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1).replace('.', ',') + 'M' : '$' + Math.round(v / 1000) + 'k';
export const pesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const totalItem = i => Math.round((Number(i.cantidad) || 0) * (Number(i.precio) || 0) * (1 - (Number(i.descuento) || 0) / 100));
export const totalItems = items => (items || []).reduce((s, i) => s + totalItem(i), 0);
const saldo = c => Math.max(0, (Number(c.total) || 0) - (Number(c.pagado) || 0));
const nuevoId = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
const cantidadTxt = n => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 2 });

// Stock y lotes a partir de los movimientos.
export function stockPorProducto(movs) {
  const m = new Map();
  for (const x of movs) m.set(x.producto_id, (m.get(x.producto_id) || 0) + Number(x.cantidad));
  return m;
}
export function lotesDe(productoId, movs) {
  const L = new Map();
  for (const x of movs.filter(x => x.producto_id === productoId)) {
    const k = x.lote || '';
    const l = L.get(k) || { lote: x.lote || '', vence: null, cantidad: 0 };
    l.cantidad += Number(x.cantidad);
    if (x.vence && (!l.vence || x.cantidad > 0)) l.vence = x.vence;
    L.set(k, l);
  }
  return [...L.values()].filter(l => l.cantidad > 0.0001).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999'));
}

export function crearGestion(h) {
  const { esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones } = h;
  const db = () => h.db, yo = () => h.yo, equipo = () => h.equipo || [];
  const esAdmin = () => yo()?.rol === 'admin';
  const hoyISO = () => fechaISO(new Date());

  // ---------- Datos ----------
  const leer = async () => {
    const [productos, movimientos, cuentas] = await Promise.all(['productos', 'movimientos', 'cuentas'].map(t => db().filas(t)));
    return { productos, movimientos, cuentas };
  };
  const guardarCuenta = c => {
    c.total = totalItems(c.items);
    c.pagado = (c.pagos || []).reduce((s, p) => s + (Number(p.monto) || 0), 0);
    if (c.estado !== 'anulada') c.estado = c.total > 0 && c.pagado >= c.total ? 'cerrada' : 'abierta';
    const { paciente, tutor, ...fila } = c;
    return db().guardarFila('cuentas', fila);
  };

  // Agrega ítems a una cuenta y descuenta del inventario lo que corresponde.
  async function agregarItems(cuenta, nuevos, productos) {
    cuenta.items = [...(cuenta.items || [])];
    for (const n of nuevos) {
      const p = productos.find(x => x.id === n.producto_id);
      const item = { id: nuevoId(), producto_id: n.producto_id || null, nombre: n.nombre || p?.nombre || 'Ítem', area: n.area || p?.area || 'Otro',
        cantidad: Number(n.cantidad) || 1, precio: n.precio != null ? Number(n.precio) : Number(p?.precio || 0), descuento: Number(n.descuento) || 0,
        costo: Number(p?.costo || 0), veterinario_id: n.veterinario_id || (yo()?.rol !== 'recepcion' ? yo()?.id : null) || null,
        consulta_id: n.consulta_id || null, vacuna_id: n.vacuna_id || null, lote: n.lote || null };
      if (p?.controla_stock) {
        const mov = await db().guardarFila('movimientos', { producto_id: p.id, fecha: new Date().toISOString(), cantidad: -item.cantidad, tipo: 'Venta',
          lote: n.lote || null, cuenta_id: cuenta.id || null, paciente_id: cuenta.paciente_id || null, nota: null });
        item.mov_id = mov.id;
      }
      cuenta.items.push(item);
    }
    const guardada = await guardarCuenta(cuenta);
    // Los movimientos creados antes de que la cuenta tuviera id quedan enlazados ahora.
    if (!nuevos.length) return guardada;
    return guardada;
  }
  async function quitarItem(cuenta, itemId) {
    const it = cuenta.items.find(i => i.id === itemId);
    if (it?.mov_id) await db().borrar('movimientos', it.mov_id).catch(() => {});
    cuenta.items = cuenta.items.filter(i => i.id !== itemId);
    return guardarCuenta(cuenta);
  }

  // Cuenta abierta del paciente (o una nueva).
  async function cuentaDe(paciente) {
    const cuentas = await db().filas('cuentas');
    const abierta = cuentas.filter(c => c.paciente_id === paciente.id && c.estado === 'abierta').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
    return abierta || { id: nuevoId(), fecha: new Date().toISOString(), paciente_id: paciente.id, tutor_id: paciente.tutor_id || null, estado: 'abierta', items: [], pagos: [], total: 0, pagado: 0 };
  }
  // Para usar desde la ficha: cobra en la cuenta abierta del paciente.
  async function cobrar(paciente, items) {
    const productos = await db().filas('productos');
    const c = await cuentaDe(paciente);
    return agregarItems(c, items, productos);
  }
  // Uso clínico sin cobro (descuenta del stock).
  async function usar(productoId, cantidad, lote, paciente) {
    return db().guardarFila('movimientos', { producto_id: productoId, fecha: new Date().toISOString(), cantidad: -Math.abs(cantidad), tipo: 'Uso clínico', lote: lote || null, paciente_id: paciente?.id || null });
  }

  async function saldoPaciente(pid) {
    const cuentas = await db().filas('cuentas').catch(() => []);
    return cuentas.filter(c => c.paciente_id === pid && c.estado !== 'anulada').reduce((s, c) => s + saldo(c), 0);
  }

  // ---------- Cuenta (diálogo) ----------
  async function dialogoCuenta(cuenta, { paciente } = {}) {
    let { productos } = await leer().then(x => ({ productos: x.productos }));
    productos = productos.filter(p => p.activo !== false);
    let movs = await db().filas('movimientos');
    let c = JSON.parse(JSON.stringify(cuenta));
    let pac = paciente || (c.paciente_id ? await db().paciente(c.paciente_id).catch(() => null) : null);
    const d = dialogo(`<div id="cta"></div>`);
    const caja = d.querySelector('#cta');
    const nombreVet = id => equipo().find(x => x.id === id)?.nombre || '';

    const pintar = () => {
      const stock = stockPorProducto(movs);
      const quien = pac ? `${esc(pac.nombre)}${pac.tutor ? ' · ' + esc(pac.tutor.nombre) : ''}` : esc(c.cliente || 'Venta sin ficha');
      caja.innerHTML = `<div class="fila"><h2 class="crece" style="margin:0">Cuenta · ${quien}</h2>
          <span class="chip ${c.estado === 'cerrada' ? 'confirmada' : c.estado === 'anulada' ? 'cancelada' : ''}">${c.estado === 'cerrada' ? 'Pagada' : c.estado === 'anulada' ? 'Anulada' : 'Abierta'}</span></div>
        <p class="sutil" style="margin:4px 0 10px">${esc(fechaHora(c.fecha))}</p>
        ${!pac && !c.items.length && c.estado !== 'anulada' ? `<div class="fila" style="margin-bottom:10px">
          <input id="c-pac" placeholder="Buscar paciente o tutor (opcional)" class="crece" autocomplete="off">
          <input id="c-cli" placeholder="o nombre del cliente" value="${esc(c.cliente || '')}" style="max-width:200px"></div><div id="c-res" class="lista"></div>` : ''}
        <div class="v-tabla"><table><thead><tr><th>Detalle</th><th>Cant.</th><th>Precio</th><th>Desc.</th><th>Total</th><th></th></tr></thead><tbody>
          ${c.items.map(i => `<tr><td><b>${esc(i.nombre)}</b><br><span class="sutil">${esc(i.area)}${i.lote ? ' · lote ' + esc(i.lote) : ''}${i.veterinario_id ? ' · ' + esc(nombreVet(i.veterinario_id)) : ''}</span></td>
            <td data-l="Cant.">${cantidadTxt(i.cantidad)}</td><td data-l="Precio">${pesos(i.precio)}</td><td data-l="Desc.">${i.descuento ? i.descuento + '%' : '—'}</td>
            <td data-l="Total"><b>${pesos(totalItem(i))}</b></td>
            <td>${c.estado !== 'anulada' && !c.pagado ? `<button class="btn chico peligro" data-q="${i.id}" title="Quitar">✕</button>` : ''}</td></tr>`).join('')
            || '<tr><td colspan="6" class="sutil">Agrega servicios o productos abajo.</td></tr>'}
        </tbody></table></div>
        ${c.estado !== 'anulada' ? `<div class="agregar-item">
          <input id="c-busca" placeholder="Agregar servicio o producto…" autocomplete="off">
          <div id="c-ops" class="lista"></div></div>` : ''}
        <div class="totales"><div><span>Total</span><b>${pesos(c.total)}</b></div><div><span>Pagado</span><b>${pesos(c.pagado)}</b></div>
          <div class="${saldo(c) ? 'debe' : ''}"><span>Saldo</span><b>${pesos(saldo(c))}</b></div></div>
        ${(c.pagos || []).length ? `<p class="sutil" style="margin:6px 0">Pagos: ${c.pagos.map(p => `${esc(p.medio)} ${pesos(p.monto)} (${esc(fechaCorta(p.fecha))})`).join(' · ')}</p>` : ''}
        ${c.estado !== 'anulada' && saldo(c) > 0 ? `<form class="fila pagar" id="c-pagar"><label>Monto<input type="number" name="monto" min="1" step="1" value="${saldo(c)}" required></label>
          <label>Medio de pago<select name="medio">${opciones(MEDIOS, 'Efectivo')}</select></label><button class="btn">Registrar pago</button></form>` : ''}
        <div class="acciones" style="margin-top:12px">
          ${esAdmin() && c.estado !== 'anulada' && c.id && cuenta.items?.length ? '<button type="button" class="btn peligro" id="c-anular">Anular cuenta</button>' : ''}
          ${c.items.length ? '<button type="button" class="btn sec" id="c-pdf">Comprobante PDF</button>' : ''}
          <button type="button" class="btn" data-cerrar>Listo</button></div>`;
      caja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => d.close());

      // Buscar paciente (venta nueva)
      const ip = caja.querySelector('#c-pac');
      if (ip) {
        ip.oninput = async () => {
          const q = ip.value.trim(), res = caja.querySelector('#c-res');
          if (q.length < 2) { res.innerHTML = ''; return; }
          const ps = (await db().buscarPacientes(q)).slice(0, 6);
          res.innerHTML = ps.map(p => `<button type="button" class="item" data-p="${p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(p.nombre)}</b><span class="sutil">${esc(p.tutor?.nombre || '')}</span></span></button>`).join('');
          res.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => {
            pac = ps.find(p => p.id === b.dataset.p);
            const abierta = await cuentaDe(pac);
            c = abierta.items?.length ? abierta : { ...c, paciente_id: pac.id, tutor_id: pac.tutor_id || null, cliente: null };
            pintar();
          });
        };
        caja.querySelector('#c-cli').onchange = e => { c.cliente = e.target.value.trim() || null; };
      }

      // Agregar ítems
      const ib = caja.querySelector('#c-busca');
      if (ib) {
        const mostrarOps = () => {
          const q = ib.value.trim().toLowerCase();
          const ops = productos.filter(p => !q || p.nombre.toLowerCase().includes(q) || (p.codigo || '').toLowerCase() === q || p.area.toLowerCase().includes(q)).slice(0, 8);
          caja.querySelector('#c-ops').innerHTML = q || document.activeElement === ib ? ops.map(p => {
            const s = p.controla_stock ? stock.get(p.id) || 0 : null;
            return `<button type="button" class="item" data-a="${p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(p.nombre)}</b>
              <span class="sutil">${esc(p.area)}${s != null ? ` · stock ${cantidadTxt(s)}` : ''}</span></span><b>${pesos(p.precio)}</b></button>`;
          }).join('') || '<p class="sutil">Sin resultados. Créalo en Inventario y precios.</p>' : '';
          caja.querySelectorAll('[data-a]').forEach(b => b.onclick = () => elegir(productos.find(p => p.id === b.dataset.a)));
        };
        ib.oninput = mostrarOps; ib.onfocus = mostrarOps;
      }
      const elegir = p => {
        const lotes = p.controla_stock ? lotesDe(p.id, movs) : [];
        const st = stock.get(p.id) || 0;
        dialogo(`<h2>${esc(p.nombre)}</h2><form class="grid" id="f-it">
          <label>Cantidad<input type="number" name="cantidad" value="1" min="0.01" step="0.01" required></label>
          <label>Precio unitario<input type="number" name="precio" value="${p.precio}" min="0" step="1" required></label>
          <label>Descuento (%)<input type="number" name="descuento" value="0" min="0" max="100" step="1"></label>
          ${lotes.length ? `<label>Lote<select name="lote">${lotes.map(l => `<option value="${esc(l.lote)}">${esc(l.lote || 'Sin lote')} · quedan ${cantidadTxt(l.cantidad)}${l.vence ? ' · vence ' + esc(fechaCorta(l.vence)) : ''}</option>`).join('')}</select></label>` : ''}
          ${p.controla_stock && st <= 0 ? '<p class="ancho sutil" style="color:var(--mal)">Sin stock registrado. Se descontará igual y quedará en negativo hasta que registres la compra.</p>' : ''}
          <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Agregar</button></div></form>`, dd => {
          const f = dd.querySelector('#f-it');
          f.onsubmit = async e => {
            e.preventDefault(); const v = datosForm(f);
            if (!pac && !c.cliente) c.cliente = 'Venta mostrador';
            c = await intentar(() => agregarItems(c, [{ producto_id: p.id, cantidad: v.cantidad, precio: v.precio, descuento: v.descuento, lote: v.lote }], productos), 'Agregado');
            movs = await db().filas('movimientos');
            dd.close(); pintar(); caja.querySelector('#c-busca')?.focus();
          };
        });
      };

      caja.querySelectorAll('[data-q]').forEach(b => b.onclick = async () => {
        c = await intentar(() => quitarItem(c, b.dataset.q), 'Quitado'); movs = await db().filas('movimientos'); pintar();
      });
      const fp = caja.querySelector('#c-pagar');
      if (fp) fp.onsubmit = async e => {
        e.preventDefault(); const v = datosForm(fp);
        if (!c.items.length) return avisar('Agrega al menos un ítem', true);
        c.pagos = [...(c.pagos || []), { id: nuevoId(), fecha: new Date().toISOString(), monto: Math.round(v.monto), medio: v.medio, por: yo()?.id || null }];
        c = await intentar(() => guardarCuenta(c), 'Pago registrado'); pintar();
      };
      caja.querySelector('#c-anular')?.addEventListener('click', async () => {
        if (!confirm('¿Anular esta cuenta? Los productos vuelven al stock.')) return;
        for (const i of c.items) if (i.mov_id) await db().borrar('movimientos', i.mov_id).catch(() => {});
        c.estado = 'anulada'; c = await intentar(() => guardarCuenta(c), 'Cuenta anulada'); pintar();
      });
      caja.querySelector('#c-pdf')?.addEventListener('click', () => comprobante(c, pac).catch(e => avisar('No se pudo generar: ' + e.message, true)));
    };
    pintar();
    d.addEventListener('close', () => h.mostrar());
  }

  async function comprobante(c, pac) {
    const { jsPDF } = await import('./vendor/pdf.js');
    const cl = h.clinica || {};
    const pdf = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = 215.9, M = 18, azul = [22, 96, 126], gris = [107, 103, 119];
    let y = M, x0 = M;
    if (cl.logo) { try { const p = pdf.getImageProperties(cl.logo); const e = Math.min(36 / p.width, 22 / p.height); pdf.addImage(cl.logo, p.fileType || 'PNG', M, y, p.width * e, p.height * e); x0 = M + p.width * e + 6; } catch { /* logo inválido */ } }
    pdf.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...azul).text(cl.nombre || '', x0, y + 6);
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris);
    [[cl.direccion, cl.ciudad].filter(Boolean).join(', '), [cl.telefono, cl.correo].filter(Boolean).join(' · '), cl.rut ? 'RUT ' + cl.rut : ''].filter(Boolean).forEach((l, i) => pdf.text(l, x0, y + 12 + i * 4.5));
    pdf.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...azul).text('Comprobante de atención', W - M, y + 6, { align: 'right' });
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text(new Date(c.fecha).toLocaleString('es-CL'), W - M, y + 12, { align: 'right' });
    y += 34;
    pdf.setTextColor(30, 30, 30).setFontSize(10);
    pdf.text(pac ? `Paciente: ${pac.nombre}${pac.tutor ? '   ·   Tutor: ' + pac.tutor.nombre + (pac.tutor.rut ? ' (' + pac.tutor.rut + ')' : '') : ''}` : `Cliente: ${c.cliente || 'Venta mostrador'}`, M, y);
    y += 8;
    pdf.setFillColor(238, 248, 251).rect(M, y, W - 2 * M, 8, 'F');
    pdf.setFont('helvetica', 'bold').setTextColor(...azul);
    pdf.text('Detalle', M + 2, y + 5.5); pdf.text('Cant.', 130, y + 5.5, { align: 'right' }); pdf.text('Precio', 158, y + 5.5, { align: 'right' }); pdf.text('Total', W - M - 2, y + 5.5, { align: 'right' });
    y += 12; pdf.setFont('helvetica', 'normal').setTextColor(30, 30, 30);
    for (const i of c.items) {
      const t = pdf.splitTextToSize(i.nombre + (i.descuento ? ` (−${i.descuento}%)` : ''), 95);
      pdf.text(t, M + 2, y); pdf.text(cantidadTxt(i.cantidad), 130, y, { align: 'right' }); pdf.text(pesos(i.precio), 158, y, { align: 'right' }); pdf.text(pesos(totalItem(i)), W - M - 2, y, { align: 'right' });
      y += 5 * t.length + 2;
      if (y > 240) { pdf.addPage(); y = M; }
    }
    y += 4; pdf.setDrawColor(220).line(110, y, W - M, y); y += 7;
    const fila = (k, v, b) => { pdf.setFont('helvetica', b ? 'bold' : 'normal').text(k, 158, y, { align: 'right' }); pdf.text(v, W - M - 2, y, { align: 'right' }); y += 6; };
    fila('Total', pesos(c.total), true); fila('Pagado', pesos(c.pagado)); fila('Saldo', pesos(saldo(c)), true);
    if ((c.pagos || []).length) { y += 2; pdf.setFontSize(9).setTextColor(...gris).text('Pagos: ' + c.pagos.map(p => `${p.medio} ${pesos(p.monto)}`).join(' · '), M, y); }
    pdf.setFontSize(8).setTextColor(...gris).text('Documento interno, no válido como boleta ni factura.', W / 2, 268, { align: 'center' });
    pdf.save(`comprobante-${(pac?.nombre || c.cliente || 'venta').replace(/[^\w-]+/g, '_')}-${String(c.fecha).slice(0, 10)}.pdf`);
  }

  // ---------- Caja ----------
  async function vistaCaja(el, r) {
    const { cuentas, productos } = await leer();
    const pestana = r.params.get('t') || 'abiertas';
    const pacientes = new Map();
    const nombre = async c => {
      if (!c.paciente_id) return esc(c.cliente || 'Venta sin ficha');
      if (!pacientes.has(c.paciente_id)) pacientes.set(c.paciente_id, await db().paciente(c.paciente_id).catch(() => null));
      const p = pacientes.get(c.paciente_id); return p ? `${esc(p.nombre)}${p.tutor ? ' · ' + esc(p.tutor.nombre) : ''}` : 'Paciente';
    };
    const hoy = hoyISO();
    const pagosHoy = cuentas.filter(c => c.estado !== 'anulada').flatMap(c => (c.pagos || []).filter(p => fechaISO(new Date(p.fecha)) === hoy).map(p => ({ ...p, cuenta: c })));
    const porMedio = Object.fromEntries(MEDIOS.map(m => [m, 0])); pagosHoy.forEach(p => porMedio[p.medio] = (porMedio[p.medio] || 0) + Number(p.monto));
    const abiertas = cuentas.filter(c => c.estado === 'abierta').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const porCobrar = cuentas.filter(c => c.estado !== 'anulada').reduce((s, c) => s + saldo(c), 0);
    el.innerHTML = `<div class="cabecera"><h1>Caja</h1><div class="fila"><button class="btn" id="nueva">+ Nueva venta</button></div></div>
      <div class="v-kpis"><div class="v-kpi"><span>Ingresos de hoy</span><b>${pesos(pagosHoy.reduce((s, p) => s + Number(p.monto), 0))}</b><small>${pagosHoy.length} pago(s)</small></div>
        <div class="v-kpi"><span>Cuentas abiertas</span><b>${abiertas.length}</b><small>${pesos(abiertas.reduce((s, c) => s + saldo(c), 0))} por cobrar</small></div>
        <div class="v-kpi"><span>Deuda total de clientes</span><b>${pesos(porCobrar)}</b><small>todas las cuentas</small></div>
        <div class="v-kpi"><span>Productos y servicios</span><b>${productos.length}</b><small><a href="#/inventario">ver lista de precios</a></small></div></div>
      <div class="pestanas">${[['abiertas', `Cuentas abiertas (${abiertas.length})`], ['hoy', 'Caja de hoy'], ['historial', 'Historial']]
        .map(([k, t]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div><div id="pest"></div>`;
    const pest = el.querySelector('#pest');
    const listaCuentas = async lista => '<div class="lista">' + ((await Promise.all(lista.map(async c => `<button class="item" data-c="${c.id}" style="text-align:left;cursor:pointer">
        <span class="crece"><b>${await nombre(c)}</b><span class="sutil">${esc(fechaHora(c.fecha))} · ${esc((c.items || []).map(i => i.nombre).slice(0, 3).join(', '))}${(c.items || []).length > 3 ? '…' : ''}</span></span>
        <span style="text-align:right"><b>${pesos(c.total)}</b><br>${c.estado === 'anulada' ? '<span class="chip cancelada">Anulada</span>' : saldo(c) ? `<span class="chip vencida">Debe ${pesos(saldo(c))}</span>` : '<span class="chip confirmada">Pagada</span>'}</span></button>`))).join('')
        || '<p class="vacio">No hay cuentas.</p>') + '</div>';
    const enlazar = lista => pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoCuenta(lista.find(c => c.id === b.dataset.c)));
    const pintar = async k => {
      el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
      history.replaceState(null, '', '#/caja?t=' + k);
      if (k === 'abiertas') { pest.innerHTML = await listaCuentas(abiertas); enlazar(abiertas); }
      else if (k === 'hoy') {
        const cierres = (await db().filas('cierres_caja')).filter(x => x.fecha === hoy);
        pest.innerHTML = `<div class="v-kpis">${MEDIOS.filter(m => porMedio[m] || m === 'Efectivo').map(m => `<div class="v-kpi"><span>${m}</span><b>${pesos(porMedio[m])}</b></div>`).join('')}</div>
          <div class="fila" style="margin:12px 0"><button class="btn" id="cerrar-caja">${cierres.length ? 'Cerrar caja otra vez' : 'Cerrar caja del día'}</button>
          ${cierres.map(x => `<span class="chip ${x.diferencia ? 'vencida' : 'confirmada'}">Cerrada ${esc(fechaHora(x.creado))} · diferencia ${pesos(x.diferencia || 0)}</span>`).join(' ')}</div>
          <h2>Pagos de hoy</h2>` + (await listaCuentas([...new Map(pagosHoy.map(p => [p.cuenta.id, p.cuenta])).values()]));
        enlazar(pagosHoy.map(p => p.cuenta));
        pest.querySelector('#cerrar-caja').onclick = () => dialogo(`<h2>Cierre de caja · ${esc(fechaCorta(hoy))}</h2><form class="grid" id="f-cierre">
          ${MEDIOS.filter(m => porMedio[m]).map(m => `<p class="ancho" style="margin:0">${m}: <b>${pesos(porMedio[m])}</b></p>`).join('') || '<p class="ancho sutil">Sin pagos registrados hoy.</p>'}
          <label>Efectivo contado en caja<input type="number" name="contado" min="0" step="1" value="${porMedio.Efectivo || 0}" required></label>
          <label class="ancho">Nota<input name="nota" placeholder="Opcional"></label>
          <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar cierre</button></div></form>`, d => {
          const f = d.querySelector('#f-cierre');
          f.onsubmit = async e => {
            e.preventDefault(); const v = datosForm(f);
            await intentar(() => db().guardarFila('cierres_caja', { fecha: hoy, esperado: porMedio, contado_efectivo: v.contado, diferencia: Math.round(v.contado - (porMedio.Efectivo || 0)), nota: v.nota }), 'Caja cerrada');
            d.close(); h.mostrar();
          };
        });
      } else {
        const lista = cuentas.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 150);
        pest.innerHTML = await listaCuentas(lista); enlazar(lista);
      }
    };
    el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
    await pintar(pestana);
    el.querySelector('#nueva').onclick = () => dialogoCuenta({ id: nuevoId(), fecha: new Date().toISOString(), estado: 'abierta', items: [], pagos: [], total: 0, pagado: 0 });
  }

  // ---------- Inventario y precios ----------
  async function vistaInventario(el, r) {
    const { productos, movimientos } = await leer();
    const stock = stockPorProducto(movimientos);
    const pestana = r.params.get('t') || 'productos';
    const en60 = fechaISO(new Date(Date.now() + 60 * 864e5)), hoy = hoyISO();
    const bajo = productos.filter(p => p.activo !== false && p.controla_stock && (stock.get(p.id) || 0) <= Number(p.stock_minimo || 0));
    const porVencer = productos.filter(p => p.controla_stock).flatMap(p => lotesDe(p.id, movimientos).filter(l => l.vence && l.vence <= en60).map(l => ({ ...l, p })))
      .sort((a, b) => a.vence.localeCompare(b.vence));
    const valor = productos.filter(p => p.controla_stock).reduce((s, p) => s + Math.max(0, stock.get(p.id) || 0) * Number(p.costo || 0), 0);
    el.innerHTML = `<div class="cabecera"><h1>Inventario y precios</h1><div class="fila">${esAdmin() ? '<button class="btn" id="nuevo">+ Nuevo producto o servicio</button>' : ''}</div></div>
      <div class="v-kpis"><div class="v-kpi"><span>Productos con stock</span><b>${productos.filter(p => p.controla_stock).length}</b><small>valor a costo ${pesos(valor)}</small></div>
        <div class="v-kpi"><span>Servicios con precio</span><b>${productos.filter(p => !p.controla_stock).length}</b></div>
        <div class="v-kpi"><span>Bajo stock mínimo</span><b>${bajo.length}</b><small>para reponer</small></div>
        <div class="v-kpi"><span>Lotes por vencer</span><b>${porVencer.length}</b><small>próximos 60 días</small></div></div>
      <div class="pestanas">${[['productos', 'Productos'], ['servicios', 'Servicios y precios'], ['alertas', `Alertas (${bajo.length + porVencer.length})`], ['movimientos', 'Movimientos']]
        .map(([k, t]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div>
      <input id="filtro" placeholder="Buscar…" style="width:100%;margin-bottom:10px"><div id="pest"></div>`;
    const pest = el.querySelector('#pest'), filtro = el.querySelector('#filtro');
    let actual = pestana;
    const filaProd = p => {
      const s = stock.get(p.id) || 0, baj = p.controla_stock && s <= Number(p.stock_minimo || 0);
      return `<button class="item" data-p="${p.id}" style="text-align:left;cursor:pointer${p.activo === false ? ';opacity:.55' : ''}"><span class="crece"><b>${esc(p.nombre)}</b>
        <span class="sutil">${esc(p.tipo)} · ${esc(p.area)}${p.codigo ? ' · ' + esc(p.codigo) : ''}${esAdmin() && p.costo ? ' · costo ' + pesos(p.costo) : ''}</span></span>
        ${p.controla_stock ? `<span class="chip ${baj ? 'vencida' : ''}">Stock ${cantidadTxt(s)}</span>` : ''}<b style="min-width:80px;text-align:right">${pesos(p.precio)}</b></button>`;
    };
    const pintar = k => {
      actual = k;
      el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
      history.replaceState(null, '', '#/inventario?t=' + k);
      const q = filtro.value.trim().toLowerCase(), pasa = p => !q || [p.nombre, p.area, p.tipo, p.codigo].some(x => String(x || '').toLowerCase().includes(q));
      filtro.hidden = k === 'alertas';
      if (k === 'productos' || k === 'servicios') {
        const lista = productos.filter(p => (k === 'productos') === !!p.controla_stock && pasa(p)).sort((a, b) => a.area.localeCompare(b.area) || a.nombre.localeCompare(b.nombre));
        pest.innerHTML = '<div class="lista">' + (lista.map(filaProd).join('') || `<p class="vacio">${k === 'productos' ? 'Aún no hay productos con stock. Crea vacunas, medicamentos o alimentos y marca "Controlar stock".' : 'Aún no hay servicios. Crea tu lista de precios: consulta, cirugías, exámenes, peluquería…'}</p>`) + '</div>';
      } else if (k === 'alertas') {
        pest.innerHTML = `<h2>Bajo stock mínimo</h2><div class="lista">${bajo.map(filaProd).join('') || '<p class="sutil">Todo en orden.</p>'}</div>
          <h2>Lotes vencidos o por vencer (60 días)</h2><div class="lista">${porVencer.map(l => `<button class="item" data-p="${l.p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(l.p.nombre)}</b>
            <span class="sutil">Lote ${esc(l.lote || 'sin lote')} · quedan ${cantidadTxt(l.cantidad)}</span></span><span class="chip ${l.vence < hoy ? 'vencida' : ''}">${l.vence < hoy ? 'Vencido' : 'Vence'} ${esc(fechaCorta(l.vence))}</span></button>`).join('') || '<p class="sutil">Nada por vencer.</p>'}</div>`;
      } else {
        const nom = new Map(productos.map(p => [p.id, p.nombre]));
        const lista = movimientos.filter(m => !q || String(nom.get(m.producto_id) || '').toLowerCase().includes(q) || String(m.tipo).toLowerCase().includes(q))
          .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200);
        pest.innerHTML = `<div class="v-tabla"><table><thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th>Cantidad</th><th>Lote</th></tr></thead><tbody>
          ${lista.map(m => `<tr><td>${esc(fechaHora(m.fecha))}</td><td data-l="Producto">${esc(nom.get(m.producto_id) || '—')}</td><td data-l="Movimiento">${esc(m.tipo)}${m.nota ? ' · ' + esc(m.nota) : ''}</td>
            <td data-l="Cantidad" style="color:${m.cantidad < 0 ? 'var(--mal)' : 'var(--ok)'}"><b>${m.cantidad > 0 ? '+' : ''}${cantidadTxt(m.cantidad)}</b></td><td data-l="Lote">${esc(m.lote || '')}${m.vence ? ' · vence ' + esc(fechaCorta(m.vence)) : ''}</td></tr>`).join('')
          || '<tr><td colspan="5" class="sutil">Sin movimientos.</td></tr>'}</tbody></table></div>`;
      }
      pest.querySelectorAll('[data-p]').forEach(b => b.onclick = () => dialogoProducto(productos.find(p => p.id === b.dataset.p), movimientos));
    };
    filtro.oninput = () => pintar(actual);
    el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
    pintar(pestana);
    el.querySelector('#nuevo')?.addEventListener('click', () => dialogoProducto({ tipo: pestana === 'servicios' ? 'Servicio' : 'Medicamento', area: pestana === 'servicios' ? 'Consulta' : 'Farmacia', controla_stock: pestana !== 'servicios', activo: true }, movimientos));
  }

  function dialogoProducto(p, movimientos) {
    const nuevo = !p.id, admin = esAdmin();
    const lotes = p.id ? lotesDe(p.id, movimientos) : [];
    const st = p.id ? stockPorProducto(movimientos).get(p.id) || 0 : 0;
    dialogo(`<h2>${nuevo ? 'Nuevo producto o servicio' : esc(p.nombre)}</h2>
      ${!nuevo && p.controla_stock ? `<div class="tarjeta"><b>Stock actual: ${cantidadTxt(st)} ${esc(p.unidad || '')}</b>
        ${lotes.length ? `<p class="sutil" style="margin:6px 0 0">${lotes.map(l => `Lote ${esc(l.lote || 'sin lote')}: ${cantidadTxt(l.cantidad)}${l.vence ? ' (vence ' + esc(fechaCorta(l.vence)) + ')' : ''}`).join(' · ')}</p>` : ''}
        <div class="fila" style="margin-top:8px"><button type="button" class="btn chico" id="entrada">+ Registrar compra o entrada</button><button type="button" class="btn chico sec" id="salida">Ajuste, merma o vencido</button></div></div>` : ''}
      <form class="grid" id="f-prod">
        <label class="ancho">Nombre<input name="nombre" value="${esc(p.nombre)}" required ${admin ? '' : 'readonly'}></label>
        <label>Tipo<select name="tipo" ${admin ? '' : 'disabled'}>${opciones(TIPOS_PRODUCTO, p.tipo)}</select></label>
        <label>Área<select name="area" ${admin ? '' : 'disabled'}>${opciones(AREAS, p.area)}</select></label>
        <label>Precio de venta ($)<input type="number" name="precio" min="0" step="1" value="${esc(p.precio ?? 0)}" required ${admin ? '' : 'readonly'}></label>
        ${admin ? `<label>Costo ($)<input type="number" name="costo" min="0" step="1" value="${esc(p.costo ?? 0)}"></label>` : ''}
        <label>Código o SKU<input name="codigo" value="${esc(p.codigo)}" ${admin ? '' : 'readonly'}></label>
        <label class="check ancho"><input type="checkbox" name="controla_stock" ${p.controla_stock ? 'checked' : ''} ${admin ? '' : 'disabled'}> Controlar stock (productos físicos)</label>
        <label>Unidad<input name="unidad" value="${esc(p.unidad || 'unidad')}" ${admin ? '' : 'readonly'}></label>
        <label>Stock mínimo<input type="number" name="stock_minimo" min="0" step="0.01" value="${esc(p.stock_minimo ?? 0)}" ${admin ? '' : 'readonly'}></label>
        ${!nuevo ? `<label class="check ancho"><input type="checkbox" name="activo" ${p.activo !== false ? 'checked' : ''} ${admin ? '' : 'disabled'}> Activo (aparece al cobrar)</label>` : ''}
        ${nuevo ? `<fieldset class="ancho" id="inicial"><legend>Stock inicial (opcional)</legend><div class="grid">
          <label>Cantidad<input type="number" name="ini_cant" min="0" step="0.01"></label><label>Lote<input name="ini_lote"></label><label>Vence<input type="date" name="ini_vence"></label></div></fieldset>` : ''}
        ${!admin ? '<p class="ancho sutil">Solo el administrador cambia precios y datos. Tú puedes registrar entradas y ajustes de stock.</p>' : ''}
        <div class="acciones">${admin && !nuevo ? '<button type="button" class="btn peligro" id="borrar">Eliminar</button>' : ''}<button type="button" class="btn sec" data-cerrar>Cerrar</button>${admin ? '<button class="btn">Guardar</button>' : ''}</div></form>`, d => {
      const f = d.querySelector('#f-prod');
      const ini = d.querySelector('#inicial'), cs = f.elements.controla_stock;
      if (ini) { const t = () => ini.hidden = !cs.checked; cs.onchange = t; t(); }
      f.onsubmit = async e => {
        e.preventDefault(); if (!admin) return;
        const v = datosForm(f);
        const fila = { nombre: v.nombre, tipo: v.tipo, area: v.area, precio: v.precio || 0, costo: v.costo || 0, codigo: v.codigo, controla_stock: v.controla_stock,
          unidad: v.unidad, stock_minimo: v.stock_minimo || 0, activo: nuevo ? true : v.activo };
        if (p.id) fila.id = p.id;
        const g = await intentar(() => db().guardarFila('productos', fila), 'Guardado');
        if (nuevo && v.controla_stock && v.ini_cant > 0) await db().guardarFila('movimientos', { producto_id: g.id, fecha: new Date().toISOString(), cantidad: v.ini_cant, tipo: 'Compra', lote: v.ini_lote, vence: v.ini_vence, costo_unit: v.costo || null, nota: 'Stock inicial' });
        d.close(); h.mostrar();
      };
      d.querySelector('#borrar')?.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este producto? Si ya se usó en cuentas, mejor desmárcalo como activo.')) return;
        await intentar(() => db().borrar('productos', p.id), 'Eliminado'); d.close(); h.mostrar();
      });
      const mov = entrada => dialogo(`<h2>${entrada ? 'Registrar compra o entrada' : 'Ajuste, merma o vencido'} · ${esc(p.nombre)}</h2><form class="grid" id="f-mov">
        ${entrada ? '' : `<label>Motivo<select name="tipo">${opciones(['Merma', 'Vencido', 'Uso clínico', 'Ajuste'], 'Merma')}</select></label>`}
        <label>Cantidad${entrada ? '' : ' que sale'}<input type="number" name="cantidad" min="0.01" step="0.01" required></label>
        ${entrada ? `<label>Lote<input name="lote"></label><label>Vence<input type="date" name="vence"></label>
          <label>Costo unitario ($)<input type="number" name="costo_unit" min="0" step="1" value="${esc(p.costo || '')}"></label>`
          : lotes.length ? `<label>Lote<select name="lote">${lotes.map(l => `<option value="${esc(l.lote)}">${esc(l.lote || 'Sin lote')} (${cantidadTxt(l.cantidad)})</option>`).join('')}</select></label>` : ''}
        <label class="ancho">Nota<input name="nota" placeholder="${entrada ? 'Proveedor, factura N°…' : 'Detalle'}"></label>
        <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Guardar</button></div></form>`, dd => {
        const fm = dd.querySelector('#f-mov');
        fm.onsubmit = async e => {
          e.preventDefault(); const v = datosForm(fm);
          const cant = entrada ? Math.abs(v.cantidad) : -Math.abs(v.cantidad);
          const vence = entrada ? v.vence : (lotes.find(l => l.lote === (v.lote || ''))?.vence || null);
          await intentar(() => db().guardarFila('movimientos', { producto_id: p.id, fecha: new Date().toISOString(), cantidad: cant, tipo: entrada ? 'Compra' : v.tipo,
            lote: v.lote || null, vence, costo_unit: v.costo_unit || null, nota: v.nota }), 'Stock actualizado');
          if (entrada && admin && v.costo_unit && Number(v.costo_unit) !== Number(p.costo)) await db().guardarFila('productos', { id: p.id, costo: v.costo_unit });
          dd.close(); d.close(); h.mostrar();
        };
      });
      d.querySelector('#entrada')?.addEventListener('click', () => mov(true));
      d.querySelector('#salida')?.addEventListener('click', () => mov(false));
    });
  }

  // ---------- Panel gerencial ----------
  async function vistaPanel(el, r) {
    if (!esAdmin()) { el.innerHTML = '<p class="vacio">El panel gerencial es solo para el administrador de la clínica.</p>'; return; }
    const base = r.params.get('m') ? new Date(r.params.get('m') + '-01T12:00') : new Date();
    const ini = new Date(base.getFullYear(), base.getMonth(), 1), fin = new Date(base.getFullYear(), base.getMonth() + 1, 1);
    const iniAnt = new Date(base.getFullYear(), base.getMonth() - 1, 1);
    const mesTxt = d => d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
    const clave = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const [{ productos, movimientos, cuentas }, consultas, citas] = await Promise.all([leer(), db().filas('consultas'), db().citas(iniAnt, fin)]);
    const entre = (f, a, b) => { const t = new Date(f); return t >= a && t < b; };
    const validas = cuentas.filter(c => c.estado !== 'anulada');
    const pagos = validas.flatMap(c => (c.pagos || []).map(p => ({ ...p, c })));
    const ingresos = (a, b) => pagos.filter(p => entre(p.fecha, a, b)).reduce((s, p) => s + Number(p.monto), 0);
    const ing = ingresos(ini, fin), ingAnt = ingresos(iniAnt, ini);
    const delMes = validas.filter(c => entre(c.fecha, ini, fin));
    const ventas = delMes.reduce((s, c) => s + Number(c.total), 0);
    const items = delMes.flatMap(c => c.items || []);
    const costo = items.reduce((s, i) => s + Number(i.costo || productos.find(p => p.id === i.producto_id)?.costo || 0) * Number(i.cantidad || 0), 0);
    const deuda = validas.reduce((s, c) => s + saldo(c), 0);
    const consMes = consultas.filter(c => entre(c.fecha, ini, fin));
    const citasMes = citas.filter(c => entre(c.inicio, ini, fin));
    const atendidas = citasMes.filter(c => c.estado === 'atendida').length, faltas = citasMes.filter(c => c.estado === 'no_asistio').length;
    const varPct = ingAnt ? Math.round((ing - ingAnt) / ingAnt * 100) : null;
    // Últimos 6 meses
    const meses = [...Array(6)].map((_, i) => new Date(base.getFullYear(), base.getMonth() - 5 + i, 1));
    const serie = meses.map(m => ingresos(m, new Date(m.getFullYear(), m.getMonth() + 1, 1)));
    const maxS = Math.max(...serie, 1);
    // Por área y por profesional
    const sumaPor = (lista, k) => { const m = new Map(); lista.forEach(i => m.set(k(i) || '—', (m.get(k(i) || '—') || 0) + totalItem(i))); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const porArea = sumaPor(items, i => i.area), porVet = sumaPor(items, i => equipo().find(p => p.id === i.veterinario_id)?.nombre || 'Sin asignar');
    const top = sumaPor(items, i => i.nombre).slice(0, 6);
    const barrasH = lista => { const tot = lista.reduce((s, x) => s + x[1], 0) || 1; return lista.map(([k, v]) => `<div class="barra-h"><span>${esc(k)}</span><i style="width:${Math.max(2, v / tot * 100)}%"></i><b>${pesos(v)} · ${Math.round(v / tot * 100)}%</b></div>`).join('') || '<p class="sutil">Sin ventas en el período.</p>'; };
    // Alertas
    const stock = stockPorProducto(movimientos), hoy = hoyISO(), en60 = fechaISO(new Date(Date.now() + 60 * 864e5));
    const bajo = productos.filter(p => p.activo !== false && p.controla_stock && (stock.get(p.id) || 0) <= Number(p.stock_minimo || 0));
    const vencen = productos.filter(p => p.controla_stock).flatMap(p => lotesDe(p.id, movimientos).filter(l => l.vence && l.vence <= en60));
    const morosas = validas.filter(c => saldo(c) > 0 && new Date(c.fecha) < new Date(Date.now() - 7 * 864e5));
    const cobradas = new Set(cuentas.flatMap(c => (c.items || []).map(i => i.consulta_id)).filter(Boolean));
    const sinCobro = consMes.filter(c => !cobradas.has(c.id));
    const ant = clave(new Date(base.getFullYear(), base.getMonth() - 1, 1)), sig = clave(new Date(base.getFullYear(), base.getMonth() + 1, 1));
    el.innerHTML = `<div class="cabecera"><h1>Panel gerencial</h1><div class="fila"><a class="btn sec" href="#/panel?m=${ant}">‹</a><b style="min-width:150px;text-align:center">${esc(mesTxt(ini))}</b><a class="btn sec" href="#/panel?m=${sig}">›</a></div></div>
      <div class="v-kpis">
        <div class="v-kpi"><span>Ingresos del mes</span><b>${pesos(ing)}</b><small>${varPct == null ? 'sin datos del mes anterior' : `${varPct >= 0 ? '+' : ''}${varPct}% vs mes anterior`}</small></div>
        <div class="v-kpi"><span>Ventas del mes</span><b>${pesos(ventas)}</b><small>${delMes.length} cuentas · ticket promedio ${pesos(delMes.length ? ventas / delMes.length : 0)}</small></div>
        <div class="v-kpi"><span>Margen bruto estimado</span><b>${ventas ? Math.round((ventas - costo) / ventas * 100) : 0}%</b><small>${pesos(ventas - costo)} sobre costo registrado</small></div>
        <div class="v-kpi"><span>Por cobrar</span><b>${pesos(deuda)}</b><small>${validas.filter(c => saldo(c)).length} cuentas con saldo</small></div>
        <div class="v-kpi"><span>Consultas</span><b>${consMes.length}</b><small>${new Set(consMes.map(c => c.paciente_id)).size} pacientes atendidos</small></div>
        <div class="v-kpi"><span>Citas del mes</span><b>${citasMes.length}</b><small>${atendidas + faltas ? Math.round(faltas / (atendidas + faltas) * 100) : 0}% no asistió</small></div>
        <div class="v-kpi"><span>Bajo stock</span><b>${bajo.length}</b><small><a href="#/inventario?t=alertas">ver productos</a></small></div>
        <div class="v-kpi"><span>Lotes por vencer</span><b>${vencen.length}</b><small>próximos 60 días</small></div></div>
      <div class="v-fila"><div class="tarjeta"><h2>Ingresos de los últimos 6 meses</h2><div class="v-barras">${meses.map((m, i) => `<div><span class="v-valor">${corto(serie[i])}</span><i style="height:${Math.max(2, serie[i] / maxS * 130)}px"></i>${esc(m.toLocaleDateString('es-CL', { month: 'short' }))}</div>`).join('')}</div></div>
        <div class="tarjeta v-alertas"><h2>Alertas de administración</h2>
          ${bajo.length ? `<p>📦 <a href="#/inventario?t=alertas">${bajo.length} producto(s)</a> requieren reposición.</p>` : ''}
          ${vencen.length ? `<p>⏳ ${vencen.length} lote(s) vencidos o por vencer en 60 días.</p>` : ''}
          ${morosas.length ? `<p>💳 <a href="#/caja?t=abiertas">${pesos(morosas.reduce((s, c) => s + saldo(c), 0))}</a> en cuentas con más de 7 días sin pagar.</p>` : ''}
          ${sinCobro.length ? `<p>🩺 ${sinCobro.length} consulta(s) del mes sin cobro registrado en caja.</p>` : ''}
          ${!bajo.length && !vencen.length && !morosas.length && !sinCobro.length ? '<p class="sutil">Todo en orden.</p>' : ''}</div></div>
      <div class="v-fila"><div class="tarjeta"><h2>Ventas por servicio</h2>${barrasH(porArea)}</div><div class="tarjeta"><h2>Ventas por profesional</h2>${barrasH(porVet)}</div></div>
      <div class="tarjeta" style="margin-top:12px"><h2>Lo más vendido</h2>${barrasH(top)}</div>
      <p class="sutil">Ingresos = pagos recibidos. Ventas = total cobrado en cuentas del mes (pagadas o no). El margen usa el costo registrado en Inventario y precios.</p>`;
  }

  return { vistaCaja, vistaInventario, vistaPanel, dialogoCuenta, cuentaDe, cobrar, usar, saldoPaciente, leer, lotesDe, stockPorProducto };
}
