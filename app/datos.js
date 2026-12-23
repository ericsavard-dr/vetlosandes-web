// Acceso a datos. Dos versiones con las mismas funciones:
//  - nube(sb): Supabase, la que usan las clínicas (cada una ve solo lo suyo).
//  - demo(): datos de ejemplo guardados solo en este navegador, para probar la app sin cuenta.

const limpiarBusqueda = q => String(q || '').replace(/[,()*%\\]/g, ' ').trim();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&3|8)).toString(16); }));

export function nube(sb) {
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const guardar = async (tabla, fila) => {
    const { id, ...resto } = fila;
    const q = id ? sb.from(tabla).update(resto).eq('id', id) : sb.from(tabla).insert(resto);
    return ok(await q.select().single());
  };
  return {
    demo: false,
    async clinica() { return ok(await sb.from('clinicas').select('*').limit(1).single()); },
    guardarClinica: c => guardar('clinicas', c),
    async citas(desde, hasta) {
      return ok(await sb.from('citas').select('*').gte('inicio', desde.toISOString()).lt('inicio', hasta.toISOString()).order('inicio'));
    },
    async citasDePaciente(pid) {
      return ok(await sb.from('citas').select('*').eq('paciente_id', pid).order('inicio', { ascending: false }).limit(50));
    },
    guardarCita: c => guardar('citas', c),
    async buscarPacientes(q) {
      q = limpiarBusqueda(q);
      const sel = '*, tutor:tutores(*)';
      if (!q) return ok(await sb.from('pacientes').select(sel).order('creado', { ascending: false }).limit(40));
      const porNombre = ok(await sb.from('pacientes').select(sel).ilike('nombre', `%${q}%`).limit(40));
      const tutores = ok(await sb.from('tutores').select('id')
        .or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%,rut.ilike.%${q}%,correo.ilike.%${q}%`).limit(40));
      let porTutor = [];
      if (tutores.length) porTutor = ok(await sb.from('pacientes').select(sel).in('tutor_id', tutores.map(t => t.id)).limit(60));
      const vistos = new Set();
      return [...porNombre, ...porTutor].filter(p => !vistos.has(p.id) && vistos.add(p.id));
    },
    async buscarTutores(q) {
      q = limpiarBusqueda(q); if (!q) return [];
      return ok(await sb.from('tutores').select('*').or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%,rut.ilike.%${q}%`).limit(10));
    },
    async paciente(id) { return ok(await sb.from('pacientes').select('*, tutor:tutores(*)').eq('id', id).single()); },
    async pacientesDeTutor(tid) { return ok(await sb.from('pacientes').select('*').eq('tutor_id', tid).order('nombre')); },
    guardarPaciente: p => guardar('pacientes', p),
    guardarTutor: t => guardar('tutores', t),
    async consultas(pid) { return ok(await sb.from('consultas').select('*').eq('paciente_id', pid).order('fecha', { ascending: false })); },
    guardarConsulta: c => guardar('consultas', c),
    async vacunas(pid) { return ok(await sb.from('vacunas').select('*').eq('paciente_id', pid).order('fecha', { ascending: false })); },
    guardarVacuna: v => guardar('vacunas', v),
    async vacunasPorVencer(desde, hasta) {
      return ok(await sb.from('vacunas').select('*, paciente:pacientes(id, nombre, especie, fallecido, tutor:tutores(nombre, telefono, correo))')
        .gte('proxima', desde).lte('proxima', hasta).order('proxima'));
    },
    async perfiles() { return ok(await sb.from('perfiles').select('*').order('nombre')); },
    guardarPerfil: p => guardar('perfiles', p),
    async invitaciones() { return ok(await sb.from('invitaciones').select('*').order('creado')); },
    async invitar(correo, rol) { return ok(await sb.from('invitaciones').insert({ correo: correo.toLowerCase(), rol, clinica_id: (await this.clinica()).id }).select().single()); },
    async documentos(pid) { return ok(await sb.from('documentos').select('*').eq('paciente_id', pid).order('fecha', { ascending: false })); },
    async crearDocumento(d) { return ok(await sb.from('documentos').insert(d).select().single()); },
    async anularDocumento(id, motivo) { return ok(await sb.from('documentos').update({ anulado: true, anulado_motivo: motivo }).eq('id', id).select().single()); },
    async enviarDocumento(id, pdf_base64, extra) {
      const { data, error } = await sb.functions.invoke('correo', { body: { accion: 'documento', documento_id: id, pdf_base64, extra } });
      if (error) {
        let msg = error.message;
        try { msg = (await error.context.json()).error || msg; } catch (e) { /* respuesta sin JSON */ }
        throw new Error(msg);
      }
      if (!data?.ok) throw new Error(data?.error || 'No se pudo enviar');
      return data;
    },
    async borrar(tabla, id) { ok(await sb.from(tabla).delete().eq('id', id)); },
    // Gestión (precios, inventario, caja): lectura y guardado genéricos.
    async filas(tabla) { return ok(await sb.from(tabla).select('*').limit(5000)); },
    async guardarFila(tabla, fila) { return ok(await sb.from(tabla).upsert(fila).select().single()); },
    async auditoria(desde) { return ok(await sb.from('auditoria').select('*').gte('en', desde).order('en', { ascending: false }).limit(2000)); }
  };
}

