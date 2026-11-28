-- =====================================================================
-- 우리집 1차 마이그레이션: 워크스페이스(부부 공간) + 신혼집 예산 관리
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 통째로 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록(IF NOT EXISTS 등) 작성했어요.
-- =====================================================================

-- gen_random_uuid()는 Postgres 기본 함수라 확장이 필요 없어요.

-- ---------------------------------------------------------------------
-- 1. 워크스페이스: 부부가 함께 쓰는 공간 하나
-- ---------------------------------------------------------------------
create table if not exists public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default '우리집' check (char_length(name) between 1 and 40),
  created_by  uuid not null default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  user_id       uuid not null,
  role          text not null default 'member' check (role in ('owner','member')),
  display_name  text not null default '' check (char_length(display_name) <= 20),
  joined_at     timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members(user_id);

-- 배우자를 초대하는 코드 (6자리, 7일 유효, 한 번만 사용)
create table if not exists public.workspace_invites (
  code          text primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  created_by    uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '7 days',
  used_by       uuid,
  used_at       timestamptz
);

-- ---------------------------------------------------------------------
-- 2. 신혼집 예산
-- ---------------------------------------------------------------------
create table if not exists public.budget_settings (
  workspace_id  uuid primary key references public.workspaces(id) on delete cascade,
  total_budget  bigint not null default 0 check (total_budget >= 0),
  updated_at    timestamptz not null default now()
);

-- 분야(가구, 가전, 생활용품, 시공 ...) — 사용자가 추가·이름 변경·삭제 가능
create table if not exists public.budget_categories (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 20),
  sort_order      int  not null default 0,
  budget_amount   bigint check (budget_amount is null or budget_amount >= 0), -- 분야별 예산(선택)
  discount_amount bigint not null default 0 check (discount_amount >= 0),     -- 분야 전체 할인
  discount_label  text not null default '' check (char_length(discount_label) <= 40),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.budget_items (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category_id  uuid not null references public.budget_categories(id) on delete restrict,
  room         text not null default '집 전체' check (char_length(room) between 1 and 20),
  name         text not null check (char_length(name) between 1 and 200),
  unit_price   bigint not null default 0 check (unit_price >= 0),
  quantity     int    not null default 1 check (quantity between 1 and 999),
  status       text   not null default 'considering' check (status in ('considering','decided','purchased')),
  memo         text   not null default '' check (char_length(memo) <= 500),
  link         text   not null default '' check (link = '' or link ~* '^https?://'),
  thumb_path   text,
  added_by     uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists budget_items_ws_idx on public.budget_items(workspace_id);
create index if not exists budget_items_cat_idx on public.budget_items(category_id);

-- 항목의 분야는 반드시 같은 워크스페이스의 분야여야 해요
create or replace function public.check_item_category()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.budget_categories c
                 where c.id = new.category_id and c.workspace_id = new.workspace_id) then
    raise exception '분야가 이 워크스페이스에 없어요' using errcode = '23503';
  end if;
  return new;
end $$;
drop trigger if exists budget_items_check_category on public.budget_items;
create trigger budget_items_check_category before insert or update on public.budget_items
  for each row execute function public.check_item_category();

-- updated_at 자동 갱신
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists budget_items_touch on public.budget_items;
create trigger budget_items_touch before update on public.budget_items
  for each row execute function public.touch_updated_at();
drop trigger if exists budget_categories_touch on public.budget_categories;
create trigger budget_categories_touch before update on public.budget_categories
  for each row execute function public.touch_updated_at();
