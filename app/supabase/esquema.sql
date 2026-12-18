-- ============================================================
-- VetLosAndes · Base de datos de la app clínica
-- Pegar completo en Supabase > SQL Editor > New query > Run.
-- Se puede volver a ejecutar sin perder datos.
-- ============================================================

-- ---------- Equipo (cuentas de la clínica) ----------
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  correo text,
  rol text not null default 'recepcion' check (rol in ('admin','veterinario','recepcion')),
  -- Nombre con que aparece en la agenda de la web (ej. 'Eric Savard'). Vacío si no atiende.
  agenda_nombre text,
  activo boolean not null default true,
  creado timestamptz not null default now()
);

-- Cada cuenta creada en Authentication recibe su perfil. La primera queda como admin.
create or replace function public.nuevo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, correo, nombre, rol)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email,'@',1)),
          case when exists (select 1 from public.perfiles) then 'recepcion' else 'admin' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.nuevo_perfil();

create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo);
$$;
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo and rol = 'admin');
$$;

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid();
$$;

-- ---------- Tutores y pacientes ----------
create table if not exists public.tutores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  rut text,
  telefono text,
  correo text,
  direccion text,
  acepta_ofertas boolean not null default false,
  notas text,
  creado timestamptz not null default now()
);

create table if not exists public.pacientes (
  id uuid primary key default gen_random_uuid(),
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

-- ---------- Ficha clínica ----------
create table if not exists public.consultas (
  id uuid primary key default gen_random_uuid(),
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
  inicio timestamptz not null,
  duracion_min int not null default 30 check (duracion_min between 5 and 480),
  veterinario text not null,             -- nombre de agenda: 'Eric Savard', 'Arlette Borie', ...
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
create index if not exists citas_inicio on public.citas(inicio);

-- ---------- Permisos: solo cuentas activas de la clínica ----------
alter table public.perfiles  enable row level security;
alter table public.tutores   enable row level security;
alter table public.pacientes enable row level security;
alter table public.consultas enable row level security;
alter table public.vacunas   enable row level security;
alter table public.citas     enable row level security;

drop policy if exists "equipo ve perfiles" on public.perfiles;
create policy "equipo ve perfiles" on public.perfiles for select using (public.es_miembro() or id = auth.uid());
drop policy if exists "admin edita perfiles" on public.perfiles;
create policy "admin edita perfiles" on public.perfiles for update using (public.es_admin()) with check (public.es_admin());
drop policy if exists "cada uno edita su nombre" on public.perfiles;
create policy "cada uno edita su nombre" on public.perfiles for update using (id = auth.uid() and public.es_miembro())
  with check (id = auth.uid() and rol = public.mi_rol() and activo);

do $$
declare t text;
begin
  foreach t in array array['tutores','pacientes','consultas','vacunas','citas'] loop
    execute format('drop policy if exists "equipo trabaja" on public.%I', t);
    execute format('create policy "equipo trabaja" on public.%I for all using (public.es_miembro()) with check (public.es_miembro())', t);
  end loop;
end $$;

-- Borrar fichas clínicas queda reservado al admin.
drop policy if exists "equipo trabaja" on public.consultas;
drop policy if exists "equipo lee y escribe" on public.consultas;
drop policy if exists "equipo agrega" on public.consultas;
drop policy if exists "equipo corrige" on public.consultas;
drop policy if exists "admin borra" on public.consultas;
create policy "equipo lee y escribe" on public.consultas for select using (public.es_miembro());
create policy "equipo agrega" on public.consultas for insert with check (public.es_miembro());
create policy "equipo corrige" on public.consultas for update using (public.es_miembro()) with check (public.es_miembro());
create policy "admin borra" on public.consultas for delete using (public.es_admin());
