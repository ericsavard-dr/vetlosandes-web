/**
 * Reservas de consultas · Veterinaria Los Andes
 * 1. Pegar en script.google.com (cuenta Google de la veterinaria).
 * 2. Ejecutar una vez la función "configurar" (crea los 2 calendarios y la planilla).
 * 3. Implementar > Nueva implementación > Aplicación web
 *    (Ejecutar como: yo · Quién tiene acceso: cualquier persona).
 * La URL que termina en /exec va en RESERVAS_API dentro de index.html.
 *
 * Conexión con la app clínica (Supabase):
 * 4. Configuración del proyecto (ícono de engranaje) > Propiedades del script > agregar:
 *      SUPABASE_URL          = https://xxxx.supabase.co
 *      SUPABASE_SERVICE_KEY  = clave "service_role" (o "secret") de Supabase > Project Settings > API Keys
 *    Esa clave es privada: solo va aquí, nunca en la página web ni en la app.
 * 5. Ejecutar una vez la función "instalarTareas" (envía los recordatorios 24 h antes, cada 15 minutos revisa).
 * 6. Implementar > Gestionar implementaciones > editar > Nueva versión (la URL /exec no cambia).
 */
const VETS = ['Eric Savard', 'Arlette Borie'];
const PROPS = PropertiesService.getScriptProperties();
const AVISO_CORREO = 'contacto@vetlosandes.cl';
// Quién recibe el aviso de cada reserva: siempre la veterinaria y el control interno,
// más el correo personal del veterinario con quien se agendó la hora.
const AVISO_SIEMPRE = ['contacto@vetlosandes.cl', 'dr.ericsavard@gmail.com'];
const AVISO_VET = {
  'Eric Savard':   'ericsavard2001@yahoo.com',
  'Arlette Borie': 'arletteesfrocar@gmail.com'
};

const ZONA = 'America/Santiago';
const MIN = 30;
const H_ERIC = [['09:00','13:00'],['14:00','18:00']];
const H_ARL = [['13:00','20:00']];
const HORARIOS = {
  'Eric Savard':   {1:H_ERIC, 2:H_ERIC, 3:H_ERIC, 4:H_ERIC, 5:H_ERIC, 6:[['09:00','13:00']]},
  'Arlette Borie': {1:H_ARL, 2:H_ARL, 3:H_ARL, 4:H_ARL, 5:H_ARL, 6:[['16:00','18:00']]}
};

function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function cal_(vet){ const id = PROPS.getProperty('CAL_' + vet); return id ? CalendarApp.getCalendarById(id) : null; }
function fecha_(f, h){ return Utilities.parseDate(f + ' ' + h, ZONA, 'yyyy-MM-dd HH:mm'); }
function bloques_(f, vet){
  const dia = Number(Utilities.formatDate(fecha_(f,'12:00'), ZONA, 'u')) % 7; // 1=lun ... 6=sáb, 0=dom
  const out = [];
  ((HORARIOS[vet] || {})[dia] || []).forEach(([a,b]) => {
    let t = fecha_(f,a).getTime(); const fin = fecha_(f,b).getTime();
    while (fin >= t + MIN*60000){ out.push(Utilities.formatDate(new Date(t), ZONA, 'HH:mm')); t += MIN*60000; }
  });
  return out;
}
function ocupadas_(vet, f){
  const c = cal_(vet);
  // Horas tomadas en Google Calendar (incluye bloqueos manuales) y en la agenda de la app clínica.
  const rangos = [];
  if (c) c.getEvents(fecha_(f,'00:00'), fecha_(f,'23:59')).forEach(e => rangos.push([e.getStartTime().getTime(), e.getEndTime().getTime()]));
  citasApp_(vet, f).forEach(x => { const a = new Date(x.inicio).getTime(); rangos.push([a, a + x.duracion_min*60000]); });
  return bloques_(f, vet).filter(h => {
    const ini = fecha_(f,h).getTime(), fin = ini + MIN*60000;
    return rangos.some(([a, b]) => fin > a && b > ini);
  });
}

