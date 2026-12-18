# App Veterinaria (nombre comercial por definir)

Software para clínicas veterinarias: **fichas clínicas**, **agenda**, **recetas y órdenes firmadas en PDF**, y **recordatorios 24 h antes**. Funciona en computador y teléfono, se instala como app y **cada clínica tiene sus datos aislados**. Veterinaria Los Andes es la primera clínica (piloto).

Carpeta independiente del sitio: no comparte código con vetlosandes.cl y se puede mover a su propio repositorio y dominio.

## Qué hace

| Módulo | Detalle |
|---|---|
| Clínicas | Cualquier persona crea una cuenta y registra su clínica (queda como administrador). Datos, logo y duración de citas en **Clínica**. |
| Equipo | El administrador invita por correo con un rol (administrador, veterinario, recepción). Cada profesional define su nombre en la agenda, horario, RUT, título y firma. |
| Agenda | Vista por día, semana o mes, con todo el equipo junto o un profesional a la vez (cada uno con su color). Muestra las horas libres según el horario de cada uno. Las reservas de la web aparecen marcadas "Web". Avisa si dos citas chocan. |
| Cerrar agenda | Solo el administrador: botón **Cerrar agenda** para un día o varios, toda la clínica o un profesional, todo el día o algunas horas, con motivo (feriado, vacaciones, capacitación…). Ese tramo deja de ofrecer horas libres en la app y en la reserva de la página web. Muestra las citas que ya estaban en ese tramo con WhatsApp listo para avisar, y opción de cancelarlas. Los cierres aparecen en las vistas de día, semana y mes, y se reabren con un toque. |
| Fichas clínicas | Tutores, mascotas, consultas, vacunas y antiparasitarios con próxima dosis. |
| Mapa del cuerpo | En cada consulta, silueta de perro o gato con los órganos por sistema (piel, músculo-esquelético, nervioso, ojos, oídos, boca, respiratorio, cardiovascular, digestivo, urinario, reproductor). Se toca el lugar afectado y se registra qué tiene (dolor, inflamación, herida, masa, cojera…), intensidad 0-10, lado, desde cuándo y cómo le afecta. |
| Odontograma | Perro (42 piezas) y gato (30), numeración Triadan. Estados: sarro, gingivitis, fractura, caries, reabsorción (FORL), movilidad, extracción, ausente, tratado, con nota por pieza. |
| Portal del tutor | El tutor crea su cuenta con el mismo correo que la clínica registró en la ficha (correo confirmado) y ve, solo lectura, sus mascotas: historial en línea de tiempo con mapa y odontograma, vacunas próximas, citas, y descarga de recetas y órdenes. No ve anamnesis, examen físico ni notas internas. Funciona aunque sus mascotas se atiendan en varias clínicas que usen la app. |
| Tres versiones | **Vendedor de la app** (panel de clínicas clientes y métricas), **clínica** (administrador, veterinario, recepción) y **tutor** (portal de sus mascotas). Cada cuenta entra directo a la suya. |
| Datos del tutor | En el portal, **Mis datos**: el tutor corrige su nombre, teléfono, dirección, RUT y si quiere novedades, y de cada mascota el color, microchip, fecha de nacimiento, si está esterilizada y una nota para la clínica. Se actualiza en todas las clínicas que lo atienden con ese correo y la ficha lo muestra marcado ("Actualizado por el tutor", "Dice el tutor"). Los datos clínicos siguen siendo de la clínica. |
| Panel del vendedor | Clínicas clientes con plan y vencimiento, estado de uso (activa, poco uso, sin uso), equipo, pacientes, consultas, citas (y cuántas desde la web), recetas firmadas, tutores que usan el portal, preguntas a Bianca y consultas por mes. Lista de "para hacer": clínicas sin uso, planes por vencer y clínicas en prueba que ya la usan. Cambio de plan por clínica. Solo ve cantidades y fechas, nunca fichas ni datos de tutores. |
| Bianca | Asistente del tutor dentro del portal (botón "Pregúntale a Bianca"). Tres guías con respuestas que usan los datos de la mascota: **¿Cómo saber…?** (próxima vacuna, próxima cita, diagnóstico, peso, si una receta es auténtica, alergias), **¿Dónde ver…?** (historial, recetas y órdenes, mapa del cuerpo, dientes, otra mascota, contacto) y **¿Qué hacer con…?** (receta, orden de exámenes, vacuna atrasada, si empeora, cambiar una cita, instalar la app, recordatorios). Cada respuesta tiene botones que llevan a esa parte de la pantalla. **Revisar un síntoma**: los mismos pasos de Miko de la web, que terminan en urgencia, atención hoy o consulta, con botones para llamar, WhatsApp con el resumen o reservar. **Preguntas libres**: con conexión las responde Claude (IA) con los datos de las mascotas del propio tutor y reglas de seguridad (no receta, no cambia dosis, deriva urgencias); sin conexión o sin IA configurada, busca en la guía y en los síntomas. |
| Recetas y órdenes | Desde la ficha o desde una consulta. Al firmar se asigna folio correlativo, se estampa la firma del profesional, un QR y un código de verificación, y queda inalterable (solo se puede anular). PDF descargable y envío por correo al tutor y a otro destino (por ejemplo, un laboratorio). |
| Verificación | `verificar.html`: farmacias o laboratorios escanean el QR y confirman que el documento existe, quién lo firmó, si está vigente y que su contenido no fue alterado (huella SHA-256). |
| Recordatorios | Correo automático al tutor 24 h antes de cada cita (copia al profesional) y el día antes de cada próxima dosis. Botón de WhatsApp con mensaje listo. |
| Sin internet | Cada computador y teléfono guarda una copia de los datos de su clínica y trabaja normal sin señal (fichas, agenda, recetas). Los cambios quedan en cola y se suben solos al volver la conexión; luego se bajan los del resto del equipo. Un indicador muestra "Al día", "Sin conexión" o los cambios por subir. Los correos y el folio de recetas firmadas sin señal se completan al sincronizar. La primera vez en cada equipo se necesita internet. Al cerrar sesión se borra la copia del equipo. |
| Modo prueba | Sin conexión configurada, la app se prueba con datos de ejemplo guardados solo en ese equipo. |

