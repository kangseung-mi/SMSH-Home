-- =====================================================================
-- 우리집 3차-1: 자산 기록(스냅샷) · 저축 목표 · 예산 변경 이력
-- 앞의 SQL(1·2차, 초대 보완) 다음에 실행하세요. 여러 번 실행해도 안전하고 기존 데이터는 그대로예요.
-- =====================================================================

-- 자동 기록일: null = 매월 말일, 1~28 = 그날
alter table public.workspaces add column if not exists snapshot_day smallint
  check (snapshot_day is null or snapshot_day between 1 and 28);
grant update (snapshot_day) on public.workspaces to authenticated;

-- ---------------------------------------------------------------------
-- 1. 자산 기록 (그날의 자산 상태를 그대로 저장. 기록이 없는 달은 차트에서 비워 둬요)
-- ---------------------------------------------------------------------
create table if not exists public.asset_snapshots (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  snapshot_on   date not null default current_date,
  total_assets  bigint not null default 0,
  total_debt    bigint not null default 0,
  net_worth     bigint not null default 0,
  invest_cost   bigint not null default 0,
  invest_value  bigint not null default 0,
  by_type       jsonb not null default '{}'::jsonb,   -- {"입출금통장": 4200000, ...}
  by_owner      jsonb not null default '{}'::jsonb,   -- {"<사람 id>" 또는 "joint": {"assets": n, "debt": n}}
  by_holding    jsonb not null default '[]'::jsonb,   -- [{"name","value","cost"}]
  source        text not null default 'manual' check (source in ('manual','auto')),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  unique (workspace_id, snapshot_on),
  check (net_worth = total_assets - total_debt)
);
create index if not exists asset_snapshots_ws_idx on public.asset_snapshots(workspace_id, snapshot_on);

-- ---------------------------------------------------------------------
-- 2. 저축 목표 · 목표에 연결한 자산
--    목표는 '자산을 어디에 쓸지 표시'하는 것이라 총자산에 다시 더하지 않아요.
-- ---------------------------------------------------------------------
create table if not exists public.savings_goals (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 40),
  target_amount  bigint not null check (target_amount > 0),
  manual_amount  bigint not null default 0 check (manual_amount >= 0),  -- 자산으로 등록하지 않은 모은 돈
  target_date    date,
  monthly_target bigint check (monthly_target is null or monthly_target >= 0),
  owner_id       uuid,                                                  -- null = 공동
  memo           text not null default '' check (char_length(memo) <= 500),
  archived       boolean not null default false,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.goal_allocations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  goal_id       uuid not null references public.savings_goals(id) on delete cascade,
  asset_id      uuid not null references public.assets(id) on delete cascade,
  amount        bigint check (amount is null or amount >= 0),   -- null = 그 자산 전액
  created_at    timestamptz not null default now(),
  unique (goal_id, asset_id)
);

create or replace function public.check_goal_alloc()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.savings_goals g where g.id = new.goal_id and g.workspace_id = new.workspace_id)
     or not exists (select 1 from public.assets a where a.id = new.asset_id and a.workspace_id = new.workspace_id) then
    raise exception '목표 또는 자산을 찾을 수 없어요' using errcode = '23503';
  end if;
  return new;
end $$;
drop trigger if exists goal_allocations_check on public.goal_allocations;
create trigger goal_allocations_check before insert or update on public.goal_allocations
  for each row execute function public.check_goal_alloc();
drop trigger if exists savings_goals_touch on public.savings_goals;
create trigger savings_goals_touch before update on public.savings_goals for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 3. 예산 증액·감액 이력 (총 예산을 바꾸면 자동으로 남아요)
-- ---------------------------------------------------------------------
create table if not exists public.budget_adjustments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  old_total     bigint not null,
  new_total     bigint not null,
  memo          text not null default '' check (char_length(memo) <= 200),
  changed_by    uuid default auth.uid(),
  changed_at    timestamptz not null default now()
);
create index if not exists budget_adjustments_ws_idx on public.budget_adjustments(workspace_id, changed_at desc);

create or replace function public.log_budget_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.total_budget is distinct from old.total_budget then
    insert into budget_adjustments(workspace_id, old_total, new_total, changed_by)
    values (new.workspace_id, old.total_budget, new.total_budget, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists budget_settings_log on public.budget_settings;
create trigger budget_settings_log after update on public.budget_settings
  for each row execute function public.log_budget_change();

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['asset_snapshots','savings_goals','goal_allocations','budget_adjustments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('drop policy if exists %I_select on public.%I', t, t);
  end loop;
  foreach t in array array['asset_snapshots','savings_goals','goal_allocations'] loop
    execute format('create policy %I_all on public.%I for all to authenticated
                    using (public.is_member(workspace_id)) with check (public.is_member(workspace_id))', t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  -- 예산 변경 이력은 읽기만 (자동으로 남아요)
  create policy budget_adjustments_select on public.budget_adjustments for select to authenticated using (public.is_member(workspace_id));
  grant select on public.budget_adjustments to authenticated;
end $$;

-- 실시간 동기화
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['asset_snapshots','savings_goals','goal_allocations','budget_adjustments'] loop
      if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