// ---------- Supabase (app clínica) ----------
function sbActivo_(){ return !!(PROPS.getProperty('SUPABASE_URL') && PROPS.getProperty('SUPABASE_SERVICE_KEY')); }
function sb_(metodo, ruta, cuerpo){
  const r = UrlFetchApp.fetch(PROPS.getProperty('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/' + ruta, {
    method: metodo, muteHttpExceptions: true, contentType: 'application/json',
    headers: {apikey: PROPS.getProperty('SUPABASE_SERVICE_KEY'), Prefer: 'return=representation'},
    payload: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  if (r.getResponseCode() >= 300) throw new Error('Supabase ' + r.getResponseCode() + ': ' + r.getContentText());
  const t = r.getContentText(); return t ? JSON.parse(t) : null;
}
function citasApp_(vet, f){
  if (!sbActivo_()) return [];
  try {
    const desde = fecha_(f,'00:00').toISOString(), hasta = fecha_(f,'23:59').toISOString();
    // Las reservas web ya están en Calendar; aquí solo faltan las agendadas desde la app.
    return sb_('get', 'citas?select=inicio,duracion_min&origen=eq.app&estado=neq.cancelada&veterinario=eq.' + encodeURIComponent(vet) +
      '&inicio=gte.' + encodeURIComponent(desde) + '&inicio=lte.' + encodeURIComponent(hasta)) || [];
  } catch (err) { Logger.log(err); return []; }
}

// GET ?vet=Eric%20Savard&fecha=2026-12-10  ->  {ocupadas:["09:00",...]}
function doGet(e){
  if (e.parameter.accion === 'version') return json_({v: 2, suscripcion: true});
  const vet = e.parameter.vet, f = e.parameter.fecha;
  if (!VETS.includes(vet) || !/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return json_({ocupadas: []});
  return json_({ocupadas: ocupadas_(vet, f)});
}

// POST {vet, fecha, hora, tutor, fono, mascota, especie, correo, motivo, ofertas}
function doPost(e){
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.tipo === 'suscripcion') return suscribir_(d);
    const limpio = s => String(s || '').slice(0, 300);
    if (!VETS.includes(d.vet)) return json_({ok:false, error:'Veterinario no válido.'});
    if (!bloques_(d.fecha, d.vet).includes(d.hora)) return json_({ok:false, error:'Ese horario no es de atención.'});
    const ini = fecha_(d.fecha, d.hora);
    if (Date.now() > ini.getTime()) return json_({ok:false, error:'Esa hora ya pasó.'});
    if (ocupadas_(d.vet, d.fecha).includes(d.hora)) return json_({ok:false, error:'Esa hora se acaba de tomar. Elige otra.'});
    const fin = new Date(ini.getTime() + MIN*60000);
    const titulo = 'Consulta: ' + limpio(d.mascota) + ' (' + limpio(d.especie) + ') · ' + limpio(d.tutor);
    const desc = 'Tutor: ' + limpio(d.tutor) + '\nWhatsApp: ' + limpio(d.fono) + '\nCorreo: ' + limpio(d.correo) +
      '\nAcepta ofertas: ' + (d.ofertas === 'si' ? 'sí' : 'no') + '\nMascota: ' + limpio(d.mascota) + ' (' + limpio(d.especie) + ')\nMotivo: ' + limpio(d.motivo) +
      '\n\nReservado desde vetlosandes.cl';
    const opts = {description: desc, location: "O'Higgins 178, Los Andes"};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo || '')) return json_({ok:false, error:'Ingresa un correo válido.'});
    opts.guests = d.correo; opts.sendInvites = true;
    const ev = cal_(d.vet).createEvent(titulo, ini, fin, opts);
    registrar_(d);
    if (sbActivo_()) {
      try {
        sb_('post', 'citas', {inicio: ini.toISOString(), duracion_min: MIN, veterinario: d.vet, tutor_nombre: limpio(d.tutor),
          telefono: limpio(d.fono), correo: limpio(d.correo), mascota: limpio(d.mascota), especie: limpio(d.especie),
          motivo: limpio(d.motivo), origen: 'web', evento_google_id: ev.getId()});
      } catch (err) { Logger.log(err); }
    }
    const para = AVISO_SIEMPRE.concat(AVISO_VET[d.vet] || []).join(',');
    MailApp.sendEmail(para, 'Nueva reserva · ' + d.vet + ' · ' + d.fecha + ' ' + d.hora, desc,
      {name: 'Reservas vetlosandes.cl', replyTo: d.correo});
    return json_({ok:true});
  } catch (err) {
    return json_({ok:false, error:'No se pudo reservar. Escríbenos por WhatsApp.'});
  } finally { lock.releaseLock(); }
}