**Firma electrónica:** es *firma electrónica simple* según la Ley 19.799 (imagen de la firma + registro inalterable + código y huella verificables). Sirve para recetas y órdenes comunes. Las recetas de medicamentos controlados (receta retenida o cheque) siguen requiriendo el formato que exija el SAG/ISP. Una *firma electrónica avanzada* requiere un proveedor acreditado (pago) y se puede integrar más adelante.

## Puesta en marcha (una vez)

### 1. Base de datos (Supabase)
1. Crear cuenta en [supabase.com](https://supabase.com) y un proyecto (región São Paulo, plan gratuito para empezar).
2. **SQL Editor → New query**: pegar todo `supabase/esquema.sql` y **Run**.
3. **Authentication → URL Configuration**: Site URL = dirección donde quede la app (ej. `https://vetlosandes.cl/app/`) y la misma en Redirect URLs.
4. **Authentication → Sign In / Providers → Email**: dejar activo *Confirm email*.

### 2. Conectar la app
En **Project Settings → API Keys** copiar la *Project URL* y la clave **anon / publishable** a `config.js`. Esa clave es pública por diseño.

### 3. Correos (recetas, órdenes y recordatorios)
1. Crear cuenta en [resend.com](https://resend.com) (gratis hasta 3.000 correos al mes) y verificar un dominio para enviar (ej. `avisos.vetlosandes.cl`).
2. Supabase → **Edge Functions → Deploy a new function → Via editor**: nombre `correo`, pegar `supabase/functions/correo/index.ts` y desplegar.
3. **Edge Functions → Secrets**: `RESEND_API_KEY`, `CORREO_REMITENTE` (ej. `Avisos <avisos@vetlosandes.cl>`) y `CRON_SECRET` (una clave larga inventada).
4. **Database → Extensions**: activar `pg_cron` y `pg_net`. Luego en SQL Editor pegar `supabase/cron.sql` reemplazando `TU-PROYECTO` y `TU_CRON_SECRET`.

### 4. Bianca con IA (opcional)
Sin este paso Bianca funciona igual con sus guías y pasos; solo las preguntas libres se responden buscando en la guía.
1. Crear una cuenta en [platform.claude.com](https://platform.claude.com), cargar saldo y crear una **API key**.
2. Supabase → **Edge Functions → Deploy a new function → Via editor**: nombre `bianca`, pegar `supabase/functions/bianca/index.ts` y desplegar.
3. **Edge Functions → Secrets**: `ANTHROPIC_API_KEY` (la clave del paso 1; nunca va en la app ni en `config.js`).
4. Opcional: `BIANCA_LIMITE_DIARIO` (preguntas con IA por tutor al día, por defecto 30) y `BIANCA_MODELO` (por defecto `claude-opus-5-5`; con `claude-haiku-5-5` cada respuesta cuesta bastante menos).

Bianca solo responde a tutores con sesión y mascotas registradas, y solo con los datos que ese tutor ya ve en su portal. Esos datos se envían a la IA para responder; conviene mencionarlo en los términos de uso de la clínica.

### 5. Tu cuenta de vendedor
Crea tu cuenta en la app como cualquier usuario y luego, en **SQL Editor**:
```sql
insert into public.plataforma_admins (usuario) select id from auth.users where email = 'tu@correo.cl';
```
Al entrar verás el panel de clínicas clientes. Si además tienes una clínica, el botón **Ir a mi clínica** te lleva a ella.

### 6. Primer uso
Abrir la app → **Crear una cuenta** → confirmar el correo → **Registra tu clínica**. Luego en **Equipo** invitar a cada persona y pedirle que cree su cuenta con ese mismo correo. Cada profesional entra a Equipo → su nombre → completa horario, RUT, título y dibuja su firma.

### 7. Solo Veterinaria Los Andes: reservas de vetlosandes.cl
En el Google Apps Script de reservas:
1. Reemplazar el código por `supabase/reservas-apps-script.gs`.
2. **Propiedades del script**: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (clave **service_role / secret**, privada) y `CLINICA_ID` (Supabase → Table Editor → clinicas → id).
3. Ejecutar una vez **instalarTareas** y aceptar permisos.
4. **Implementar → Gestionar implementaciones → editar → Nueva versión** (la URL `/exec` no cambia).

Así cada reserva web entra a la agenda; las horas tomadas en la app dejan de aparecer libres en la web; y si una reserva web se mueve o cancela en la app, Google Calendar se actualiza.

## Instalar en cada equipo
- **Computador (Chrome o Edge)**: abrir la app → ícono de instalar en la barra de direcciones.
- **Android (Chrome)**: menú ⋮ → *Instalar app*.
- **iPhone (Safari)**: Compartir → *Agregar a inicio*.

## Seguridad al instalar (Windows, Mac, Android, iOS)
La app es una aplicación web instalable (PWA): se instala desde el navegador, sin descargar archivos ni instaladores, y se actualiza sola. En la app, **Cómo instalar la app** muestra los pasos de cada sistema (login, Clínica y portal del tutor).
- **Windows:** Edge o Chrome → ícono de instalar en la barra de direcciones. **Mac:** Safari → Archivo → Agregar al Dock (o Chrome/Edge). **Android:** Chrome → Instalar app. **iPhone/iPad:** Safari → Compartir → Agregar a inicio.
- Se sirve solo por **https** (GitHub Pages fuerza el candado). Sin https no se puede instalar.
- `index.html` y `verificar.html` traen una **política de seguridad de contenido (CSP)**: solo se ejecuta el código de la propia app y solo se conecta con Supabase (`*.supabase.co`). Si usas un dominio propio para Supabase, agrégalo en `connect-src`.
- No pide permisos del equipo (cámara, contactos, archivos, ubicación) ni instala programas.
- Cada persona entra con su cuenta; las reglas de la base (RLS) impiden ver datos de otra clínica o de otro tutor aunque alguien modifique la app.
- La copia para trabajar sin señal queda en el navegador de ese equipo y se borra al **Cerrar sesión**. Recomiéndale a cada clínica proteger sus equipos con clave.
- **Tiendas de apps (más adelante):** con [PWABuilder](https://www.pwabuilder.com) la misma app se empaqueta para Microsoft Store y Google Play. Para la App Store de Apple se necesita una cuenta de desarrollador (USD 99 al año) y Apple suele pedir funciones nativas extra; mientras tanto, en iPhone se instala desde Safari.

## SII
Las recetas y órdenes no se informan al SII (solo boletas y facturas). Próximo paso: emitir la **boleta electrónica** de cada atención desde la app a través de un proveedor autorizado por el SII. Antimicrobianos: el SAG tiene su propio sistema de receta electrónica (antimicrobianos.sag.gob.cl, con Clave Única), sin integración para terceros.

## Para venderla a otras clínicas (próximos pasos)
- Nombre y logo definitivos, dominio propio y repositorio propio.
- Cobro mensual (Mercado Pago / Flow) y plan de prueba.
- Términos de uso y política de privacidad (Ley 19.628 y Ley 21.719 de datos personales).
- Publicar en Play Store / App Store (PWABuilder o Capacitor, sin reescribir).
- WhatsApp automático (API de Meta, cobra por mensaje), inventario, caja y cobros.

## Archivos
- `index.html`, `app.js`, `datos.js`, `documentos.js`, `estilos.css`: la app. `local.js`: copia local y sincronización. `diagramas.js`: odontograma y mapa del cuerpo. `bianca.js`: asistente del tutor. `orientacion.js`: pasos por síntomas (los de Miko). `vendedor.js`: panel del vendedor.
- `pruebas/`: prueba automática de trabajo sin señal y sincronización entre dos equipos (servidor falso + Playwright). `verificar.html`, `verificar.js`: verificación pública.
- `config.js`: conexión a Supabase y nombre del producto.
- `sw.js`, `manifest.webmanifest`, `iconos/`: instalación y uso sin señal.
- `vendor/`: librerías incluidas (Supabase 2.120.1, jsPDF 4.2.1, qrcode 1.5.4).
- `supabase/esquema.sql`: tablas y permisos. `supabase/functions/correo/index.ts`: envío de correos. `supabase/functions/bianca/index.ts`: preguntas libres de Bianca con IA. `supabase/cron.sql`: recordatorios cada 15 min. `supabase/reservas-apps-script.gs`: reservas de vetlosandes.cl.
