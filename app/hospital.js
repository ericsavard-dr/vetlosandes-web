// Clínica especializada: hospitalización y UCI (indicaciones, controles con alertas), cirugías (pabellón, anestesia,
// consentimiento firmado por el tutor) y exámenes de laboratorio e imagenología (resultados con valores de referencia y archivos).
// Se guarda con db.filas / db.guardarFila; cobra a través de gestion.cobrar.

export const AREAS_HOSP = ['Hospitalización', 'UCI'];
export const ESTADOS_CIRUGIA = { programada: 'Programada', en_curso: 'En curso', realizada: 'Realizada', cancelada: 'Cancelada' };
export const ESTADOS_EXAMEN = { solicitado: 'Solicitado', en_proceso: 'En proceso', listo: 'Listo' };
const MUCOSAS = ['Rosadas', 'Pálidas', 'Congestivas', 'Ictéricas', 'Cianóticas'];
const CHECK_PREOP = [['ayuno', 'Ayuno cumplido'], ['examenes', 'Exámenes preoperatorios revisados'], ['consentimiento', 'Consentimiento firmado'], ['via', 'Vía venosa'], ['peso', 'Peso actualizado']];

// Rangos de control por especie (referenciales).
const NORMALES = {
  Perro: { temp: [37.5, 39.2], fc: [60, 160], fr: [10, 30], glucosa: [70, 150], pas: [90, 160] },
  Gato: { temp: [37.8, 39.2], fc: [140, 220], fr: [20, 30], glucosa: [70, 160], pas: [100, 160] }
};
const normalDe = especie => NORMALES[especie] || NORMALES.Perro;
export function alertasControl(r, especie) {
  const n = normalDe(especie), out = [];
  const fuera = (k, et, u) => { const v = Number(r[k]); if (r[k] != null && r[k] !== '' && n[k] && (v < n[k][0] || v > n[k][1])) out.push(`${et} ${v}${u} (${v < n[k][0] ? 'baja' : 'alta'})`); };
  fuera('temp', 'Temp.', '°C'); fuera('fc', 'FC', ''); fuera('fr', 'FR', ''); fuera('glucosa', 'Glucosa', ''); fuera('pas', 'PAS', '');
  if (Number(r.dolor) >= 4) out.push(`Dolor ${r.dolor}/10`);
  if (r.mucosas && r.mucosas !== 'Rosadas') out.push(`Mucosas ${r.mucosas.toLowerCase()}`);
  if (Number(r.tllc) > 2) out.push(`TLLC ${r.tllc}s`);
  return out;
}

// Plantillas de exámenes con valores de referencia (perro / gato). Referenciales: ajustar a cada laboratorio.
const R = (parametro, unidad, perro, gato) => ({ parametro, unidad, perro, gato });
export const PLANTILLAS = {
  Hemograma: [R('Hematocrito', '%', [37, 55], [30, 45]), R('Hemoglobina', 'g/dL', [12, 18], [9, 15]), R('Eritrocitos', '×10⁶/µL', [5.5, 8.5], [5, 10]),
    R('Leucocitos', '×10³/µL', [6, 17], [5.5, 19.5]), R('Neutrófilos', '×10³/µL', [3, 11.5], [2.5, 12.5]), R('Linfocitos', '×10³/µL', [1, 4.8], [1.5, 7]),
    R('Monocitos', '×10³/µL', [0.15, 1.35], [0, 0.85]), R('Eosinófilos', '×10³/µL', [0.1, 1.25], [0, 1.5]), R('Plaquetas', '×10³/µL', [200, 500], [300, 800])],
  'Perfil bioquímico': [R('Glucosa', 'mg/dL', [70, 143], [74, 159]), R('BUN', 'mg/dL', [7, 27], [16, 36]), R('Creatinina', 'mg/dL', [0.5, 1.8], [0.8, 2.4]),
    R('ALT', 'U/L', [10, 125], [12, 130]), R('Fosfatasa alcalina', 'U/L', [23, 212], [14, 111]), R('Proteínas totales', 'g/dL', [5.2, 8.2], [5.7, 8.9]),
    R('Albúmina', 'g/dL', [2.3, 4], [2.2, 4]), R('Colesterol', 'mg/dL', [110, 320], [65, 225]), R('Bilirrubina total', 'mg/dL', [0, 0.9], [0, 0.9])],
  'Perfil renal': [R('BUN', 'mg/dL', [7, 27], [16, 36]), R('Creatinina', 'mg/dL', [0.5, 1.8], [0.8, 2.4]), R('Fósforo', 'mg/dL', [2.5, 6.8], [3.1, 7.5]), R('SDMA', 'µg/dL', [0, 14], [0, 14])],
  'Perfil hepático': [R('ALT', 'U/L', [10, 125], [12, 130]), R('Fosfatasa alcalina', 'U/L', [23, 212], [14, 111]), R('GGT', 'U/L', [0, 11], [0, 4]),
    R('Bilirrubina total', 'mg/dL', [0, 0.9], [0, 0.9]), R('Albúmina', 'g/dL', [2.3, 4], [2.2, 4])],
  Urianálisis: [R('Densidad', '', [1.015, 1.045], [1.035, 1.06]), R('pH', '', [5.5, 7.5], [6, 7.5]), R('Proteínas', '', null, null), R('Glucosa', '', null, null), R('Sedimento', '', null, null)],
  'T4 total': [R('T4 total', 'µg/dL', [1, 4], [0.8, 4.7])],
  Coproparasitario: [R('Resultado', '', null, null)]
};
export const EXAMENES_IMAGEN = ['Radiografía', 'Ecografía abdominal', 'Ecocardiografía', 'Electrocardiograma', 'Tomografía', 'Otro'];
const fueraDeRango = r => { const v = Number(String(r.valor).replace(',', '.')); return r.min != null && r.max != null && r.valor !== '' && r.valor != null && !isNaN(v) && (v < r.min || v > r.max); };

const nuevoId = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
const dias = (a, b) => Math.max(1, Math.ceil((new Date(b || Date.now()) - new Date(a)) / 864e5));

