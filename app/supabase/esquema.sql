-- ============================================================
-- App veterinaria · Base de datos (varias clínicas)
-- Pegar completo en Supabase > SQL Editor > New query > Run.
-- Se puede volver a ejecutar sin perder datos.
-- Cada clínica ve solo sus propios datos.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Clínicas ----------
create table if not exists public.clinicas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  rut text,
  direccion text,
  ciudad text,
  telefono text,
  correo text,
  sitio_web text,
  logo text,                       -- imagen en data URL (PNG/JPG, se achica en la app)
  minutos_cita int not null default 30 check (minutos_cita between 5 and 240),
  zona text not null default 'America/Santiago',
  creado timestamptz not null default now()
);

-- ---------- Equipo ----------
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  clinica_id uuid references public.clinicas(id) on delete set null,
  nombre text not null default '',
  correo text,
  rol text not null default 'recepcion' check (rol in ('admin','veterinario','recepcion')),
  agenda_nombre text,              -- cómo aparece en la agenda; vacío si no atiende
  horario jsonb,                   -- {"1":[["09:00","13:00"]], ... "6":[...]} 1=lunes
  rut text,
  titulo text,                     -- ej. "Médico Veterinario · Universidad de Chile"
  firma text,                      -- imagen de su firma (data URL); solo la cambia su dueño
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create table if not exists public.invitaciones (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  correo text not null,
  rol text not null default 'veterinario' check (rol in ('admin','veterinario','recepcion')),
  creado timestamptz not null default now(),
  unique (clinica_id, correo)
);

-- Funciones de permisos (security definer para no caer en recursión de políticas)
create or replace function public.mi_clinica() returns uuid
language sql stable security definer set search_path = public as $$
  select clinica_id from public.perfiles where id = auth.uid() and activo;
$$;
create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid();
$$;
create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_clinica() is not null;
$$;
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo and rol = 'admin' and clinica_id is not null);
$$;

-- Al crear una cuenta: si tiene invitación entra a esa clínica; si no, queda sin clínica y puede crear la suya.
create or replace function public.nuevo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invitaciones;
begin
  select * into inv from public.invitaciones where lower(correo) = lower(new.email) order by creado limit 1;
  insert into public.perfiles (id, correo, nombre, clinica_id, rol)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email,'@',1)),
          inv.clinica_id, coalesce(inv.rol, 'recepcion'))
  on conflict (id) do nothing;
  if inv.id is not null then delete from public.invitaciones where id = inv.id; end if;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.nuevo_perfil();

-- Para cuentas que ya existían cuando se las invitó.
create or replace function public.aceptar_invitacion() returns uuid
language plpgsql security definer set search_path = public as $$
declare inv public.invitaciones; correo_usuario text;
begin
  select email into correo_usuario from auth.users where id = auth.uid();
  if exists (select 1 from public.perfiles where id = auth.uid() and clinica_id is not null) then
    return (select clinica_id from public.perfiles where id = auth.uid());
  end if;
  select * into inv from public.invitaciones where lower(correo) = lower(correo_usuario) order by creado limit 1;
  if inv.id is null then return null; end if;
  update public.perfiles set clinica_id = inv.clinica_id, rol = inv.rol, activo = true where id = auth.uid();
  delete from public.invitaciones where id = inv.id;
  return inv.clinica_id;
end $$;

-- Registrar una clínica nueva: quien la crea queda como administrador.
create or replace function public.crear_clinica(p_nombre text, p_ciudad text default null, p_telefono text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare nueva uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if exists (select 1 from public.perfiles where id = auth.uid() and clinica_id is not null) then
    raise exception 'Tu cuenta ya pertenece a una clínica';
  end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Falta el nombre de la clínica'; end if;
  insert into public.clinicas (nombre, ciudad, telefono, correo)
    values (trim(p_nombre), p_ciudad, p_telefono, (select email from auth.users where id = auth.uid()))
    returning id into nueva;
  update public.perfiles set clinica_id = nueva, rol = 'admin', activo = true where id = auth.uid();
  return nueva;
end $$;

-- La firma de cada profesional solo la puede cambiar esa persona.
create or replace function public.proteger_firma() returns trigger
language plpgsql as $$
begin
  if new.firma is distinct from old.firma and auth.uid() is not null and auth.uid() <> new.id then
    raise exception 'Solo cada profesional puede cambiar su propia firma';
  end if;
  return new;
end $$;
drop trigger if exists proteger_firma on public.perfiles;
create trigger proteger_firma before update on public.perfiles for each row execute function public.proteger_firma();

-- ---------- Tutores y pacientes ----------
create table if not exists public.tutores (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  nombre text not null,
  rut text,
  telefono text,
  correo text,
  direccion text,
  acepta_ofertas boolean not null default false,
  notas text,
  creado timestamptz not null default now()
);
create index if not exists tutores_clinica on public.tutores(clinica_id);

create table if not exists public.pacientes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  tutor_id uuid references public.tutores(id) on delete set null,
  nombre text not null,
  especie text not null default 'Perro',
  raza text,
  sexo text check (sexo in ('Macho','Hembra') or sexo is null),
  nacimiento date,
  color text,
  chip text,
  esterilizado boolean not null default false,
  alergias text,
  notas text,
  fallecido boolean not null default false,
  creado timestamptz not null default now()
);
create index if not exists pacientes_tutor on public.pacientes(tutor_id);
create index if not exists pacientes_clinica on public.pacientes(clinica_id);

-- ---------- Ficha clínica ----------
create table if not exists public.consultas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fecha timestamptz not null default now(),
  veterinario_id uuid references public.perfiles(id),
  motivo text,
  anamnesis text,
  examen text,
  peso_kg numeric(6,2),
  temperatura numeric(4,1),
  diagnostico text,
  tratamiento text,
  indicaciones text,
  proximo_control date,
  creado_por uuid default auth.uid() references public.perfiles(id),
  creado timestamptz not null default now()
);
create index if not exists consultas_paciente on public.consultas(paciente_id, fecha desc);

create table if not exists public.vacunas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  tipo text not null default 'Vacuna' check (tipo in ('Vacuna','Antiparasitario interno','Antiparasitario externo','Otro')),
  producto text not null,
  fecha date not null default current_date,
  proxima date,
  lote text,
  veterinario_id uuid references public.perfiles(id),
  notas text,
  recordatorio_enviado timestamptz,
  creado timestamptz not null default now()
);
create index if not exists vacunas_proxima on public.vacunas(proxima) where recordatorio_enviado is null;

-- ---------- Agenda ----------
create table if not exists public.citas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  inicio timestamptz not null,
  duracion_min int not null default 30 check (duracion_min between 5 and 480),
  veterinario text not null,
  paciente_id uuid references public.pacientes(id) on delete set null,
  tutor_id uuid references public.tutores(id) on delete set null,
  tutor_nombre text,
  telefono text,
  correo text,
  mascota text,
  especie text,
  motivo text,
  estado text not null default 'agendada' check (estado in ('agendada','confirmada','atendida','no_asistio','cancelada')),
  origen text not null default 'app' check (origen in ('app','web')),
  evento_google_id text,
  recordatorio_enviado timestamptz,
  creado_por uuid references public.perfiles(id),
  creado timestamptz not null default now()
);
create index if not exists citas_inicio on public.citas(clinica_id, inicio);