// Guarda cada reserva en la hoja "Clientes" para el registro y futuros correos.
// Solo enviar ofertas a quienes tengan "si" en la columna Acepta ofertas.
function registrar_(d){
  const id = PROPS.getProperty('PLANILLA'); if (!id) return;
  const ss = SpreadsheetApp.openById(id);
  const h = ss.getSheetByName('Clientes') || ss.insertSheet('Clientes');
  if (h.getLastRow() === 0) h.appendRow(['Fecha registro','Tutor','Correo','WhatsApp','Mascota','Especie','Veterinario','Día consulta','Hora','Motivo','Acepta ofertas']);
  const t = s => String(s || '').slice(0, 300).replace(/^[=+\-@]/, "'$&");
  h.appendRow([new Date(), t(d.tutor), t(d.correo), t(d.fono), t(d.mascota), t(d.especie), t(d.vet), t(d.fecha), t(d.hora), t(d.motivo), d.ofertas === 'si' ? 'si' : 'no']);
}

// Inscripción desde el pop-up de la web: hoja "Suscriptores" + correo de bienvenida.
function suscribir_(d){
  const correo = String(d.correo || '').trim().toLowerCase().slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) return json_({ok:false, error:'Ingresa un correo válido.'});
  if (d.acepta !== 'si') return json_({ok:false, error:'Debes aceptar recibir información para inscribirte.'});
  const id = PROPS.getProperty('PLANILLA'); if (!id) return json_({ok:false, error:'No se pudo inscribir.'});
  const ss = SpreadsheetApp.openById(id);
  const h = ss.getSheetByName('Suscriptores') || ss.insertSheet('Suscriptores');
  if (h.getLastRow() === 0) h.appendRow(['Fecha registro','Nombre','Correo','WhatsApp','Mascota','Especie','Origen','Estado']);
  if (h.getLastRow() > 1 && h.getRange(2, 3, h.getLastRow() - 1, 1).getValues().some(r => String(r[0]).toLowerCase() === correo)) return json_({ok:true, repetido:true});
  const t = s => String(s || '').slice(0, 200).replace(/^[=+\-@]/, "'$&");
  h.appendRow([new Date(), t(d.nombre), correo, t(d.fono), t(d.mascota), t(d.especie), 'Pop-up web', 'activo']);
  const nombre = String(d.nombre || '').trim().slice(0, 60);
  MailApp.sendEmail(correo, '¡Bienvenido a Veterinaria Los Andes!',
    'Hola' + (nombre ? ' ' + nombre : '') + ',\n\nGracias por inscribirte. Te enviaremos recordatorios, ofertas e información útil para el cuidado de tu mascota.\n\n' +
    'Si en algún momento no quieres recibir más correos, responde este mensaje con la palabra BAJA.\n\n' +
    "Veterinaria Los Andes\nO'Higgins 178, Los Andes · +56 9 7477 7300\nhttps://vetlosandes.cl",
    {name: 'Veterinaria Los Andes', replyTo: AVISO_CORREO});
  return json_({ok:true});
}

