create index if not exists orders_pending_unconfirmed_created_idx
  on public.orders (created_at)
  where status = 'pending' and confirmed_at is null;

create or replace function public.cancel_expired_pending_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cancelled_count integer;
begin
  update public.orders
  set status = 'cancelled'
  where status = 'pending'
    and confirmed_at is null
    and created_at < pg_catalog.now() - interval '24 hours';

  get diagnostics cancelled_count = row_count;
  return cancelled_count;
end;
$$;

revoke execute on function public.cancel_expired_pending_orders() from public, anon, authenticated;
grant execute on function public.cancel_expired_pending_orders() to postgres;

create or replace function public.cleanup_old_cron_job_run_details()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  delete from cron.job_run_details
  where end_time < pg_catalog.now() - interval '30 days';

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke execute on function public.cleanup_old_cron_job_run_details() from public, anon, authenticated;
grant execute on function public.cleanup_old_cron_job_run_details() to postgres;

do $$
begin
  if exists (
    select 1
    from cron.job
    where jobname = 'cancel-expired-pending-orders'
  ) then
    perform cron.unschedule('cancel-expired-pending-orders');
  end if;

  if exists (
    select 1
    from cron.job
    where jobname = 'cleanup-old-cron-job-run-details'
  ) then
    perform cron.unschedule('cleanup-old-cron-job-run-details');
  end if;
end;
$$;

select cron.schedule(
  'cancel-expired-pending-orders',
  '*/15 * * * *',
  $$select public.cancel_expired_pending_orders();$$
);

select cron.schedule(
  'cleanup-old-cron-job-run-details',
  '30 3 * * 0',
  $$select public.cleanup_old_cron_job_run_details();$$
);
