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
    async borrar(tabla, id) { ok(await sb.from(tabla).delete().eq('id', id)); }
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
      { id: uuid(), paciente_id: p1.id, tipo: 'Vacuna', producto: 'Óctuple', fecha: f(-350), proxima: f(1), lote: 'A123' },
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

export function demo() {
  let bd = JSON.parse(localStorage.getItem(CLAVE) || 'null') || semilla();
  const grabar = () => localStorage.setItem(CLAVE, JSON.stringify(bd));
  grabar();
  const copia = x => JSON.parse(JSON.stringify(x));
  const conTutor = p => ({ ...p, tutor: bd.tutores.find(t => t.id === p.tutor_id) || null });
  const guardar = (tabla, fila) => {
    fila = copia(fila);
    if (fila.id && bd[tabla].some(x => x.id === fila.id)) { const i = bd[tabla].findIndex(x => x.id === fila.id); bd[tabla][i] = { ...bd[tabla][i], ...fila }; fila = bd[tabla][i]; }
    else { fila.id = fila.id || uuid(); fila.creado = new Date().toISOString(); bd[tabla].push(fila); }
    grabar(); return copia(fila);
  };
  const contiene = (a, q) => String(a || '').toLowerCase().includes(q);
  return {
    demo: true,
    reiniciar() { bd = semilla(); grabar(); },
    async clinica() { return copia(bd.clinicas[0]); },
    guardarClinica: async c => guardar('clinicas', c),
    async citas(desde, hasta) {
      return copia(bd.citas.filter(c => new Date(c.inicio) >= desde && new Date(c.inicio) < hasta).sort((a, b) => a.inicio.localeCompare(b.inicio)));
    },
    async citasDePaciente(pid) { return copia(bd.citas.filter(c => c.paciente_id === pid).sort((a, b) => b.inicio.localeCompare(a.inicio))); },
    guardarCita: async c => guardar('citas', c),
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
    async borrar(tabla, id) { bd[tabla] = bd[tabla].filter(x => x.id !== id); grabar(); },
    // Portal del tutor en modo prueba: mismo formato que la función mi_historial de la base.
    async miHistorial(correo) {
      const cl = bd.clinicas[0];
      const tutores = bd.tutores.filter(t => (t.correo || '').toLowerCase() === correo.toLowerCase());
      return copia(bd.pacientes.filter(p => tutores.some(t => t.id === p.tutor_id)).map(p => ({
        paciente: p, tutor: { nombre: tutores.find(t => t.id === p.tutor_id).nombre },
        clinica: { nombre: cl.nombre, telefono: cl.telefono, correo: cl.correo, direccion: cl.direccion, ciudad: cl.ciudad, sitio_web: cl.sitio_web, logo: cl.logo },
        consultas: bd.consultas.filter(k => k.paciente_id === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(k => ({ ...k, anamnesis: undefined, examen: undefined,
          veterinario: bd.perfiles.find(x => x.id === k.veterinario_id)?.nombre })),
        vacunas: bd.vacunas.filter(v => v.paciente_id === p.id),
        documentos: bd.documentos.filter(d => d.paciente_id === p.id),
        citas: bd.citas.filter(c => c.paciente_id === p.id && new Date(c.inicio) > new Date(Date.now() - 864e5) && ['agendada', 'confirmada'].includes(c.estado))
      })));
    },
    // Verificación local en modo prueba.
    verificar(codigo) { const d = bd.documentos.find(x => x.codigo === String(codigo).toUpperCase()); return d ? copia(d) : null; }
  };
}
