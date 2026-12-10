-- =====================================================================
-- 우리집 4차: 예산 프로젝트 · 일정 체크리스트 · 일정 공유와 알림
-- (1~3차 SQL 다음에 실행하세요. 여러 번 실행해도 안전해요.)
--
-- 1) 예산을 '프로젝트'(신혼집, 이사, 결혼 준비 …)로 묶어요. 프로젝트마다 총 예산·분야·항목이 따로 있어요.
--    지금까지의 예산은 '신혼집' 프로젝트 하나로 그대로 옮겨져요.
-- 2) 일정 안에 체크리스트(할 일 목록)를 붙일 수 있어요.
-- 3) 일정을 새로 만들면 다른 구성원에게 알림이 가요. ‘공유하기’를 누르면 일정 내용을 알림으로 보내요.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 예산 프로젝트
-- ---------------------------------------------------------------------
create table if not exists public.budget_projects (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  kind          text not null default 'custom' check (kind in ('home','move','wedding','custom')),
  total_budget  bigint not null default 0 check (total_budget >= 0),
  target_date   date,
  archived      boolean not null default false,
  sort_order    int not null default 0,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, name)
);
create index if not exists budget_projects_ws_idx on public.budget_projects(workspace_id, sort_order);
drop trigger if exists budget_projects_touch on public.budget_projects;
create trigger budget_projects_touch before update on public.budget_projects
  for each row execute function public.touch_updated_at();

-- 지금까지의 예산 → 우리집마다 '신혼집' 프로젝트 하나 (총 예산도 그대로)
insert into public.budget_projects(workspace_id, name, kind, total_budget, sort_order, created_by)
select w.id, '신혼집', 'home', coalesce(s.total_budget, 0), 1, w.created_by
from public.workspaces w left join public.budget_settings s on s.workspace_id = w.id
where not exists (select 1 from public.budget_projects p where p.workspace_id = w.id);

-- 분야는 프로젝트에 속해요 (항목은 분야를 따라가요)
alter table public.budget_categories add column if not exists project_id uuid references public.budget_projects(id) on delete cascade;
update public.budget_categories c
   set project_id = (select p.id from public.budget_projects p where p.workspace_id = c.workspace_id
                     order by p.archived, p.sort_order, p.created_at limit 1)
 where project_id is null;

-- 프로젝트를 정하지 않고 분야를 만들면(예전 앱·예전 함수) 첫 프로젝트에 넣어요. 프로젝트가 없으면 하나 만들어요.
create or replace function public.category_project()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.project_id is null then
    select id into new.project_id from budget_projects where workspace_id = new.workspace_id
      order by archived, sort_order, created_at limit 1;
    if new.project_id is null then
      insert into budget_projects(workspace_id, name, kind, total_budget, sort_order)
      values (new.workspace_id, '신혼집', 'home',
              coalesce((select total_budget from budget_settings where workspace_id = new.workspace_id), 0), 1)
      returning id into new.project_id;
    end if;
  elsif not exists (select 1 from budget_projects p where p.id = new.project_id and p.workspace_id = new.workspace_id) then
    raise exception '프로젝트를 찾을 수 없어요' using errcode = '23503';
  end if;
  return new;
end $$;
drop trigger if exists budget_categories_project on public.budget_categories;
create trigger budget_categories_project before insert or update on public.budget_categories
  for each row execute function public.category_project();

alter table public.budget_categories alter column project_id set not null;
-- 분야 이름은 프로젝트 안에서만 겹치지 않으면 돼요 (이사에도 '가전', 신혼집에도 '가전')
alter table public.budget_categories drop constraint if exists budget_categories_workspace_id_name_key;
create unique index if not exists budget_categories_project_name_uq on public.budget_categories(project_id, name);
create index if not exists budget_categories_project_idx on public.budget_categories(project_id);

-- 프로젝트 예산을 바꾼 기록
alter table public.budget_adjustments add column if not exists project_id uuid references public.budget_projects(id) on delete cascade;
update public.budget_adjustments a
   set project_id = (select p.id from public.budget_projects p where p.workspace_id = a.workspace_id
                     order by p.archived, p.sort_order, p.created_at limit 1)
 where project_id is null;