// ---------------- Modo demostración ----------------
const CLAVE = 'app-vet-demo-v5';
const H_ERIC = [['09:00','13:00'],['14:00','18:00']];
const H_ARL = [['13:00','20:00']];
function semilla() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const a = (dias, h, m = 0) => { const d = new Date(hoy); d.setDate(d.getDate() + dias); d.setHours(h, m); return d.toISOString(); };
  const f = dias => { const d = new Date(hoy); d.setDate(d.getDate() + dias); return d.toISOString().slice(0, 10); };
  const clinica = { id: 'demo-clinica', nombre: 'Veterinaria Los Andes', rut: '', direccion: "O'Higgins 178", ciudad: 'Los Andes',
    telefono: '+56 9 7477 7300', correo: 'contacto@vetlosandes.cl', sitio_web: 'https://vetlosandes.cl', logo: null, minutos_cita: 30, zona: 'America/Santiago' };
  const yo = { id: 'demo-yo', clinica_id: clinica.id, nombre: 'Eric Savard', correo: 'demo@vetlosandes.cl', rol: 'admin', agenda_nombre: 'Eric Savard',
    horario: { 1: H_ERIC, 2: H_ERIC, 3: H_ERIC, 4: H_ERIC, 5: H_ERIC, 6: [['09:00','13:00']] }, rut: '', titulo: 'Médico Veterinario', firma: null, activo: true };
  const arl = { id: 'demo-arl', clinica_id: clinica.id, nombre: 'Arlette Borie', correo: 'arlette@vetlosandes.cl', rol: 'veterinario', agenda_nombre: 'Arlette Borie',
    horario: { 1: H_ARL, 2: H_ARL, 3: H_ARL, 4: H_ARL, 5: H_ARL, 6: [['16:00','18:00']] }, titulo: 'Médica Veterinaria', firma: null, activo: true };
  const t1 = { id: uuid(), nombre: 'Camila Rojas', rut: '18.234.567-8', telefono: '+56 9 8765 4321', correo: 'camila@example.com', direccion: 'Los Andes', acepta_ofertas: true, creado: a(-60, 10) };
  const t2 = { id: uuid(), nombre: 'Jorge Muñoz', rut: '12.345.678-9', telefono: '9 1234 5678', correo: 'jorge@example.com', direccion: 'San Esteban', acepta_ofertas: false, creado: a(-30, 10) };
  const p1 = { id: uuid(), tutor_id: t1.id, nombre: 'Luna', especie: 'Perro', raza: 'Mestiza', sexo: 'Hembra', nacimiento: f(-1100), color: 'Café', chip: '', esterilizado: true, alergias: '', notas: '', fallecido: false, creado: a(-60, 10) };
  const p2 = { id: uuid(), tutor_id: t1.id, nombre: 'Michi', especie: 'Gato', raza: 'Doméstico pelo corto', sexo: 'Macho', nacimiento: f(-700), color: 'Negro', esterilizado: true, alergias: 'Penicilina', notas: '', fallecido: false, creado: a(-50, 10) };
  const p3 = { id: uuid(), tutor_id: t2.id, nombre: 'Rocky', especie: 'Perro', raza: 'Akita', sexo: 'Macho', nacimiento: f(-2000), color: 'Rojo', esterilizado: false, alergias: '', notas: 'Nervioso en consulta', fallecido: false, creado: a(-30, 10) };
  return {
    clinicas: [clinica], perfiles: [yo, arl], invitaciones: [], tutores: [t1, t2], pacientes: [p1, p2, p3], documentos: [],
    consultas: [
      { id: uuid(), paciente_id: p1.id, fecha: a(-20, 10), veterinario_id: yo.id, motivo: 'Vómitos', anamnesis: '2 días con vómitos tras comer basura.', examen: 'Leve dolor abdominal, hidratada.', peso_kg: 18.4, temperatura: 38.9, diagnostico: 'Gastroenteritis alimentaria', tratamiento: 'Maropitant 1 mg/kg SC', indicaciones: 'Dieta blanda 3 días', proximo_control: f(-13),
        hallazgos: [{ zona: 'abdomen', sistema: 'Digestivo', tipo: 'Dolor', intensidad: 6, desde: '2 días', efecto: 'No quiere comer', vista: 'ventral', lado: '', x: 318, y: 262 }],
        odontograma: { 104: { estado: 'Sarro moderado' }, 204: { estado: 'Sarro moderado' }, 108: { estado: 'Fractura', nota: 'Fractura de corona sin exposición pulpar' } } },
      { id: uuid(), paciente_id: p3.id, fecha: a(-5, 16), veterinario_id: arl.id, motivo: 'Control anual', anamnesis: 'Sin novedades', examen: 'Normal', peso_kg: 41.2, temperatura: 38.6, diagnostico: 'Sano', tratamiento: '', indicaciones: 'Vacuna al día', proximo_control: null }
    ],
    vacunas: [
      { id: uuid(), paciente_id: p1.id, tipo: 'Vacuna', producto: 'Óctuple', fecha: f(-715), proxima: f(-350), lote: 'Z881' },
      { id: uuid(), paciente_id: p1.id, tipo: 'Vacuna', producto: 'Óctuple', fecha: f(-350), proxima: f(1), lote: 'A123' },
      { id: uuid(), paciente_id: p1.id, tipo: 'Vacuna', producto: 'Antirrábica', fecha: f(-340), proxima: f(25), lote: 'R552' },
      { id: uuid(), paciente_id: p1.id, tipo: 'Antiparasitario externo', producto: 'Bravecto', fecha: f(-60), proxima: f(30) },
      { id: uuid(), paciente_id: p1.id, tipo: 'Antiparasitario interno', producto: 'Drontal Plus', fecha: f(-80), proxima: f(10) },
      { id: uuid(), paciente_id: p2.id, tipo: 'Vacuna', producto: 'Triple felina', fecha: f(-200), proxima: f(165) },
      { id: uuid(), paciente_id: p3.id, tipo: 'Vacuna', producto: 'Antirrábica', fecha: f(-370), proxima: f(-5) }
    ],
    citas: [
      { id: uuid(), inicio: a(0, 10), duracion_min: 30, veterinario: 'Eric Savard', paciente_id: p1.id, tutor_id: t1.id, tutor_nombre: t1.nombre, telefono: t1.telefono, correo: t1.correo, mascota: 'Luna', especie: 'Perro', motivo: 'Control post gastroenteritis', estado: 'confirmada', origen: 'app' },
      { id: uuid(), inicio: a(0, 15, 30), duracion_min: 30, veterinario: 'Arlette Borie', tutor_nombre: 'Valentina Pérez', telefono: '9 5555 1212', correo: 'vale@example.com', mascota: 'Toby', especie: 'Perro', motivo: 'Cojea de la pata trasera', estado: 'agendada', origen: 'web' },
      { id: uuid(), inicio: a(1, 9, 30), duracion_min: 30, veterinario: 'Eric Savard', paciente_id: p3.id, tutor_id: t2.id, tutor_nombre: t2.nombre, telefono: t2.telefono, correo: t2.correo, mascota: 'Rocky', especie: 'Perro', motivo: 'Vacuna antirrábica', estado: 'agendada', origen: 'app' },
      ...citasDeEjemplo(a, hoy)
    ]
  };
}