// Ejecutar UNA vez: crea los calendarios de cada veterinario y la planilla de clientes.
function configurar(){
  VETS.forEach(v => {
    if (!PROPS.getProperty('CAL_' + v)) {
      const c = CalendarApp.createCalendar('Consultas ' + v, {timeZone: ZONA, color: CalendarApp.Color.BLUE});
      PROPS.setProperty('CAL_' + v, c.getId());
    }
  });
  if (!PROPS.getProperty('PLANILLA')) {
    const ss = SpreadsheetApp.create('Clientes Veterinaria Los Andes');
    ss.getSheets()[0].setName('Clientes');
    PROPS.setProperty('PLANILLA', ss.getId());
  }
  Logger.log('Listo. Calendarios: ' + VETS.map(v => v + ' = ' + PROPS.getProperty('CAL_' + v)).join(' | ') +
    ' · Planilla: https://docs.google.com/spreadsheets/d/' + PROPS.getProperty('PLANILLA'));
}


// ============================================================
// Recordatorios 24 h antes y sincronización con la app clínica.
// Ejecutar UNA vez "instalarTareas"; luego corre sola cada 15 minutos.
// ============================================================
function instalarTareas(){
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'tareaPeriodica').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('tareaPeriodica').timeBased().everyMinutes(15).create();
  tareaPeriodica();
  Logger.log('Listo: los recordatorios se revisan cada 15 minutos.');
}

function tareaPeriodica(){
  if (!sbActivo_()) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return;
  try { recordarCitas_(); recordarVacunas_(); sincronizarCalendario_(); }
  finally { lock.releaseLock(); }
}

function fechaLarga_(d){
  const dias = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const n = k => Number(Utilities.formatDate(d, ZONA, k));
  return dias[n('u') % 7] + ' ' + n('d') + ' de ' + meses[n('M') - 1];
}
const correoOk_ = c => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c || '');
const tratoVet_ = v => /arlette/i.test(v) ? 'la Dra. ' + v : 'el Dr. ' + v;
const PIE_ = "\n\nVeterinaria Los Andes\nO'Higgins 178, Los Andes · +56 9 7477 7300\nhttps://vetlosandes.cl";

// Citas que empiezan dentro de las próximas 24 h y aún no tienen aviso: correo al tutor y al veterinario.
function recordarCitas_(){
  const ahora = new Date(), en24 = new Date(ahora.getTime() + 24*3600*1000);
  const hace2h = new Date(ahora.getTime() - 2*3600*1000);
  const citas = sb_('get', 'citas?select=*&recordatorio_enviado=is.null&estado=in.(agendada,confirmada)' +
    '&inicio=gt.' + encodeURIComponent(ahora.toISOString()) + '&inicio=lte.' + encodeURIComponent(en24.toISOString())) || [];
  citas.forEach(c => {
    // Si se agendó hace menos de 2 horas no hace falta recordarla: el tutor la acaba de pedir.
    if (new Date(c.creado) > hace2h) { sb_('patch', 'citas?id=eq.' + c.id, {recordatorio_enviado: ahora.toISOString()}); return; }
    const ini = new Date(c.inicio), hora = Utilities.formatDate(ini, ZONA, 'HH:mm');
    const cuando = fechaLarga_(ini) + ' a las ' + hora;
    if (correoOk_(c.correo)) {
      MailApp.sendEmail(c.correo, 'Recordatorio: hora de ' + (c.mascota || 'tu mascota') + ' mañana · Veterinaria Los Andes',
        'Hola' + (c.tutor_nombre ? ' ' + c.tutor_nombre : '') + ',\n\nTe recordamos la hora de ' + (c.mascota || 'tu mascota') +
        ' con ' + tratoVet_(c.veterinario) + ' el ' + cuando + '.\n\nSi no puedes asistir, avísanos respondiendo este correo o por WhatsApp al +56 9 7477 7300.' + PIE_,
        {name: 'Veterinaria Los Andes', replyTo: AVISO_CORREO});
    }
    const vet = AVISO_VET[c.veterinario];
    if (vet) MailApp.sendEmail(vet, 'Mañana: ' + hora + ' · ' + (c.mascota || '') + ' (' + (c.tutor_nombre || '') + ')',
      'Cita del ' + cuando + '\nMascota: ' + (c.mascota || '') + ' (' + (c.especie || '') + ')\nTutor: ' + (c.tutor_nombre || '') +
      '\nWhatsApp: ' + (c.telefono || '') + '\nMotivo: ' + (c.motivo || ''), {name: 'Agenda VetLosAndes'});
    sb_('patch', 'citas?id=eq.' + c.id, {recordatorio_enviado: ahora.toISOString()});
  });
}

