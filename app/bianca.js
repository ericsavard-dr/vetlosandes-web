// Bianca: asistente para tutores dentro del portal.
//  - Guía de la app: "¿Cómo saber…?", "¿Dónde ver…?", "¿Qué hacer con…?", con respuestas que usan los datos de la mascota.
//  - Pasos de orientación por síntomas (los de Miko en la web), en orientacion.js.
//  - Preguntas libres: con IA a través de la función "bianca" de Supabase cuando hay conexión;
//    si no, busca en la guía y en los síntomas sin salir del teléfono.
import { R, P, espDe } from './orientacion.js';
import { puedeDictar, puedeHablar, dictar, detenerDictado, hablar, callar, iconoMicrofono } from './voz.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ');
const fecha = iso => iso ? new Date(String(iso).length <= 10 ? iso + 'T12:00' : iso).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
const hora = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Lugares del portal a los que Bianca puede llevar al tutor (id del elemento en el portal).
const LUGARES = {
  citas: ['Ver próximas citas', 'b-citas'], vacunas: ['Ver vacunas', 'b-vacunas'], historial: ['Ver historial', 'b-historial'],
  documentos: ['Ver recetas y órdenes', 'b-documentos'], mapa: ['Ver mapa del cuerpo', 'b-mapa'], contacto: ['Contactar a la clínica', 'b-contacto'],
  mascotas: ['Cambiar de mascota', 'b-mascotas']
};