-- ---------- Recetas y órdenes firmadas ----------
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  folio bigint,
  tipo text not null check (tipo in ('receta','orden')),
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  consulta_id uuid references public.consultas(id) on delete set null,
  fecha timestamptz not null default now(),
  contenido jsonb not null,        -- ítems, notas y copia de los datos de clínica, paciente, tutor y firmante
  firma_img text,                  -- copia de la firma al momento de firmar
  firmado_por uuid not null default auth.uid() references public.perfiles(id),
  codigo text not null unique,     -- código de verificación impreso en el PDF
  hash text not null,              -- SHA-256 del contenido firmado
  anulado boolean not null default false,
  anulado_motivo text,
  enviado_a text[],
  enviado_en timestamptz,
  creado timestamptz not null default now()
);
create index if not exists documentos_paciente on public.documentos(paciente_id, fecha desc);

-- Folio correlativo por clínica y tipo. Lo firmado no se puede modificar (solo anular o marcar enviado).
create or replace function public.documento_folio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.clinica_id::text || new.tipo));
  select coalesce(max(folio), 0) + 1 into new.folio from public.documentos where clinica_id = new.clinica_id and tipo = new.tipo;
  return new;
end $$;
drop trigger if exists documento_folio on public.documentos;
create trigger documento_folio before insert on public.documentos for each row execute function public.documento_folio();

create or replace function public.documento_inmutable() returns trigger
language plpgsql as $$
begin
  if (new.contenido, new.firma_img, new.codigo, new.hash, new.folio, new.tipo, new.paciente_id, new.firmado_por, new.fecha, new.clinica_id)
     is distinct from
     (old.contenido, old.firma_img, old.codigo, old.hash, old.folio, old.tipo, old.paciente_id, old.firmado_por, old.fecha, old.clinica_id) then
    raise exception 'Un documento firmado no se puede modificar. Anúlalo y emite uno nuevo.';
  end if;
  return new;
end $$;
drop trigger if exists documento_inmutable on public.documentos;
create trigger documento_inmutable before update on public.documentos for each row execute function public.documento_inmutable();

-- Verificación pública: con el código del PDF cualquiera (farmacia, laboratorio) confirma que el documento es auténtico.
create or replace function public.verificar_documento(p_codigo text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tipo', d.tipo, 'folio', d.folio, 'fecha', d.fecha, 'contenido', d.contenido,
    'hash', d.hash, 'codigo', d.codigo, 'anulado', d.anulado, 'anulado_motivo', d.anulado_motivo)
  from public.documentos d where d.codigo = upper(trim(p_codigo));
$$;
revoke all on function public.verificar_documento(text) from public;
grant execute on function public.verificar_documento(text) to anon, authenticated;

-- ---------- Permisos ----------
alter table public.clinicas     enable row level security;
alter table public.perfiles     enable row level security;
alter table public.invitaciones enable row level security;
alter table public.tutores      enable row level security;
alter table public.pacientes    enable row level security;
alter table public.consultas    enable row level security;
alter table public.vacunas      enable row level security;
alter table public.citas        enable row level security;
alter table public.documentos   enable row level security;

drop policy if exists "ver mi clinica" on public.clinicas;
create policy "ver mi clinica" on public.clinicas for select using (id = public.mi_clinica());
drop policy if exists "admin edita clinica" on public.clinicas;
create policy "admin edita clinica" on public.clinicas for update using (id = public.mi_clinica() and public.es_admin())
  with check (id = public.mi_clinica());

drop policy if exists "ver equipo" on public.perfiles;
create policy "ver equipo" on public.perfiles for select using (id = auth.uid() or clinica_id = public.mi_clinica());
drop policy if exists "admin edita equipo" on public.perfiles;
create policy "admin edita equipo" on public.perfiles for update
  using (public.es_admin() and clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica());
drop policy if exists "cada uno edita lo suyo" on public.perfiles;
create policy "cada uno edita lo suyo" on public.perfiles for update using (id = auth.uid() and public.es_miembro())
  with check (id = auth.uid() and rol = public.mi_rol() and clinica_id = public.mi_clinica() and activo);

drop policy if exists "admin invita" on public.invitaciones;
create policy "admin invita" on public.invitaciones for all
  using (public.es_admin() and clinica_id = public.mi_clinica())
  with check (public.es_admin() and clinica_id = public.mi_clinica());

do $$
declare t text;
begin
  foreach t in array array['tutores','pacientes','vacunas','citas'] loop
    execute format('drop policy if exists "equipo trabaja" on public.%I', t);
    execute format('create policy "equipo trabaja" on public.%I for all using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica())', t);
  end loop;
end $$;

-- Consultas: el equipo lee, agrega y corrige; solo el admin borra.
drop policy if exists "equipo lee" on public.consultas;
drop policy if exists "equipo agrega" on public.consultas;
drop policy if exists "equipo corrige" on public.consultas;
drop policy if exists "admin borra" on public.consultas;
create policy "equipo lee" on public.consultas for select using (clinica_id = public.mi_clinica());
create policy "equipo agrega" on public.consultas for insert with check (clinica_id = public.mi_clinica());
create policy "equipo corrige" on public.consultas for update using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica());
create policy "admin borra" on public.consultas for delete using (clinica_id = public.mi_clinica() and public.es_admin());

-- Documentos: todos leen; solo veterinarios y admin firman, y siempre a su propio nombre; anula el admin o quien firmó.
drop policy if exists "equipo lee documentos" on public.documentos;
drop policy if exists "profesional firma" on public.documentos;
drop policy if exists "admin anula" on public.documentos;
create policy "equipo lee documentos" on public.documentos for select using (clinica_id = public.mi_clinica());
create policy "profesional firma" on public.documentos for insert
  with check (clinica_id = public.mi_clinica() and firmado_por = auth.uid() and public.mi_rol() in ('veterinario','admin'));
create policy "admin anula" on public.documentos for update
  using (clinica_id = public.mi_clinica() and (public.es_admin() or firmado_por = auth.uid()))
  with check (clinica_id = public.mi_clinica());

-- ---------- Sincronización para trabajar sin internet ----------
-- Cada fila guarda cuándo cambió por última vez; los borrados quedan anotados para que los equipos los repliquen.
do $$
declare t text;
begin
  foreach t in array array['clinicas','perfiles','invitaciones','tutores','pacientes','consultas','vacunas','citas','documentos'] loop
    execute format('alter table public.%I add column if not exists actualizado timestamptz not null default now()', t);
    execute format('create index if not exists %I on public.%I(actualizado)', t || '_actualizado', t);
  end loop;
end $$;

create or replace function public.marcar_actualizado() returns trigger
language plpgsql as $$
begin new.actualizado := clock_timestamp(); return new; end $$;

