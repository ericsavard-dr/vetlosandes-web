// Trabajo sin internet: cada equipo guarda una copia de los datos de su clínica (IndexedDB).
// Lo que se cambia sin señal queda en una cola y se sube al volver la conexión; luego se bajan los cambios del resto del equipo.
// Si dos personas cambian lo mismo sin conexión, queda el último cambio que llega.

const TABLAS = ['clinicas', 'perfiles', 'invitaciones', 'tutores', 'pacientes', 'consultas', 'vacunas', 'citas', 'documentos', 'bloqueos',
  'productos', 'movimientos', 'cuentas', 'cierres_caja', 'hospitalizaciones', 'cirugias', 'examenes', 'presupuestos', 'peluqueria', 'solicitudes', 'campanas', 'proveedores', 'compras', 'turnos'];
const OPCIONALES = new Set(['bloqueos', 'productos', 'movimientos', 'cuentas', 'cierres_caja', 'hospitalizaciones', 'cirugias', 'examenes', 'presupuestos', 'peluqueria', 'solicitudes', 'campanas', 'proveedores', 'compras', 'turnos']);              // tablas agregadas después: si faltan en la base, se omiten
const SOLO_ACTUALIZAR = new Set(['clinicas', 'perfiles']);   // filas que solo se editan, nunca se crean desde la app
const uuid = () => crypto.randomUUID();
const copia = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
const limpiarBusqueda = q => String(q || '').replace(/[,()*%\\]/g, ' ').trim().toLowerCase();
const contiene = (a, q) => String(a || '').toLowerCase().includes(q);
const esErrorDeRed = e => !navigator.onLine || /fetch|network|Failed|Load failed|timeout/i.test(String(e?.message || e));

function abrir(nombre) {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(nombre, 6);
    r.onupgradeneeded = () => {
      const d = r.result;
      TABLAS.forEach(t => { if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: 'id' }); });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      if (!d.objectStoreNames.contains('cola')) d.createObjectStore('cola', { keyPath: 'n', autoIncrement: true });
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
const prom = req => new Promise((ok, mal) => { req.onsuccess = () => ok(req.result); req.onerror = () => mal(req.error); });