// ---------- Guía de la app ----------
// g: grupo (saber, ver, hacer). claves: palabras para la búsqueda sin conexión. r(ctx): texto (HTML ya escapado). ir: lugares.
const GUIA = [
  // ¿Cómo saber…?
  { g: 'saber', q: '¿Cómo saber cuándo le toca la próxima vacuna?', claves: 'vacuna proxima dosis toca refuerzo antirrabica antiparasitario desparasitar cuando',
    r: c => { const v = c.m.vacunas.filter(x => x.proxima && x.proxima >= hoyISO()).sort((a, b) => a.proxima.localeCompare(b.proxima));
      return v.length ? `A ${c.nombre} le toca <b>${esc(v[0].producto)}</b> (${esc(v[0].tipo)}) el <b>${esc(fecha(v[0].proxima))}</b>.${v.length > 1 ? ` Después ${v.length > 2 ? 'vienen' : 'viene'} ${v.length - 1} más; están en "Próximas vacunas y antiparasitarios".` : ''} La clínica te enviará un correo el día anterior.`
        : `No hay próximas dosis registradas para ${c.nombre}. Si crees que le falta alguna, escribe a la clínica y la revisan.`; }, ir: ['vacunas'] },
  { g: 'saber', q: '¿Cómo saber cuándo es mi próxima cita?', claves: 'cita hora proxima agendada reserva cuando atencion turno',
    r: c => { const x = c.m.citas[0];
      return x ? `La próxima cita de ${c.nombre} es el <b>${esc(fecha(x.inicio))} a las ${esc(hora(x.inicio))}</b>${x.veterinario ? ' con ' + esc(x.veterinario) : ''}. Recibirás un recordatorio 24 horas antes.`
        : `${c.nombre} no tiene citas próximas. Puedes reservar desde "Reservar hora" o escribir a la clínica.`; }, ir: ['citas', 'contacto'] },
  { g: 'saber', q: '¿Cómo saber qué le diagnosticaron?', claves: 'diagnostico tiene enfermedad que le paso ultima consulta resultado',
    r: c => { const k = c.m.consultas[0];
      return k ? `En la última consulta (${esc(fecha(k.fecha))}) el diagnóstico fue <b>${esc(k.diagnostico || 'sin diagnóstico anotado')}</b>.${k.tratamiento ? ' Tratamiento: ' + esc(k.tratamiento) + '.' : ''}${k.indicaciones ? ' Indicaciones: ' + esc(k.indicaciones) + '.' : ''} El detalle de cada consulta está en el historial.`
        : `Aún no hay consultas registradas para ${c.nombre}.`; }, ir: ['historial'] },
  { g: 'saber', q: '¿Cómo saber cuánto pesa y si está subiendo?', claves: 'peso pesa kilos kg gordo flaco subio bajo',
    r: c => { const ps = c.m.consultas.filter(k => k.peso_kg);
      if (!ps.length) return `No hay pesos registrados para ${c.nombre}.`;
      const t = ps.length > 1 ? (ps[0].peso_kg > ps[1].peso_kg ? ' Subió' : ps[0].peso_kg < ps[1].peso_kg ? ' Bajó' : ' Se mantiene') + ` respecto de la consulta anterior (${ps[1].peso_kg} kg).` : '';
      return `El último peso de ${c.nombre} es <b>${ps[0].peso_kg} kg</b> (${esc(fecha(ps[0].fecha))}).${t}`; }, ir: ['historial'] },
  { g: 'saber', q: '¿Cómo saber si una receta es auténtica?', claves: 'autentica verdadera falsa verificar codigo qr firma valida farmacia',
    r: () => 'Cada receta y orden trae un <b>código QR</b> y un <b>código de verificación</b> de 10 letras. Al escanear el QR se abre una página que confirma quién la firmó, la fecha y que no fue modificada. La farmacia puede hacer lo mismo.', ir: ['documentos'] },
  { g: 'saber', q: '¿Cómo saber si tiene alergias registradas?', claves: 'alergia alergico reaccion medicamento',
    r: c => c.m.paciente.alergias ? `Sí: en la ficha de ${c.nombre} figura <b>${esc(c.m.paciente.alergias)}</b>. Aparece arriba, junto a sus datos.` : `No hay alergias registradas para ${c.nombre}. Si sabes de alguna, avísale a la clínica para que la anoten.` },
  { g: 'saber', q: '¿Cómo saber qué tan urgente es lo que tiene?', claves: 'urgente urgencia grave emergencia preocupado sintoma', accion: 'sintomas',
    r: () => 'Puedo orientarte con unas preguntas cortas. Al final te digo si es urgencia, si debe verlo un veterinario hoy o si basta con agendar.' },
  // ¿Dónde ver…?
  { g: 'ver', q: '¿Dónde ver el historial de consultas?', claves: 'historial consultas anteriores ficha clinica registro',
    r: c => `En <b>Historial</b>, más abajo en esta pantalla. Está ordenado de lo más reciente a lo más antiguo, con consultas, vacunas y documentos de ${c.nombre}.`, ir: ['historial'] },
  { g: 'ver', q: '¿Dónde ver y descargar recetas u órdenes?', claves: 'receta orden examen pdf descargar documento imprimir bajar',
    r: c => { const n = c.m.documentos.length;
      return `Están en el <b>Historial</b>, marcadas como "Receta" u "Orden de exámenes". Toca <b>Descargar PDF</b> para guardarla o imprimirla. ${n ? `${c.nombre} tiene ${n} documento${n > 1 ? 's' : ''}.` : `${c.nombre} aún no tiene documentos.`} También te llegan por correo cuando la clínica las envía.`; }, ir: ['documentos'] },
  { g: 'ver', q: '¿Dónde ver lo que encontraron en el cuerpo?', claves: 'mapa cuerpo dolor donde zona organo hallazgo marca silueta dibujo',
    r: () => 'En cada consulta del historial, abre <b>Mapa del cuerpo</b>. Verás la silueta desde arriba (lomo) y desde abajo (vientre). Cada número naranjo marca un hallazgo y abajo se explica qué es, dónde está y cómo le afecta.', ir: ['mapa'] },
  { g: 'ver', q: '¿Dónde ver el estado de sus dientes?', claves: 'dientes diente odontograma boca sarro dental muela pieza',
    r: () => 'En la consulta donde le revisaron la boca, abre <b>Mapa del cuerpo · Odontograma</b>. Cada diente tiene su número y un color según su estado (sarro, fractura, extraído, etc.). Abajo aparece el resumen.', ir: ['mapa'] },
  { g: 'ver', q: '¿Dónde ver a mi otra mascota?', claves: 'otra mascota perro gato segundo cambiar ver',
    r: c => c.total > 1 ? 'Arriba tienes un botón con el nombre de cada mascota. Toca el que quieras ver.' : 'Solo hay una mascota asociada a tu correo. Si tienes otra atendida en la clínica, pide que la registren con este mismo correo.', ir: ['mascotas'] },
  { g: 'ver', q: '¿Dónde ver el teléfono y la dirección de la clínica?', claves: 'telefono direccion contacto whatsapp llamar ubicacion donde queda horario',
    r: c => `${esc(c.clinica.nombre || 'La clínica')}${c.clinica.direccion ? ', ' + esc(c.clinica.direccion) + (c.clinica.ciudad ? ', ' + esc(c.clinica.ciudad) : '') : ''}.${c.clinica.telefono ? ' Teléfono ' + esc(c.clinica.telefono) + '.' : ''} Los botones para escribir o llamar están arriba, junto a los datos de ${c.nombre}.`, ir: ['contacto'] },
  // ¿Qué hacer con…?
  { g: 'hacer', q: '¿Qué hacer con una receta?', claves: 'receta comprar farmacia medicamento remedio dosis como dar',
    r: () => 'Llévala a la farmacia en el teléfono o impresa: el código QR les permite comprobar que es auténtica. Da el medicamento en la dosis y los días indicados aunque se vea mejor antes. Si vomita la dosis o notas algo raro, escribe a la clínica antes de suspenderlo.', ir: ['documentos'] },
  { g: 'hacer', q: '¿Qué hacer con una orden de exámenes?', claves: 'orden examen laboratorio sangre radiografia ecografia muestra ayuno',
    r: () => 'Pide hora en la clínica o en el laboratorio que te indiquen y lleva la orden. Pregunta si necesita ayuno (para exámenes de sangre suele pedirse entre 8 y 12 horas). Cuando estén los resultados, la clínica los revisa contigo.', ir: ['documentos', 'contacto'] },
  { g: 'hacer', q: '¿Qué hacer si se me pasó una vacuna?', claves: 'atrasada atraso paso vencida olvide vacuna',
    r: () => 'No hay que empezar de cero en la mayoría de los casos. Escribe a la clínica para ponerla lo antes posible; ellos te dicen si basta con la dosis pendiente.', ir: ['vacunas', 'contacto'] },
  { g: 'hacer', q: '¿Qué hacer si empeora con el tratamiento?', claves: 'empeora peor no mejora efecto secundario reaccion tratamiento',
    r: () => 'Escribe a la clínica hoy mismo y cuéntales qué cambió. Si le cuesta respirar, convulsiona, sangra o no responde, llama de inmediato: es urgencia.', ir: ['contacto'], accion: 'sintomas' },
  { g: 'hacer', q: '¿Qué hacer para cambiar o anular una cita?', claves: 'cambiar anular cancelar mover reagendar cita hora',
    r: () => 'Escribe o llama a la clínica con un poco de anticipación y te dan otra hora. Si reservaste desde la página web, también puedes responder el correo de confirmación.', ir: ['citas', 'contacto'] },
  { g: 'hacer', q: '¿Qué hacer si no aparece mi mascota?', claves: 'no aparece no veo falta mascota correo registrar',
    r: () => 'La app muestra las mascotas registradas con tu mismo correo. Pide a la clínica que revise que tu correo esté bien escrito en la ficha; al volver a entrar, aparecerá.' },
  { g: 'hacer', q: '¿Qué hacer para tener la app en el teléfono?', claves: 'instalar app aplicacion icono pantalla inicio telefono celular descargar',
    r: () => 'En Android, abre el menú del navegador (⋮) y toca <b>Instalar app</b> o <b>Agregar a pantalla de inicio</b>. En iPhone, toca Compartir y luego <b>Agregar a inicio</b>. Quedará como una app más y funciona aunque no tengas señal.' },
  { g: 'hacer', q: '¿Qué hacer con los recordatorios?', claves: 'recordatorio aviso correo notificacion avisan',
    r: () => 'La clínica te envía un correo 24 horas antes de cada cita y el día anterior a cada vacuna o antiparasitario. Si no te llegan, revisa la carpeta de spam y que tu correo esté bien escrito en la ficha.' }
];

