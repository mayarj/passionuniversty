-- Audit M01: room / instructor / section double-booking enforced in Postgres.
--
-- src/lib/timetable.ts checks conflicts before saving, but two registrars
-- saving at once could both pass that check. This trigger repeats the same
-- rule inside the writing transaction, serialised by an advisory lock on
-- (term, weekday) so concurrent writers to the same day queue up.
--
-- Same rule as detectConflicts(): two meetings collide when they share a
-- weekday, their [start, end) times overlap AND their week ranges overlap.
-- Within one term, a collision is refused when they share a room, an
-- instructor (instructor_assignments), or the same offering.
--
-- An EXCLUDE constraint cannot express this (term and instructors live in
-- other tables). The trigger only checks rows being written, so existing
-- data is never rejected by this migration, and edits to non-scheduling
-- columns (notes, session_type) of legacy rows are not blocked.
--
-- Also aligns day_of_week with the app: 0 = Sunday … 6 = Saturday (JS
-- getDay(), WEEK_DAYS, i18n timetable.days.0-6). The old CHECK (1..7)
-- refused every Sunday meeting. ISO 7 (Sunday) is remapped to 0; 1-6 mean
-- the same weekday in both conventions, so no other row changes.

-- 1. Weekday convention ----------------------------------------------------
alter table public.room_schedules drop constraint if exists room_schedules_day_range;
update public.room_schedules set day_of_week = 0 where day_of_week = 7;
alter table public.room_schedules
  add constraint room_schedules_day_range check (day_of_week between 0 and 6);

-- 2. Conflict guard ---------------------------------------------------------
create or replace function private.room_schedules_conflict_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _term uuid;
begin
  select co.term_id into _term
  from public.course_offerings co
  where co.id = new.offering_id;

  -- Serialise writers for the same term + weekday for the rest of the txn.
  perform pg_advisory_xact_lock(
    hashtextextended('room_schedules:' || coalesce(_term::text, '-') || ':' || new.day_of_week, 0)
  );

  if new.room_id is not null and exists (
    select 1
    from public.room_schedules rs
    join public.course_offerings co on co.id = rs.offering_id
    where rs.id <> new.id
      and co.term_id is not distinct from _term
      and rs.room_id = new.room_id
      and rs.day_of_week = new.day_of_week
      and rs.start_time < new.end_time and new.start_time < rs.end_time
      and rs.weeks_start <= new.weeks_end and new.weeks_start <= rs.weeks_end
  ) then
    raise exception using errcode = '23P01', message = 'schedule_conflict:room';
  end if;

  if exists (
    select 1
    from public.room_schedules rs
    join public.course_offerings co on co.id = rs.offering_id
    join public.instructor_assignments other_ia on other_ia.offering_id = rs.offering_id
    join public.instructor_assignments new_ia
      on new_ia.offering_id = new.offering_id
     and new_ia.instructor_id = other_ia.instructor_id
    where rs.id <> new.id
      and co.term_id is not distinct from _term
      and rs.day_of_week = new.day_of_week
      and rs.start_time < new.end_time and new.start_time < rs.end_time
      and rs.weeks_start <= new.weeks_end and new.weeks_start <= rs.weeks_end
  ) then
    raise exception using errcode = '23P01', message = 'schedule_conflict:instructor';
  end if;

  if exists (
    select 1
    from public.room_schedules rs
    where rs.id <> new.id
      and rs.offering_id = new.offering_id
      and rs.day_of_week = new.day_of_week
      and rs.start_time < new.end_time and new.start_time < rs.end_time
      and rs.weeks_start <= new.weeks_end and new.weeks_start <= rs.weeks_end
  ) then
    raise exception using errcode = '23P01', message = 'schedule_conflict:offering';
  end if;

  return new;
end;
$$;

revoke all on function private.room_schedules_conflict_guard() from public, anon, authenticated;

drop trigger if exists room_schedules_conflict_guard_ins on public.room_schedules;
create trigger room_schedules_conflict_guard_ins
  before insert on public.room_schedules
  for each row execute function private.room_schedules_conflict_guard();

drop trigger if exists room_schedules_conflict_guard_upd on public.room_schedules;
create trigger room_schedules_conflict_guard_upd
  before update of room_id, offering_id, day_of_week, start_time, end_time, weeks_start, weeks_end
  on public.room_schedules
  for each row
  when (
    old.room_id is distinct from new.room_id
    or old.offering_id is distinct from new.offering_id
    or old.day_of_week is distinct from new.day_of_week
    or old.start_time is distinct from new.start_time
    or old.end_time is distinct from new.end_time
    or old.weeks_start is distinct from new.weeks_start
    or old.weeks_end is distinct from new.weeks_end
  )
  execute function private.room_schedules_conflict_guard();