create table if not exists public.borrados (
  id bigint generated always as identity primary key,
  clinica_id uuid not null,
  tabla text not null,
  fila_id uuid not null,
  en timestamptz not null default clock_timestamp()
);
create index if not exists borrados_clinica on public.borrados(clinica_id, en);
alter table public.borrados enable row level security;
drop policy if exists "equipo ve borrados" on public.borrados;
create policy "equipo ve borrados" on public.borrados for select using (clinica_id = public.mi_clinica());

create or replace function public.anotar_borrado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.borrados (clinica_id, tabla, fila_id)
  values (coalesce(old.clinica_id, public.mi_clinica()), tg_table_name, old.id);
  return old;
end $$;

do $$
declare t text;
begin
  foreach t in array array['clinicas','perfiles','invitaciones','tutores','pacientes','consultas','vacunas','citas','documentos'] loop
    execute format('drop trigger if exists marcar_actualizado on public.%I', t);
    execute format('create trigger marcar_actualizado before insert or update on public.%I for each row execute function public.marcar_actualizado()', t);
  end loop;
  foreach t in array array['invitaciones','tutores','pacientes','consultas','vacunas','citas','documentos'] loop
    execute format('drop trigger if exists anotar_borrado on public.%I', t);
    execute format('create trigger anotar_borrado after delete on public.%I for each row execute function public.anotar_borrado()', t);
  end loop;
end $$;

-- ---------- Odontograma y mapa del cuerpo en cada consulta ----------
alter table public.consultas add column if not exists hallazgos jsonb;     -- [{zona, sistema, tipo, intensidad, lado, desde, efecto, nota, x, y}]
alter table public.consultas add column if not exists odontograma jsonb;   -- {"108": {"estado": "Fractura", "nota": "..."}}

-- Datos que el tutor puede actualizar desde su portal (se marcan para que la clínica lo vea).
alter table public.tutores add column if not exists actualizado_tutor timestamptz;
alter table public.pacientes add column if not exists nota_tutor text;
alter table public.pacientes add column if not exists actualizado_tutor timestamptz;
-- Plan de cada clínica (lo administra el vendedor de la app).
alter table public.clinicas add column if not exists plan text not null default 'Prueba';
alter table public.clinicas add column if not exists plan_hasta date;

-- ---------- Portal del tutor ----------
-- Un tutor entra con el mismo correo que la clínica registró en su ficha (correo confirmado) y ve, solo lectura,
-- el historial de sus mascotas en todas las clínicas que lo atienden. No ve las notas internas (anamnesis, examen, notas).
create or replace function public.soy_tutor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tutores t join auth.users u on lower(u.email) = lower(t.correo)
                 where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;

create or replace function public.mi_historial() returns jsonb
language sql stable security definer set search_path = public as $$
  with yo as (select lower(email) as correo from auth.users where id = auth.uid() and email_confirmed_at is not null)
  select coalesce(jsonb_agg(jsonb_build_object(
    'paciente', jsonb_build_object('id', p.id, 'nombre', p.nombre, 'especie', p.especie, 'raza', p.raza, 'sexo', p.sexo,
                  'nacimiento', p.nacimiento, 'color', p.color, 'chip', p.chip, 'esterilizado', p.esterilizado, 'alergias', p.alergias, 'fallecido', p.fallecido,
                  'nota_tutor', p.nota_tutor),
    'tutor', jsonb_build_object('nombre', t.nombre, 'telefono', t.telefono, 'direccion', t.direccion, 'rut', t.rut, 'acepta_ofertas', t.acepta_ofertas),
    'clinica', (select jsonb_build_object('nombre', c.nombre, 'telefono', c.telefono, 'correo', c.correo, 'direccion', c.direccion,
                  'ciudad', c.ciudad, 'sitio_web', c.sitio_web, 'logo', c.logo) from public.clinicas c where c.id = p.clinica_id),
    'consultas', (select coalesce(jsonb_agg(jsonb_build_object('fecha', k.fecha, 'motivo', k.motivo, 'peso_kg', k.peso_kg,
                  'temperatura', k.temperatura, 'diagnostico', k.diagnostico, 'tratamiento', k.tratamiento, 'indicaciones', k.indicaciones,
                  'proximo_control', k.proximo_control, 'hallazgos', k.hallazgos, 'odontograma', k.odontograma,
                  'veterinario', (select nombre from public.perfiles where id = k.veterinario_id)) order by k.fecha desc), '[]'::jsonb)
                  from public.consultas k where k.paciente_id = p.id),
    'vacunas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', v.tipo, 'producto', v.producto, 'fecha', v.fecha, 'proxima', v.proxima)
                  order by v.fecha desc), '[]'::jsonb) from public.vacunas v where v.paciente_id = p.id),
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'folio', d.folio, 'fecha', d.fecha,
                  'contenido', d.contenido, 'firma_img', d.firma_img, 'codigo', d.codigo, 'hash', d.hash, 'anulado', d.anulado)
                  order by d.fecha desc), '[]'::jsonb) from public.documentos d where d.paciente_id = p.id and d.folio is not null),
    'citas', (select coalesce(jsonb_agg(jsonb_build_object('inicio', ci.inicio, 'veterinario', ci.veterinario, 'motivo', ci.motivo, 'estado', ci.estado)
                  order by ci.inicio), '[]'::jsonb) from public.citas ci
                  where ci.paciente_id = p.id and ci.inicio > now() - interval '1 day' and ci.estado in ('agendada','confirmada'))
  ) order by p.nombre), '[]'::jsonb)
  from public.pacientes p join public.tutores t on t.id = p.tutor_id join yo on lower(t.correo) = yo.correo;
$$;
revoke all on function public.soy_tutor() from public, anon;
revoke all on function public.mi_historial() from public, anon;
grant execute on function public.soy_tutor() to authenticated;
grant execute on function public.mi_historial() to authenticated;

-- ================= Bianca (asistente de tutores) =================
-- Cuenta las preguntas con IA de cada tutor por día. La usa solo la función "bianca" con la clave de servicio.
create table if not exists public.bianca_uso (
  usuario uuid not null references auth.users(id) on delete cascade,
  dia date not null default (now() at time zone 'America/Santiago')::date,
  preguntas int not null default 0,
  primary key (usuario, dia)
);
alter table public.bianca_uso enable row level security;