export async function crearLocal(sb, usuarioId, { generarPDFBase64 } = {}) {
  const idb = await abrir('app-vet-' + usuarioId);
  const tx = (stores, modo = 'readonly') => idb.transaction(stores, modo);
  const todos = t => prom(tx(t).objectStore(t).getAll());
  const uno = (t, id) => prom(tx(t).objectStore(t).get(id));
  const poner = (t, filas) => new Promise((ok, mal) => {
    const x = tx(t, 'readwrite'); filas.forEach(f => x.objectStore(t).put(f)); x.oncomplete = ok; x.onerror = () => mal(x.error);
  });
  const quitar = (t, id) => prom(tx(t, 'readwrite').objectStore(t).delete(id));
  const meta = { get: k => prom(tx('meta').objectStore('meta').get(k)), set: (k, v) => prom(tx('meta', 'readwrite').objectStore('meta').put(v, k)) };
  const cola = { todas: () => todos('cola'), agregar: op => prom(tx('cola', 'readwrite').objectStore('cola').add(op)), quitar: n => prom(tx('cola', 'readwrite').objectStore('cola').delete(n)) };

  const oyentes = new Set();
  let sincronizando = null, ultimo = await meta.get('ultima_sync'), errores = (await meta.get('errores')) || [];
  const avisarEstado = async () => { const e = await estado(); oyentes.forEach(f => f(e)); };
  async function estado() { return { enLinea: navigator.onLine, pendientes: (await cola.todas()).length, ultima: ultimo, sincronizando: !!sincronizando, errores }; }

  // Fila tal como va a la base: sin datos unidos que agrega la app.
  const sinUniones = f => { const { tutor, paciente, ...resto } = f; return resto; };

  async function guardar(tabla, fila) {
    fila = copia(fila);
    const previa = fila.id ? await uno(tabla, fila.id) : null;
    const nueva = previa ? { ...previa, ...fila } : { id: fila.id || uuid(), creado: new Date().toISOString(), ...fila };
    nueva.actualizado = new Date().toISOString();
    await poner(tabla, [sinUniones(nueva)]);
    await cola.agregar({ op: previa ? 'actualizar' : 'crear', tabla, id: nueva.id, fila: previa ? sinUniones(fila) : sinUniones(nueva) });
    pronto();
    return copia(nueva);
  }

  // ---------- Sincronización ----------
  async function subir() {
    for (const op of await cola.todas()) {
      try {
        if (op.op === 'borrar') {
          const { error } = await sb.from(op.tabla).delete().eq('id', op.id); if (error) throw error;
        } else if (op.op === 'enviar') {
          const doc = await uno('documentos', op.id);
          if (!doc) { await cola.quitar(op.n); continue; }
          if (doc.folio == null) continue;                  // espera a que el documento tenga folio en la nube
          const pdf_base64 = await generarPDFBase64(doc);
          const { data, error } = await sb.functions.invoke('correo', { body: { accion: 'documento', documento_id: op.id, pdf_base64, extra: op.extra } });
          if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (e) { /* sin JSON */ } throw new Error(m); }
          if (!data?.ok) throw new Error(data?.error || 'No se pudo enviar');
          await poner('documentos', [{ ...doc, enviado_a: data.para, enviado_en: new Date().toISOString() }]);
        } else {
          const fila = { ...op.fila }; delete fila.actualizado;
          if (op.tabla === 'documentos' && op.op === 'crear') { delete fila.folio; }
          let q;
          if (op.op === 'actualizar' || SOLO_ACTUALIZAR.has(op.tabla)) { const { id, ...resto } = fila; q = sb.from(op.tabla).update(resto).eq('id', op.id); }
          else if (op.tabla === 'documentos') q = sb.from(op.tabla).insert(fila);
          else q = sb.from(op.tabla).upsert(fila);
          const { data, error } = await q.select().maybeSingle(); if (error) throw error;
          if (data) await poner(op.tabla, [data]);
        }
        await cola.quitar(op.n);
      } catch (e) {
        if (esErrorDeRed(e)) throw e;                        // sin señal: se reintenta más tarde, en orden
        console.error('Cambio rechazado', op, e);
        errores = [...errores.slice(-9), { en: new Date().toISOString(), tabla: op.tabla, mensaje: e.message || String(e) }];
        await meta.set('errores', errores);
        await cola.quitar(op.n);                             // la base lo rechazó (permisos o datos inválidos): no reintentar
      }
    }
  }

  async function bajar() {
    let recibidos = 0;
    const marcas = (await meta.get('marcas')) || {};
    const pendientes = new Set((await cola.todas()).map(o => o.tabla + ':' + o.id));
    for (const t of TABLAS) {
      for (;;) {
        let q = sb.from(t).select('*').order('actualizado').limit(500);
        if (marcas[t]) q = q.gt('actualizado', marcas[t]);
        const { data, error } = await q;
        // Una tabla nueva que la base aún no tiene (falta volver a correr esquema.sql) no detiene la sincronización del resto.
        if (error && OPCIONALES.has(t) && /does not exist|not find|42P01|PGRST205|no table/i.test(`${error.code} ${error.message}`)) break;
        if (error) throw error;
        if (!data.length) break;
        await poner(t, data.filter(f => !pendientes.has(t + ':' + f.id))); recibidos += data.length;
        marcas[t] = data[data.length - 1].actualizado;
        if (data.length < 500) break;
      }
    }
    let qb = sb.from('borrados').select('*').order('id').limit(1000);
    if (marcas.borrados) qb = qb.gt('id', marcas.borrados);
    const { data: borr, error } = await qb; if (error) throw error;
    for (const b of borr || []) { if (TABLAS.includes(b.tabla)) await quitar(b.tabla, b.fila_id); marcas.borrados = b.id; recibidos++; }
    await meta.set('marcas', marcas);
    return recibidos;
  }

  function sincronizar() {
    if (sincronizando) return sincronizando;
    if (!navigator.onLine) { avisarEstado(); return Promise.resolve(false); }
    sincronizando = (async () => {
      avisarEstado();
      let nuevos = 0;
      try { await subir(); nuevos = await bajar(); ultimo = new Date().toISOString(); await meta.set('ultima_sync', ultimo); return true; }
      catch (e) { console.warn('Sincronización pendiente:', e.message || e); return false; }
      finally { sincronizando = null; await avisarEstado(); if (nuevos) oyentes.forEach(f => f({ cambio: true })); }
    })();
    return sincronizando;
  }
  let temporizador;
  function pronto() { clearTimeout(temporizador); temporizador = setTimeout(sincronizar, 800); avisarEstado(); }
  window.addEventListener('online', () => sincronizar());
  window.addEventListener('offline', () => avisarEstado());
  setInterval(sincronizar, 60000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sincronizar());

  const conTutor = async p => ({ ...p, tutor: p.tutor_id ? (await uno('tutores', p.tutor_id)) || null : null });
  const entre = (x, a, b) => x >= a && x < b;

  return {
    demo: false, local: true,
    tieneDatos: async () => !!(await meta.get('marcas')),
    async pendientes() { return (await cola.todas()).length; },
    cerrar() { idb.close(); },
    sincronizar, estado, alCambiar: f => { oyentes.add(f); return () => oyentes.delete(f); },
    limpiarErrores: async () => { errores = []; await meta.set('errores', []); avisarEstado(); },
    async clinica() {
      const yo = await uno('perfiles', usuarioId);
      return copia((await todos('clinicas')).find(c => c.id === yo?.clinica_id) || (await todos('clinicas'))[0]);
    },
    guardarClinica: c => guardar('clinicas', c),
    async citas(desde, hasta) {
      const a = desde.toISOString(), b = hasta.toISOString();
      return (await todos('citas')).filter(c => entre(new Date(c.inicio).toISOString(), a, b)).sort((x, y) => new Date(x.inicio) - new Date(y.inicio));
    },
    async citasDePaciente(pid) { return (await todos('citas')).filter(c => c.paciente_id === pid).sort((x, y) => new Date(y.inicio) - new Date(x.inicio)); },
    guardarCita: c => guardar('citas', c),
    async bloqueos() { return (await todos('bloqueos')).sort((a, b) => a.desde.localeCompare(b.desde)); },
    guardarBloqueo: b => guardar('bloqueos', b),
    async buscarPacientes(q) {
      q = limpiarBusqueda(q);
      const tutores = new Map((await todos('tutores')).map(t => [t.id, t]));
      return (await todos('pacientes')).map(p => ({ ...p, tutor: tutores.get(p.tutor_id) || null }))
        .filter(p => !q || contiene(p.nombre, q) || (p.tutor && ['nombre', 'telefono', 'rut', 'correo'].some(k => contiene(p.tutor[k], q))))
        .sort((a, b) => (b.creado || '').localeCompare(a.creado || '')).slice(0, 100);
    },
    async buscarTutores(q) {
      q = limpiarBusqueda(q); if (!q) return [];
      return (await todos('tutores')).filter(t => ['nombre', 'telefono', 'rut'].some(k => contiene(t[k], q))).slice(0, 10);
    },
    async paciente(id) { const p = await uno('pacientes', id); if (!p) throw new Error('Paciente no encontrado'); return conTutor(p); },
    async pacientesDeTutor(tid) { return (await todos('pacientes')).filter(p => p.tutor_id === tid).sort((a, b) => a.nombre.localeCompare(b.nombre)); },
    guardarPaciente: p => guardar('pacientes', p),
    guardarTutor: t => guardar('tutores', t),
    async consultas(pid) { return (await todos('consultas')).filter(c => c.paciente_id === pid).sort((a, b) => new Date(b.fecha) - new Date(a.fecha)); },
    guardarConsulta: c => guardar('consultas', c),
    async vacunas(pid) { return (await todos('vacunas')).filter(v => v.paciente_id === pid).sort((a, b) => b.fecha.localeCompare(a.fecha)); },
    guardarVacuna: v => guardar('vacunas', v),
    async vacunasPorVencer(desde, hasta) {
      const ps = new Map((await todos('pacientes')).map(p => [p.id, p])), ts = new Map((await todos('tutores')).map(t => [t.id, t]));
      return (await todos('vacunas')).filter(v => v.proxima && v.proxima >= desde && v.proxima <= hasta)
        .map(v => { const p = ps.get(v.paciente_id); return { ...v, paciente: p ? { ...p, tutor: ts.get(p.tutor_id) || null } : null }; })
        .sort((a, b) => a.proxima.localeCompare(b.proxima));
    },
    async perfiles() { return (await todos('perfiles')).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '')); },
    guardarPerfil: p => guardar('perfiles', p),
    async invitaciones() { return todos('invitaciones'); },
    async invitar(correo, rol) {
      if ((await todos('invitaciones')).some(i => i.correo === correo.toLowerCase())) throw new Error('Ese correo ya está invitado');
      const c = await this.clinica();
      return guardar('invitaciones', { correo: correo.toLowerCase(), rol, clinica_id: c.id });
    },
    async documentos(pid) { return (await todos('documentos')).filter(d => d.paciente_id === pid).sort((a, b) => new Date(b.fecha) - new Date(a.fecha)); },
    async crearDocumento(d) { return guardar('documentos', { ...d, folio: null, fecha: new Date().toISOString(), anulado: false }); },
    async anularDocumento(id, motivo) { return guardar('documentos', { id, anulado: true, anulado_motivo: motivo }); },
    async enviarDocumento(id, pdf, extra) {
      await cola.agregar({ op: 'enviar', tabla: 'documentos', id, extra });
      const doc = await uno('documentos', id);
      const para = [doc?.contenido?.tutor?.correo, ...(extra || [])].filter(Boolean);
      if (navigator.onLine) await sincronizar();
      const enviado = (await cola.todas()).every(o => !(o.op === 'enviar' && o.id === id));
      return { ok: true, para, enCola: !enviado };
    },
    async borrar(tabla, id) { await quitar(tabla, id); await cola.agregar({ op: 'borrar', tabla, id }); pronto(); },
    async filas(tabla) { return todos(tabla); },
    guardarFila: (tabla, fila) => guardar(tabla, fila),
    // La auditoría se lee directo de la nube (necesita internet; solo el administrador la ve).
    async auditoria(desde) {
      const { data, error } = await sb.from('auditoria').select('*').gte('en', desde).order('en', { ascending: false }).limit(2000);
      if (error) throw new Error(navigator.onLine ? error.message : 'Necesitas internet para ver la auditoría');
      return data;
    }
  };
}