// Vacunas y antiparasitarios que vencen mañana: correo al tutor, el día anterior desde las 9:00.
function recordarVacunas_(){
  const ahora = new Date();
  if (Number(Utilities.formatDate(ahora, ZONA, 'H')) < 9) return;
  const manana = Utilities.formatDate(new Date(ahora.getTime() + 24*3600*1000), ZONA, 'yyyy-MM-dd');
  const vs = sb_('get', 'vacunas?select=*,paciente:pacientes(nombre,fallecido,tutor:tutores(nombre,correo))&recordatorio_enviado=is.null&proxima=eq.' + manana) || [];
  vs.forEach(v => {
    const p = v.paciente || {}, t = p.tutor || {};
    if (!p.fallecido && correoOk_(t.correo)) {
      const que = v.tipo === 'Vacuna' ? 'la vacuna ' + v.producto : 'el ' + v.tipo.toLowerCase() + ' (' + v.producto + ')';
      MailApp.sendEmail(t.correo, 'Recordatorio: ' + (p.nombre || 'tu mascota') + ' tiene ' + (v.tipo === 'Vacuna' ? 'vacuna' : 'dosis') + ' mañana',
        'Hola' + (t.nombre ? ' ' + t.nombre : '') + ',\n\nTe recordamos que mañana a ' + (p.nombre || 'tu mascota') + ' le corresponde ' + que +
        '.\n\nPuedes reservar tu hora en https://vetlosandes.cl o escribirnos por WhatsApp al +56 9 7477 7300.' + PIE_,
        {name: 'Veterinaria Los Andes', replyTo: AVISO_CORREO});
    }
    sb_('patch', 'vacunas?id=eq.' + v.id, {recordatorio_enviado: ahora.toISOString()});
  });
}

// Reservas web movidas o canceladas desde la app: se reflejan en Google Calendar para que la web muestre bien las horas libres.
function sincronizarCalendario_(){
  const desde = new Date(Date.now() - 24*3600*1000).toISOString();
  const cs = sb_('get', 'citas?select=id,veterinario,inicio,duracion_min,estado,evento_google_id,mascota,especie,tutor_nombre' +
    '&evento_google_id=not.is.null&inicio=gte.' + encodeURIComponent(desde)) || [];
  cs.forEach(c => {
    try {
      let ev = null;
      VETS.forEach(v => { const cal = cal_(v); if (!ev && cal) { const e = cal.getEventById(c.evento_google_id); if (e) ev = {e: e, v: v}; } });
      if (c.estado === 'cancelada') { if (ev) ev.e.deleteEvent(); sb_('patch', 'citas?id=eq.' + c.id, {evento_google_id: null}); return; }
      if (!ev) return;
      const ini = new Date(c.inicio), fin = new Date(ini.getTime() + c.duracion_min*60000);
      if (ev.v !== c.veterinario && cal_(c.veterinario)) {
        const nuevo = cal_(c.veterinario).createEvent(ev.e.getTitle(), ini, fin, {description: ev.e.getDescription(), location: ev.e.getLocation()});
        ev.e.deleteEvent();
        sb_('patch', 'citas?id=eq.' + c.id, {evento_google_id: nuevo.getId()});
      } else if (ev.e.getStartTime().getTime() !== ini.getTime() || ev.e.getEndTime().getTime() !== fin.getTime()) {
        ev.e.setTime(ini, fin);
      }
    } catch (err) { Logger.log(err); }
  });
}