create or replace function public.bianca_contar(p_usuario uuid, p_limite int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.bianca_uso as u (usuario, dia, preguntas) values (p_usuario, (now() at time zone 'America/Santiago')::date, 1)
  on conflict (usuario, dia) do update set preguntas = u.preguntas + 1
  returning preguntas into n;
  return n <= p_limite;
end $$;
revoke all on function public.bianca_contar(uuid, int) from public, anon, authenticated;
grant execute on function public.bianca_contar(uuid, int) to service_role;


-- ================= El tutor actualiza sus propios datos =================
-- Cambia sus datos de contacto en todas las clínicas que lo tienen registrado con su correo,
-- y de sus mascotas solo color, microchip, fecha de nacimiento, esterilizado y una nota para la clínica.
-- Los datos clínicos (diagnósticos, alergias registradas, etc.) los sigue manejando la clínica.
create or replace function public.actualizar_mis_datos(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_correo text; m jsonb; t jsonb := p->'tutor';
begin
  select lower(email) into v_correo from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_correo is null then raise exception 'Confirma tu correo para actualizar tus datos'; end if;
  if t is not null then
    if coalesce(trim(t->>'nombre'), '') = '' then raise exception 'El nombre no puede quedar vacío'; end if;
    update public.tutores set
      nombre = left(trim(t->>'nombre'), 120),
      telefono = left(nullif(trim(t->>'telefono'), ''), 40),
      direccion = left(nullif(trim(t->>'direccion'), ''), 200),
      rut = left(nullif(trim(t->>'rut'), ''), 20),
      acepta_ofertas = coalesce((t->>'acepta_ofertas')::boolean, acepta_ofertas),
      actualizado_tutor = now()
    where lower(tutores.correo) = v_correo;
  end if;
  for m in select * from jsonb_array_elements(coalesce(p->'mascotas', '[]'::jsonb)) loop
    update public.pacientes x set
      color = left(nullif(trim(m->>'color'), ''), 60),
      chip = left(nullif(trim(m->>'chip'), ''), 40),
      nacimiento = nullif(m->>'nacimiento', '')::date,
      esterilizado = coalesce((m->>'esterilizado')::boolean, x.esterilizado),
      nota_tutor = left(nullif(trim(m->>'nota_tutor'), ''), 1000),
      actualizado_tutor = now()
    where x.id = (m->>'id')::uuid
      and exists (select 1 from public.tutores tu where tu.id = x.tutor_id and lower(tu.correo) = v_correo);
  end loop;
end $$;
revoke all on function public.actualizar_mis_datos(jsonb) from public, anon;
grant execute on function public.actualizar_mis_datos(jsonb) to authenticated;

-- ================= Panel del vendedor de la app =================
-- Personas que administran la plataforma (se agregan a mano en el SQL Editor):
--   insert into public.plataforma_admins (usuario) select id from auth.users where email = 'tu@correo.cl';
create table if not exists public.plataforma_admins (usuario uuid primary key references auth.users(id) on delete cascade);
alter table public.plataforma_admins enable row level security;

create or replace function public.soy_vendedor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plataforma_admins where usuario = auth.uid());
$$;

-- Métricas de uso por clínica. Solo cuentas y fechas: el vendedor no ve fichas, nombres de tutores ni datos clínicos.
create or replace function public.metricas_plataforma() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare desde timestamptz := now() - interval '30 days';
begin
  if not public.soy_vendedor() then raise exception 'Solo para administradores de la plataforma'; end if;
  return jsonb_build_object(
    'generado', now(),
    'clinicas', (select coalesce(jsonb_agg(x order by x->>'creado'), '[]'::jsonb) from (
      select jsonb_build_object('id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'logo', c.logo, 'telefono', c.telefono, 'correo', c.correo, 'direccion', c.direccion, 'creado', c.creado, 'plan', c.plan, 'plan_hasta', c.plan_hasta,
        'usuarios', (select count(*) from public.perfiles pf where pf.clinica_id = c.id and pf.activo),
        'veterinarios', (select count(*) from public.perfiles pf where pf.clinica_id = c.id and pf.activo and pf.agenda_nombre is not null),
        'tutores', (select count(*) from public.tutores t where t.clinica_id = c.id),
        'tutores_portal', (select count(*) from public.tutores t join auth.users u on lower(u.email) = lower(t.correo) and u.email_confirmed_at is not null where t.clinica_id = c.id),
        'pacientes', (select count(*) from public.pacientes p where p.clinica_id = c.id),
        'consultas_30', (select count(*) from public.consultas k where k.clinica_id = c.id and k.fecha >= desde),
        'citas_30', (select count(*) from public.citas ci where ci.clinica_id = c.id and ci.inicio >= desde and ci.inicio < now()),
        'citas_web_30', (select count(*) from public.citas ci where ci.clinica_id = c.id and ci.inicio >= desde and ci.inicio < now() and ci.origen = 'web'),
        'documentos_30', (select count(*) from public.documentos d where d.clinica_id = c.id and d.fecha >= desde and d.folio is not null),
        'ultima_actividad', greatest(
          (select max(k.actualizado) from public.consultas k where k.clinica_id = c.id),
          (select max(ci.actualizado) from public.citas ci where ci.clinica_id = c.id),
          (select max(u.last_sign_in_at) from public.perfiles pf join auth.users u on u.id = pf.id where pf.clinica_id = c.id)),
        'consultas_mes', (select coalesce(jsonb_agg(n order by m), '[]'::jsonb) from (
            select g.m, (select count(*) from public.consultas k where k.clinica_id = c.id and date_trunc('month', k.fecha) = g.m) n
            from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') g(m)) s)
      ) x from public.clinicas c) q),
    'bianca_30', (select coalesce(sum(preguntas), 0) from public.bianca_uso where dia >= (now() - interval '30 days')::date)
  );
end $$;
revoke all on function public.soy_vendedor() from public, anon;
revoke all on function public.metricas_plataforma() from public, anon;
grant execute on function public.soy_vendedor() to authenticated;
grant execute on function public.metricas_plataforma() to authenticated;

-- El vendedor cambia el plan de una clínica.
create or replace function public.cambiar_plan(p_clinica uuid, p_plan text, p_hasta date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.soy_vendedor() then raise exception 'Solo para administradores de la plataforma'; end if;
  update public.clinicas set plan = p_plan, plan_hasta = p_hasta where id = p_clinica;
end $$;
revoke all on function public.cambiar_plan(uuid, text, date) from public, anon;
grant execute on function public.cambiar_plan(uuid, text, date) to authenticated;

-- ================= Días cerrados en la agenda =================
-- El administrador cierra un día (o un rango de días) para toda la clínica o para un profesional,
-- completo o solo algunas horas. La app y la reserva web no ofrecen horas en ese tramo.
create table if not exists public.bloqueos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  veterinario text,                 -- nombre en la agenda; vacío = toda la clínica
  desde date not null,
  hasta date not null,
  hora_inicio time,                 -- vacías = día completo
  hora_fin time,
  motivo text,
  creado_por uuid default auth.uid(),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  check (hasta >= desde),
  check ((hora_inicio is null and hora_fin is null) or (hora_inicio is not null and hora_fin is not null and hora_fin > hora_inicio))
);
create index if not exists bloqueos_clinica on public.bloqueos(clinica_id, desde, hasta);
create index if not exists bloqueos_actualizado on public.bloqueos(actualizado);
alter table public.bloqueos enable row level security;
revoke all on public.bloqueos from anon;
grant select, insert, update, delete on public.bloqueos to authenticated;
drop policy if exists "equipo ve cierres" on public.bloqueos;
drop policy if exists "admin cierra" on public.bloqueos;
create policy "equipo ve cierres" on public.bloqueos for select using (clinica_id = public.mi_clinica());
create policy "admin cierra" on public.bloqueos for all
  using (clinica_id = public.mi_clinica() and public.es_admin())
  with check (clinica_id = public.mi_clinica() and public.es_admin());
drop trigger if exists marcar_actualizado on public.bloqueos;
create trigger marcar_actualizado before insert or update on public.bloqueos for each row execute function public.marcar_actualizado();
drop trigger if exists anotar_borrado on public.bloqueos;
create trigger anotar_borrado after delete on public.bloqueos for each row execute function public.anotar_borrado();

-- Permisos explícitos para la app (por si el proyecto no los da solo). Lo que cada usuario ve lo limitan las políticas RLS de arriba.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clinicas, public.perfiles, public.invitaciones, public.tutores, public.pacientes,
  public.citas, public.consultas, public.vacunas, public.documentos to authenticated;
grant select on public.borrados to authenticated;
grant usage on all sequences in schema public to authenticated;

-- ================= Gestión: precios, inventario, caja =================
-- Lista de precios e inventario: cada servicio o producto que la clínica cobra o usa.
create table if not exists public.productos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  nombre text not null,
  tipo text not null default 'Servicio',          -- Servicio, Medicamento, Vacuna, Antiparasitario, Alimento, Accesorio, Insumo
  area text not null default 'Consulta',          -- Consulta, Cirugía, Hospitalización, Laboratorio, Imagenología, Peluquería, Farmacia, Tienda, Otro
  codigo text,
  unidad text default 'unidad',
  precio numeric(12,0) not null default 0 check (precio >= 0),
  costo numeric(12,0) not null default 0 check (costo >= 0),
  controla_stock boolean not null default false,
  stock_minimo numeric(10,2) not null default 0,
  activo boolean not null default true,
  notas text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists productos_clinica on public.productos(clinica_id);

-- Movimientos de inventario: el stock de cada producto es la suma de sus movimientos (entradas +, salidas −), por lote.
create table if not exists public.movimientos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  producto_id uuid not null references public.productos(id) on delete cascade,
  fecha timestamptz not null default now(),
  cantidad numeric(10,2) not null check (cantidad <> 0),
  tipo text not null default 'Ajuste',            -- Compra, Venta, Uso clínico, Ajuste, Merma, Vencido
  lote text,
  vence date,
  costo_unit numeric(12,0),
  cuenta_id uuid,
  paciente_id uuid references public.pacientes(id) on delete set null,
  nota text,
  creado_por uuid default auth.uid(),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists movimientos_producto on public.movimientos(producto_id);
create index if not exists movimientos_clinica on public.movimientos(clinica_id, fecha);

-- Cuentas: lo que se cobra en cada atención o venta, con sus pagos.
create table if not exists public.cuentas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  fecha timestamptz not null default now(),
  paciente_id uuid references public.pacientes(id) on delete set null,
  tutor_id uuid references public.tutores(id) on delete set null,
  cliente text,                                   -- nombre si es una venta sin ficha
  estado text not null default 'abierta' check (estado in ('abierta','cerrada','anulada')),
  items jsonb not null default '[]',              -- [{id, producto_id, nombre, area, cantidad, precio, descuento, mov_id, consulta_id, vacuna_id, veterinario_id}]
  pagos jsonb not null default '[]',              -- [{id, fecha, monto, medio, nota, por}]
  total numeric(12,0) not null default 0,
  pagado numeric(12,0) not null default 0,
  veterinario_id uuid references public.perfiles(id),
  notas text,
  creado_por uuid default auth.uid(),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists cuentas_clinica on public.cuentas(clinica_id, fecha);
create index if not exists cuentas_paciente on public.cuentas(paciente_id);

-- Cierre de caja diario (arqueo).
create table if not exists public.cierres_caja (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  fecha date not null default current_date,
  esperado jsonb not null default '{}',           -- {"Efectivo": 50000, "Débito": 30000, ...}
  contado_efectivo numeric(12,0),
  diferencia numeric(12,0),
  nota text,
  cerrado_por uuid default auth.uid(),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists cierres_clinica on public.cierres_caja(clinica_id, fecha);

do $$
declare t text;
begin
  foreach t in array array['productos','movimientos','cuentas','cierres_caja'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create index if not exists %I on public.%I(actualizado)', t || '_actualizado', t);
    execute format('drop policy if exists "equipo lee" on public.%I', t);
    execute format('drop policy if exists "equipo agrega" on public.%I', t);
    execute format('drop policy if exists "equipo corrige" on public.%I', t);
    execute format('drop policy if exists "equipo borra" on public.%I', t);
    execute format('create policy "equipo lee" on public.%I for select using (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo agrega" on public.%I for insert with check (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo corrige" on public.%I for update using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica())', t);
    -- Borrar: el admin todo; el resto solo movimientos (al quitar un producto de una cuenta).
    execute format('create policy "equipo borra" on public.%I for delete using (clinica_id = public.mi_clinica() and (public.es_admin() or %L = ''movimientos''))', t, t);
    execute format('drop trigger if exists marcar_actualizado on public.%I', t);
    execute format('create trigger marcar_actualizado before insert or update on public.%I for each row execute function public.marcar_actualizado()', t);
    execute format('drop trigger if exists anotar_borrado on public.%I', t);
    execute format('create trigger anotar_borrado after delete on public.%I for each row execute function public.anotar_borrado()', t);
  end loop;
end $$;

-- ================= Hospital: hospitalización y UCI, cirugías, exámenes =================
create table if not exists public.hospitalizaciones (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  area text not null default 'Hospitalización',    -- Hospitalización o UCI
  cama text,
  ingreso timestamptz not null default now(),
  alta timestamptz,
  estado text not null default 'internado' check (estado in ('internado','alta','fallecido')),
  motivo text,
  diagnostico text,
  veterinario_id uuid references public.perfiles(id),
  indicaciones jsonb not null default '[]',        -- [{id, tratamiento, dosis, via, cada_horas, desde, suspendida}]
  registros jsonb not null default '[]',           -- [{id, fecha, tipo, temp, fc, fr, dolor, mucosas, tllc, glucosa, pas, spo2, nota, por, indicacion_id}]
  indicaciones_alta text,
  dias_cobrados int not null default 0,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists hosp_clinica on public.hospitalizaciones(clinica_id, estado);
create index if not exists hosp_paciente on public.hospitalizaciones(paciente_id);

create table if not exists public.cirugias (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fecha timestamptz not null,
  procedimiento text not null,
  estado text not null default 'programada' check (estado in ('programada','en_curso','realizada','cancelada')),
  cirujano_id uuid references public.perfiles(id),
  anestesista text,
  asa text,
  duracion_min int,
  preop jsonb not null default '{}',
  protocolo text,
  monitoreo jsonb not null default '[]',
  descripcion text,
  complicaciones text,
  postop text,
  consentimiento jsonb,                            -- {texto, riesgos, nombre, rut, firma_img, fecha, testigo}
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists cirugias_clinica on public.cirugias(clinica_id, fecha);
create index if not exists cirugias_paciente on public.cirugias(paciente_id);

create table if not exists public.examenes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  tipo text not null default 'Laboratorio',         -- Laboratorio o Imagenología
  examen text not null,
  fecha date not null default current_date,
  estado text not null default 'solicitado' check (estado in ('solicitado','en_proceso','listo')),
  laboratorio text,
  resultados jsonb not null default '[]',          -- [{parametro, valor, unidad, min, max}]
  informe text,
  adjuntos jsonb not null default '[]',            -- [{nombre, tipo, data}]
  visible_tutor boolean not null default false,
  listo_en timestamptz,
  solicitado_por uuid references public.perfiles(id),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists examenes_clinica on public.examenes(clinica_id, estado);
create index if not exists examenes_paciente on public.examenes(paciente_id);

do $$
declare t text;
begin
  foreach t in array array['hospitalizaciones','cirugias','examenes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create index if not exists %I on public.%I(actualizado)', t || '_actualizado', t);
    execute format('drop policy if exists "equipo lee" on public.%I', t);
    execute format('drop policy if exists "equipo agrega" on public.%I', t);
    execute format('drop policy if exists "equipo corrige" on public.%I', t);
    execute format('drop policy if exists "admin borra" on public.%I', t);
    execute format('create policy "equipo lee" on public.%I for select using (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo agrega" on public.%I for insert with check (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo corrige" on public.%I for update using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica())', t);
    execute format('create policy "admin borra" on public.%I for delete using (clinica_id = public.mi_clinica() and public.es_admin())', t);
    execute format('drop trigger if exists marcar_actualizado on public.%I', t);
    execute format('create trigger marcar_actualizado before insert or update on public.%I for each row execute function public.marcar_actualizado()', t);
    execute format('drop trigger if exists anotar_borrado on public.%I', t);
    execute format('create trigger anotar_borrado after delete on public.%I for each row execute function public.anotar_borrado()', t);
  end loop;
end $$;

-- ================= Clientes: presupuestos, peluquería, solicitudes de hora, campañas y fidelización =================
create table if not exists public.presupuestos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  tutor_id uuid references public.tutores(id) on delete set null,
  fecha timestamptz not null default now(),
  titulo text not null,
  items jsonb not null default '[]',               -- mismo formato que los ítems de una cuenta
  total numeric not null default 0,
  validez_dias int not null default 15,
  notas text,
  estado text not null default 'borrador' check (estado in ('borrador','enviado','aceptado','rechazado','convertido')),
  respuesta_nombre text,                           -- quién lo aceptó o rechazó desde el portal
  respondido timestamptz,
  cuenta_id uuid,
  creado_por uuid references public.perfiles(id),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists presupuestos_clinica on public.presupuestos(clinica_id, estado);
create index if not exists presupuestos_paciente on public.presupuestos(paciente_id);

create table if not exists public.peluqueria (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fecha timestamptz not null,
  servicios jsonb not null default '[]',           -- [{producto_id, nombre, precio}]
  precio numeric not null default 0,
  estado text not null default 'agendado' check (estado in ('agendado','en_proceso','listo','entregado','cancelado')),
  peluquero text,
  indicaciones text,
  comportamiento text,
  observaciones text,
  fotos jsonb not null default '[]',               -- [{nombre, data, momento: antes|despues}]
  cobrado boolean not null default false,
  avisado timestamptz,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists peluqueria_clinica on public.peluqueria(clinica_id, fecha);

create table if not exists public.solicitudes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  tutor_id uuid references public.tutores(id) on delete set null,
  servicio text not null default 'Consulta',
  dia date not null,
  franja text not null default 'Cualquiera',
  motivo text,
  estado text not null default 'pendiente' check (estado in ('pendiente','agendada','rechazada')),
  respuesta text,
  cita_id uuid,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists solicitudes_clinica on public.solicitudes(clinica_id, estado);

create table if not exists public.campanas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  nombre text not null,
  segmento jsonb not null default '{}',
  mensaje text not null,
  enviados jsonb not null default '[]',            -- [{tutor_id, fecha}]
  creado_por uuid references public.perfiles(id),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);

-- Fidelización: porcentaje de cada pago que vuelve como puntos (1 punto = $1). 0 = desactivado.
alter table public.clinicas add column if not exists puntos_pct numeric not null default 0 check (puntos_pct between 0 and 20);

do $$
declare t text;
begin
  foreach t in array array['presupuestos','peluqueria','solicitudes','campanas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create index if not exists %I on public.%I(actualizado)', t || '_actualizado', t);
    execute format('drop policy if exists "equipo lee" on public.%I', t);
    execute format('drop policy if exists "equipo agrega" on public.%I', t);
    execute format('drop policy if exists "equipo corrige" on public.%I', t);
    execute format('drop policy if exists "admin borra" on public.%I', t);
    execute format('drop policy if exists "equipo borra" on public.%I', t);
    execute format('create policy "equipo lee" on public.%I for select using (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo agrega" on public.%I for insert with check (clinica_id = public.mi_clinica())', t);
    execute format('create policy "equipo corrige" on public.%I for update using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica())', t);
    if t in ('peluqueria','solicitudes') then
      execute format('create policy "equipo borra" on public.%I for delete using (clinica_id = public.mi_clinica())', t);
    else
      execute format('create policy "admin borra" on public.%I for delete using (clinica_id = public.mi_clinica() and public.es_admin())', t);
    end if;
    execute format('drop trigger if exists marcar_actualizado on public.%I', t);
    execute format('create trigger marcar_actualizado before insert or update on public.%I for each row execute function public.marcar_actualizado()', t);
    execute format('drop trigger if exists anotar_borrado on public.%I', t);
    execute format('create trigger anotar_borrado after delete on public.%I for each row execute function public.anotar_borrado()', t);
  end loop;
end $$;

-- El tutor pide una hora desde su portal (solo para sus propias mascotas; máximo 3 pendientes).
create or replace function public.pedir_hora(p_paciente uuid, p_dia date, p_franja text, p_servicio text, p_motivo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_correo text; v_pac record; v_id uuid;
begin
  select lower(email) into v_correo from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_correo is null then raise exception 'Confirma tu correo para pedir horas'; end if;
  select p.id, p.clinica_id, p.tutor_id into v_pac from public.pacientes p join public.tutores t on t.id = p.tutor_id
    where p.id = p_paciente and lower(t.correo) = v_correo;
  if v_pac.id is null then raise exception 'Mascota no encontrada'; end if;
  if p_dia is null or p_dia < current_date or p_dia > current_date + 120 then raise exception 'Elige un día dentro de los próximos 4 meses'; end if;
  if (select count(*) from public.solicitudes s where s.tutor_id = v_pac.tutor_id and s.estado = 'pendiente') >= 3 then
    raise exception 'Ya tienes 3 solicitudes pendientes. La clínica te contactará pronto.';
  end if;
  insert into public.solicitudes (clinica_id, paciente_id, tutor_id, servicio, dia, franja, motivo)
  values (v_pac.clinica_id, v_pac.id, v_pac.tutor_id, left(coalesce(nullif(trim(p_servicio), ''), 'Consulta'), 40), p_dia,
          case when p_franja in ('Mañana','Tarde') then p_franja else 'Cualquiera' end, left(nullif(trim(p_motivo), ''), 500))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.pedir_hora(uuid, date, text, text, text) from public, anon;
grant execute on function public.pedir_hora(uuid, date, text, text, text) to authenticated;

-- El tutor acepta o rechaza un presupuesto enviado por la clínica.
create or replace function public.responder_presupuesto(p_id uuid, p_acepta boolean, p_nombre text) returns void
language plpgsql security definer set search_path = public as $$
declare v_correo text;
begin
  select lower(email) into v_correo from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_correo is null then raise exception 'Confirma tu correo'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Escribe tu nombre'; end if;
  update public.presupuestos x set estado = case when p_acepta then 'aceptado' else 'rechazado' end,
    respuesta_nombre = left(trim(p_nombre), 120), respondido = now()
  where x.id = p_id and x.estado = 'enviado'
    and exists (select 1 from public.pacientes p join public.tutores t on t.id = p.tutor_id where p.id = x.paciente_id and lower(t.correo) = v_correo);
  if not found then raise exception 'Este presupuesto ya no está disponible'; end if;
end $$;
revoke all on function public.responder_presupuesto(uuid, boolean, text) from public, anon;
grant execute on function public.responder_presupuesto(uuid, boolean, text) to authenticated;

-- Historial del tutor, ahora con exámenes publicados, presupuestos, solicitudes de hora y puntos.
create or replace function public.mi_historial() returns jsonb
language sql stable security definer set search_path = public as $$
  with yo as (select lower(email) as correo from auth.users where id = auth.uid() and email_confirmed_at is not null)
  select coalesce(jsonb_agg(jsonb_build_object(
    'paciente', jsonb_build_object('id', p.id, 'nombre', p.nombre, 'especie', p.especie, 'raza', p.raza, 'sexo', p.sexo,
                  'nacimiento', p.nacimiento, 'color', p.color, 'chip', p.chip, 'esterilizado', p.esterilizado, 'alergias', p.alergias, 'fallecido', p.fallecido,
                  'nota_tutor', p.nota_tutor),
    'tutor', jsonb_build_object('nombre', t.nombre, 'telefono', t.telefono, 'direccion', t.direccion, 'rut', t.rut, 'acepta_ofertas', t.acepta_ofertas),
    'clinica', (select jsonb_build_object('nombre', c.nombre, 'telefono', c.telefono, 'correo', c.correo, 'direccion', c.direccion,
                  'ciudad', c.ciudad, 'sitio_web', c.sitio_web, 'logo', c.logo, 'puntos_pct', c.puntos_pct) from public.clinicas c where c.id = p.clinica_id),
    'consultas', (select coalesce(jsonb_agg(jsonb_build_object('fecha', k.fecha, 'motivo', k.motivo, 'peso_kg', k.peso_kg,
                  'temperatura', k.temperatura, 'diagnostico', k.diagnostico, 'tratamiento', k.tratamiento, 'indicaciones', k.indicaciones,
                  'proximo_control', k.proximo_control, 'hallazgos', k.hallazgos, 'odontograma', k.odontograma,
                  'veterinario', (select nombre from public.perfiles where id = k.veterinario_id)) order by k.fecha desc), '[]'::jsonb)
                  from public.consultas k where k.paciente_id = p.id),
    'vacunas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', v.tipo, 'producto', v.producto, 'fecha', v.fecha, 'proxima', v.proxima)
                  order by v.fecha desc), '[]'::jsonb) from public.vacunas v where v.paciente_id = p.id),
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'folio', d.folio, 'fecha', d.fecha,
                  'contenido', d.contenido, 'firma_img', d.firma_img, 'codigo', d.codigo, 'hash', d.hash, 'anulado', d.anulado)
                  order by d.fecha desc), '[]'::jsonb) from public.documentos d where d.paciente_id = p.id and d.folio is not null),
    'citas', (select coalesce(jsonb_agg(jsonb_build_object('inicio', ci.inicio, 'veterinario', ci.veterinario, 'motivo', ci.motivo, 'estado', ci.estado)
                  order by ci.inicio), '[]'::jsonb) from public.citas ci
                  where ci.paciente_id = p.id and ci.inicio > now() - interval '1 day' and ci.estado in ('agendada','confirmada')),
    'examenes', (select coalesce(jsonb_agg(jsonb_build_object('tipo', e.tipo, 'examen', e.examen, 'fecha', e.fecha, 'resultados', e.resultados,
                  'informe', e.informe, 'adjuntos', e.adjuntos) order by e.fecha desc), '[]'::jsonb)
                  from public.examenes e where e.paciente_id = p.id and e.visible_tutor and e.estado = 'listo'),
    'presupuestos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'fecha', x.fecha, 'titulo', x.titulo, 'items', x.items, 'total', x.total,
                  'validez_dias', x.validez_dias, 'notas', x.notas, 'estado', x.estado, 'respondido', x.respondido) order by x.fecha desc), '[]'::jsonb)
                  from public.presupuestos x where x.paciente_id = p.id and x.estado <> 'borrador' and x.fecha > now() - interval '120 days'),
    'solicitudes', (select coalesce(jsonb_agg(jsonb_build_object('servicio', s.servicio, 'dia', s.dia, 'franja', s.franja, 'estado', s.estado,
                  'respuesta', s.respuesta, 'creado', s.creado) order by s.creado desc), '[]'::jsonb)
                  from public.solicitudes s where s.paciente_id = p.id and s.creado > now() - interval '30 days'),
    'puntos', (select greatest(0, floor(coalesce(sum(cu.pagado), 0) * c2.puntos_pct / 100)
                  - coalesce(sum((select coalesce(sum(-(i->>'precio')::numeric * (i->>'cantidad')::numeric), 0) from jsonb_array_elements(cu.items) i
                                  where i->>'nombre' = 'Canje de puntos')), 0))
                  from public.clinicas c2 left join public.cuentas cu on cu.tutor_id = t.id and cu.estado <> 'anulada'
                  where c2.id = p.clinica_id group by c2.puntos_pct)
  ) order by p.nombre), '[]'::jsonb)
  from public.pacientes p join public.tutores t on t.id = p.tutor_id join yo on lower(t.correo) = yo.correo;
