// Instrucciones de uso dentro de la app, por nivel de acceso.
// Cada tema es una sección plegable: título + pasos cortos. Texto simple, sin tecnicismos.

const T = (titulo, ...lineas) => ({ titulo, lineas });

export const NIVELES = {
  admin: { nombre: 'Administrador', intro: 'Estás a cargo de la clínica: ves todo, configuras todo y eres el único que ve el Panel, la Auditoría y los costos.' },
  veterinario: { nombre: 'Veterinario', intro: 'Atiendes pacientes, registras consultas y firmas recetas y órdenes.' },
  recepcion: { nombre: 'Recepción', intro: 'Agendas, registras pacientes y tutores, cobras y atiendes a los clientes. Ves las fichas, pero no firmas recetas.' },
  tutor: { nombre: 'Tutor', intro: 'Ves la salud de tus mascotas, pides horas y hablas con la clínica desde el celular.' },
  vendedor: { nombre: 'Dueño de SaVetia', intro: 'Administras las clínicas clientes y sus planes desde el Panel del vendedor.' }
};

const COMUNES = [
  T('Instalar la app en tu equipo',
    'Computador (Chrome o Edge): toca el ícono de instalar en la barra de direcciones.',
    'Android: Chrome → menú ⋮ → <b>Instalar app</b>.',
    'iPhone o iPad: Safari → Compartir → <b>Agregar a inicio</b>.',
    'También puedes usar el programa de Windows o la app de Android que te entregue la clínica.'),
  T('Entrar, recordar la cuenta y salir',
    'Entra con tu correo y contraseña. Deja marcada <b>Recordar mi cuenta en este equipo</b> solo si el equipo es tuyo y tiene clave.',
    'La próxima vez, toca tu cuenta en <b>Entrar como</b>. La ✕ la olvida en ese equipo.',
    '¿Olvidaste la contraseña? Escribe tu correo y toca <b>Olvidé mi contraseña</b>.',
    'En un equipo compartido, usa siempre <b>Cerrar sesión</b> al terminar.'),
  T('Trabajar sin internet',
    'La app guarda una copia de los datos en el equipo: puedes seguir trabajando sin señal.',
    'Los cambios se suben solos al volver la conexión. El botón de abajo muestra si hay cambios pendientes.'),
  T('Dictar con la voz',
    'En los campos de texto largo aparece un 🎤. Tócalo, habla y el texto se escribe solo. Tócalo otra vez para parar.',
    'Funciona en Chrome, Edge y Safari. La primera vez, acepta el permiso del micrófono.'),
  T('Si algo no funciona',
    'Cierra la app por completo y vuelve a abrirla.',
    'Revisa que tengas internet si es la primera vez que entras en ese equipo.',
    'Si sigue igual, habla con el administrador de tu clínica.')
];

const AGENDA = T('Agenda y citas',
  'Elige día, semana o mes. Filtra por veterinario con los botones de arriba.',
  '<b>+ Nueva cita</b> o toca una hora libre. Busca el paciente o créalo en el momento.',
  'Toca una cita para confirmarla, moverla, anularla, mandar el recordatorio por WhatsApp o abrir la ficha.',
  'Las reservas de la página web llegan marcadas como <b>Web</b>. El aviso naranjo muestra las horas pedidas desde el portal.');
const PACIENTES = T('Pacientes y tutores',
  '<b>Pacientes</b> → busca por mascota, tutor, teléfono o RUT.',
  '<b>+ Nuevo paciente</b>: datos del tutor y de la mascota. Si el tutor ya existe, búscalo para no duplicarlo.',
  'El correo del tutor es clave: con él recibe recordatorios y entra a su portal.');
const CONSULTA = T('Registrar una consulta',
  'En la ficha, pestaña <b>Consultas</b> → <b>+ Nueva consulta</b>.',
  'Completa motivo, anamnesis, examen físico, peso, temperatura, diagnóstico, tratamiento e indicaciones.',
  'Marca hallazgos en el mapa del cuerpo y el odontograma si aplica.',
  'Elige el servicio a cobrar y toca <b>Guardar</b>.');