// Más citas de ejemplo repartidas en el mes, para ver la agenda por semana y por mes.
function citasDeEjemplo(a, hoy) {
  const M = [['Kiara', 'Perro', 'Francisca Soto', 'Vacuna óctuple'], ['Simba', 'Gato', 'Diego Muñoz', 'Control'], ['Coco', 'Perro', 'Javiera Rojas', 'Otitis'],
    ['Nala', 'Gato', 'Ignacio Vera', 'Esterilización (evaluación)'], ['Max', 'Perro', 'Camila Díaz', 'Cojera'], ['Pelusa', 'Conejo', 'Tomás Lagos', 'No come'],
    ['Thor', 'Perro', 'Paula Herrera', 'Control dermatológico'], ['Mía', 'Gato', 'Felipe Araya', 'Vómitos'], ['Bruno', 'Perro', 'Daniela Fuentes', 'Limpieza dental'],
    ['Lola', 'Perro', 'Andrés Castro', 'Antiparasitario'], ['Oreo', 'Gato', 'Sofía Reyes', 'Control anual'], ['Rex', 'Perro', 'Martín Silva', 'Herida en pata']];
  const out = []; let k = 0;
  for (let d = -12; d <= 24; d++) {
    if (d === 0 || d === 1) continue;
    const dia = new Date(hoy); dia.setDate(dia.getDate() + d); const sem = dia.getDay();
    if (sem === 0 || (d * 7 + 3) % 5 === 0) continue;
    const turnos = sem === 6 ? [['Eric Savard', 10, 0]] : [['Eric Savard', 10 + (d & 1), 30 * (d % 2 === 0)], ['Arlette Borie', 15 + (Math.abs(d) % 3), 0]];
    if (sem !== 6 && d % 3 === 0) turnos.push(['Eric Savard', 12, 0]);
    for (const [vet, h, m] of turnos) {
      const [mascota, especie, tutor, motivo] = M[k++ % M.length];
      out.push({ id: uuid(), inicio: a(d, h, m), duracion_min: 30, veterinario: vet, tutor_nombre: tutor, telefono: '9 5555 ' + String(1000 + k * 37).slice(-4),
        correo: '', mascota, especie, motivo, estado: d < 0 ? (k % 7 === 0 ? 'no_asistio' : 'atendida') : (k % 4 === 0 ? 'confirmada' : 'agendada'), origen: k % 3 === 0 ? 'web' : 'app' });
    }
  }
  return out;
}

// Lista de precios, inventario y algunas cuentas de ejemplo (para ver caja y panel gerencial con datos).
const PELU_EJEMPLO = [['Baño perro pequeño', 'Servicio', 'Peluquería', 14000, 2500], ['Baño gato', 'Servicio', 'Peluquería', 18000, 3000],
  ['Corte de uñas', 'Servicio', 'Peluquería', 5000, 300], ['Limpieza de oídos', 'Servicio', 'Peluquería', 5000, 500], ['Deslanado', 'Servicio', 'Peluquería', 12000, 1500]];
const PRECIOS_EJEMPLO = [
  ['Consulta general', 'Servicio', 'Consulta', 25000, 0], ['Consulta de urgencia', 'Servicio', 'Consulta', 40000, 0], ['Control', 'Servicio', 'Consulta', 15000, 0],
  ['Esterilización gata', 'Servicio', 'Cirugía', 120000, 35000], ['Esterilización perra (hasta 20 kg)', 'Servicio', 'Cirugía', 180000, 50000], ['Limpieza dental', 'Servicio', 'Cirugía', 90000, 20000],
  ['Día de hospitalización', 'Servicio', 'Hospitalización', 45000, 10000], ['Día de UCI', 'Servicio', 'Hospitalización', 95000, 25000], ['Hemograma', 'Servicio', 'Laboratorio', 18000, 7000], ['Perfil bioquímico', 'Servicio', 'Laboratorio', 32000, 12000],
  ['Radiografía (2 proyecciones)', 'Servicio', 'Imagenología', 35000, 8000], ['Ecografía abdominal', 'Servicio', 'Imagenología', 40000, 5000],
  ['Baño y corte perro mediano', 'Servicio', 'Peluquería', 22000, 4000], ...PELU_EJEMPLO];
const STOCK_EJEMPLO = [
  ['Óctuple', 'Vacuna', 'Farmacia', 18000, 6500, 10, 'A123', 200, 14], ['Antirrábica', 'Vacuna', 'Farmacia', 15000, 4200, 10, 'R552', 120, 9],
  ['Triple felina', 'Vacuna', 'Farmacia', 18000, 7000, 6, 'TF88', 40, 3], ['Bravecto 10-20 kg', 'Antiparasitario', 'Farmacia', 32000, 21000, 4, 'BV19', 300, 6],
  ['Drontal Plus (comprimido)', 'Antiparasitario', 'Farmacia', 3500, 1400, 20, 'DP02', 25, 34], ['Maropitant inyectable (ml)', 'Medicamento', 'Farmacia', 4000, 1800, 10, 'MR7', 90, 8],
  ['Royal Canin Gastrointestinal 2 kg', 'Alimento', 'Tienda', 28000, 19500, 3, '', 0, 2], ['Collar isabelino M', 'Accesorio', 'Tienda', 6000, 2200, 5, '', 0, 11]];
function gestionDeEjemplo(bd) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const a = (dias, h = 10) => { const d = new Date(hoy); d.setDate(d.getDate() + dias); d.setHours(h); return d.toISOString(); };
  const f = dias => a(dias).slice(0, 10);
  const productos = [], movimientos = [], cuentas = [];
  PRECIOS_EJEMPLO.forEach(([nombre, tipo, area, precio, costo]) => productos.push({ id: uuid(), nombre, tipo, area, precio, costo, controla_stock: false, stock_minimo: 0, unidad: 'unidad', activo: true, creado: a(-90) }));
  STOCK_EJEMPLO.forEach(([nombre, tipo, area, precio, costo, minimo, lote, venceEn, stock]) => {
    const p = { id: uuid(), nombre, tipo, area, precio, costo, controla_stock: true, stock_minimo: minimo, unidad: 'unidad', activo: true, creado: a(-90) };
    productos.push(p);
    movimientos.push({ id: uuid(), producto_id: p.id, fecha: a(-80), cantidad: stock + 6, tipo: 'Compra', lote: lote || null, vence: lote ? f(venceEn) : null, costo_unit: costo, creado: a(-80) });
    movimientos.push({ id: uuid(), producto_id: p.id, fecha: a(-10), cantidad: -6, tipo: 'Venta', lote: lote || null, creado: a(-10) });
  });
  const P = n => productos.find(p => p.nombre === n);
  const vets = (bd.perfiles || []).map(p => p.id);
  const item = (n, cant = 1, extra = {}) => { const p = P(n); return { id: uuid(), producto_id: p.id, nombre: p.nombre, area: p.area, cantidad: cant, precio: p.precio, descuento: 0, ...extra }; };
  const medios = ['Efectivo', 'Débito', 'Crédito', 'Transferencia'];
  const combos = [['Consulta general', 'Óctuple'], ['Consulta general', 'Hemograma'], ['Control'], ['Esterilización gata', 'Collar isabelino M'], ['Consulta de urgencia', 'Maropitant inyectable (ml)', 'Radiografía (2 proyecciones)'],
    ['Baño y corte perro mediano'], ['Consulta general', 'Bravecto 10-20 kg'], ['Ecografía abdominal'], ['Limpieza dental'], ['Día de hospitalización', 'Perfil bioquímico'], ['Royal Canin Gastrointestinal 2 kg'], ['Consulta general', 'Antirrábica']];
  let k = 0;
  for (let d = -175; d <= 0; d += 2) {
    const n = 1 + ((d * 7 + 1000) % 4) + Math.floor((d + 175) / 60);
    for (let j = 0; j < n; j++) {
      const c = combos[k++ % combos.length], items = c.map(x => item(x, x.includes('Drontal') ? 2 : 1, { veterinario_id: vets[k % Math.max(vets.length, 1)] || null }));
      const total = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
      const pendiente = d > -3 && j === 0, parcial = k % 17 === 0;
      const pagado = pendiente ? 0 : parcial ? Math.round(total / 2) : total;
      const pac = (bd.pacientes || [])[k % Math.max((bd.pacientes || []).length, 1)];
      cuentas.push({ id: uuid(), fecha: a(d, 9 + j), paciente_id: k % 3 ? pac?.id || null : null, tutor_id: k % 3 ? pac?.tutor_id || null : null,
        cliente: k % 3 ? null : 'Venta mostrador', estado: pagado >= total ? 'cerrada' : 'abierta', items, total, pagado,
        pagos: pagado ? [{ id: uuid(), fecha: a(d, 9 + j), monto: pagado, medio: medios[k % 4] }] : [], veterinario_id: items[0].veterinario_id, creado: a(d, 9 + j) });
    }
  }
  return { productos, movimientos, cuentas, cierres_caja: [] };
}