$$;
revoke all on function public.mi_historial() from public, anon;
grant execute on function public.mi_historial() to authenticated;

-- ================= Administración: proveedores y compras, turnos del equipo, auditoría =================
create table if not exists public.proveedores (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  nombre text not null,
  rut text,
  contacto text,
  telefono text,
  correo text,
  condiciones text,                                -- ej. "30 días, despacho martes y viernes"
  notas text,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);

create table if not exists public.compras (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  proveedor_id uuid references public.proveedores(id) on delete set null,
  fecha timestamptz not null default now(),
  estado text not null default 'borrador' check (estado in ('borrador','enviada','recibida','anulada')),
  items jsonb not null default '[]',               -- [{id, producto_id, nombre, cantidad, costo, lote, vence}]
  total numeric not null default 0,
  factura text,
  recibida_en timestamptz,
  notas text,
  creado_por uuid references public.perfiles(id),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists compras_clinica on public.compras(clinica_id, fecha);

create table if not exists public.turnos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null default public.mi_clinica() references public.clinicas(id) on delete cascade,
  perfil_id uuid not null references public.perfiles(id) on delete cascade,
  fecha date not null,
  tipo text not null default 'Turno' check (tipo in ('Turno','Guardia','Libre','Vacaciones','Licencia','Capacitación')),
  inicio time,
  fin time,
  nota text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists turnos_clinica on public.turnos(clinica_id, fecha);

do $$
declare t text;
begin
  foreach t in array array['proveedores','compras','turnos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create index if not exists %I on public.%I(actualizado)', t || '_actualizado', t);
    execute format('drop policy if exists "equipo lee" on public.%I', t);
    execute format('drop policy if exists "equipo agrega" on public.%I', t);
    execute format('drop policy if exists "equipo corrige" on public.%I', t);
    execute format('drop policy if exists "admin agrega" on public.%I', t);
    execute format('drop policy if exists "admin corrige" on public.%I', t);
    execute format('drop policy if exists "admin borra" on public.%I', t);
    execute format('create policy "equipo lee" on public.%I for select using (clinica_id = public.mi_clinica())', t);
    if t = 'turnos' then  -- los turnos solo los arma el administrador
      execute format('create policy "admin agrega" on public.%I for insert with check (clinica_id = public.mi_clinica() and public.es_admin())', t);
      execute format('create policy "admin corrige" on public.%I for update using (clinica_id = public.mi_clinica() and public.es_admin()) with check (clinica_id = public.mi_clinica())', t);
    else
      execute format('create policy "equipo agrega" on public.%I for insert with check (clinica_id = public.mi_clinica())', t);
      execute format('create policy "equipo corrige" on public.%I for update using (clinica_id = public.mi_clinica()) with check (clinica_id = public.mi_clinica())', t);
    end if;
    execute format('create policy "admin borra" on public.%I for delete using (clinica_id = public.mi_clinica() and public.es_admin())', t);
    execute format('drop trigger if exists marcar_actualizado on public.%I', t);
    execute format('create trigger marcar_actualizado before insert or update on public.%I for each row execute function public.marcar_actualizado()', t);
    execute format('drop trigger if exists anotar_borrado on public.%I', t);
    execute format('create trigger anotar_borrado after delete on public.%I for each row execute function public.anotar_borrado()', t);
  end loop;
end $$;

-- Auditoría: quién creó, cambió o borró qué y cuándo. La escriben solo los disparadores (nadie la puede editar);
-- solo el administrador la puede leer. En los cambios se guardan los nombres de los campos, no su contenido.
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  clinica_id uuid not null,
  en timestamptz not null default clock_timestamp(),
  usuario uuid,
  tabla text not null,
  fila_id uuid,
  accion text not null check (accion in ('crear','cambiar','borrar')),
  campos text[],
  resumen text
);
create index if not exists auditoria_clinica on public.auditoria(clinica_id, en desc);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
drop policy if exists "admin lee auditoria" on public.auditoria;
create policy "admin lee auditoria" on public.auditoria for select using (clinica_id = public.mi_clinica() and public.es_admin());

