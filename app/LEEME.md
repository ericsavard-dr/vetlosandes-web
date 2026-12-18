# VetLosAndes Clínica (app instalable)

App de uso interno para el equipo de Veterinaria Los Andes: **fichas clínicas**, **agenda** (incluye las reservas de vetlosandes.cl) y **recordatorios 24 h antes**. Funciona en computador y teléfono, se instala como app y solo entran las cuentas de la clínica.

Carpeta independiente del sitio: no comparte código con la página web y se puede mover a su propio repositorio o dominio (por ejemplo `app.vetlosandes.cl`) cuando se quiera.

## Qué hace

| Módulo | Detalle |
|---|---|
| Agenda | Día a día por veterinario, con horas libres según el horario de atención. Las reservas web aparecen marcadas "Web". Avisa si dos citas chocan. |
| Fichas clínicas | Tutor y mascotas, consultas (anamnesis, examen, peso, temperatura, diagnóstico, tratamiento, indicaciones, próximo control), vacunas y antiparasitarios con próxima dosis. |
| Recordatorios | Correo automático al tutor 24 h antes de cada cita (con copia al veterinario) y el día antes de cada próxima dosis. Botón de WhatsApp con el mensaje listo. |
| Equipo | Cuentas con rol (administrador, veterinario, recepción). Solo cuentas activas ven datos. Solo el administrador borra consultas. |
| Modo prueba | Si la app aún no está conectada, se puede probar con datos de ejemplo guardados solo en ese equipo. |

## Puesta en marcha (una vez, ~20 minutos)

### 1. Crear la base de datos
1. Crear cuenta en [supabase.com](https://supabase.com) con el correo de la clínica y un proyecto nuevo (región São Paulo, plan gratuito).
2. **SQL Editor → New query**: pegar todo `supabase/esquema.sql` y presionar **Run**.
3. **Authentication → Sign In / Providers**: desactivar **Allow new users to sign up** (nadie puede crearse una cuenta solo).
4. **Authentication → URL Configuration**: Site URL `https://vetlosandes.cl/app/` y agregar la misma en Redirect URLs.

### 2. Conectar la app
En **Project Settings → API Keys** copiar la *Project URL* y la clave **anon / publishable** a `config.js` (`SUPABASE_URL` y `SUPABASE_ANON_KEY`). Esa clave es pública por diseño; los permisos de la base protegen los datos.

### 3. Crear las cuentas del equipo
**Authentication → Users → Add user → Send invitation** con el correo de cada persona. La **primera cuenta** queda como administrador. Cada persona recibe un enlace, crea su contraseña y entra. En la app, en **Equipo**, el administrador asigna el rol y el "nombre en la agenda" (`Eric Savard`, `Arlette Borie`…) de quienes atienden.

### 4. Conectar las reservas web y los recordatorios
En el Google Apps Script de reservas (script.google.com, cuenta de la veterinaria):
1. Reemplazar el código por `supabase/reservas-apps-script.gs`.
2. **Configuración del proyecto → Propiedades del script**: agregar `SUPABASE_URL` y `SUPABASE_SERVICE_KEY` (clave **service_role / secret**: es privada, va solo aquí).
3. Ejecutar una vez la función **instalarTareas** y aceptar los permisos.
4. **Implementar → Gestionar implementaciones → editar → Nueva versión** (la URL `/exec` de la web no cambia).

Desde ahí: cada reserva web entra a la agenda de la app; las horas agendadas en la app dejan de aparecer libres en la web; si una reserva web se cancela o se mueve en la app, Google Calendar se actualiza; y cada 15 minutos se envían los recordatorios pendientes.

## Instalar en cada equipo
- **Computador (Chrome o Edge)**: abrir `https://vetlosandes.cl/app/` → ícono de instalar en la barra de direcciones → *Instalar*.
- **Android (Chrome)**: menú ⋮ → *Agregar a la pantalla principal* / *Instalar app*.
- **iPhone (Safari)**: botón Compartir → *Agregar a inicio*.

Queda con ícono propio, abre en su propia ventana y se actualiza sola.

## Más adelante
- **Play Store / App Store**: la misma app se puede empaquetar con [PWABuilder](https://www.pwabuilder.com) o Capacitor sin reescribirla.
- **WhatsApp automático** (sin tocar el botón): requiere la API de WhatsApp Business de Meta, que cobra por mensaje.
- Ideas: recetas en PDF, adjuntar exámenes, caja y cobros, inventario.

## Archivos
- `index.html`, `app.js`, `datos.js`, `estilos.css`: la app.
- `config.js`: conexión a Supabase y horarios de atención.
- `sw.js`, `manifest.webmanifest`, `iconos/`: instalación y funcionamiento sin señal.
- `vendor/supabase.js`: librería oficial de Supabase (v2.120.1) incluida para no depender de otros sitios.
- `supabase/esquema.sql`: tablas y permisos. `supabase/reservas-apps-script.gs`: script de reservas actualizado.