// Hospital de ejemplo: un paciente hospitalizado, uno en UCI, una cirugía programada y exámenes.
function hospitalDeEjemplo(bd) {
  const ahora = Date.now(), h = n => new Date(ahora - n * 36e5).toISOString();
  const [p1, p2, p3] = bd.pacientes || [];
  const yo = bd.perfiles?.[0]?.id, arl = bd.perfiles?.[1]?.id;
  if (!p1) return { hospitalizaciones: [], cirugias: [], examenes: [] };
  const ind = (t, dosis, via, cada, desdeH) => ({ id: uuid(), tratamiento: t, dosis, via, cada_horas: cada, desde: h(desdeH) });
  const i1 = ind('Ringer lactato', '60 ml/h', 'IV', null, 30), i2 = ind('Maropitant', '1 mg/kg', 'SC', 24, 30), i3 = ind('Omeprazol', '1 mg/kg', 'IV', 12, 30);
  const ctl = (horas, temp, fc, fr, dolor, muc, nota) => ({ id: uuid(), fecha: h(horas), tipo: 'Control', temp, fc, fr, dolor, mucosas: muc, nota, por: yo });
  const hosp1 = { id: uuid(), paciente_id: p1.id, area: 'Hospitalización', cama: 'Jaula 2', ingreso: h(30), estado: 'internado', motivo: 'Gastroenteritis con deshidratación', diagnostico: 'Gastroenteritis aguda',
    veterinario_id: yo, dias_cobrados: 1, indicaciones: [i1, i2, i3],
    registros: [ctl(29, 39.6, 128, 28, 4, 'Rosadas', 'Decaída, vómito x1'), { id: uuid(), fecha: h(29), tipo: 'Tratamiento', indicacion_id: i2.id, nota: 'Maropitant 1 mg/kg SC', por: yo },
      { id: uuid(), fecha: h(17), tipo: 'Tratamiento', indicacion_id: i3.id, nota: 'Omeprazol 1 mg/kg IV', por: yo }, ctl(8, 38.9, 110, 24, 2, 'Rosadas', 'Más animada, acepta agua'),
      { id: uuid(), fecha: h(6), tipo: 'Alimentación', nota: 'Comió 1/3 de dieta gastrointestinal', por: arl }, ctl(2, 38.7, 104, 22, 1, 'Rosadas', '')] };
  const hosp2 = p3 ? { id: uuid(), paciente_id: p3.id, area: 'UCI', cama: 'UCI 1', ingreso: h(14), estado: 'internado', motivo: 'Torsión gástrica (postoperatorio)', diagnostico: 'Dilatación-vólvulo gástrico',
    veterinario_id: arl, dias_cobrados: 0, indicaciones: [ind('Metadona', '0,2 mg/kg', 'IV', 4, 14), ind('Lidocaína CRI', '50 µg/kg/min', 'IV', null, 14), ind('Cefazolina', '22 mg/kg', 'IV', 8, 14)],
    registros: [ctl(13, 37.2, 168, 36, 6, 'Pálidas', 'Recién salido de pabellón'), ctl(5, 38.1, 142, 30, 4, 'Rosadas', 'Arritmia ocasional'), ctl(1, 38.4, 132, 26, 3, 'Rosadas', '')] } : null;
  const manana = new Date(); manana.setDate(manana.getDate() + 1); manana.setHours(9, 0, 0, 0);
  const cirugias = [{ id: uuid(), paciente_id: (p2 || p1).id, fecha: manana.toISOString(), procedimiento: 'Limpieza dental con extracción', estado: 'programada', cirujano_id: yo, asa: 'II', duracion_min: 90,
      preop: { ayuno: false, examenes: true }, monitoreo: [] },
    ...(p3 ? [{ id: uuid(), paciente_id: p3.id, fecha: h(16), procedimiento: 'Gastropexia por torsión gástrica', estado: 'realizada', cirujano_id: arl, anestesista: 'Eric Savard', asa: 'IV', duracion_min: 120,
      preop: { ayuno: false, examenes: true, consentimiento: true, via: true, peso: true }, protocolo: 'Metadona + midazolam, inducción propofol, isoflurano',
      monitoreo: [{ hora: '22:10', fc: 150, fr: 14, spo2: 97, etco2: 42, temp: 37.4, pas: 98 }, { hora: '22:40', fc: 138, fr: 12, spo2: 98, etco2: 40, temp: 37.0, pas: 104 }],
      descripcion: 'Estómago rotado 180°, sin necrosis. Gastropexia incisional derecha.', postop: 'UCI, analgesia, ayuno 12 h', consentimiento: null }] : [])];
  const hemo = [['Hematocrito', '%', 37, 55, 33], ['Hemoglobina', 'g/dL', 12, 18, 11.2], ['Leucocitos', '×10³/µL', 6, 17, 19.8], ['Neutrófilos', '×10³/µL', 3, 11.5, 15.1], ['Plaquetas', '×10³/µL', 200, 500, 310]]
    .map(([parametro, unidad, min, max, valor]) => ({ parametro, unidad, min, max, valor: String(valor) }));
  const examenes = [{ id: uuid(), paciente_id: p1.id, tipo: 'Laboratorio', examen: 'Hemograma', fecha: h(28).slice(0, 10), estado: 'listo', laboratorio: '', resultados: hemo,
      informe: 'Leucocitosis neutrofílica leve, anemia leve.', adjuntos: [], visible_tutor: true, listo_en: h(26) },
    { id: uuid(), paciente_id: p1.id, tipo: 'Laboratorio', examen: 'Perfil renal', fecha: h(4).slice(0, 10), estado: 'en_proceso', laboratorio: 'Laboratorio externo', resultados: [], adjuntos: [] }];
  return { hospitalizaciones: [hosp1, hosp2].filter(Boolean), cirugias, examenes };
}