create or replace function public.anotar_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb; o jsonb; v_campos text[]; v_res text; v_clin uuid;
begin
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_campos from jsonb_object_keys(n) k
      where k not in ('actualizado','creado') and n->k is distinct from o->k;
    if v_campos is null then return new; end if;
  end if;
  v_res := left(coalesce(n, o)->>(case
    when coalesce(n, o) ? 'nombre' then 'nombre' when coalesce(n, o) ? 'titulo' then 'titulo'
    when coalesce(n, o) ? 'procedimiento' then 'procedimiento' when coalesce(n, o) ? 'examen' then 'examen'
    when coalesce(n, o) ? 'motivo' then 'motivo' when coalesce(n, o) ? 'folio' then 'folio' when coalesce(n, o) ? 'tipo' then 'tipo' else 'id' end), 120);
  if tg_table_name = 'cuentas' then v_res := 'Total $' || (coalesce(n, o)->>'total') || ' · pagado $' || (coalesce(n, o)->>'pagado'); end if;
  if tg_table_name = 'compras' then v_res := 'Total $' || (coalesce(n, o)->>'total') || ' · ' || (coalesce(n, o)->>'estado'); end if;
  v_clin := case when tg_table_name = 'clinicas' then (coalesce(n, o)->>'id')::uuid else (coalesce(n, o)->>'clinica_id')::uuid end;
  if v_clin is null then return coalesce(new, old); end if;
  insert into public.auditoria (clinica_id, usuario, tabla, fila_id, accion, campos, resumen)
  values (v_clin, auth.uid(), tg_table_name, (coalesce(n, o)->>'id')::uuid,
          case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'cambiar' else 'borrar' end, v_campos, v_res);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['clinicas','perfiles','tutores','pacientes','consultas','vacunas','citas','documentos','productos','movimientos','cuentas',
                           'cierres_caja','hospitalizaciones','cirugias','examenes','presupuestos','compras','proveedores','turnos'] loop
    execute format('drop trigger if exists anotar_auditoria on public.%I', t);
    execute format('create trigger anotar_auditoria after insert or update or delete on public.%I for each row execute function public.anotar_auditoria()', t);
  end loop;