// Palabras que llevan directo a los pasos de orientación.
const SINTOMAS = [
  ['urg', 'convulsion convulsiona atropell sangra mucho no respira desmay no responde envenen'],
  ['gi1', 'vomit diarrea caca heces deposicion guata'],
  ['dec1', 'no come decaid triste sin apetito fiebre letargic'],
  ['les1', 'cojea herida golpe pata quebr fractura mordid'],
  ['piel1', 'picazon rasca piel pelo roncha bulto garrapata pulga'],
  ['resp1', 'tos estornud respira mocos ahog'],
  ['oo1', 'ojo oido oreja lagana'],
  ['uri1', 'orina pipi orinar'],
  ['tox1', 'comio chocolate veneno uva toxico trago intoxic planta']
];

const VACIAS = new Set('como cuando cuanto cuanta donde que quien cual saber hacer ver para por una uno unos las los del con esta este esto tiene tengo hay mis mio mia sus puedo puede quiero necesito favor hola gracias'.split(' '));

const GRUPOS = { saber: '¿Cómo saber…?', ver: '¿Dónde ver…?', hacer: '¿Qué hacer con…?' };

// opciones: { datos: () => {m, total}, clinica, preguntarIA: async (mensajes, pacienteId) => texto | null, irA: (lugar) => void }
export function montarBianca(opciones) {
  document.getElementById('bianca')?.remove(); document.getElementById('bianca-abrir')?.remove();
  const abrirBtn = document.createElement('button');
  abrirBtn.id = 'bianca-abrir'; abrirBtn.className = 'bianca-abrir'; abrirBtn.type = 'button';
  abrirBtn.innerHTML = '<span class="bianca-avatar">B</span><span>Pregúntale a Bianca</span>';
  const panel = document.createElement('section');
  panel.id = 'bianca'; panel.className = 'bianca'; panel.hidden = true; panel.setAttribute('aria-label', 'Bianca, asistente');
  panel.innerHTML = `<header><span class="bianca-avatar">B</span><div class="crece"><b>Bianca</b><span>Tu asistente en la app</span></div>
      ${puedeHablar ? '<button type="button" class="btn chico sec" data-b="voz" title="Bianca responde en voz alta" aria-pressed="false">🔇</button>' : ''}
      <button type="button" class="btn chico sec" data-b="reiniciar" title="Empezar de nuevo">Inicio</button>
      <button type="button" class="btn chico sec" data-b="cerrar" aria-label="Cerrar">✕</button></header>
    <div class="bianca-log" aria-live="polite"></div><div class="bianca-ops"></div>
    <form class="bianca-escribir"><input type="text" maxlength="600" placeholder="${puedeDictar ? 'Escribe o toca el micrófono…' : 'Escribe tu pregunta…'}" aria-label="Tu pregunta">${puedeDictar ? `<button class="btn sec mic-bianca" type="button" title="Hablarle a Bianca" aria-label="Hablarle a Bianca">${iconoMicrofono}</button>` : ''}<button class="btn" type="submit">Enviar</button></form>`;
  document.body.append(abrirBtn, panel);
  const log = panel.querySelector('.bianca-log'), ops = panel.querySelector('.bianca-ops'), entrada = panel.querySelector('input');
  let historial = [], arbol = null, ocupado = false, iniciado = false;

  const ctx = () => { const { m, total } = opciones.datos(); return { m, total, nombre: esc(m.paciente.nombre), clinica: m.clinica || opciones.clinica || {} }; };
  const pausa = ms => new Promise(r => setTimeout(r, window.BIANCA_RAPIDO ? 0 : ms));
  const burbuja = (html, quien) => { const d = document.createElement('div'); d.className = 'msg ' + quien; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; };
  let conVoz = false;
  try { conVoz = puedeHablar && localStorage.getItem('bianca-voz') === '1'; } catch { /* sin almacenamiento */ }
  async function dice(textos) {
    for (const t of textos) { const e = burbuja('<span class="esc"><i></i><i></i><i></i></span>', 'bot'); await pausa(Math.min(250 + t.length * 5, 800)); e.innerHTML = t; log.scrollTop = log.scrollHeight; if (conVoz) hablar(t); }
  }
  const limpiar = () => { ops.innerHTML = ''; };
  const boton = (txt, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'op ' + cls; b.textContent = txt; b.onclick = () => { if (!ocupado) fn(); }; ops.appendChild(b); return b; };
  const enlace = (txt, href, cls = '') => { const a = document.createElement('a'); a.className = 'op ' + cls; a.href = href; a.textContent = txt; a.target = '_blank'; a.rel = 'noopener'; ops.appendChild(a); };
  const yo = t => burbuja(esc(t), 'yo');
  const ir = lugar => { cerrar(); opciones.irA(lugar); };
  const botonesIr = lugares => (lugares || []).filter(l => LUGARES[l]).forEach(l => boton(LUGARES[l][0], () => ir(l)));

  async function menuPrincipal(saludo) {
    limpiar(); arbol = null;
    const c = ctx();
    ocupado = true;
    if (saludo) await dice([`¡Hola! Soy <b>Bianca</b>. Te ayudo a encontrar lo que necesites de ${c.nombre} en la app y a saber qué hacer si algo le pasa.`,
      'Elige un tema o escríbeme tu pregunta con tus palabras.']);
    ocupado = false;
    Object.entries(GRUPOS).forEach(([g, t]) => boton(t, () => grupo(g)));
    boton('Revisar un síntoma', () => { yo('Revisar un síntoma'); sintomas(); }, 'acento');
  }
  async function grupo(g) {
    yo(GRUPOS[g]); limpiar();
    await dice(['Elige una opción:']);
    GUIA.filter(x => x.g === g).forEach(x => boton(x.q, () => { yo(x.q); responderGuia(x); }));
    boton('Volver', () => menuPrincipal(false), 'sec');
  }
  async function responderGuia(x) {
    limpiar(); await dice([x.r(ctx())]);
    botonesIr(x.ir);
    if (x.accion === 'sintomas') boton('Revisar un síntoma', () => { yo('Revisar un síntoma'); sintomas(); }, 'acento');
    boton('Otra pregunta', () => menuPrincipal(false), 'sec');
  }

  // ----- Pasos de orientación (Miko) -----
  async function sintomas(nodo = 'menu') {
    const c = ctx();
    arbol = { esp: espDe(c.m.paciente.especie), ruta: [] };
    await paso(nodo);
  }
  async function paso(id) {
    const n = P[id]; limpiar();
    const textos = id === 'menu' ? [`¿Qué le está pasando a ${ctx().nombre}?`] : (typeof n.t === 'function' ? n.t(arbol) : n.t);
    await dice(textos.map(esc));
    const lista = typeof n.o === 'function' ? n.o(arbol) : n.o;
    lista.forEach(([txt, sig]) => boton(txt, async () => {
      ocupado = true; yo(txt); arbol.ruta.push(txt);
      if (typeof sig === 'string') await paso(sig); else await resultado(sig);
      ocupado = false;
    }));
    boton('Volver al inicio', () => menuPrincipal(false), 'sec');
  }
  async function resultado(r) {
    limpiar();
    const c = ctx(), cl = c.clinica, tel = (cl.telefono || '').replace(/[^\d+]/g, ''), wa = tel.replace(/\D/g, '');
    const cab = { urg: '<b class="nivel urg">URGENCIA</b>', hoy: '<b class="nivel hoy">Atención hoy</b>', consulta: '<b class="nivel consulta">Agenda una consulta</b>' }[r.nivel];
    const msgs = [cab + ' ' + esc(r.titulo)];
    if (r.nivel === 'urg') msgs.push(`Llama <b>ahora</b> a ${esc(cl.nombre || 'la clínica')}${cl.telefono ? ' al ' + esc(cl.telefono) : ''} y ve de inmediato${cl.direccion ? ' a ' + esc(cl.direccion) : ''}.`);
    if (r.causas) msgs.push('<b>Puede deberse a:</b> ' + esc(r.causas));
    if (r.info) msgs.push(esc(r.info));
    if (r.tips?.length) msgs.push('<b>Mientras tanto:</b><ul>' + r.tips.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>');
    if (r.nivel === 'hoy') msgs.push('Debe verlo un veterinario <b>hoy</b>. Escribe o llama a la clínica para que te den la hora más pronta.');
    if (r.nivel === 'consulta' && r.causas) msgs.push('Te recomiendo agendar una consulta. Si empeora, escribe a la clínica.');
    const desde = log.children.length;
    await dice(msgs);
    const primero = log.children[desde]; if (primero) setTimeout(() => { log.scrollTop = primero.offsetTop - log.offsetTop - 12; }, 60);
    const texto = `Hola, les escribo desde la app. Bianca me recomendó contactarlos por ${c.m.paciente.nombre}. ${arbol.ruta.join(' › ')}. Resultado: ${r.titulo}.`;
    if (tel) enlace(r.nivel === 'urg' ? 'Llamar ahora' : 'Llamar', 'tel:' + tel, r.nivel === 'urg' ? 'urg' : '');
    if (wa.length >= 8) enlace('Escribir por WhatsApp', `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`, 'wsp');
    if (r.nivel !== 'urg' && cl.sitio_web) enlace('Reservar hora', cl.sitio_web);
    boton('Otro síntoma', () => { yo('Otro síntoma'); sintomas(); }, 'sec');
    boton('Volver al inicio', () => menuPrincipal(false), 'sec');
  }

  // ----- Preguntas libres -----
  function buscarLocal(texto) {
    const q = norm(texto).split(' ').filter(w => w.length > 2 && !VACIAS.has(w));
    if (!q.length) return null;
    const puntaje = claves => { const k = norm(claves); return q.reduce((s, w) => s + (k.includes(w.slice(0, Math.max(4, w.length - 2))) ? 1 : 0), 0); };
    const sint = SINTOMAS.map(([n, k]) => [n, puntaje(k)]).sort((a, b) => b[1] - a[1])[0];
    const guia = GUIA.map(x => [x, puntaje(x.claves + ' ' + x.q)]).sort((a, b) => b[1] - a[1]);
    return { sint: sint[1] ? sint[0] : null, guia: guia.filter(([, p]) => p > 0 && p >= guia[0][1] - 0).slice(0, 3).map(([x]) => x), mejor: guia[0][1] };
  }
  async function preguntaLibre(texto) {
    ocupado = true; limpiar(); yo(texto);
    historial.push({ role: 'user', content: texto });
    let respondido = false;
    if (opciones.preguntarIA && navigator.onLine) {
      const espera = burbuja('<span class="esc"><i></i><i></i><i></i></span>', 'bot');
      try {
        const r = await opciones.preguntarIA(historial.slice(-12), ctx().m.paciente.id);
        espera.remove();
        if (r) {
          const { html, lugares, sint } = formatear(r);
          historial.push({ role: 'assistant', content: r });
          burbuja(html, 'bot'); botonesIr(lugares);
          if (sint) boton('Revisar un síntoma', () => { yo('Revisar un síntoma'); sintomas(); }, 'acento');
          respondido = true;
        }
      } catch (e) { espera.remove(); }
    }
    if (!respondido) {
      const b = buscarLocal(texto);
      if (b?.sint && (b.mejor <= 1 || b.sint === 'urg')) {
        await dice(['Eso suena a un síntoma. Te hago unas preguntas cortas para orientarte.']);
        arbol = { esp: espDe(ctx().m.paciente.especie), ruta: [] }; ocupado = false; await paso(b.sint); return;
      }
      if (b?.guia.length) {
        if (b.guia.length === 1 || b.mejor >= 2) { ocupado = false; await responderGuia(b.guia[0]); return; }
        await dice(['Encontré esto. ¿Cuál se parece más a lo que buscas?']);
        b.guia.forEach(x => boton(x.q, () => { yo(x.q); responderGuia(x); }));
      } else {
        await dice([opciones.preguntarIA ? 'No pude conectarme para responder eso ahora. Prueba eligiendo un tema, o escribe a la clínica.' : 'No encontré eso en la guía. Prueba eligiendo un tema, o escribe a la clínica y te responden.']);
        botonesIr(['contacto']);
      }
    }
    boton('Ver temas', () => menuPrincipal(false), 'sec');
    ocupado = false;
  }
  // La IA puede terminar con [[ir:vacunas]], [[sintomas]]. Se convierten en botones.
  function formatear(t) {
    const lugares = [...t.matchAll(/\[\[ir:([a-z]+)\]\]/g)].map(x => x[1]);
    const sint = /\[\[sintomas\]\]/.test(t);
    const limpio = t.replace(/\[\[[^\]]*\]\]/g, '').trim();
    let html = '', lista = false;
    for (const l of esc(limpio).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').split('\n')) {
      const item = l.match(/^\s*[-•*]\s+(.*)/);
      if (item) { if (!lista) { html += '<ul>'; lista = true; } html += '<li>' + item[1] + '</li>'; continue; }
      if (lista) { html += '</ul>'; lista = false; }
      if (l.trim()) html += '<p>' + l + '</p>';
    }
    if (lista) html += '</ul>';
    return { html, lugares, sint };
  }

  function abrir() {
    panel.hidden = false; document.body.classList.add('bianca-abierta');
    requestAnimationFrame(() => panel.classList.add('ver'));
    if (!iniciado) { iniciado = true; menuPrincipal(true); }
  }
  function cerrar() { panel.classList.remove('ver'); document.body.classList.remove('bianca-abierta'); setTimeout(() => { panel.hidden = true; }, 200); }
  abrirBtn.onclick = abrir;
  panel.querySelector('[data-b=cerrar]').onclick = cerrar;
  panel.querySelector('[data-b=reiniciar]').onclick = () => { if (ocupado) return; log.innerHTML = ''; historial = []; menuPrincipal(true); };
  panel.querySelector('form').onsubmit = e => { e.preventDefault(); const t = entrada.value.trim(); if (!t || ocupado) return; entrada.value = ''; preguntaLibre(t); };
  // Voz: hablarle a Bianca y que responda en voz alta.
  const bVoz = panel.querySelector('[data-b="voz"]');
  const pintarVoz = () => { if (bVoz) { bVoz.textContent = conVoz ? '🔊' : '🔇'; bVoz.setAttribute('aria-pressed', String(conVoz)); bVoz.title = conVoz ? 'Bianca responde en voz alta (tocar para silenciar)' : 'Activar respuestas en voz alta'; } };
  pintarVoz();
  bVoz?.addEventListener('click', () => { conVoz = !conVoz; if (!conVoz) callar(); try { localStorage.setItem('bianca-voz', conVoz ? '1' : '0'); } catch { /* */ } pintarVoz(); });
  const bMic = panel.querySelector('.mic-bianca');
  bMic?.addEventListener('click', () => {
    if (ocupado) return;
    callar();
    if (!conVoz && puedeHablar) { conVoz = true; try { localStorage.setItem('bianca-voz', '1'); } catch { /* */ } pintarVoz(); }
    dictar(entrada, { boton: bMic, alTerminar: t => { if (t && entrada.value.trim()) panel.querySelector('form').requestSubmit(); } });
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) cerrar(); });
  return { abrir, cerrar, preguntar: t => { iniciado = true; abrir(); preguntaLibre(t); } };
}