// Clientes de ejemplo: peluquería del día, una hora pedida desde el portal, presupuestos y puntos activados.
function clientesDeEjemplo(bd) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const a = (dias, h = 10, m = 0) => { const d = new Date(hoy); d.setDate(d.getDate() + dias); d.setHours(h, m); return d.toISOString(); };
  const productos = bd.productos || [];
  PELU_EJEMPLO.forEach(([nombre, tipo, area, precio, costo]) => { if (!productos.some(p => p.nombre === nombre)) productos.push({ id: uuid(), nombre, tipo, area, precio, costo, controla_stock: false, stock_minimo: 0, unidad: 'unidad', activo: true, creado: a(-1) }); });
  const P = n => productos.find(p => p.nombre === n);
  const sv = (...ns) => ns.map(P).filter(Boolean).map(p => ({ producto_id: p.id, nombre: p.nombre, precio: p.precio }));
  const [p1, p2, p3] = bd.pacientes || [];
  const pelu = [];
  const reg = (p, h, m, servicios, estado, extra = {}) => p && pelu.push({ id: uuid(), paciente_id: p.id, fecha: a(0, h, m), servicios, precio: servicios.reduce((s, x) => s + x.precio, 0), estado, peluquero: 'Daniela Soto', fotos: [], cobrado: false, creado: a(-2), ...extra });
  reg(p2, 9, 30, sv('Baño y corte perro mediano', 'Corte de uñas'), 'listo', { comportamiento: 'Tranquilo', indicaciones: 'Corte cachorro, dejar orejas largas', observaciones: 'Oído derecho con cerumen' });
  reg(p1, 11, 0, sv('Baño perro pequeño', 'Limpieza de oídos'), 'en_proceso', { comportamiento: 'Nervioso' });
  reg(p3, 15, 0, sv('Deslanado', 'Baño y corte perro mediano'), 'agendado', { comportamiento: 'Requiere bozal' });
  const t1 = p1 ? (bd.tutores || []).find(t => t.id === p1.tutor_id) : null;
  const solicitudes = p1 ? [{ id: uuid(), clinica_id: bd.clinicas?.[0]?.id, paciente_id: p1.id, tutor_id: p1.tutor_id, servicio: 'Vacuna', dia: a(2).slice(0, 10), franja: 'Tarde', motivo: 'Le toca la antirrábica', estado: 'pendiente', creado: a(-1, 20) }] : [];
  const it = (n, c = 1) => { const p = P(n); return p && { id: uuid(), producto_id: p.id, nombre: p.nombre, area: p.area, cantidad: c, precio: p.precio, descuento: 0 }; };
  const presupuestos = [];
  if (p3) { const items = [it('Limpieza dental'), it('Hemograma'), it('Perfil bioquímico'), it('Día de hospitalización')].filter(Boolean);
    presupuestos.push({ id: uuid(), paciente_id: p3.id, tutor_id: p3.tutor_id, fecha: a(-1, 12), titulo: 'Limpieza dental con exámenes previos', items, total: items.reduce((s, i) => s + i.precio * i.cantidad, 0), validez_dias: 15, estado: 'enviado', notas: 'Incluye anestesia inhalatoria y control a los 7 días.', creado: a(-1, 12) }); }
  if (p1 && t1) { const items = [it('Esterilización perra (hasta 20 kg)'), it('Collar isabelino M'), it('Control')].filter(Boolean);
    presupuestos.push({ id: uuid(), paciente_id: p1.id, tutor_id: p1.tutor_id, fecha: a(-3, 10), titulo: 'Esterilización', items, total: items.reduce((s, i) => s + i.precio * i.cantidad, 0), validez_dias: 30, estado: 'enviado', creado: a(-3, 10) }); }
  if (bd.clinicas?.[0] && bd.clinicas[0].puntos_pct == null) bd.clinicas[0].puntos_pct = 1;
  return { productos, peluqueria: pelu, solicitudes, presupuestos, campanas: [] };
}

// Administración de ejemplo: proveedores, una orden recibida y otra por recibir, y los turnos de esta semana.
function adminDeEjemplo(bd) {
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const a = dias => { const d = new Date(hoy); d.setDate(d.getDate() + dias); return d.toISOString(); };
  const proveedores = [
    { id: uuid(), nombre: 'Distribuidora VetSur', rut: '76.123.456-7', contacto: 'Paula Riquelme', telefono: '+56 9 8765 4321', correo: 'ventas@vetsur.example', condiciones: 'Pago a 30 días · despacho martes y viernes', activo: true, creado: a(-120) },
    { id: uuid(), nombre: 'Laboratorio Andino', rut: '77.987.654-3', contacto: 'Jorge Muñoz', telefono: '+56 9 1234 9876', correo: 'pedidos@labandino.example', condiciones: 'Pedido mínimo $150.000', activo: true, creado: a(-100) },
    { id: uuid(), nombre: 'Alimentos Mascota Feliz', telefono: '+56 9 5555 1111', condiciones: 'Contado', activo: true, creado: a(-60) }];
  const P = n => (bd.productos || []).find(p => p.nombre === n);
  const it = (n, cant, lote = '', venceDias = null) => { const p = P(n); return p && { id: uuid(), producto_id: p.id, nombre: p.nombre, cantidad: cant, costo: p.costo, lote, vence: venceDias ? a(venceDias).slice(0, 10) : '' }; };
  const c1 = [it('Óctuple', 20, 'A123', 200), it('Antirrábica', 20, 'R552', 120)].filter(Boolean);
  const c2 = [it('Royal Canin Gastrointestinal 2 kg', 6), it('Collar isabelino M', 10)].filter(Boolean);
  const tot = l => l.reduce((s, i) => s + i.cantidad * i.costo, 0);
  const compras = [
    { id: uuid(), proveedor_id: proveedores[0].id, fecha: a(-80), estado: 'recibida', items: c1, total: tot(c1), factura: '45122', recibida_en: a(-80), creado: a(-82) },
    { id: uuid(), proveedor_id: proveedores[2].id, fecha: a(-1), estado: 'enviada', items: c2, total: tot(c2), notas: 'Despachar antes del viernes', creado: a(-1) }];
  const lunes = new Date(hoy); lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  const turnos = [];
  (bd.perfiles || []).forEach((p, k) => {
    for (let i = 0; i < 6; i++) {
      const d = new Date(lunes); d.setDate(d.getDate() + i); const fecha = d.toISOString().slice(0, 10);
      if (i === 5 && k % 2) continue;
      const libre = (i + k) % 6 === 4;
      turnos.push({ id: uuid(), perfil_id: p.id, fecha, tipo: libre ? 'Libre' : i === 5 ? 'Guardia' : 'Turno', inicio: libre ? null : i === 5 ? '10:00' : k % 2 ? '13:00' : '09:00', fin: libre ? null : i === 5 ? '14:00' : k % 2 ? '21:00' : '18:00', creado: a(-7) });
    }
  });
  return { proveedores, compras, turnos };
}