const RECETAS = T('Recetas y órdenes',
  'Antes de la primera: registra tu firma, RUT y título en <b>Equipo → Editar</b> (tu cuenta).',
  'En la ficha: <b>Receta</b> u <b>Orden de exámenes</b>. El PDF lleva tu firma y un código QR para verificarlo.',
  '<b>Enviar por correo</b> la manda al tutor o a un laboratorio. Si te equivocas, <b>Anular</b> (no se borra).');
const VACUNAS = T('Vacunas, carnet y exámenes',
  'Pestaña <b>Vacunas y antiparasitarios</b>: registra lo aplicado y la próxima dosis. El tutor recibe el recordatorio.',
  '<b>Carnet</b> descarga el carnet de vacunas en PDF.',
  'Pestaña <b>Exámenes</b>: adjunta resultados y marca si el tutor puede verlos en su portal.');
const HOSPITAL = T('Hospital y cirugías (plan Profesional)',
  '<b>Hospital</b>: internar, controles de signos vitales y alta.',
  'Cirugías con preoperatorio, monitoreo y consentimiento firmado por el tutor en pantalla.');
const COBRAR = T('Cobrar (plan Básico o superior)',
  'En la ficha toca <b>Cuenta</b>: ves lo cargado en la atención. Agrega lo que falte.',
  'Elige el medio de pago y toca <b>Registrar pago</b>.',
  '<b>Caja</b> muestra las cuentas abiertas: al cerrar el día deben quedar en cero.');
const PELU = T('Peluquería y presupuestos (plan Profesional)',
  '<b>Peluquería</b>: mueve cada mascota por el tablero (agendado, en proceso, listo, entregado) y avisa por WhatsApp cuando esté lista.',
  '<b>Presupuesto</b> en la ficha: arma, descarga en PDF, manda por WhatsApp o publícalo en el portal para que el tutor lo acepte.');

const ADMIN = [
  T('Configurar la clínica (una sola vez)',
    '<b>Clínica</b>: logo, datos de contacto y minutos por cita.',
    '<b>Equipo → + Invitar</b>: correo y rol de cada persona. Ella crea su cuenta con ese mismo correo.',
    '<b>Equipo → Editar</b> en cada veterinario: nombre en la agenda y horario. Sin eso no recibe citas.',
    '<b>Inventario</b>: productos y servicios con precio; stock mínimo en lo que se descuenta de bodega.'),
  T('Cerrar la agenda',
    '<b>Agenda → Cerrar agenda</b>: para quién, motivo y fechas. En ese tramo no se ofrecen horas en la app ni en la web.'),
  T('Equipo y seguridad',
    'Cuando alguien deja la clínica: <b>Equipo → Editar → desmarcar Cuenta activa</b>. Pierde el acceso al tiro.',
    'Cada persona con su propia cuenta; nunca compartas la tuya.'),
  T('Panel, compras, turnos y auditoría',
    '<b>Panel</b> (plan Básico): ventas, atenciones, cuentas por cobrar, stock bajo y vencimientos.',
    '<b>Compras</b> (Clínica plus): proveedores, sugerido según stock mínimo, órdenes y recepción a bodega.',
    '<b>Turnos</b> (Clínica plus): toca un casillero para asignar; “Copiar semana anterior” ahorra tiempo.',
    '<b>Auditoría</b> (Clínica plus): quién creó, cambió o borró cada registro; exporta a CSV.'),
  T('Clientes: portal, campañas y puntos (plan Profesional)',
    '<b>Clientes → Solicitudes</b>: horas pedidas desde el portal, para agendar.',
    '<b>Campañas</b>: elige un grupo de tutores y mándales un mensaje por WhatsApp.',
    '<b>Fidelización</b>: porcentaje de puntos por compra y canje en la cuenta.'),
  T('Tu plan',
    'En <b>Clínica</b>, arriba, ves tu plan y su vigencia. <b>Ver planes</b> muestra qué incluye cada uno.',
    'Lo que tiene 🔒 viene en un plan mayor. Al cambiar de plan se activa al tiro y no se pierde nada.')
];

