create extension if not exists pg_cron;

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
    and created_at < now() - interval '24 hours';

  get diagnostics cancelled_count = row_count;
  return cancelled_count;
end;
$$;

revoke execute on function public.cancel_expired_pending_orders() from public, anon, authenticated;
grant execute on function public.cancel_expired_pending_orders() to postgres;

do $$
begin
  if exists (
    select 1
    from cron.job
    where jobname = 'cancel-expired-pending-orders'
  ) then
    perform cron.unschedule('cancel-expired-pending-orders');
  end if;
end;
$$;

select cron.schedule(
  'cancel-expired-pending-orders',
  '*/15 * * * *',
  $$select public.cancel_expired_pending_orders();$$
);