// Un cierre de ejemplo: Navidad, toda la clínica.
function bloqueosDeEjemplo() {
  const y = new Date().getFullYear();
  return [{ id: uuid(), veterinario: null, desde: `${y}-12-25`, hasta: `${y}-12-25`, hora_inicio: null, hora_fin: null, motivo: 'Navidad', creado: new Date().toISOString() }];
}

export function demo() {
  let bd = JSON.parse(localStorage.getItem(CLAVE) || 'null') || semilla();
  bd.bloqueos ||= bloqueosDeEjemplo();
  if (!bd.productos) Object.assign(bd, gestionDeEjemplo(bd));
  if (!bd.hospitalizaciones) Object.assign(bd, hospitalDeEjemplo(bd));
  if (!bd.peluqueria) Object.assign(bd, clientesDeEjemplo(bd));
  if (!bd.proveedores) Object.assign(bd, adminDeEjemplo(bd));
  const grabar = () => localStorage.setItem(CLAVE, JSON.stringify(bd));
  grabar();
  const copia = x => JSON.parse(JSON.stringify(x));
  const conTutor = p => ({ ...p, tutor: bd.tutores.find(t => t.id === p.tutor_id) || null });
  // En modo prueba la auditoría se anota aquí mismo (en la nube la escriben los disparadores de la base).
  const AUDITADAS = new Set(['clinicas', 'perfiles', 'tutores', 'pacientes', 'consultas', 'vacunas', 'citas', 'documentos', 'productos', 'movimientos', 'cuentas',
    'cierres_caja', 'hospitalizaciones', 'cirugias', 'examenes', 'presupuestos', 'compras', 'proveedores', 'turnos']);
  const auditar = (tabla, accion, fila, campos = null) => {
    if (!AUDITADAS.has(tabla)) return;
    bd.auditoria ||= [];
    const res = tabla === 'cuentas' ? `Total $${fila.total} · pagado $${fila.pagado}` : tabla === 'compras' ? `Total $${fila.total} · ${fila.estado}` : String(fila.nombre || fila.titulo || fila.procedimiento || fila.examen || fila.motivo || fila.folio || fila.tipo || fila.id).slice(0, 120);
    bd.auditoria.unshift({ id: Date.now() + Math.random(), en: new Date().toISOString(), usuario: bd.perfiles?.[0]?.id, tabla, fila_id: fila.id, accion, campos, resumen: res });
    bd.auditoria.length = Math.min(bd.auditoria.length, 600);
  };
  const guardar = (tabla, fila) => {
    fila = copia(fila);
    bd[tabla] ||= [];
    if (fila.id && bd[tabla].some(x => x.id === fila.id)) {
      const i = bd[tabla].findIndex(x => x.id === fila.id), antes = bd[tabla][i];
      const campos = Object.keys(fila).filter(k => !['actualizado', 'creado', 'tutor', 'paciente'].includes(k) && JSON.stringify(fila[k]) !== JSON.stringify(antes[k])).sort();
      bd[tabla][i] = { ...antes, ...fila }; fila = bd[tabla][i];
      if (campos.length) auditar(tabla, 'cambiar', fila, campos);
    }
    else { fila.id = fila.id || uuid(); fila.creado = new Date().toISOString(); bd[tabla].push(fila); auditar(tabla, 'crear', fila); }
    grabar(); return copia(fila);
  };
  const contiene = (a, q) => String(a || '').toLowerCase().includes(q);
  const puntosDemo = tid => {
    const pct = Number(bd.clinicas[0]?.puntos_pct || 0); if (!pct) return 0;
    const suyas = (bd.cuentas || []).filter(c => c.tutor_id === tid && c.estado !== 'anulada');
    const usados = suyas.flatMap(c => c.items || []).filter(i => i.nombre === 'Canje de puntos').reduce((s, i) => s - i.precio * i.cantidad, 0);
    return Math.max(0, Math.floor(suyas.reduce((s, c) => s + Number(c.pagado || 0), 0) * pct / 100) - usados);
  };
  return {
    demo: true,
    reiniciar() { bd = semilla(); Object.assign(bd, gestionDeEjemplo(bd), hospitalDeEjemplo(bd)); Object.assign(bd, clientesDeEjemplo(bd)); Object.assign(bd, adminDeEjemplo(bd)); grabar(); },
    async clinica() { return copia(bd.clinicas[0]); },
    guardarClinica: async c => guardar('clinicas', c),
    async citas(desde, hasta) {
      return copia(bd.citas.filter(c => new Date(c.inicio) >= desde && new Date(c.inicio) < hasta).sort((a, b) => a.inicio.localeCompare(b.inicio)));
    },
    async citasDePaciente(pid) { return copia(bd.citas.filter(c => c.paciente_id === pid).sort((a, b) => b.inicio.localeCompare(a.inicio))); },
    guardarCita: async c => guardar('citas', c),
    async bloqueos() { return copia(bd.bloqueos).sort((a, b) => a.desde.localeCompare(b.desde)); },
    guardarBloqueo: async b => guardar('bloqueos', b),
    async buscarPacientes(q) {
      q = limpiarBusqueda(q).toLowerCase();
      return copia(bd.pacientes.map(conTutor).filter(p => !q || contiene(p.nombre, q) ||
        (p.tutor && (contiene(p.tutor.nombre, q) || contiene(p.tutor.telefono, q) || contiene(p.tutor.rut, q) || contiene(p.tutor.correo, q))))
        .sort((a, b) => (b.creado || '').localeCompare(a.creado || '')));
    },
    async buscarTutores(q) {
      q = limpiarBusqueda(q).toLowerCase(); if (!q) return [];
      return copia(bd.tutores.filter(t => contiene(t.nombre, q) || contiene(t.telefono, q) || contiene(t.rut, q)).slice(0, 10));
    },
    async paciente(id) { const p = bd.pacientes.find(x => x.id === id); if (!p) throw new Error('Paciente no encontrado'); return copia(conTutor(p)); },
    async pacientesDeTutor(tid) { return copia(bd.pacientes.filter(p => p.tutor_id === tid)); },
    guardarPaciente: async p => guardar('pacientes', p),
    guardarTutor: async t => guardar('tutores', t),
    async consultas(pid) { return copia(bd.consultas.filter(c => c.paciente_id === pid).sort((a, b) => b.fecha.localeCompare(a.fecha))); },
    guardarConsulta: async c => guardar('consultas', c),
    async vacunas(pid) { return copia(bd.vacunas.filter(v => v.paciente_id === pid).sort((a, b) => b.fecha.localeCompare(a.fecha))); },
    guardarVacuna: async v => guardar('vacunas', v),
    async vacunasPorVencer(desde, hasta) {
      return copia(bd.vacunas.filter(v => v.proxima && v.proxima >= desde && v.proxima <= hasta)
        .map(v => { const p = bd.pacientes.find(x => x.id === v.paciente_id); return { ...v, paciente: p ? conTutor(p) : null }; })
        .sort((a, b) => a.proxima.localeCompare(b.proxima)));
    },
    async perfiles() { return copia(bd.perfiles); },
    guardarPerfil: async p => guardar('perfiles', p),
    async invitaciones() { return copia(bd.invitaciones); },
    async invitar(correo, rol) {
      if (bd.invitaciones.some(i => i.correo === correo.toLowerCase())) throw new Error('Ese correo ya está invitado');
      return guardar('invitaciones', { correo: correo.toLowerCase(), rol });
    },
    async documentos(pid) { return copia(bd.documentos.filter(d => d.paciente_id === pid).sort((a, b) => b.fecha.localeCompare(a.fecha))); },
    async crearDocumento(d) {
      const folio = bd.documentos.filter(x => x.tipo === d.tipo).reduce((m, x) => Math.max(m, x.folio), 0) + 1;
      return guardar('documentos', { ...d, folio, fecha: new Date().toISOString(), anulado: false, firmado_por: 'demo-yo' });
    },
    async anularDocumento(id, motivo) { return guardar('documentos', { id, anulado: true, anulado_motivo: motivo }); },
    async enviarDocumento(id, pdf, extra) {
      const d = bd.documentos.find(x => x.id === id);
      const para = [d.contenido?.tutor?.correo, ...(extra || [])].filter(Boolean);
      guardar('documentos', { id, enviado_a: para, enviado_en: new Date().toISOString() });
      return { ok: true, para, simulado: true };
    },
    async borrar(tabla, id) { const x = (bd[tabla] || []).find(y => y.id === id); if (x) auditar(tabla, 'borrar', x); bd[tabla] = (bd[tabla] || []).filter(y => y.id !== id); grabar(); },
    async auditoria(desde) { return copia((bd.auditoria || []).filter(a => a.en >= desde)); },
    async filas(tabla) { return copia(bd[tabla] || []); },
    guardarFila: async (tabla, fila) => { bd[tabla] ||= []; return guardar(tabla, fila); },
    // Portal del tutor en modo prueba: mismo formato que la función mi_historial de la base.
    async miHistorial(correo) {
      const cl = bd.clinicas[0];
      const tutores = bd.tutores.filter(t => (t.correo || '').toLowerCase() === correo.toLowerCase());
      return copia(bd.pacientes.filter(p => tutores.some(t => t.id === p.tutor_id)).map(p => ({
        paciente: p, tutor: (({ nombre, telefono, direccion, rut, acepta_ofertas }) => ({ nombre, telefono, direccion, rut, acepta_ofertas }))(tutores.find(t => t.id === p.tutor_id)),
        clinica: { nombre: cl.nombre, telefono: cl.telefono, correo: cl.correo, direccion: cl.direccion, ciudad: cl.ciudad, sitio_web: cl.sitio_web, logo: cl.logo },
        consultas: bd.consultas.filter(k => k.paciente_id === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(k => ({ ...k, anamnesis: undefined, examen: undefined,
          veterinario: bd.perfiles.find(x => x.id === k.veterinario_id)?.nombre })),
        vacunas: bd.vacunas.filter(v => v.paciente_id === p.id),
        documentos: bd.documentos.filter(d => d.paciente_id === p.id),
        citas: bd.citas.filter(c => c.paciente_id === p.id && new Date(c.inicio) > new Date(Date.now() - 864e5) && ['agendada', 'confirmada'].includes(c.estado)),
        examenes: (bd.examenes || []).filter(e => e.paciente_id === p.id && e.visible_tutor && e.estado === 'listo'),
        presupuestos: (bd.presupuestos || []).filter(x => x.paciente_id === p.id && x.estado !== 'borrador'),
        solicitudes: (bd.solicitudes || []).filter(x => x.paciente_id === p.id && new Date(x.creado) > new Date(Date.now() - 30 * 864e5)).sort((a, b) => b.creado.localeCompare(a.creado)),
        puntos: puntosDemo(p.tutor_id)
      })).map(m => ({ ...m, clinica: { ...m.clinica, puntos_pct: cl.puntos_pct || 0 } })));
    },
    // El tutor pide hora y responde presupuestos (modo prueba): mismas reglas que las funciones de la base.
    async pedirHora(correo, { paciente_id, dia, franja, servicio, motivo }) {
      const mios = new Set(bd.tutores.filter(t => (t.correo || '').toLowerCase() === correo.toLowerCase()).map(t => t.id));
      const p = bd.pacientes.find(x => x.id === paciente_id && mios.has(x.tutor_id));
      if (!p) throw new Error('Mascota no encontrada');
      if (!dia || dia < new Date().toISOString().slice(0, 10)) throw new Error('Elige un día desde hoy en adelante');
      bd.solicitudes ||= [];
      if (bd.solicitudes.filter(s => s.tutor_id === p.tutor_id && s.estado === 'pendiente').length >= 3) throw new Error('Ya tienes 3 solicitudes pendientes. La clínica te contactará pronto.');
      guardar('solicitudes', { paciente_id: p.id, tutor_id: p.tutor_id, servicio: servicio || 'Consulta', dia, franja: ['Mañana', 'Tarde'].includes(franja) ? franja : 'Cualquiera', motivo: motivo || null, estado: 'pendiente' });
    },
    async responderPresupuesto(correo, id, acepta, nombre) {
      if (!String(nombre || '').trim()) throw new Error('Escribe tu nombre');
      const mios = new Set(bd.tutores.filter(t => (t.correo || '').toLowerCase() === correo.toLowerCase()).map(t => t.id));
      const x = (bd.presupuestos || []).find(y => y.id === id && y.estado === 'enviado' && mios.has(bd.pacientes.find(p => p.id === y.paciente_id)?.tutor_id));
      if (!x) throw new Error('Este presupuesto ya no está disponible');
      guardar('presupuestos', { id, estado: acepta ? 'aceptado' : 'rechazado', respuesta_nombre: nombre.trim(), respondido: new Date().toISOString() });
    },
    // El tutor actualiza sus datos (modo prueba): mismas reglas que la función actualizar_mis_datos de la base.
    async actualizarMisDatos(correo, p) {
      const ahora = new Date().toISOString(), c = correo.toLowerCase();
      if (p.tutor) {
        if (!String(p.tutor.nombre || '').trim()) throw new Error('El nombre no puede quedar vacío');
        bd.tutores.filter(t => (t.correo || '').toLowerCase() === c).forEach(t => Object.assign(t, {
          nombre: p.tutor.nombre.trim(), telefono: p.tutor.telefono || null, direccion: p.tutor.direccion || null, rut: p.tutor.rut || null,
          acepta_ofertas: !!p.tutor.acepta_ofertas, actualizado_tutor: ahora }));
      }
      const mios = new Set(bd.tutores.filter(t => (t.correo || '').toLowerCase() === c).map(t => t.id));
      (p.mascotas || []).forEach(m => { const x = bd.pacientes.find(y => y.id === m.id && mios.has(y.tutor_id)); if (x) Object.assign(x, {
        color: m.color || null, chip: m.chip || null, nacimiento: m.nacimiento || null, esterilizado: !!m.esterilizado, nota_tutor: m.nota_tutor || null, actualizado_tutor: ahora }); });
      grabar();
    },
    // Verificación local en modo prueba.
    verificar(codigo) { const d = bd.documentos.find(x => x.codigo === String(codigo).toUpperCase()); return d ? copia(d) : null; }
  };
}

// Panel del vendedor en modo prueba: la clínica de ejemplo con sus cuentas reales y otras clínicas inventadas.
export function metricasDemo() {
  let bd = {}; try { bd = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { }
  const n = k => (bd[k] || []).length, hace = d => new Date(Date.now() - d * 864e5).toISOString();
  const en = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
  const desde = Date.now() - 30 * 864e5, cuenta = (k, campo) => (bd[k] || []).filter(x => new Date(x[campo]) >= desde && new Date(x[campo]) <= Date.now()).length;
  // Logos de ejemplo (algunas clínicas aún no suben el suyo: se ven en blanco).
  const logo = (txt, a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="80" height="80" rx="18" fill="url(#g)"/><text x="40" y="51" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="#fff" text-anchor="middle">${txt}</text></svg>`);
  const cl0 = bd.clinicas?.[0] || {};
  const propia = { id: 'demo-los-andes', nombre: cl0.nombre || 'Veterinaria Los Andes', ciudad: cl0.ciudad || 'Los Andes', logo: cl0.logo || null, telefono: cl0.telefono || '', correo: cl0.correo || '', direccion: cl0.direccion || '', creado: hace(40), plan: 'Profesional', plan_hasta: en(200),
    usuarios: n('perfiles'), veterinarios: (bd.perfiles || []).filter(p => p.agenda_nombre).length, tutores: n('tutores'), tutores_portal: 1, pacientes: n('pacientes'),
    consultas_30: cuenta('consultas', 'fecha'), citas_30: cuenta('citas', 'inicio'), citas_web_30: (bd.citas || []).filter(c => c.origen === 'web' && new Date(c.inicio) >= desde && new Date(c.inicio) <= Date.now()).length,
    documentos_30: (bd.documentos || []).filter(d => d.folio != null).length, ultima_actividad: hace(0), consultas_mes: [0, 0, 0, 0, 1, Math.max(1, cuenta('consultas', 'fecha'))] };
  const c = (logo, nombre, ciudad, creado, plan, hasta, usuarios, vets, tutores, portal, pacientes, cons, citas, web, docs, ult, mes) =>
    ({ id: 'demo-' + nombre.toLowerCase().replace(/\W+/g, '-'), logo, nombre, ciudad, creado: hace(creado), plan, plan_hasta: hasta == null ? null : en(hasta), usuarios, veterinarios: vets, tutores, tutores_portal: portal,
      pacientes, consultas_30: cons, citas_30: citas, citas_web_30: web, documentos_30: docs, ultima_actividad: ult == null ? null : hace(ult), consultas_mes: mes });
  return {
    generado: new Date().toISOString(), bianca_30: 412,
    clinicas: [propia,
      c(logo('CP', '#2bb3ab', '#1a8f8a'), 'Clínica Veterinaria Patitas', 'Viña del Mar', 150, 'Profesional', 120, 6, 4, 512, 188, 701, 268, 301, 122, 143, 0, [180, 205, 231, 244, 259, 268]),
      c(logo('HC', '#3a7bd5', '#1f4e9c'), 'Hospital Veterinario Costa', 'Valparaíso', 210, 'Clínica plus', 9, 14, 9, 1320, 402, 1804, 611, 689, 240, 377, 0, [498, 530, 566, 590, 602, 611]),
      c(logo('VS', '#7a64d6', '#5b48b0'), 'VetSur', 'Concepción', 95, 'Básico', 60, 3, 2, 210, 41, 266, 88, 97, 12, 40, 2, [0, 22, 51, 70, 81, 88]),
      c(null, 'Centro Veterinario Andino', 'San Felipe', 18, 'Prueba', 12, 2, 2, 48, 6, 55, 31, 36, 8, 14, 1, [0, 0, 0, 0, 9, 31]),
      c(logo('MF', '#f08a5d', '#c8553d'), 'Mascotas Felices', 'Rancagua', 120, 'Básico', 30, 2, 1, 95, 9, 120, 7, 10, 0, 2, 19, [40, 36, 30, 21, 12, 7]),
      c(null, 'Huellitas Vet', 'La Serena', 45, 'Prueba', -5, 1, 1, 6, 0, 6, 0, 0, 0, 0, 41, [0, 0, 0, 3, 0, 0])]
  };
}