const TUTOR = [
  T('Entrar por primera vez',
    'Toca <b>Crear una cuenta</b> con el <b>mismo correo que diste en la clínica</b>. Con otro correo no verás a tus mascotas.',
    'Abre el correo de confirmación y vuelve a entrar.'),
  T('Qué puedes ver',
    'Datos, peso, próximas citas e historial de consultas de cada mascota.',
    'Vacunas y antiparasitarios, con el carnet en PDF.',
    'Recetas y resultados de exámenes que la clínica comparta.'),
  T('Pedir hora y responder presupuestos',
    '<b>Pedir hora</b>: elige servicio, día y si prefieres mañana o tarde. La clínica te confirma la hora exacta.',
    'Presupuestos: revísalos y toca <b>Aceptar</b> o <b>Rechazar</b>.'),
  T('Bianca, tu asistente',
    'Toca <b>Pregúntale a Bianca</b>: te orienta en la app y si tu mascota tiene un síntoma. Puedes hablarle con el 🎤.',
    'Bianca no reemplaza al veterinario. En una urgencia, llama de inmediato a tu clínica.'),
  T('Tus datos',
    '<b>Mis datos</b>: actualiza teléfono, dirección y si quieres recibir novedades.',
    'Solo tú y tu clínica ven la información de tus mascotas.')
];

const VENDEDOR = [
  T('Qué muestra el panel',
    'Clínicas, cuántas pagan e ingreso mensual estimado.',
    'Avisos: planes por vencer y clínicas en prueba que usan la app.',
    'Uso de cada clínica: equipo, pacientes, consultas, citas, documentos y última actividad. Nunca fichas ni datos de tutores.'),
  T('Activar o renovar un plan',
    'La clínica te escribe desde <b>Quiero el plan</b> con el plan, el período y el total.',
    'Confirma el pago. Toca el plan de la clínica, elige plan y período pagado: la fecha se calcula sola.',
    '<b>Guardar</b>: se activa al instante. Para regalar una prueba completa: Profesional, Mensual.'),
  T('Seguridad',
    'Usa esta cuenta solo para el panel y no compartas su contraseña.')
];

export function temasDe(nivel) {
  if (nivel === 'admin') return [...ADMIN, AGENDA, PACIENTES, CONSULTA, RECETAS, VACUNAS, COBRAR, HOSPITAL, PELU, ...COMUNES];
  if (nivel === 'veterinario') return [AGENDA, PACIENTES, CONSULTA, RECETAS, VACUNAS, HOSPITAL, COBRAR, ...COMUNES];
  if (nivel === 'recepcion') return [AGENDA, PACIENTES, COBRAR, PELU, VACUNAS, ...COMUNES];
  if (nivel === 'tutor') return [...TUTOR, ...COMUNES.slice(0, 2), COMUNES[4]];
  if (nivel === 'vendedor') return [...VENDEDOR, COMUNES[1]];
  return COMUNES;
}

// HTML de las instrucciones de un nivel: introducción + temas plegables.
export function htmlInstrucciones(nivel) {
  const n = NIVELES[nivel] || { nombre: '', intro: '' };
  return `<div class="instrucciones">
    <p class="inst-intro"><span class="chip">${n.nombre}</span> ${n.intro}</p>
    ${temasDe(nivel).map((t, i) => `<details${i === 0 ? ' open' : ''}><summary>${t.titulo}</summary><ol>${t.lineas.map(l => `<li>${l}</li>`).join('')}</ol></details>`).join('')}
  </div>`;
}
