-- Recordatorios automáticos cada 15 minutos.
-- Antes: Database > Extensions, activar pg_cron y pg_net.
-- Reemplazar TU-PROYECTO y TU_CRON_SECRET (el mismo valor puesto en Edge Functions > Secrets > CRON_SECRET).
select cron.unschedule('recordatorios') where exists (select 1 from cron.job where jobname = 'recordatorios');
select cron.schedule('recordatorios', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://TU-PROYECTO.supabase.co/functions/v1/correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer TU_CRON_SECRET'),
    body := '{"accion":"recordatorios"}'::jsonb
  );
$$);