drop trigger if exists budget_settings_touch on public.budget_settings;
create trigger budget_settings_touch before update on public.budget_settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 3. 권한 확인 함수
-- ---------------------------------------------------------------------
create or replace function public.is_member(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = p_ws and m.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 4. RLS: 구성원만 읽고 쓸 수 있어요
-- ---------------------------------------------------------------------
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.budget_settings   enable row level security;
alter table public.budget_categories enable row level security;
alter table public.budget_items      enable row level security;

drop policy if exists ws_select on public.workspaces;
create policy ws_select on public.workspaces for select to authenticated using (public.is_member(id));
drop policy if exists ws_update on public.workspaces;
create policy ws_update on public.workspaces for update to authenticated
  using (public.is_member(id)) with check (public.is_member(id));
-- 워크스페이스 생성·삭제는 아래 함수(create_workspace)로만 해요.

drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members for select to authenticated
  using (public.is_member(workspace_id));
-- 내 표시 이름만 내가 바꿀 수 있어요 (역할 변경 불가 — 아래 트리거)
drop policy if exists members_update_self on public.workspace_members;
create policy members_update_self on public.workspace_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.lock_member_role()
returns trigger language plpgsql as $$
begin
  if new.role <> old.role or new.workspace_id <> old.workspace_id or new.user_id <> old.user_id then
    raise exception '역할은 바꿀 수 없어요';
  end if;
  return new;
end $$;
drop trigger if exists members_lock_role on public.workspace_members;
create trigger members_lock_role before update on public.workspace_members
  for each row execute function public.lock_member_role();

drop policy if exists invites_select on public.workspace_invites;
create policy invites_select on public.workspace_invites for select to authenticated
  using (public.is_member(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['budget_settings','budget_categories','budget_items'] loop
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('create policy %I_all on public.%I for all to authenticated
                    using (public.is_member(workspace_id)) with check (public.is_member(workspace_id))', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. 기능 함수 (한 번에 처리돼서 일부만 저장되는 일이 없어요)
-- ---------------------------------------------------------------------

-- 첫 로그인 때 우리집 공간 만들기
create or replace function public.create_workspace(p_name text default '우리집', p_display_name text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from workspace_members where user_id = v_uid) then
    raise exception '이미 참여 중인 공간이 있어요';
  end if;
  insert into workspaces(name, created_by) values (coalesce(nullif(trim(p_name),''),'우리집'), v_uid) returning id into v_ws;
  insert into workspace_members(workspace_id, user_id, role, display_name)
    values (v_ws, v_uid, 'owner', left(coalesce(trim(p_display_name),''),20));
  insert into budget_settings(workspace_id, total_budget) values (v_ws, 0);
  insert into budget_categories(workspace_id, name, sort_order) values
    (v_ws,'가구',1),(v_ws,'가전',2),(v_ws,'생활용품',3),(v_ws,'시공',4);
  return v_ws;
end $$;

-- 초대 코드 만들기 (구성원만)
create or replace function public.create_invite(p_ws uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text; v_try int := 0; v_hex text; v_k int;
        v_abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 헷갈리는 0 O 1 I L 제외
begin
  if not public.is_member(p_ws) then raise exception '권한이 없어요'; end if;
  if (select count(*) from workspace_members where workspace_id = p_ws) >= 2 then
    raise exception '이미 두 사람이 참여 중이에요';
  end if;
  loop
    v_hex := replace(gen_random_uuid()::text, '-', '');  -- 안전한 난수
    v_code := '';
    for v_k in 0..5 loop
      v_code := v_code || substr(v_abc, (('x' || substr(v_hex, v_k*2+1, 2))::bit(8)::int % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from workspace_invites where code = v_code);
    v_try := v_try + 1;
    if v_try > 20 then raise exception '코드를 만들지 못했어요. 다시 시도해 주세요'; end if;
  end loop;
  insert into workspace_invites(code, workspace_id) values (v_code, p_ws);
  return v_code;
end $$;

-- 초대 코드로 참여하기
create or replace function public.join_workspace(p_code text, p_display_name text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv workspace_invites%rowtype; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from workspace_members where user_id = v_uid) then
    raise exception '이미 참여 중인 공간이 있어요';
  end if;
  select * into v_inv from workspace_invites where code = upper(trim(p_code)) for update;
  if not found then raise exception '초대 코드를 찾을 수 없어요'; end if;
  if v_inv.used_at is not null then raise exception '이미 사용한 초대 코드예요'; end if;
  if v_inv.expires_at < now() then raise exception '초대 코드가 만료됐어요. 새 코드를 받아 주세요'; end if;
  if (select count(*) from workspace_members where workspace_id = v_inv.workspace_id) >= 2 then
    raise exception '이미 두 사람이 참여 중이에요';
  end if;
  insert into workspace_members(workspace_id, user_id, role, display_name)
    values (v_inv.workspace_id, v_uid, 'member', left(coalesce(trim(p_display_name),''),20));
  update workspace_invites set used_by = v_uid, used_at = now() where code = v_inv.code;
  return v_inv.workspace_id;
end $$;

-- 분야 삭제: 항목이 남아 있으면 막아요
create or replace function public.delete_category(p_category uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from budget_categories where id = p_category;
  if v_ws is null or not public.is_member(v_ws) then raise exception '분야를 찾을 수 없어요'; end if;
  if exists (select 1 from budget_items where category_id = p_category) then
    raise exception '이 분야에 항목이 남아 있어요. 항목을 옮기거나 지운 뒤 삭제해 주세요';
  end if;
  delete from budget_categories where id = p_category;
end $$;

-- 백업 복원: 예산 데이터를 통째로 교체 (전부 성공하거나 전부 취소)
-- p_data 형식: {"version":1,"budget":{"total":0},"categories":[{name,sort_order,budget_amount,discount_amount,discount_label}],
--              "items":[{category,room,name,unit_price,quantity,status,memo,link,created_at}]}
create or replace function public.restore_budget(p_ws uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb; i jsonb; v_cat uuid; n_cat int := 0; n_item int := 0;
begin
  if not public.is_member(p_ws) then raise exception '권한이 없어요'; end if;
  if coalesce((p_data->>'version')::int,0) <> 1 then raise exception '지원하지 않는 백업 파일이에요'; end if;

  delete from budget_items where workspace_id = p_ws;
  delete from budget_categories where workspace_id = p_ws;

  update budget_settings set total_budget = greatest(0, coalesce((p_data->'budget'->>'total')::bigint,0))
    where workspace_id = p_ws;
  if not found then
    insert into budget_settings(workspace_id,total_budget)
      values (p_ws, greatest(0, coalesce((p_data->'budget'->>'total')::bigint,0)));
  end if;

  for c in select * from jsonb_array_elements(coalesce(p_data->'categories','[]'::jsonb)) loop
    insert into budget_categories(workspace_id,name,sort_order,budget_amount,discount_amount,discount_label)
    values (p_ws, c->>'name', coalesce((c->>'sort_order')::int,0),
            nullif(c->>'budget_amount','')::bigint,
            coalesce((c->>'discount_amount')::bigint,0), coalesce(c->>'discount_label',''));
    n_cat := n_cat + 1;
  end loop;

  for i in select * from jsonb_array_elements(coalesce(p_data->'items','[]'::jsonb)) loop
    select id into v_cat from budget_categories where workspace_id = p_ws and name = i->>'category';
    if v_cat is null then raise exception '항목 "%"의 분야 "%"가 백업에 없어요', i->>'name', i->>'category'; end if;
    insert into budget_items(workspace_id,category_id,room,name,unit_price,quantity,status,memo,link,created_at)
    values (p_ws, v_cat, coalesce(nullif(i->>'room',''),'집 전체'), i->>'name',
            coalesce((i->>'unit_price')::bigint,0), coalesce((i->>'quantity')::int,1),
            coalesce(i->>'status','considering'), coalesce(i->>'memo',''), coalesce(i->>'link',''),
            coalesce((i->>'created_at')::timestamptz, now()));
    n_item := n_item + 1;
  end loop;

  return jsonb_build_object('categories', n_cat, 'items', n_item);
end $$;

revoke all on function public.create_workspace(text,text) from public, anon;
revoke all on function public.create_invite(uuid) from public, anon;
revoke all on function public.join_workspace(text,text) from public, anon;
revoke all on function public.delete_category(uuid) from public, anon;
revoke all on function public.restore_budget(uuid,jsonb) from public, anon;
grant execute on function public.create_workspace(text,text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.join_workspace(text,text) to authenticated;
grant execute on function public.delete_category(uuid) to authenticated;
grant execute on function public.restore_budget(uuid,jsonb) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

grant select, update on public.workspaces to authenticated;
grant select, update on public.workspace_members to authenticated;
grant select on public.workspace_invites to authenticated;
grant select, insert, update, delete on public.budget_settings, public.budget_categories, public.budget_items to authenticated;

-- ---------------------------------------------------------------------
-- 6. 실시간 동기화 (배우자가 고치면 내 화면에 바로 반영 — 반복 조회 없이)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['budget_items','budget_categories','budget_settings','workspace_members'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. 썸네일 저장소 (비공개, 경로 첫 폴더 = 워크스페이스 id)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbnails','thumbnails', false, 512000, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists thumbs_select on storage.objects;
create policy thumbs_select on storage.objects for select to authenticated
  using (bucket_id = 'thumbnails' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists thumbs_insert on storage.objects;
create policy thumbs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'thumbnails' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists thumbs_update on storage.objects;
create policy thumbs_update on storage.objects for update to authenticated
  using (bucket_id = 'thumbnails' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists thumbs_delete on storage.objects;
create policy thumbs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'thumbnails' and public.is_member(((storage.foldername(name))[1])::uuid));