create or replace function public.log_project_budget_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.total_budget is distinct from old.total_budget then
    insert into budget_adjustments(workspace_id, project_id, old_total, new_total, changed_by)
    values (new.workspace_id, new.id, old.total_budget, new.total_budget, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists budget_projects_log on public.budget_projects;
create trigger budget_projects_log after update on public.budget_projects
  for each row execute function public.log_project_budget_change();

-- 새 프로젝트: 종류에 맞는 기본 분야를 함께 만들어요
create or replace function public.create_project(p_ws uuid, p_name text, p_kind text default 'custom',
                                                 p_total bigint default 0, p_target_date date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_cats text[];
begin
  if not public.is_member(p_ws) then raise exception '권한이 없어요'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception '프로젝트 이름을 적어 주세요'; end if;
  if exists (select 1 from budget_projects where workspace_id = p_ws and name = trim(p_name)) then
    raise exception '같은 이름의 프로젝트가 있어요';
  end if;
  insert into budget_projects(workspace_id, name, kind, total_budget, target_date, sort_order)
  values (p_ws, left(trim(p_name), 40), coalesce(p_kind, 'custom'), greatest(0, coalesce(p_total, 0)), p_target_date,
          coalesce((select max(sort_order) from budget_projects where workspace_id = p_ws), 0) + 1)
  returning id into v_id;
  v_cats := case coalesce(p_kind, 'custom')
    when 'home'    then array['가구','가전','생활용품','시공']
    when 'move'    then array['이사 업체','입주 청소','가구·가전','수리·시공','기타']
    when 'wedding' then array['예식장','스드메','예물·예단','신혼여행','기타']
    else array['기타'] end;
  insert into budget_categories(workspace_id, project_id, name, sort_order)
  select p_ws, v_id, n, o from unnest(v_cats) with ordinality as t(n, o);
  return v_id;
end $$;

-- 프로젝트 삭제: 항목이 남아 있으면 막아요(대신 '보관'). 마지막 프로젝트는 지울 수 없어요.
create or replace function public.delete_project(p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from budget_projects where id = p_project;
  if v_ws is null or not public.is_member(v_ws) then raise exception '프로젝트를 찾을 수 없어요'; end if;
  if exists (select 1 from budget_items i join budget_categories c on c.id = i.category_id where c.project_id = p_project) then
    raise exception '이 프로젝트에 항목이 남아 있어요. 항목을 지우거나 프로젝트를 보관해 주세요';
  end if;
  if (select count(*) from budget_projects where workspace_id = v_ws) <= 1 then
    raise exception '마지막 프로젝트는 지울 수 없어요';
  end if;
  delete from budget_projects where id = p_project;  -- 빈 분야는 함께 지워져요
end $$;

-- 백업 복원: 프로젝트 하나의 예산 데이터를 통째로 교체 (전부 성공하거나 전부 취소)
create or replace function public.restore_project(p_project uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ws uuid; c jsonb; i jsonb; v_cat uuid; n_cat int := 0; n_item int := 0;
begin
  select workspace_id into v_ws from budget_projects where id = p_project;
  if v_ws is null or not public.is_member(v_ws) then raise exception '권한이 없어요'; end if;
  if coalesce((p_data->>'version')::int, 0) not in (1, 2) then raise exception '지원하지 않는 백업 파일이에요'; end if;

  delete from budget_items where category_id in (select id from budget_categories where project_id = p_project);
  delete from budget_categories where project_id = p_project;
  update budget_projects set total_budget = greatest(0, coalesce((p_data->'budget'->>'total')::bigint, 0)) where id = p_project;

  for c in select * from jsonb_array_elements(coalesce(p_data->'categories', '[]'::jsonb)) loop
    insert into budget_categories(workspace_id, project_id, name, sort_order, budget_amount, discount_amount, discount_label)
    values (v_ws, p_project, c->>'name', coalesce((c->>'sort_order')::int, 0),
            nullif(c->>'budget_amount', '')::bigint,
            coalesce((c->>'discount_amount')::bigint, 0), coalesce(c->>'discount_label', ''));
    n_cat := n_cat + 1;
  end loop;

  for i in select * from jsonb_array_elements(coalesce(p_data->'items', '[]'::jsonb)) loop
    select id into v_cat from budget_categories where project_id = p_project and name = i->>'category';
    if v_cat is null then raise exception '항목 "%"의 분야 "%"가 백업에 없어요', i->>'name', i->>'category'; end if;
    insert into budget_items(workspace_id, category_id, room, name, unit_price, quantity, status, memo, link, created_at,
                             purchase_on, delivery_on, payment_due_on)
    values (v_ws, v_cat, coalesce(nullif(i->>'room', ''), '집 전체'), i->>'name',
            coalesce((i->>'unit_price')::bigint, 0), coalesce((i->>'quantity')::int, 1),
            coalesce(i->>'status', 'considering'), coalesce(i->>'memo', ''), coalesce(i->>'link', ''),
            coalesce((i->>'created_at')::timestamptz, now()),
            nullif(i->>'purchase_on', '')::date, nullif(i->>'delivery_on', '')::date, nullif(i->>'payment_due_on', '')::date);
    n_item := n_item + 1;
  end loop;

  return jsonb_build_object('categories', n_cat, 'items', n_item);
end $$;

-- 예전 복원 함수: 첫 프로젝트(신혼집)로 복원해요
create or replace function public.restore_budget(p_ws uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_p uuid;
begin
  if not public.is_member(p_ws) then raise exception '권한이 없어요'; end if;
  select id into v_p from budget_projects where workspace_id = p_ws order by archived, sort_order, created_at limit 1;
  if v_p is null then
    insert into budget_projects(workspace_id, name, kind, sort_order) values (p_ws, '신혼집', 'home', 1) returning id into v_p;
  end if;
  return public.restore_project(v_p, p_data);
end $$;

-- 빈 공간인지 볼 때 프로젝트 예산도 확인해요
create or replace function public.is_empty_solo_workspace(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from workspace_members where workspace_id = p_ws) = 1
     and not exists (select 1 from budget_items    where workspace_id = p_ws)
     and not exists (select 1 from assets          where workspace_id = p_ws)
     and not exists (select 1 from liabilities     where workspace_id = p_ws)
     and not exists (select 1 from transactions    where workspace_id = p_ws)
     and not exists (select 1 from calendar_events where workspace_id = p_ws)
     and coalesce((select total_budget from budget_settings where workspace_id = p_ws), 0) = 0
     and not exists (select 1 from budget_projects where workspace_id = p_ws and total_budget > 0);
$$;

-- ---------------------------------------------------------------------
-- 2. 일정 체크리스트
-- ---------------------------------------------------------------------
create table if not exists public.event_checklist_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  event_id      uuid not null references public.calendar_events(id) on delete cascade,
  text          text not null check (char_length(text) between 1 and 100),
  done          boolean not null default false,
  sort_order    int not null default 0,
  done_by       uuid,
  done_at       timestamptz,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists event_checklist_event_idx on public.event_checklist_items(event_id, sort_order);
create index if not exists event_checklist_ws_idx on public.event_checklist_items(workspace_id);

-- 같은 집 일정에만 붙일 수 있어요. 체크하면 누가·언제 했는지 남겨요.
create or replace function public.checklist_guard()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.calendar_events e where e.id = new.event_id and e.workspace_id = new.workspace_id) then
    raise exception '일정을 찾을 수 없어요' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' or new.done is distinct from old.done then
    if new.done then new.done_by := auth.uid(); new.done_at := now();
    else new.done_by := null; new.done_at := null; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists event_checklist_guard on public.event_checklist_items;
create trigger event_checklist_guard before insert or update on public.event_checklist_items
  for each row execute function public.checklist_guard();

-- ---------------------------------------------------------------------
-- 3. 알림 (일정 추가 · 일정 공유)
--    받는 사람만 읽고, 읽음 표시·삭제만 할 수 있어요. 만들기는 아래 함수·트리거로만.
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  recipient_id  uuid not null,
  actor_id      uuid,
  kind          text not null check (kind in ('event_created','event_shared')),
  event_id      uuid references public.calendar_events(id) on delete set null,
  payload       jsonb not null default '{}'::jsonb,   -- 보낼 때의 일정 내용 (일정이 지워져도 알림은 읽을 수 있게)
  message       text not null default '' check (char_length(message) <= 200),
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

-- 일정 내용을 알림에 담기 좋게 정리해요 (시간대는 받는 사람 화면에서 맞춰요)
create or replace function public.event_payload(p_event uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'all_day', e.all_day,
    'location', e.location, 'memo', e.memo, 'attendee', e.attendee, 'attendee_id', e.attendee_id,
    'category', c.name, 'color', coalesce(e.color, c.color),
    'checklist', coalesce((select jsonb_agg(jsonb_build_object('text', k.text, 'done', k.done) order by k.sort_order, k.created_at)
                           from event_checklist_items k where k.event_id = e.id), '[]'::jsonb))
  from calendar_events e left join event_categories c on c.id = e.category_id
  where e.id = p_event;
$$;
revoke all on function public.event_payload(uuid) from public, anon, authenticated;

-- 일정이 새로 생기면 만든 사람을 뺀 구성원에게 알려요
create or replace function public.notify_event_created()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_actor uuid := coalesce(auth.uid(), new.created_by);
begin
  if v_actor is null then return new; end if;
  insert into notifications(workspace_id, recipient_id, actor_id, kind, event_id, payload)
  select new.workspace_id, m.user_id, v_actor, 'event_created', new.id, public.event_payload(new.id)
  from workspace_members m where m.workspace_id = new.workspace_id and m.user_id <> v_actor;
  return new;
end $$;
drop trigger if exists calendar_events_notify on public.calendar_events;
create trigger calendar_events_notify after insert on public.calendar_events
  for each row execute function public.notify_event_created();

-- 공유하기: 일정 내용(체크리스트 포함)과 한마디를 다른 구성원에게 알림으로 보내요. 받은 사람 수를 돌려줘요.
create or replace function public.share_event(p_event uuid, p_message text default '')
returns int language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_uid uuid := auth.uid(); v_n int;
begin
  select workspace_id into v_ws from calendar_events where id = p_event;
  if v_ws is null or not public.is_member(v_ws) then raise exception '일정을 찾을 수 없어요'; end if;
  insert into notifications(workspace_id, recipient_id, actor_id, kind, event_id, payload, message)
  select v_ws, m.user_id, v_uid, 'event_shared', p_event, public.event_payload(p_event), left(coalesce(trim(p_message), ''), 200)
  from workspace_members m where m.workspace_id = v_ws and m.user_id <> v_uid;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception '아직 함께 쓰는 사람이 없어요. 설정에서 배우자를 초대해 주세요'; end if;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- 4. RLS · 권한
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['budget_projects','event_checklist_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('create policy %I_all on public.%I for all to authenticated
                    using (public.is_member(workspace_id)) with check (public.is_member(workspace_id))', t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

alter table public.notifications enable row level security;
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = auth.uid() and public.is_member(workspace_id));
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (recipient_id = auth.uid());
revoke all on public.notifications from authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;   -- 읽음 표시만 바꿀 수 있어요

revoke all on function public.create_project(uuid,text,text,bigint,date) from public, anon;
revoke all on function public.delete_project(uuid) from public, anon;
revoke all on function public.restore_project(uuid,jsonb) from public, anon;
revoke all on function public.restore_budget(uuid,jsonb) from public, anon;
revoke all on function public.share_event(uuid,text) from public, anon;
grant execute on function public.create_project(uuid,text,text,bigint,date) to authenticated;
grant execute on function public.delete_project(uuid) to authenticated;
grant execute on function public.restore_project(uuid,jsonb) to authenticated;
grant execute on function public.restore_budget(uuid,jsonb) to authenticated;
grant execute on function public.share_event(uuid,text) to authenticated;

-- 실시간 동기화
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['budget_projects','event_checklist_items','notifications'] loop
      if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