export function crearHospital(h) {
  const { esc, dialogo, avisar, intentar, datosForm, fechaISO, fechaCorta, fechaHora, opciones, gestion } = h;
  const db = () => h.db, yo = () => h.yo, equipo = () => h.equipo || [];
  const nombreVet = id => equipo().find(x => x.id === id)?.nombre || '';
  const vets = () => equipo().filter(p => p.activo && p.rol !== 'recepcion');
  const ahoraLocal = (d = new Date()) => `${fechaISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const horaTxt = s => new Date(s).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  const pacienteDe = id => db().paciente(id).catch(() => null);

  // ¿Qué tratamientos tocan ahora? Próxima dosis = última administración (o inicio) + cada X horas.
  const proxima = (ind, registros) => {
    const ult = registros.filter(r => r.indicacion_id === ind.id).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (!ind.cada_horas) return ult ? null : new Date(ind.desde || Date.now());
    return new Date(new Date(ult ? ult.fecha : ind.desde || Date.now()).getTime() + (ult ? ind.cada_horas * 36e5 : 0));
  };
  const pendientesAhora = hz => (hz.indicaciones || []).filter(i => !i.suspendida).filter(i => { const p = proxima(i, hz.registros || []); return p && p <= new Date(); });

  async function cobrarServicio(paciente, areaBusca, nombreBusca, cantidad, extra = {}) {
    const ps = (await db().filas('productos')).filter(p => p.activo !== false && !p.controla_stock);
    const p = ps.find(x => nombreBusca.test(x.nombre)) || ps.find(x => x.area === areaBusca);
    if (!p) { avisar(`Crea primero el servicio en Inventario y precios (área ${areaBusca}).`, true); return false; }
    await gestion.cobrar(paciente, [{ producto_id: p.id, cantidad, ...extra }]);
    avisar(`${p.nombre} × ${cantidad} cargado a la cuenta`); return true;
  }

  // ---------- Vista principal ----------
  async function vistaHospital(el, r) {
    const [hosp, cir, exa] = await Promise.all(['hospitalizaciones', 'cirugias', 'examenes'].map(t => db().filas(t)));
    const internados = hosp.filter(x => x.estado === 'internado').sort((a, b) => (a.area === 'UCI' ? -1 : 1) - (b.area === 'UCI' ? -1 : 1) || a.ingreso.localeCompare(b.ingreso));
    const proximas = cir.filter(c => ['programada', 'en_curso'].includes(c.estado)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const pendExa = exa.filter(e => e.estado !== 'listo').sort((a, b) => a.fecha.localeCompare(b.fecha));
    const pestana = r.params.get('t') || 'internados';
    const pacs = new Map(await Promise.all([...new Set([...internados, ...proximas, ...pendExa, ...cir.slice(-40)].map(x => x.paciente_id))].map(async id => [id, await pacienteDe(id)])));
    const nom = id => { const p = pacs.get(id); return p ? `${esc(p.nombre)} <span class="sutil">· ${esc(p.especie)}${p.tutor ? ' · ' + esc(p.tutor.nombre) : ''}</span>` : 'Paciente'; };
    el.innerHTML = `<div class="cabecera"><h1>Hospital</h1><div class="fila"><button class="btn sec" id="n-exa">+ Examen</button><button class="btn sec" id="n-cir">+ Cirugía</button><button class="btn" id="n-hosp">+ Internar paciente</button></div></div>
      <div class="v-kpis"><div class="v-kpi"><span>Hospitalizados</span><b>${internados.filter(x => x.area !== 'UCI').length}</b></div>
        <div class="v-kpi"><span>En UCI</span><b>${internados.filter(x => x.area === 'UCI').length}</b></div>
        <div class="v-kpi"><span>Cirugías programadas</span><b>${proximas.length}</b><small>${proximas[0] ? 'próxima ' + esc(fechaHora(proximas[0].fecha)) : ''}</small></div>
        <div class="v-kpi"><span>Exámenes pendientes</span><b>${pendExa.length}</b></div></div>
      <div class="pestanas">${[['internados', `Internados (${internados.length})`], ['cirugias', 'Cirugías'], ['examenes', `Exámenes pendientes (${pendExa.length})`], ['altas', 'Altas recientes']]
        .map(([k, t]) => `<button data-t="${k}" class="${k === pestana ? 'activo' : ''}">${t}</button>`).join('')}</div><div id="pest"></div>`;
    const pest = el.querySelector('#pest');
    const tarjetaHosp = x => {
      const ult = (x.registros || []).filter(r => r.tipo === 'Control').sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
      const p = pacs.get(x.paciente_id), al = ult ? alertasControl(ult, p?.especie) : [], pend = pendientesAhora(x);
      return `<button class="item hosp ${x.area === 'UCI' ? 'uci' : ''}" data-h="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${nom(x.paciente_id)}</b>
        <span class="sutil">${esc(x.area)}${x.cama ? ' · ' + esc(x.cama) : ''} · día ${dias(x.ingreso)} · ${esc(x.motivo || '')}</span>
        ${ult ? `<span class="sutil">Último control ${esc(horaTxt(ult.fecha))}: ${[ult.temp && ult.temp + '°C', ult.fc && 'FC ' + ult.fc, ult.fr && 'FR ' + ult.fr, ult.dolor != null && ult.dolor !== '' && 'dolor ' + ult.dolor + '/10'].filter(Boolean).join(' · ')}</span>` : '<span class="sutil">Sin controles aún</span>'}
        ${al.length ? `<span>${al.map(a => `<span class="chip vencida">${esc(a)}</span>`).join(' ')}</span>` : ''}</span>
        ${pend.length ? `<span class="chip vencida">${pend.length} tratamiento(s) ahora</span>` : '<span class="chip confirmada">Al día</span>'}</button>`;
    };
    const pintar = k => {
      el.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activo', b.dataset.t === k));
      history.replaceState(null, '', '#/hospital?t=' + k);
      if (k === 'internados') pest.innerHTML = `<div class="lista">${internados.map(tarjetaHosp).join('') || '<p class="vacio">No hay pacientes internados.</p>'}</div>`;
      else if (k === 'altas') pest.innerHTML = `<div class="lista">${hosp.filter(x => x.estado !== 'internado').sort((a, b) => String(b.alta).localeCompare(String(a.alta))).slice(0, 40).map(x => `<button class="item" data-h="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${nom(x.paciente_id)}</b><span class="sutil">${esc(x.area)} · ${esc(fechaCorta(x.ingreso))} al ${esc(fechaCorta(x.alta))} · ${dias(x.ingreso, x.alta)} día(s)</span></span><span class="chip ${x.estado === 'fallecido' ? 'cancelada' : 'atendida'}">${x.estado === 'fallecido' ? 'Fallecido' : 'Alta'}</span></button>`).join('') || '<p class="vacio">Sin altas.</p>'}</div>`;
      else if (k === 'cirugias') {
        const lista = [...proximas, ...cir.filter(c => !['programada', 'en_curso'].includes(c.estado)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 30)];
        pest.innerHTML = `<div class="lista">${lista.map(c => `<button class="item" data-c="${c.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(c.procedimiento)}</b>
          <span class="sutil">${nom(c.paciente_id)}</span><span class="sutil">${esc(fechaHora(c.fecha))} · ${esc(nombreVet(c.cirujano_id))}${c.asa ? ' · ASA ' + esc(c.asa) : ''}</span></span>
          ${c.consentimiento?.firma_img ? '<span class="chip confirmada">Consentimiento ✓</span>' : c.estado === 'programada' ? '<span class="chip vencida">Falta consentimiento</span>' : ''}
          <span class="chip ${c.estado === 'realizada' ? 'atendida' : c.estado === 'cancelada' ? 'cancelada' : ''}">${ESTADOS_CIRUGIA[c.estado]}</span></button>`).join('') || '<p class="vacio">Sin cirugías.</p>'}</div>`;
      } else pest.innerHTML = `<div class="lista">${pendExa.map(e => `<button class="item" data-e="${e.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(e.examen)}</b><span class="sutil">${nom(e.paciente_id)}</span><span class="sutil">${esc(fechaCorta(e.fecha))}${e.laboratorio ? ' · ' + esc(e.laboratorio) : ''}</span></span><span class="chip">${ESTADOS_EXAMEN[e.estado]}</span></button>`).join('') || '<p class="vacio">No hay exámenes pendientes.</p>'}</div>`;
      pest.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => dialogoHosp(hosp.find(x => x.id === b.dataset.h), pacs.get(hosp.find(x => x.id === b.dataset.h).paciente_id)));
      pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoCirugia(cir.find(x => x.id === b.dataset.c), pacs.get(cir.find(x => x.id === b.dataset.c).paciente_id)));
      pest.querySelectorAll('[data-e]').forEach(b => b.onclick = () => dialogoExamen(exa.find(x => x.id === b.dataset.e), pacs.get(exa.find(x => x.id === b.dataset.e).paciente_id)));
    };
    el.querySelectorAll('.pestanas button').forEach(b => b.onclick = () => pintar(b.dataset.t));
    pintar(pestana);
    el.querySelector('#n-hosp').onclick = () => elegirPaciente(p => dialogoHosp(null, p));
    el.querySelector('#n-cir').onclick = () => elegirPaciente(p => dialogoCirugia(null, p));
    el.querySelector('#n-exa').onclick = () => elegirPaciente(p => dialogoExamen(null, p));
  }

  function elegirPaciente(sigue) {
    dialogo(`<h2>Elegir paciente</h2><input id="bp" placeholder="Nombre de la mascota, tutor, RUT o teléfono" style="width:100%" autocomplete="off"><div id="rp" class="lista" style="margin-top:8px"></div>
      <div class="acciones" style="margin-top:10px"><button type="button" class="btn sec" data-cerrar>Cancelar</button></div>`, d => {
      const i = d.querySelector('#bp'), res = d.querySelector('#rp');
      const buscar = async () => {
        const ps = (await db().buscarPacientes(i.value.trim())).filter(p => !p.fallecido).slice(0, 8);
        res.innerHTML = ps.map(p => `<button type="button" class="item" data-p="${p.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(p.nombre)} <span class="sutil">· ${esc(p.especie)}</span></b><span class="sutil">${esc(p.tutor?.nombre || '')}</span></span></button>`).join('') || '<p class="sutil">Sin resultados.</p>';
        res.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { d.close(); sigue(ps.find(p => p.id === b.dataset.p)); });
      };
      i.oninput = buscar; buscar(); setTimeout(() => i.focus(), 50);
    });
  }

  // ---------- Hospitalización / UCI ----------
  function dialogoHosp(hz, paciente) {
    if (!hz) {
      return dialogo(`<h2>Internar a ${esc(paciente.nombre)}</h2><form class="grid" id="f-int">
        <label>Área<select name="area">${opciones(AREAS_HOSP, 'Hospitalización')}</select></label>
        <label>Jaula o cama<input name="cama" placeholder="Ej: Jaula 3"></label>
        <label>Ingreso<input type="datetime-local" name="ingreso" value="${ahoraLocal()}" required></label>
        <label>Veterinario a cargo<select name="veterinario_id">${vets().map(v => `<option value="${v.id}"${v.id === yo()?.id ? ' selected' : ''}>${esc(v.nombre)}</option>`).join('')}</select></label>
        <label class="ancho">Motivo de ingreso<input name="motivo" required></label>
        <label class="ancho">Diagnóstico presuntivo<textarea name="diagnostico"></textarea></label>
        <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Internar</button></div></form>`, d => {
        const f = d.querySelector('#f-int');
        f.onsubmit = async e => {
          e.preventDefault(); const v = datosForm(f);
          const g = await intentar(() => db().guardarFila('hospitalizaciones', { ...v, paciente_id: paciente.id, ingreso: new Date(v.ingreso).toISOString(), estado: 'internado', indicaciones: [], registros: [], dias_cobrados: 0 }), 'Paciente internado');
          d.close(); dialogoHosp(g, paciente);
        };
      });
    }
    let x = JSON.parse(JSON.stringify(hz));
    const d = dialogo('<div id="hz"></div>');
    const caja = d.querySelector('#hz');
    const guardar = async (msg) => { x = await intentar(() => db().guardarFila('hospitalizaciones', x), msg); pintar(); };
    const pintar = () => {
      const regs = (x.registros || []).slice().sort((a, b) => b.fecha.localeCompare(a.fecha));
      const controles = regs.filter(r => r.tipo === 'Control');
      const activo = x.estado === 'internado';
      const n = normalDe(paciente?.especie);
      caja.innerHTML = `<div class="fila"><h2 class="crece" style="margin:0">${esc(paciente?.nombre || '')} · ${esc(x.area)}${x.cama ? ' · ' + esc(x.cama) : ''}</h2>
          <span class="chip ${x.area === 'UCI' ? 'vencida' : ''}">${activo ? `Día ${dias(x.ingreso)}` : x.estado === 'fallecido' ? 'Fallecido' : 'Alta ' + esc(fechaCorta(x.alta))}</span></div>
        <p class="sutil" style="margin:4px 0 8px">Ingreso ${esc(fechaHora(x.ingreso))} · ${esc(nombreVet(x.veterinario_id))} · ${esc(x.motivo || '')}${x.diagnostico ? ' · ' + esc(x.diagnostico) : ''}</p>
        <h3>Tratamientos indicados</h3>
        <div class="lista">${(x.indicaciones || []).map(i => {
          const p = proxima(i, regs), toca = activo && !i.suspendida && p && p <= new Date();
          return `<div class="item ${toca ? 'toca' : ''}"><span class="crece"><b>${esc(i.tratamiento)}${i.dosis ? ' · ' + esc(i.dosis) : ''}</b>
            <span class="sutil">${esc(i.via || '')}${i.cada_horas ? ` · cada ${i.cada_horas} h` : ' · dosis única'}${i.suspendida ? ' · suspendido' : p ? ` · próxima ${esc(fechaHora(p))}` : ' · completado'}</span></span>
            ${activo && !i.suspendida ? `<button class="btn chico ${toca ? '' : 'sec'}" data-adm="${i.id}">Administrar</button><button class="btn chico sec" data-sus="${i.id}">Suspender</button>` : ''}</div>`;
        }).join('') || '<p class="sutil">Sin tratamientos indicados.</p>'}</div>
        ${activo ? `<form class="fila mini-form" id="f-ind"><input name="tratamiento" placeholder="Tratamiento" required><input name="dosis" placeholder="Dosis" style="max-width:120px">
          <select name="via">${opciones(['IV', 'SC', 'IM', 'VO', 'Tópica', 'Otra'], 'IV')}</select><input type="number" name="cada_horas" placeholder="Cada (h)" min="0" step="0.5" style="max-width:100px"><button class="btn chico">Indicar</button></form>` : ''}
        <h3>Controles (signos vitales)</h3>
        ${activo ? `<form class="grid mini-grid" id="f-ctl">
          <label>Temp. °C<input type="number" name="temp" step="0.1" min="30" max="45"></label><label>FC<input type="number" name="fc" min="0"></label><label>FR<input type="number" name="fr" min="0"></label>
          <label>Dolor 0-10<input type="number" name="dolor" min="0" max="10"></label><label>Mucosas<select name="mucosas"><option></option>${opciones(MUCOSAS)}</select></label><label>TLLC (s)<input type="number" name="tllc" step="0.5" min="0"></label>
          <label>Glucosa<input type="number" name="glucosa" min="0"></label><label>PAS mmHg<input type="number" name="pas" min="0"></label><label>SpO₂ %<input type="number" name="spo2" min="0" max="100"></label>
          <label class="ancho">Nota<input name="nota" placeholder="Estado general, orina, heces, apetito…"></label>
          <div class="acciones"><button class="btn chico">Registrar control</button></div></form>` : ''}
        <p class="sutil">Normal para ${esc(paciente?.especie || 'perro').toLowerCase()}: T° ${n.temp.join('–')} · FC ${n.fc.join('–')} · FR ${n.fr.join('–')}</p>
        <div class="v-tabla"><table><thead><tr><th>Hora</th><th>T°</th><th>FC</th><th>FR</th><th>Dolor</th><th>Mucosas</th><th>Otros</th><th>Nota</th></tr></thead><tbody>
          ${controles.slice(0, 30).map(r => { const al = alertasControl(r, paciente?.especie); const m = k => al.some(a => a.toLowerCase().startsWith(k)) ? ' class="malo"' : '';
            return `<tr><td>${esc(fechaHora(r.fecha))}<br><span class="sutil">${esc(nombreVet(r.por))}</span></td><td data-l="T°"${m('temp')}>${esc(r.temp ?? '')}</td><td data-l="FC"${m('fc')}>${esc(r.fc ?? '')}</td><td data-l="FR"${m('fr')}>${esc(r.fr ?? '')}</td>
              <td data-l="Dolor"${m('dolor')}>${esc(r.dolor ?? '')}</td><td data-l="Mucosas"${m('mucosas')}>${esc(r.mucosas || '')}</td><td data-l="Otros">${[r.tllc && 'TLLC ' + r.tllc, r.glucosa && 'Glu ' + r.glucosa, r.pas && 'PAS ' + r.pas, r.spo2 && 'SpO₂ ' + r.spo2].filter(Boolean).map(esc).join(' · ')}</td><td data-l="Nota">${esc(r.nota || '')}</td></tr>`; }).join('')
            || '<tr><td colspan="8" class="sutil">Sin controles.</td></tr>'}</tbody></table></div>
        <h3>Bitácora</h3>
        ${activo ? `<form class="fila mini-form" id="f-nota"><select name="tipo">${opciones(['Alimentación', 'Nota', 'Procedimiento', 'Aviso al tutor'], 'Nota')}</select><input name="nota" placeholder="Detalle" class="crece" required><button class="btn chico">Agregar</button></form>` : ''}
        <ul class="bitacora">${regs.filter(r => r.tipo !== 'Control').slice(0, 40).map(r => `<li><b>${esc(horaTxt(r.fecha))}</b> <span class="sutil">${esc(fechaCorta(r.fecha))}</span> · ${esc(r.tipo)}: ${esc(r.nota || r.texto || '')} <span class="sutil">· ${esc(nombreVet(r.por))}</span></li>`).join('') || '<li class="sutil">Sin registros.</li>'}</ul>
        ${x.indicaciones_alta ? `<p><b>Indicaciones de alta:</b> ${esc(x.indicaciones_alta)}</p>` : ''}
        <div class="acciones" style="margin-top:12px">
          ${activo ? `<button type="button" class="btn sec" id="mover">${x.area === 'UCI' ? 'Pasar a hospitalización' : 'Pasar a UCI'}</button>
            <button type="button" class="btn sec" id="cobrar-dias">Cobrar días (${Math.max(0, dias(x.ingreso) - (x.dias_cobrados || 0))} pendientes)</button>
            <button type="button" class="btn" id="alta">Dar de alta</button>` : ''}
          <button type="button" class="btn sec" data-cerrar>Cerrar</button></div>`;
      caja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => d.close());
      const reg = r => { x.registros = [...(x.registros || []), { id: nuevoId(), fecha: new Date().toISOString(), por: yo()?.id || null, ...r }]; };
      caja.querySelectorAll('[data-adm]').forEach(b => b.onclick = async () => { const i = x.indicaciones.find(k => k.id === b.dataset.adm); reg({ tipo: 'Tratamiento', indicacion_id: i.id, nota: `${i.tratamiento} ${i.dosis || ''} ${i.via || ''}`.trim() }); await guardar('Tratamiento registrado'); });
      caja.querySelectorAll('[data-sus]').forEach(b => b.onclick = async () => { const i = x.indicaciones.find(k => k.id === b.dataset.sus); i.suspendida = true; reg({ tipo: 'Nota', nota: 'Suspendido: ' + i.tratamiento }); await guardar('Tratamiento suspendido'); });
      const fi = caja.querySelector('#f-ind'); if (fi) fi.onsubmit = async e => { e.preventDefault(); const v = datosForm(fi); x.indicaciones = [...(x.indicaciones || []), { id: nuevoId(), ...v, cada_horas: v.cada_horas || null, desde: new Date().toISOString(), por: yo()?.id }]; await guardar('Tratamiento indicado'); };
      const fc = caja.querySelector('#f-ctl'); if (fc) fc.onsubmit = async e => {
        e.preventDefault(); const v = datosForm(fc);
        if (!Object.entries(v).some(([, y]) => y != null && y !== '')) return avisar('Completa al menos un dato', true);
        reg({ tipo: 'Control', ...v }); await guardar('Control registrado');
        const al = alertasControl(v, paciente?.especie); if (al.length) avisar('Atención: ' + al.join(', '), true);
      };
      const fn = caja.querySelector('#f-nota'); if (fn) fn.onsubmit = async e => { e.preventDefault(); const v = datosForm(fn); reg({ tipo: v.tipo, nota: v.nota }); await guardar('Agregado'); };
      caja.querySelector('#mover')?.addEventListener('click', async () => { const a = x.area; x.area = a === 'UCI' ? 'Hospitalización' : 'UCI'; reg({ tipo: 'Nota', nota: `Traslado de ${a} a ${x.area}` }); await guardar('Paciente trasladado'); });
      caja.querySelector('#cobrar-dias')?.addEventListener('click', async () => {
        const n = Math.max(0, dias(x.ingreso) - (x.dias_cobrados || 0)); if (!n) return avisar('No hay días pendientes de cobro');
        if (await cobrarServicio(paciente, 'Hospitalización', x.area === 'UCI' ? /uci|intensiv/i : /hospitaliz/i, n)) { x.dias_cobrados = (x.dias_cobrados || 0) + n; await guardar('Días cobrados'); }
      });
      caja.querySelector('#alta')?.addEventListener('click', () => dialogo(`<h2>Alta de ${esc(paciente?.nombre || '')}</h2><form class="grid" id="f-alta">
        <label>Tipo de egreso<select name="estado"><option value="alta">Alta médica</option><option value="fallecido">Fallecimiento</option></select></label>
        <label>Fecha y hora<input type="datetime-local" name="alta" value="${ahoraLocal()}" required></label>
        <label class="ancho">Indicaciones para la casa<textarea name="indicaciones_alta"></textarea></label>
        <label class="check ancho"><input type="checkbox" name="cobrar" checked> Cobrar los días pendientes (${Math.max(0, dias(x.ingreso) - (x.dias_cobrados || 0))})</label>
        <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Confirmar</button></div></form>`, dd => {
        const f = dd.querySelector('#f-alta');
        f.onsubmit = async e => {
          e.preventDefault(); const v = datosForm(f);
          const n = Math.max(0, dias(x.ingreso, v.alta) - (x.dias_cobrados || 0));
          if (v.cobrar && n && await cobrarServicio(paciente, 'Hospitalización', x.area === 'UCI' ? /uci|intensiv/i : /hospitaliz/i, n)) x.dias_cobrados = (x.dias_cobrados || 0) + n;
          Object.assign(x, { estado: v.estado, alta: new Date(v.alta).toISOString(), indicaciones_alta: v.indicaciones_alta });
          reg({ tipo: 'Nota', nota: v.estado === 'fallecido' ? 'Fallecimiento' : 'Alta médica' });
          await guardar(v.estado === 'fallecido' ? 'Egreso registrado' : 'Alta registrada');
          if (v.estado === 'fallecido') await db().guardarPaciente({ id: paciente.id, fallecido: true }).catch(() => {});
          dd.close();
        };
      }));
    };
    pintar();
    d.addEventListener('close', () => h.mostrar());
  }

  // ---------- Cirugías ----------
  function padFirma(canvas) {
    const ctx = canvas.getContext('2d'); let rayado = false, dib = false;
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#1f2a33';
    const pto = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
    canvas.onpointerdown = e => { dib = true; rayado = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pto(e)); };
    canvas.onpointermove = e => { if (dib) { ctx.lineTo(...pto(e)); ctx.stroke(); } };
    canvas.onpointerup = () => { dib = false; };
    return { limpiar: () => { ctx.clearRect(0, 0, canvas.width, canvas.height); rayado = false; }, valor: () => rayado ? canvas.toDataURL('image/png') : null };
  }
  const textoConsentimiento = (c, p, cl) => `Yo, en mi calidad de tutor(a) responsable de ${p?.nombre || 'la mascota'} (${p?.especie || ''}${p?.raza ? ', ' + p.raza : ''}), autorizo a ${cl?.nombre || 'la clínica'} y a su equipo a realizar el procedimiento "${c.procedimiento}" bajo anestesia y los procedimientos que el equipo considere necesarios durante la intervención.
Declaro que se me explicaron el procedimiento, sus beneficios, alternativas y riesgos, incluidos los propios de la anestesia, que pueden ser graves e incluso causar la muerte, y que tuve la oportunidad de hacer preguntas.
Me comprometo a seguir las indicaciones pre y postoperatorias y a pagar los costos informados.`;

  function dialogoCirugia(c0, paciente) {
    const nueva = !c0;
    let c = c0 ? JSON.parse(JSON.stringify(c0)) : { paciente_id: paciente.id, estado: 'programada', fecha: null, preop: {}, monitoreo: [], cirujano_id: yo()?.rol !== 'recepcion' ? yo()?.id : vets()[0]?.id };
    const m0 = new Date(); m0.setDate(m0.getDate() + 1); m0.setHours(9, 0, 0, 0);
    dialogo(`<h2>${nueva ? 'Programar cirugía' : esc(c.procedimiento)} · ${esc(paciente?.nombre || '')}</h2><form class="grid" id="f-cir">
      <label class="ancho">Procedimiento<input name="procedimiento" value="${esc(c.procedimiento)}" required placeholder="Ovariohisterectomía, orquiectomía, limpieza dental…"></label>
      <label>Fecha y hora<input type="datetime-local" name="fecha" value="${ahoraLocal(c.fecha ? new Date(c.fecha) : m0)}" required></label>
      <label>Estado<select name="estado">${Object.entries(ESTADOS_CIRUGIA).map(([k, t]) => `<option value="${k}"${k === c.estado ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Cirujano<select name="cirujano_id">${vets().map(v => `<option value="${v.id}"${v.id === c.cirujano_id ? ' selected' : ''}>${esc(v.nombre)}</option>`).join('')}</select></label>
      <label>Anestesista o ayudante<input name="anestesista" value="${esc(c.anestesista)}"></label>
      <label>Riesgo ASA<select name="asa"><option></option>${opciones(['I', 'II', 'III', 'IV', 'V', 'E'], c.asa)}</select></label>
      <label>Duración estimada (min)<input type="number" name="duracion_min" min="10" step="5" value="${esc(c.duracion_min || 90)}"></label>
      <fieldset class="ancho"><legend>Chequeo preoperatorio</legend><div class="fila">${CHECK_PREOP.map(([k, t]) => `<label class="check"><input type="checkbox" name="pre_${k}" ${c.preop?.[k] ? 'checked' : ''}> ${t}</label>`).join('')}</div></fieldset>
      <label class="ancho">Protocolo anestésico<textarea name="protocolo" placeholder="Premedicación, inducción, mantención, analgesia…">${esc(c.protocolo)}</textarea></label>
      <details class="ancho" ${c.monitoreo?.length ? 'open' : ''}><summary><b>Monitoreo anestésico (${(c.monitoreo || []).length})</b></summary>
        <div class="v-tabla"><table><thead><tr><th>Hora</th><th>FC</th><th>FR</th><th>SpO₂</th><th>EtCO₂</th><th>T°</th><th>PAS</th><th>Nota</th></tr></thead><tbody id="mon">
        ${(c.monitoreo || []).map(m => `<tr><td>${esc(m.hora)}</td><td>${esc(m.fc ?? '')}</td><td>${esc(m.fr ?? '')}</td><td>${esc(m.spo2 ?? '')}</td><td>${esc(m.etco2 ?? '')}</td><td>${esc(m.temp ?? '')}</td><td>${esc(m.pas ?? '')}</td><td>${esc(m.nota || '')}</td></tr>`).join('')}</tbody></table></div>
        <div class="fila mini-form" id="f-mon"><input data-m="fc" placeholder="FC" type="number"><input data-m="fr" placeholder="FR" type="number"><input data-m="spo2" placeholder="SpO₂" type="number"><input data-m="etco2" placeholder="EtCO₂" type="number">
          <input data-m="temp" placeholder="T°" type="number" step="0.1"><input data-m="pas" placeholder="PAS" type="number"><input data-m="nota" placeholder="Nota"><button type="button" class="btn chico" id="add-mon">+ Registro</button></div></details>
      <label class="ancho">Descripción quirúrgica y hallazgos<textarea name="descripcion">${esc(c.descripcion)}</textarea></label>
      <label class="ancho">Complicaciones<input name="complicaciones" value="${esc(c.complicaciones)}"></label>
      <label class="ancho">Indicaciones postoperatorias<textarea name="postop">${esc(c.postop)}</textarea></label>
      ${nueva ? '<label class="check ancho"><input type="checkbox" name="agendar" checked> Reservar el horario en la agenda del cirujano</label>' : ''}
      <div class="ancho consentimiento">${c.consentimiento?.firma_img ? `<span class="chip confirmada">Consentimiento firmado por ${esc(c.consentimiento.nombre)} el ${esc(fechaHora(c.consentimiento.fecha))}</span>` : '<span class="chip vencida">Consentimiento pendiente</span>'}
        ${!nueva ? `<button type="button" class="btn chico sec" id="firmar">${c.consentimiento?.firma_img ? 'Ver o descargar' : 'Firmar consentimiento'}</button>
          <button type="button" class="btn chico sec" id="cobrar-cir">Cobrar cirugía</button><button type="button" class="btn chico sec" id="internar">Internar para recuperación</button>` : '<span class="sutil">Guarda primero para firmar el consentimiento.</span>'}</div>
      <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cerrar</button><button class="btn">Guardar</button></div></form>`, d => {
      const f = d.querySelector('#f-cir');
      d.querySelector('#add-mon').onclick = () => {
        const fila = { hora: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) };
        d.querySelectorAll('#f-mon [data-m]').forEach(i => { if (i.value) fila[i.dataset.m] = i.dataset.m === 'nota' ? i.value : Number(i.value); i.value = ''; });
        c.monitoreo = [...(c.monitoreo || []), fila];
        d.querySelector('#mon').insertAdjacentHTML('beforeend', `<tr><td>${esc(fila.hora)}</td><td>${esc(fila.fc ?? '')}</td><td>${esc(fila.fr ?? '')}</td><td>${esc(fila.spo2 ?? '')}</td><td>${esc(fila.etco2 ?? '')}</td><td>${esc(fila.temp ?? '')}</td><td>${esc(fila.pas ?? '')}</td><td>${esc(fila.nota || '')}</td></tr>`);
      };
      const leerForm = () => {
        const v = datosForm(f); const preop = {}; CHECK_PREOP.forEach(([k]) => { preop[k] = !!v['pre_' + k]; delete v['pre_' + k]; });
        const agendar = v.agendar; delete v.agendar;
        return { fila: { ...c, ...v, fecha: new Date(v.fecha).toISOString(), preop }, agendar };
      };
      f.onsubmit = async e => {
        e.preventDefault(); const { fila, agendar } = leerForm();
        const g = await intentar(() => db().guardarFila('cirugias', fila), 'Cirugía guardada');
        if (agendar) {
          const vet = equipo().find(x => x.id === fila.cirujano_id);
          await db().guardarCita({ inicio: fila.fecha, duracion_min: fila.duracion_min || 90, veterinario: vet?.agenda_nombre || vet?.nombre || '', paciente_id: paciente.id, tutor_id: paciente.tutor_id,
            tutor_nombre: paciente.tutor?.nombre, telefono: paciente.tutor?.telefono, correo: paciente.tutor?.correo, mascota: paciente.nombre, especie: paciente.especie,
            motivo: 'Cirugía: ' + fila.procedimiento, estado: 'confirmada', origen: 'app' }).catch(err => avisar('No se pudo reservar la agenda: ' + err.message, true));
        }
        d.close(); if (nueva) dialogoCirugia(g, paciente); else h.mostrar();
      };
      d.querySelector('#firmar')?.addEventListener('click', () => dialogoConsentimiento(c, paciente, async cons => { c.consentimiento = cons; c.preop = { ...(c.preop || {}), consentimiento: true }; c = await db().guardarFila('cirugias', { ...leerForm().fila, consentimiento: cons, preop: c.preop }); d.close(); dialogoCirugia(c, paciente); }));
      d.querySelector('#cobrar-cir')?.addEventListener('click', async () => {
        const ps = (await db().filas('productos')).filter(p => p.activo !== false && !p.controla_stock && p.area === 'Cirugía');
        if (!ps.length) return avisar('Crea primero tus cirugías con precio en Inventario y precios (área Cirugía).', true);
        dialogo(`<h2>Cobrar cirugía</h2><form class="grid" id="f-cc"><label class="ancho">Servicio<select name="p">${ps.map(p => `<option value="${p.id}"${c.procedimiento && p.nombre.toLowerCase().includes(c.procedimiento.toLowerCase().slice(0, 8)) ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>
          <div class="acciones"><button type="button" class="btn sec" data-cerrar>Cancelar</button><button class="btn">Cargar a la cuenta</button></div></form>`, dd => {
          dd.querySelector('#f-cc').onsubmit = async e => { e.preventDefault(); await intentar(() => gestion.cobrar(paciente, [{ producto_id: dd.querySelector('[name=p]').value, veterinario_id: c.cirujano_id }]), 'Cirugía cargada a la cuenta'); dd.close(); };
        });
      });
      d.querySelector('#internar')?.addEventListener('click', () => { d.close(); dialogoHosp(null, paciente); });
    });
  }

  function dialogoConsentimiento(c, paciente, alFirmar) {
    const cl = h.clinica || {}, t = paciente?.tutor || {};
    const ya = c.consentimiento?.firma_img;
    const texto = c.consentimiento?.texto || textoConsentimiento(c, paciente, cl);
    dialogo(`<h2>Consentimiento informado</h2><form class="grid" id="f-cons">
      <label class="ancho">Texto<textarea name="texto" rows="7" ${ya ? 'readonly' : ''}>${esc(texto)}</textarea></label>
      <label class="ancho">Riesgos específicos explicados<textarea name="riesgos" ${ya ? 'readonly' : ''}>${esc(c.consentimiento?.riesgos || '')}</textarea></label>
      <label>Nombre del tutor<input name="nombre" value="${esc(c.consentimiento?.nombre || t.nombre || '')}" required ${ya ? 'readonly' : ''}></label>
      <label>RUT<input name="rut" value="${esc(c.consentimiento?.rut || t.rut || '')}" ${ya ? 'readonly' : ''}></label>
      <div class="ancho">${ya ? `<img src="${esc(ya)}" alt="Firma" style="max-width:320px;border:1px solid var(--borde);border-radius:10px">` : `<canvas id="pad-c" width="600" height="200" style="width:100%;max-width:440px;aspect-ratio:3/1;border:1px dashed var(--borde);border-radius:10px;background:#fff;touch-action:none"></canvas>
        <div class="fila"><button type="button" class="btn chico sec" id="limpiar">Borrar firma</button><span class="sutil">El tutor firma con el dedo o el mouse.</span></div>`}</div>
      <div class="acciones">${ya ? '<button type="button" class="btn sec" id="pdf">Descargar PDF</button>' : ''}<button type="button" class="btn sec" data-cerrar>Cerrar</button>${ya ? '' : '<button class="btn">Firmar y guardar</button>'}</div></form>`, d => {
      const f = d.querySelector('#f-cons'), cv = d.querySelector('#pad-c'), pad = cv ? padFirma(cv) : null;
      d.querySelector('#limpiar')?.addEventListener('click', () => pad.limpiar());
      f.onsubmit = async e => {
        e.preventDefault(); if (ya) return;
        const firma = pad.valor(); if (!firma) return avisar('Falta la firma del tutor', true);
        const v = datosForm(f);
        await alFirmar({ ...v, firma_img: firma, fecha: new Date().toISOString(), testigo: yo()?.nombre || '' });
        d.close(); avisar('Consentimiento firmado');
      };
      d.querySelector('#pdf')?.addEventListener('click', () => pdfConsentimiento(c, paciente).catch(e => avisar(e.message, true)));
    });
  }

  async function pdfConsentimiento(c, paciente) {
    const { jsPDF } = await import('./vendor/pdf.js');
    const cl = h.clinica || {}, k = c.consentimiento;
    const pdf = new jsPDF({ unit: 'mm', format: 'letter' }); const W = 215.9, M = 20, azul = [22, 96, 126], gris = [107, 103, 119];
    let y = M, x0 = M;
    if (cl.logo) { try { const p = pdf.getImageProperties(cl.logo); const e = Math.min(36 / p.width, 22 / p.height); pdf.addImage(cl.logo, p.fileType || 'PNG', M, y, p.width * e, p.height * e); x0 = M + p.width * e + 6; } catch { /* logo inválido */ } }
    pdf.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...azul).text(cl.nombre || '', x0, y + 6);
    pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...gris).text([cl.direccion, cl.ciudad, cl.telefono].filter(Boolean).join(' · '), x0, y + 12);
    y += 32; pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...azul).text('CONSENTIMIENTO INFORMADO PARA CIRUGÍA Y ANESTESIA', W / 2, y, { align: 'center' });
    y += 10; pdf.setFont('helvetica', 'normal').setFontSize(10).setTextColor(30, 30, 30);
    pdf.text(`Paciente: ${paciente?.nombre || ''} · ${paciente?.especie || ''}${paciente?.raza ? ' · ' + paciente.raza : ''}`, M, y); y += 6;
    pdf.text(`Procedimiento: ${c.procedimiento}   ·   Fecha programada: ${new Date(c.fecha).toLocaleString('es-CL')}`, M, y); y += 10;
    for (const parr of [k.texto, k.riesgos ? 'Riesgos específicos explicados: ' + k.riesgos : ''].filter(Boolean)) { const l = pdf.splitTextToSize(parr, W - 2 * M); pdf.text(l, M, y); y += l.length * 5 + 4; }
    y += 6; try { pdf.addImage(k.firma_img, 'PNG', M, y, 75, 25); } catch { /* firma inválida */ }
    y += 28; pdf.line(M, y, M + 80, y); y += 5;
    pdf.text(`${k.nombre}${k.rut ? ' · RUT ' + k.rut : ''}`, M, y); y += 5;
    pdf.setFontSize(9).setTextColor(...gris).text(`Firmado el ${new Date(k.fecha).toLocaleString('es-CL')}${k.testigo ? ' · ante ' + k.testigo : ''}`, M, y);
    pdf.save(`consentimiento-${(paciente?.nombre || 'paciente').replace(/[^\w-]+/g, '_')}.pdf`);
  }

  // ---------- Exámenes ----------
  function archivoADataURL(a) {
    return new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => {
        if (!a.type.startsWith('image/')) return ok(lector.result);
        const im = new Image(); im.onload = () => { const e = Math.min(1, 1600 / Math.max(im.width, im.height)), cv = document.createElement('canvas');
          cv.width = Math.round(im.width * e); cv.height = Math.round(im.height * e); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/jpeg', 0.82)); };
        im.onerror = mal; im.src = lector.result;
      };
      lector.onerror = mal; lector.readAsDataURL(a);
    });
  }

  function dialogoExamen(e0, paciente) {
    const esGato = paciente?.especie === 'Gato';
    let e = e0 ? JSON.parse(JSON.stringify(e0)) : { paciente_id: paciente.id, tipo: 'Laboratorio', examen: 'Hemograma', estado: 'solicitado', fecha: fechaISO(new Date()), resultados: [], adjuntos: [] };
    const plantilla = n => (PLANTILLAS[n] || []).map(p => { const r = esGato ? p.gato : p.perro; return { parametro: p.parametro, unidad: p.unidad, min: r?.[0] ?? null, max: r?.[1] ?? null, valor: '' }; });
    if (!e0 && !e.resultados.length) e.resultados = plantilla(e.examen);
    const d = dialogo('<div id="ex"></div>');
    const caja = d.querySelector('#ex');
    const pintar = () => {
      caja.innerHTML = `<h2>${esc(e.examen)} · ${esc(paciente?.nombre || '')}</h2><form class="grid" id="f-ex">
        <label>Tipo<select name="tipo">${opciones(['Laboratorio', 'Imagenología'], e.tipo)}</select></label>
        <label>Examen<input name="examen" list="lista-ex" value="${esc(e.examen)}" required><datalist id="lista-ex">${[...Object.keys(PLANTILLAS), ...EXAMENES_IMAGEN].map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label>Fecha<input type="date" name="fecha" value="${esc(e.fecha)}" required></label>
        <label>Estado<select name="estado">${Object.entries(ESTADOS_EXAMEN).map(([k, t]) => `<option value="${k}"${k === e.estado ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Laboratorio externo<input name="laboratorio" value="${esc(e.laboratorio)}" placeholder="Interno si se deja vacío"></label>
        ${e.tipo === 'Laboratorio' ? `<div class="ancho"><div class="v-tabla"><table><thead><tr><th>Parámetro</th><th>Resultado</th><th>Unidad</th><th>Referencia ${esGato ? '(gato)' : '(perro)'}</th></tr></thead><tbody>
          ${e.resultados.map((r, i) => `<tr class="${fueraDeRango(r) ? 'malo' : ''}"><td><input data-r="${i}" data-k="parametro" value="${esc(r.parametro)}" style="width:100%"></td>
            <td data-l="Resultado"><input data-r="${i}" data-k="valor" value="${esc(r.valor ?? '')}" style="width:100px"></td><td data-l="Unidad">${esc(r.unidad || '')}</td>
            <td data-l="Referencia">${r.min != null ? `${r.min} – ${r.max}` : '—'}${fueraDeRango(r) ? ` <b>${Number(String(r.valor).replace(',', '.')) < r.min ? '↓' : '↑'}</b>` : ''}</td></tr>`).join('')}
          </tbody></table></div><div class="fila" style="margin-top:6px"><button type="button" class="btn chico sec" id="add-par">+ Parámetro</button>
          ${PLANTILLAS[e.examen] ? `<button type="button" class="btn chico sec" id="plantilla">Cargar plantilla de ${esc(e.examen)}</button>` : ''}<span class="sutil">Rangos referenciales; ajústalos a tu laboratorio.</span></div></div>` : ''}
        <label class="ancho">${e.tipo === 'Imagenología' ? 'Informe' : 'Interpretación'}<textarea name="informe" rows="4">${esc(e.informe)}</textarea></label>
        <div class="ancho"><b>Archivos</b> <span class="sutil">(imágenes, radiografías o PDF del laboratorio, hasta 3 MB)</span>
          <div class="adjuntos">${(e.adjuntos || []).map((a, i) => `<div class="adjunto">${a.tipo?.startsWith('image/') ? `<a href="${esc(a.data)}" target="_blank" download="${esc(a.nombre)}"><img src="${esc(a.data)}" alt="${esc(a.nombre)}"></a>` : `<a class="btn chico sec" href="${esc(a.data)}" download="${esc(a.nombre)}">📄 ${esc(a.nombre)}</a>`}
            <button type="button" class="btn chico peligro" data-qa="${i}">✕</button></div>`).join('')}
            <label class="btn chico sec" style="flex-direction:row">+ Subir archivo<input type="file" id="subir" accept="image/*,application/pdf" multiple hidden></label></div></div>
        <label class="check ancho"><input type="checkbox" name="visible_tutor" ${e.visible_tutor ? 'checked' : ''}> Mostrar al tutor en su portal cuando esté listo</label>
        <div class="acciones">${e0 ? '<button type="button" class="btn sec" id="cobrar-ex">Cobrar examen</button>' : ''}<button type="button" class="btn sec" data-cerrar>Cerrar</button><button class="btn">Guardar</button></div></form>`;
      const f = caja.querySelector('#f-ex');
      caja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => d.close());
      const leer = () => { const v = datosForm(f); caja.querySelectorAll('[data-r]').forEach(i => { e.resultados[i.dataset.r][i.dataset.k] = i.value; }); Object.assign(e, v); };
      f.elements.tipo.onchange = () => { leer(); pintar(); };
      f.elements.examen.onchange = () => { leer(); if (PLANTILLAS[e.examen] && !e.resultados.some(r => r.valor)) e.resultados = plantilla(e.examen); pintar(); };
      caja.querySelectorAll('[data-k=valor]').forEach(i => i.onchange = () => { leer(); pintar(); });
      caja.querySelector('#add-par')?.addEventListener('click', () => { leer(); e.resultados.push({ parametro: '', valor: '', unidad: '', min: null, max: null }); pintar(); });
      caja.querySelector('#plantilla')?.addEventListener('click', () => { leer(); e.resultados = plantilla(e.examen); pintar(); });
      caja.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { leer(); e.adjuntos.splice(Number(b.dataset.qa), 1); pintar(); });
      caja.querySelector('#subir').onchange = async ev => {
        leer();
        for (const a of ev.target.files) {
          if (a.size > 3e6 && !a.type.startsWith('image/')) { avisar(`${a.name} pesa más de 3 MB`, true); continue; }
          e.adjuntos = [...(e.adjuntos || []), { nombre: a.name, tipo: a.type.startsWith('image/') ? 'image/jpeg' : a.type, data: await archivoADataURL(a) }];
        }
        pintar();
      };
      f.onsubmit = async ev => {
        ev.preventDefault(); leer();
        e.resultados = (e.resultados || []).filter(r => r.parametro);
        if (e.estado === 'listo' && !e.listo_en) e.listo_en = new Date().toISOString();
        e = await intentar(() => db().guardarFila('examenes', { ...e, solicitado_por: e.solicitado_por || yo()?.id || null }), 'Examen guardado');
        d.close();
      };
      caja.querySelector('#cobrar-ex')?.addEventListener('click', async () => { leer(); const area = e.tipo === 'Imagenología' ? 'Imagenología' : 'Laboratorio'; await cobrarServicio(paciente, area, new RegExp(e.examen.slice(0, 10).replace(/[.*+?^${}()|[\]\\]/g, ''), 'i'), 1); });
    };
    pintar();
    d.addEventListener('close', () => h.mostrar());
  }

  // ---------- En la ficha del paciente ----------
  async function pestanaFicha(pest, p, tipo) {
    if (tipo === 'hospital') {
      const [hosp, cir] = await Promise.all([db().filas('hospitalizaciones'), db().filas('cirugias')]);
      const hs = hosp.filter(x => x.paciente_id === p.id).sort((a, b) => b.ingreso.localeCompare(a.ingreso));
      const cs = cir.filter(x => x.paciente_id === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
      pest.innerHTML = `<div class="fila" style="margin-bottom:10px"><button class="btn" id="f-int">+ Internar</button><button class="btn sec" id="f-cir">+ Programar cirugía</button></div>
        <h3>Hospitalizaciones</h3><div class="lista">${hs.map(x => `<button class="item" data-h="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(x.area)} · ${esc(x.motivo || '')}</b>
          <span class="sutil">${esc(fechaCorta(x.ingreso))}${x.alta ? ' al ' + esc(fechaCorta(x.alta)) : ''} · ${dias(x.ingreso, x.alta)} día(s)</span></span>
          <span class="chip ${x.estado === 'internado' ? 'vencida' : 'atendida'}">${x.estado === 'internado' ? 'Internado' : x.estado === 'fallecido' ? 'Fallecido' : 'Alta'}</span></button>`).join('') || '<p class="sutil">Sin hospitalizaciones.</p>'}</div>
        <h3>Cirugías</h3><div class="lista">${cs.map(c => `<button class="item" data-c="${c.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(c.procedimiento)}</b><span class="sutil">${esc(fechaHora(c.fecha))} · ${esc(nombreVet(c.cirujano_id))}</span></span>
          <span class="chip ${c.estado === 'realizada' ? 'atendida' : ''}">${ESTADOS_CIRUGIA[c.estado]}</span></button>`).join('') || '<p class="sutil">Sin cirugías.</p>'}</div>`;
      pest.querySelector('#f-int').onclick = () => dialogoHosp(null, p);
      pest.querySelector('#f-cir').onclick = () => dialogoCirugia(null, p);
      pest.querySelectorAll('[data-h]').forEach(b => b.onclick = () => dialogoHosp(hs.find(x => x.id === b.dataset.h), p));
      pest.querySelectorAll('[data-c]').forEach(b => b.onclick = () => dialogoCirugia(cs.find(x => x.id === b.dataset.c), p));
    } else {
      const ex = (await db().filas('examenes')).filter(x => x.paciente_id === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
      pest.innerHTML = `<div class="fila" style="margin-bottom:10px"><button class="btn" id="f-lab">+ Laboratorio</button><button class="btn sec" id="f-img">+ Imagenología</button></div>
        <div class="lista">${ex.map(x => { const malos = (x.resultados || []).filter(fueraDeRango);
          return `<button class="item" data-e="${x.id}" style="text-align:left;cursor:pointer"><span class="crece"><b>${esc(x.examen)} <span class="sutil">· ${esc(x.tipo)}</span></b>
          <span class="sutil">${esc(fechaCorta(x.fecha))}${x.laboratorio ? ' · ' + esc(x.laboratorio) : ''}${(x.adjuntos || []).length ? ` · ${x.adjuntos.length} archivo(s)` : ''}</span>
          ${malos.length ? `<span class="sutil" style="color:var(--mal)">Fuera de rango: ${malos.map(r => esc(r.parametro)).join(', ')}</span>` : ''}</span>
          <span class="chip ${x.estado === 'listo' ? 'confirmada' : ''}">${ESTADOS_EXAMEN[x.estado]}</span></button>`; }).join('') || '<p class="vacio">Sin exámenes.</p>'}</div>`;
      pest.querySelector('#f-lab').onclick = () => dialogoExamen(null, p);
      pest.querySelector('#f-img').onclick = () => { dialogoExamen(null, p); const s = document.querySelector('dialog[open] [name=tipo]'); if (s) { s.value = 'Imagenología'; s.dispatchEvent(new Event('change')); const i = document.querySelector('dialog[open] [name=examen]'); if (i) { i.value = 'Radiografía'; i.dispatchEvent(new Event('change')); } } };
      pest.querySelectorAll('[data-e]').forEach(b => b.onclick = () => dialogoExamen(ex.find(x => x.id === b.dataset.e), p));
    }
  }

  return { vistaHospital, pestanaFicha, dialogoHosp, dialogoCirugia, dialogoExamen };
}