end $$;

-- ================= Manual de bienvenida =================
-- Al entrar por primera vez con su tipo de cuenta, cada persona recibe por correo el manual de SaVetia que le corresponde.
-- Guarda qué manual se envió para no repetirlo; si cambia el tipo de cuenta, se envía el nuevo.
alter table public.perfiles add column if not exists manual_enviado text;
alter table public.perfiles add column if not exists manual_enviado_en timestamptz;

-- ================= Pagos de suscripciones (Mercado Pago) =================
-- Cada intento de pago de un plan. Los crea y actualiza solo la función "pagos" (clave de servicio):
-- la app no puede escribir aquí ni activar un plan por su cuenta.
create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  usuario uuid references auth.users(id) on delete set null,
  plan text not null check (plan in ('Básico','Profesional','Clínica plus')),
  meses int not null check (meses in (1,3,6,12)),
  neto int not null,                 -- CLP sin IVA
  total int not null,                -- CLP con IVA, lo que se cobra
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobado','rechazado','anulado')),
  prueba boolean not null default false,
  mp_preferencia text,
  mp_pago text unique,
  plan_hasta date,                   -- vigencia que dejó este pago al aprobarse
  creado timestamptz not null default now(),
  pagado_en timestamptz
);
create index if not exists pagos_clinica on public.pagos (clinica_id, creado desc);
alter table public.pagos enable row level security;
drop policy if exists "admin ve sus pagos" on public.pagos;
create policy "admin ve sus pagos" on public.pagos for select using (clinica_id = public.mi_clinica() and public.es_admin());
