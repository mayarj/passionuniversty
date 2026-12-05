-- Audit H03: documented 12-month retention for notifications and email_outbox.
--
-- Extends the service-role-only pruning primitive with the two tables. Both
-- respect active legal holds (released_at is null) on the row's subject, and
-- email_outbox only ever loses rows that have finished delivery (never
-- 'queued'). Same signature, same grants: non-destructive and re-runnable.

create or replace function public.ops_prune_table(_table text, _column text, _cutoff timestamptz, _limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _removed integer := 0;
begin
  if _table not in (
    'app_events', 'app_metric_increments', 'app_metrics', 'job_runs',
    'rate_limit_events', 'session_fingerprints', 'payment_webhook_events',
    'national_id_access_log', 'notifications', 'email_outbox'
  ) then
    raise exception 'ops_prune_table: table % is not prunable', _table;
  end if;

  if _column not in ('created_at', 'started_at', 'minute', 'occurred_at') then
    raise exception 'ops_prune_table: column % is not allowed', _column;
  end if;

  if _table = 'notifications' then
    delete from public.notifications
    where id in (
      select n.id from public.notifications n
      where n.created_at < _cutoff
        and not exists (
          select 1 from public.legal_holds h
          where h.subject_user_id = n.user_id and h.released_at is null
        )
      order by n.created_at
      limit greatest(_limit, 1)
    );
  elsif _table = 'email_outbox' then
    delete from public.email_outbox
    where id in (
      select e.id from public.email_outbox e
      where e.created_at < _cutoff
        and e.status <> 'queued'
        and (
          e.to_user_id is null
          or not exists (
            select 1 from public.legal_holds h
            where h.subject_user_id = e.to_user_id and h.released_at is null
          )
        )
      order by e.created_at
      limit greatest(_limit, 1)
    );
  else
    execute format(
      'delete from public.%I where ctid in (select ctid from public.%I where %I < $1 order by %I limit $2)',
      _table, _table, _column, _column
    ) using _cutoff, greatest(_limit, 1);
  end if;

  get diagnostics _removed = row_count;
  return _removed;
end;
$$;

revoke all on function public.ops_prune_table(text, text, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.ops_prune_table(text, text, timestamptz, integer) to service_role;
