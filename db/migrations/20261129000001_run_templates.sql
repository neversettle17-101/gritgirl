-- Grit Girl — Run templates (regular, long, tempo) and structured run segments.
--
-- Extensible for future structured run types (e.g. intervals):
--   * activities.run_kind & workout_templates.run_kind use a CHECK constraint
--     so new run kinds can be added without altering a Postgres enum.
--   * activity_run_segments stores ordered segments with phase
--     ('warmup' | 'work' | 'recovery' | 'cooldown') and SI metrics
--     (distance_m, duration_sec, optional pace_sec_per_km when logged by pace
--     without both distance and duration).

-- ───────────────────────── run_kind columns ─────────────────────────

alter table public.activities
  add column run_kind text null,
  add constraint activities_run_kind_known check (
    run_kind is null or run_kind in ('regular', 'long', 'tempo')
  ),
  add constraint activities_run_kind_only_for_running check (
    type = 'running' or run_kind is null
  );

alter table public.workout_templates
  add column run_kind text null,
  add constraint workout_templates_run_kind_known check (
    run_kind is null or run_kind in ('regular', 'long', 'tempo')
  ),
  add constraint workout_templates_run_kind_only_for_running check (
    type = 'running' or run_kind is null
  );

-- ───────────────────────── activity_run_segments ─────────────────────────

create table public.activity_run_segments (
  id              uuid primary key default gen_random_uuid(),
  activity_id     uuid not null references public.activities (id) on delete cascade,
  position        smallint not null,
  phase           text not null,
  distance_m      int null,
  duration_sec    int null,
  pace_sec_per_km int null,
  notes           text null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint activity_run_segments_position_unique unique (activity_id, position),
  constraint activity_run_segments_position_positive check (position > 0),
  constraint activity_run_segments_phase_known check (
    phase in ('warmup', 'work', 'recovery', 'cooldown')
  ),
  constraint activity_run_segments_distance_positive check (distance_m > 0),
  constraint activity_run_segments_duration_positive check (duration_sec > 0),
  constraint activity_run_segments_pace_range check (pace_sec_per_km between 60 and 3600),
  constraint activity_run_segments_notes_length check (notes is null or char_length(notes) <= 200),
  constraint activity_run_segments_has_metric check (
    distance_m is not null or duration_sec is not null or pace_sec_per_km is not null
  )
);

create trigger activity_run_segments_set_updated_at
before update on public.activity_run_segments
for each row execute function public.set_updated_at();

-- ───────────────────────── integrity triggers ─────────────────────────

create function public.assert_running_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.activities a
    where a.id = new.activity_id and a.type = 'running'
  ) then
    raise exception 'activity_run_segments.activity_id must reference a running activity'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.assert_running_activity() from public, anon, authenticated;

create trigger activity_run_segments_running_only
before insert or update of activity_id on public.activity_run_segments
for each row execute function public.assert_running_activity();

create function public.assert_no_run_segments_on_type_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type <> 'running' and old.type = 'running' then
    if exists (
      select 1 from public.activity_run_segments where activity_id = new.id
    ) then
      raise exception 'cannot change type of a running activity that has segments'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger activities_run_segments_type_change_guard
before update of type on public.activities
for each row execute function public.assert_no_run_segments_on_type_change();

-- ───────────────────────── RLS ─────────────────────────

alter table public.activity_run_segments enable row level security;

revoke all on public.activity_run_segments from anon;

create policy activity_run_segments_owner on public.activity_run_segments
  for all to authenticated
  using (
    exists (
      select 1 from public.activities a
      where a.id = activity_run_segments.activity_id
        and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.activities a
      where a.id = activity_run_segments.activity_id
        and a.user_id = (select auth.uid())
    )
  );

-- ───────────────────────── save_activity ─────────────────────────

create or replace function public.save_activity(doc jsonb, p_replace boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_id       uuid := (doc ->> 'id')::uuid;
  v_type     public.activity_type := (doc ->> 'type')::public.activity_type;
  v_ex       jsonb;
  v_pos      int;
  v_ae       uuid;
  v_exercise uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if v_id is null or v_type is null then
    raise exception 'id and type are required' using errcode = '22023';
  end if;

  if p_replace then
    -- Children first, so type changes pass the integrity guards.
    -- RLS limits all statements to the caller's own rows.
    delete from public.activity_exercises where activity_id = v_id;
    delete from public.activity_run_segments where activity_id = v_id;

    update public.activities set
      type           = v_type,
      date           = (doc ->> 'date')::date,
      start_time     = (doc ->> 'startTime')::time,
      duration_sec   = (doc ->> 'durationSec')::int,
      notes          = doc ->> 'notes',
      feel           = (doc ->> 'feel')::public.feel_level,
      distance_m     = (doc ->> 'distanceM')::int,
      avg_heart_rate = (doc ->> 'avgHeartRate')::smallint,
      run_kind       = doc ->> 'runKind',
      template_id    = (doc ->> 'templateId')::uuid
    where id = v_id;

    if not found then
      raise exception 'activity % not found', v_id using errcode = 'P0002';
    end if;
  else
    insert into public.activities (
      id, user_id, type, date, start_time, duration_sec, notes, feel,
      distance_m, avg_heart_rate, run_kind, template_id
    ) values (
      v_id, v_uid, v_type,
      (doc ->> 'date')::date,
      (doc ->> 'startTime')::time,
      (doc ->> 'durationSec')::int,
      doc ->> 'notes',
      (doc ->> 'feel')::public.feel_level,
      (doc ->> 'distanceM')::int,
      (doc ->> 'avgHeartRate')::smallint,
      doc ->> 'runKind',
      (doc ->> 'templateId')::uuid
    );
  end if;

  if v_type = 'strength' then
    for v_ex, v_pos in
      select e.value, e.ordinality
      from jsonb_array_elements(coalesce(doc -> 'exercises', '[]'::jsonb)) with ordinality as e
    loop
      v_exercise := (v_ex ->> 'exerciseId')::uuid;
      -- RLS hides other users' custom exercises, so this also rejects them.
      if not exists (select 1 from public.exercises x where x.id = v_exercise) then
        raise exception 'exercise % not found', v_exercise using errcode = '23503';
      end if;

      insert into public.activity_exercises (activity_id, exercise_id, position, notes)
      values (v_id, v_exercise, v_pos, v_ex ->> 'notes')
      returning id into v_ae;

      insert into public.exercise_sets (activity_exercise_id, set_number, reps, duration_sec, weight_kg)
      select v_ae,
             s.ordinality,
             (s.value ->> 'reps')::smallint,
             (s.value ->> 'durationSec')::int,
             (s.value ->> 'weightKg')::numeric
      from jsonb_array_elements(coalesce(v_ex -> 'sets', '[]'::jsonb)) with ordinality as s;
    end loop;
  elsif v_type = 'running' then
    insert into public.activity_run_segments (
      activity_id, position, phase, distance_m, duration_sec, pace_sec_per_km, notes
    )
    select v_id,
           s.ordinality,
           s.value ->> 'phase',
           (s.value ->> 'distanceM')::int,
           (s.value ->> 'durationSec')::int,
           (s.value ->> 'paceSecPerKm')::int,
           s.value ->> 'notes'
    from jsonb_array_elements(coalesce(doc -> 'runSegments', '[]'::jsonb)) with ordinality as s;
  end if;

  return v_id;
end;
$$;

-- ───────────────────────── save_template ─────────────────────────

create or replace function public.save_template(doc jsonb, p_replace boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_id       uuid := (doc ->> 'id')::uuid;
  v_type     public.activity_type := (doc ->> 'type')::public.activity_type;
  v_ex       jsonb;
  v_pos      int;
  v_exercise uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if v_id is null or v_type is null then
    raise exception 'id and type are required' using errcode = '22023';
  end if;

  if p_replace then
    if not exists (
      select 1 from public.workout_templates where id = v_id and not archived
    ) then
      raise exception 'template % not found', v_id using errcode = 'P0002';
    end if;

    -- Children first, so a strength → run edit passes the type-change guard.
    delete from public.template_exercises where template_id = v_id;

    update public.workout_templates set
      type                = v_type,
      name                = btrim(doc ->> 'name'),
      notes               = doc ->> 'notes',
      target_distance_m   = (doc ->> 'targetDistanceM')::int,
      target_duration_sec = (doc ->> 'targetDurationSec')::int,
      run_kind            = doc ->> 'runKind'
    where id = v_id and not archived;
  else
    insert into public.workout_templates (
      id, user_id, type, name, notes, target_distance_m, target_duration_sec, run_kind
    ) values (
      v_id, v_uid, v_type,
      btrim(doc ->> 'name'),
      doc ->> 'notes',
      (doc ->> 'targetDistanceM')::int,
      (doc ->> 'targetDurationSec')::int,
      doc ->> 'runKind'
    );
  end if;

  if v_type = 'strength' then
    for v_ex, v_pos in
      select e.value, e.ordinality
      from jsonb_array_elements(coalesce(doc -> 'exercises', '[]'::jsonb)) with ordinality as e
    loop
      v_exercise := (v_ex ->> 'exerciseId')::uuid;
      -- RLS hides other users' custom exercises, so this also rejects them.
      if not exists (select 1 from public.exercises x where x.id = v_exercise) then
        raise exception 'exercise % not found', v_exercise using errcode = '23503';
      end if;

      insert into public.template_exercises (
        template_id, exercise_id, position,
        target_sets, target_reps, target_duration_sec, target_weight_kg
      ) values (
        v_id, v_exercise, v_pos,
        coalesce((v_ex ->> 'targetSets')::smallint, 3),
        (v_ex ->> 'targetReps')::smallint,
        (v_ex ->> 'targetDurationSec')::int,
        (v_ex ->> 'targetWeightKg')::numeric
      );
    end loop;
  end if;

  return v_id;
end;
$$;
