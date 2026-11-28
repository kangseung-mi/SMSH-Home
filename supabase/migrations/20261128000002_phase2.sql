-- =====================================================================
-- 우리집 2차 마이그레이션: 자산·부채·수입·지출·공유 캘린더
-- 1차 SQL을 실행한 뒤, Supabase > SQL Editor 에 이 파일을 통째로 붙여넣고 Run 하세요.
-- 기존 예산 데이터는 건드리지 않아요. 여러 번 실행해도 안전해요.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 기존 테이블 확장
-- ---------------------------------------------------------------------
-- 예산 항목의 구매·배송/설치·결제 예정일 (캘린더 자동 표시용)
alter table public.budget_items add column if not exists purchase_on date;
alter table public.budget_items add column if not exists delivery_on date;
alter table public.budget_items add column if not exists payment_due_on date;

-- 캘린더 자동 표시 켜기/끄기 (부부가 함께 쓰는 설정)
alter table public.workspaces add column if not exists calendar_sync jsonb not null
  default '{"purchase":true,"delivery":true,"payment":true,"saving":true,"maturity":true,"loan":true}'::jsonb;

-- ---------------------------------------------------------------------
-- 1. 거래 카테고리
-- ---------------------------------------------------------------------
create table if not exists public.transaction_categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind         text not null check (kind in ('income','expense')),
  name         text not null check (char_length(name) between 1 and 20),
  sort_order   int  not null default 0,
  created_at   timestamptz not null default now(),
  unique (workspace_id, kind, name)
);

-- ---------------------------------------------------------------------
-- 2. 부채
-- ---------------------------------------------------------------------
create table if not exists public.liabilities (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces(id) on delete cascade,
  name                text not null check (char_length(name) between 1 and 60),
  type                text not null check (type in ('주택담보대출','신용대출','전세자금대출','가족 차용금','기타 부채')),
  lender              text not null default '' check (char_length(lender) <= 60),
  owner_id            uuid,                                  -- null = 공동
  original_amount     bigint not null default 0 check (original_amount >= 0),
  remaining_principal bigint not null default 0 check (remaining_principal >= 0),
  rate                numeric(6,3) not null default 0 check (rate >= 0 and rate < 100),
  rate_type           text not null default '고정' check (rate_type in ('고정','변동')),
  repay_method        text not null default '원리금균등' check (repay_method in ('원리금균등','원금균등','만기일시상환','직접 입력')),
  term_months         int check (term_months is null or term_months between 1 and 600),
  start_on            date,
  matures_on          date,
  monthly_payment     bigint check (monthly_payment is null or monthly_payment >= 0),
  pay_day             smallint check (pay_day is null or pay_day between 1 and 31),
  memo                text not null default '' check (char_length(memo) <= 500),
  archived            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists liabilities_ws_idx on public.liabilities(workspace_id);

-- ---------------------------------------------------------------------
-- 3. 자산
-- ---------------------------------------------------------------------
create table if not exists public.assets (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 60),
  type            text not null check (type in ('현금','입출금통장','CMA','예금','적금','청약통장','국내주식','해외주식','ETF','ISA',
                                                '연금저축','IRP','비트코인','기타 가상자산','금','부동산','임차보증금','보험 해약환급금','기타 자산')),
  institution     text not null default '' check (char_length(institution) <= 60),
  owner_id        uuid,                                     -- null = 공동
  share_pct       numeric(5,2) not null default 100 check (share_pct > 0 and share_pct <= 100),
  initial_amount  bigint not null default 0,
  principal       bigint not null default 0,                -- 투자 원금 / 매입 금액
  current_value   bigint not null default 0,                -- 현재 평가액 (투자 계좌는 예수금·현금 부분)
  valued_on       date not null default current_date,       -- 평가 기준일
  monthly_payment bigint check (monthly_payment is null or monthly_payment >= 0),
  payment_day     smallint check (payment_day is null or payment_day between 1 and 31),
  opened_on       date,
  matures_on      date,
  quantity        numeric(20,8) check (quantity is null or quantity >= 0),   -- 금: 보유 중량
  unit            text check (unit is null or unit in ('g','돈')),
  unit_price      numeric(20,4) check (unit_price is null or unit_price >= 0), -- 금: 현재 평가 단가(단위당)
  purchase_price  bigint check (purchase_price is null or purchase_price >= 0), -- 부동산: 매입 가격
  purchase_on     date,
  liability_id    uuid references public.liabilities(id) on delete set null,  -- 부동산: 연결된 대출
  memo            text not null default '' check (char_length(memo) <= 500),
  archived        boolean not null default false,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists assets_ws_idx on public.assets(workspace_id);

-- 투자 계좌(주식·ETF·ISA·연금·가상자산) 안의 개별 종목.
-- 계좌 평가액 = 계좌의 current_value(예수금) + 종목 평가액 합계 → 계좌와 종목이 중복 집계되지 않아요.
create table if not exists public.asset_holdings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  asset_id      uuid not null references public.assets(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  code          text not null default '' check (char_length(code) <= 20),
  quantity      numeric(20,8) not null default 0 check (quantity >= 0),
  avg_price     numeric(20,4) not null default 0 check (avg_price >= 0),
  current_price numeric(20,4) not null default 0 check (current_price >= 0),
  currency      text not null default 'KRW' check (currency ~ '^[A-Z]{3}$'),
  fx_rate       numeric(12,4) not null default 1 check (fx_rate > 0),
  valued_on     date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists asset_holdings_asset_idx on public.asset_holdings(asset_id);

-- ---------------------------------------------------------------------
-- 4. 거래 · 잔액 변동 기록 · 대출 상환 기록
-- ---------------------------------------------------------------------
create table if not exists public.loan_repayments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  liability_id  uuid not null references public.liabilities(id) on delete restrict,
  paid_on       date not null,
  principal     bigint not null default 0 check (principal >= 0),
  interest      bigint not null default 0 check (interest >= 0),
  memo          text not null default '' check (char_length(memo) <= 200),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  check (principal + interest > 0)
);

create table if not exists public.transactions (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  type            text not null check (type in ('income','expense','transfer','saving','invest_buy','invest_sell',
                                                'valuation','loan_draw','loan_principal','interest','refund')),
  title           text not null check (char_length(title) between 1 and 100),
  amount          bigint not null,                       -- 평가액 조정만 음수 가능
  occurred_on     date not null default current_date,
  category_id     uuid references public.transaction_categories(id) on delete set null,
  actor_id        uuid,                                  -- 거래자, null = 공동
  from_asset_id   uuid references public.assets(id) on delete restrict,
  to_asset_id     uuid references public.assets(id) on delete restrict,
  liability_id    uuid references public.liabilities(id) on delete restrict,
  budget_item_id  uuid references public.budget_items(id) on delete set null,
  refund_of       uuid references public.transactions(id) on delete set null,
  repayment_id    uuid references public.loan_repayments(id) on delete cascade,
  payment_method  text not null default '' check (char_length(payment_method) <= 30),
  memo            text not null default '' check (char_length(memo) <= 500),
  source          text not null default 'manual' check (source in ('manual','recurring','import')),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (amount > 0 or (type = 'valuation' and amount <> 0))
);
create index if not exists transactions_ws_date_idx on public.transactions(workspace_id, occurred_on desc);
-- 예산 항목 하나에는 결제 내역 하나만 (중복 등록·중복 차감 방지)
create unique index if not exists transactions_budget_item_uq on public.transactions(budget_item_id) where budget_item_id is not null;

-- 거래 하나가 자산·부채 잔액을 얼마나 바꿨는지 남겨 두는 장부.
-- 거래를 고치거나 지우면 이 기록을 거꾸로 되돌린 뒤 다시 계산해요.
create table if not exists public.transaction_entries (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  transaction_id  uuid not null references public.transactions(id) on delete cascade,
  asset_id        uuid references public.assets(id) on delete restrict,
  liability_id    uuid references public.liabilities(id) on delete restrict,
  value_delta     bigint not null default 0,
  principal_delta bigint not null default 0,
  check ((asset_id is null) <> (liability_id is null))
);
create index if not exists transaction_entries_tx_idx on public.transaction_entries(transaction_id);

-- ---------------------------------------------------------------------
-- 5. 공유 캘린더
-- ---------------------------------------------------------------------
create table if not exists public.event_categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 20),
  color        text not null default '#94A3B8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order   int  not null default 0,
  created_at   timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.calendar_events (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 100),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  all_day      boolean not null default true,
  category_id  uuid references public.event_categories(id) on delete set null,
  color        text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  location     text not null default '' check (char_length(location) <= 100),
  attendee     text not null default 'together' check (attendee in ('owner','partner','together')),
  attendee_id  uuid,                                  -- 'owner'/'partner'일 때 그 사람, 함께면 null
  done         boolean not null default false,
  memo         text not null default '' check (char_length(memo) <= 500),
  link_kind    text check (link_kind is null or link_kind in ('budget_item','transaction')),
  link_id      uuid,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at >= starts_at)
);
create index if not exists calendar_events_ws_time_idx on public.calendar_events(workspace_id, starts_at);

-- ---------------------------------------------------------------------
-- 6. 같은 집 데이터끼리만 연결되게 하는 검사
-- ---------------------------------------------------------------------
create or replace function public.check_same_ws()
returns trigger language plpgsql as $$
declare
  r record;
begin
  if tg_table_name = 'asset_holdings' then
    select * into r from public.assets where id = new.asset_id;
    if r.workspace_id is distinct from new.workspace_id then raise exception '계좌를 찾을 수 없어요' using errcode = '23503'; end if;
    if r.type not in ('국내주식','해외주식','ETF','ISA','연금저축','IRP','비트코인','기타 가상자산') then
      raise exception '종목은 투자 계좌에만 추가할 수 있어요';
    end if;
  elsif tg_table_name = 'assets' then
    if new.liability_id is not null and not exists (select 1 from public.liabilities l where l.id = new.liability_id and l.workspace_id = new.workspace_id) then
      raise exception '연결할 대출을 찾을 수 없어요' using errcode = '23503';
    end if;
  elsif tg_table_name = 'calendar_events' then
    if new.category_id is not null and not exists (select 1 from public.event_categories c where c.id = new.category_id and c.workspace_id = new.workspace_id) then
      raise exception '일정 카테고리를 찾을 수 없어요' using errcode = '23503';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists asset_holdings_same_ws on public.asset_holdings;
create trigger asset_holdings_same_ws before insert or update on public.asset_holdings for each row execute function public.check_same_ws();
drop trigger if exists assets_same_ws on public.assets;
create trigger assets_same_ws before insert or update on public.assets for each row execute function public.check_same_ws();
drop trigger if exists calendar_events_same_ws on public.calendar_events;
create trigger calendar_events_same_ws before insert or update on public.calendar_events for each row execute function public.check_same_ws();

do $$
declare t text;
begin
  foreach t in array array['liabilities','assets','asset_holdings','transactions','calendar_events'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 7. RLS: 구성원만. 거래·잔액 기록·상환 기록은 아래 함수로만 쓸 수 있어요(잔액이 어긋나지 않도록).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['transaction_categories','liabilities','assets','asset_holdings','loan_repayments',
                           'transactions','transaction_entries','event_categories','calendar_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('drop policy if exists %I_select on public.%I', t, t);
  end loop;
  -- 자유롭게 고칠 수 있는 표
  foreach t in array array['transaction_categories','liabilities','assets','asset_holdings','event_categories','calendar_events'] loop
    execute format('create policy %I_all on public.%I for all to authenticated
                    using (public.is_member(workspace_id)) with check (public.is_member(workspace_id))', t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  -- 읽기만 (쓰기는 함수로)
  foreach t in array array['transactions','transaction_entries','loan_repayments'] loop
    execute format('create policy %I_select on public.%I for select to authenticated using (public.is_member(workspace_id))', t, t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- 부채 잔액(remaining_principal)과 자산 잔액은 처음 등록·직접 수정할 수 있어요.
-- 거래로 바뀐 금액은 transaction_entries 에 남고, 거래를 지우면 정확히 그만큼 되돌려요.

-- ---------------------------------------------------------------------
-- 8. 기본 카테고리
-- ---------------------------------------------------------------------
create or replace function public.seed_phase2(p_ws uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into transaction_categories(workspace_id, kind, name, sort_order)
  select p_ws, 'income', n, o from unnest(array['월급','상여금','부수입','이자 수익','배당금','기타 수입']) with ordinality as t(n, o)
  on conflict do nothing;
  insert into transaction_categories(workspace_id, kind, name, sort_order)
  select p_ws, 'expense', n, o from unnest(array['식비','생활비','주거비','관리비','교통비','통신비','보험료','의료비','경조사','여행','개인 용돈','대출 이자','신혼집 구매','기타']) with ordinality as t(n, o)
  on conflict do nothing;
  insert into event_categories(workspace_id, name, color, sort_order)
  select p_ws, n, c, o from unnest(
    array['이사','인테리어','가전·가구 배송','설치 및 시공','가족 행사','기념일','여행','데이트','개인 일정','월급날','적금 납입','예적금 만기','대출 상환','카드 결제','기타'],
    array['#35C5F0','#8B7CF6','#F59E0B','#EA8A3B','#EC4899','#F43F5E','#10B981','#F472B6','#64748B','#22C55E','#0EA5E9','#06B6D4','#EF4444','#A855F7','#94A3B8']
  ) with ordinality as t(n, c, o)
  on conflict do nothing;
end $$;
revoke all on function public.seed_phase2(uuid) from public, anon, authenticated;

-- 이미 만든 우리집 공간에도 기본 카테고리 넣기
do $$ declare w uuid; begin for w in select id from public.workspaces loop perform public.seed_phase2(w); end loop; end $$;

-- 새 공간을 만들 때도 2차 카테고리까지 함께 만들어요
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
  perform seed_phase2(v_ws);
  return v_ws;
end $$;

-- ---------------------------------------------------------------------
-- 9. 잔액 계산 (내부용)
-- ---------------------------------------------------------------------
-- 자산/부채 하나에 변동을 적용하고 장부에 남겨요
create or replace function public._entry(p_ws uuid, p_tx uuid, p_asset uuid, p_liab uuid, p_val bigint, p_pr bigint default 0)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_asset is not null then
    update assets set current_value = current_value + p_val, principal = principal + p_pr
     where id = p_asset and workspace_id = p_ws;
    if not found then raise exception '자산을 찾을 수 없어요' using errcode = '23503'; end if;
  else
    update liabilities set remaining_principal = remaining_principal + p_val
     where id = p_liab and workspace_id = p_ws;
    if not found then raise exception '부채를 찾을 수 없어요' using errcode = '23503'; end if;
  end if;
  insert into transaction_entries(workspace_id, transaction_id, asset_id, liability_id, value_delta, principal_delta)
  values (p_ws, p_tx, p_asset, p_liab, p_val, p_pr);
exception when check_violation then
  raise exception '남은 원금보다 많이 갚을 수 없어요';
end $$;

-- 거래 유형에 따라 잔액 변동을 만들어요
create or replace function public._post(p_tx uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t transactions%rowtype; v_pr bigint; v_val bigint;
begin
  select * into t from transactions where id = p_tx;
  case t.type
    when 'income', 'refund' then
      if t.to_asset_id is not null then perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount); end if;
    when 'expense', 'interest' then
      if t.from_asset_id is not null then perform _entry(t.workspace_id, t.id, t.from_asset_id, null, -t.amount); end if;
    when 'transfer', 'saving' then
      perform _entry(t.workspace_id, t.id, t.from_asset_id, null, -t.amount);
      perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount);
    when 'invest_buy' then
      perform _entry(t.workspace_id, t.id, t.from_asset_id, null, -t.amount);
      perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount, t.amount);   -- 투자 원금도 늘어요
    when 'invest_sell' then
      -- 판 금액만큼 원금도 비율대로 줄여요 (평가손익은 수입이 아니에요)
      select current_value, principal into v_val, v_pr from assets where id = t.from_asset_id and workspace_id = t.workspace_id;
      v_pr := case when coalesce(v_val, 0) > 0 then least(v_pr, round(t.amount::numeric * v_pr / v_val)::bigint) else 0 end;
      perform _entry(t.workspace_id, t.id, t.from_asset_id, null, -t.amount, -greatest(v_pr, 0));
      perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount);
    when 'valuation' then
      perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount);
      update assets set valued_on = t.occurred_on where id = t.to_asset_id;
    when 'loan_draw' then
      perform _entry(t.workspace_id, t.id, null, t.liability_id, t.amount);
      if t.to_asset_id is not null then perform _entry(t.workspace_id, t.id, t.to_asset_id, null, t.amount); end if;
    when 'loan_principal' then
      perform _entry(t.workspace_id, t.id, null, t.liability_id, -t.amount);
      if t.from_asset_id is not null then perform _entry(t.workspace_id, t.id, t.from_asset_id, null, -t.amount); end if;
  end case;
end $$;

-- 장부를 거꾸로 되돌려요
create or replace function public._unpost(p_tx uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e transaction_entries%rowtype;
begin
  for e in select * from transaction_entries where transaction_id = p_tx loop
    if e.asset_id is not null then
      update assets set current_value = current_value - e.value_delta, principal = principal - e.principal_delta where id = e.asset_id;
    else
      update liabilities set remaining_principal = remaining_principal - e.value_delta where id = e.liability_id;
    end if;
  end loop;
  delete from transaction_entries where transaction_id = p_tx;
exception when check_violation then
  raise exception '이 거래를 되돌리면 대출 잔액이 0보다 작아져요. 나중 상환 기록부터 정리해 주세요';
end $$;
revoke all on function public._entry(uuid,uuid,uuid,uuid,bigint,bigint) from public, anon, authenticated;
revoke all on function public._post(uuid) from public, anon, authenticated;
revoke all on function public._unpost(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 10. 거래 저장 · 삭제 (전부 성공하거나 전부 취소)
-- ---------------------------------------------------------------------
-- p 형식: {id?, type, title, amount, occurred_on, category_id?, actor_id?, from_asset_id?, to_asset_id?,
--          liability_id?, budget_item_id?, refund_of?, payment_method?, memo?}
create or replace function public.save_transaction(p_ws uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p->>'id','')::uuid;
  v_type text := p->>'type';
  v_from uuid := nullif(p->>'from_asset_id','')::uuid;
  v_to uuid := nullif(p->>'to_asset_id','')::uuid;
  v_liab uuid := nullif(p->>'liability_id','')::uuid;
  v_cat uuid := nullif(p->>'category_id','')::uuid;
  v_item uuid := nullif(p->>'budget_item_id','')::uuid;
  v_refund uuid := nullif(p->>'refund_of','')::uuid;
  v_actor uuid := nullif(p->>'actor_id','')::uuid;
  v_kind text;
  old transactions%rowtype;
begin
  if not is_member(p_ws) then raise exception '권한이 없어요'; end if;
  if v_type is null then raise exception '거래 유형을 골라 주세요'; end if;

  -- 유형별로 꼭 필요한 칸
  if v_type in ('transfer','saving','invest_buy','invest_sell') and (v_from is null or v_to is null) then
    raise exception '출금 계좌와 입금 계좌를 모두 골라 주세요';
  end if;
  if v_from is not null and v_from = v_to then raise exception '출금 계좌와 입금 계좌가 같아요'; end if;
  if v_type = 'valuation' and v_to is null then raise exception '평가액을 조정할 자산을 골라 주세요'; end if;
  if v_type in ('loan_draw','loan_principal') and v_liab is null then raise exception '대출을 골라 주세요'; end if;
  if v_type not in ('income','refund','transfer','saving','invest_buy','invest_sell','valuation','loan_draw') then v_to := null; end if;
  if v_type not in ('expense','interest','transfer','saving','invest_buy','invest_sell','loan_principal') then v_from := null; end if;
  if v_type not in ('loan_draw','loan_principal','interest') then v_liab := null; end if;
  if v_type <> 'expense' then v_item := null; end if;
  if v_type <> 'refund' then v_refund := null; end if;

  -- 카테고리는 수입/지출 종류에 맞는 것만
  v_kind := case when v_type = 'income' then 'income' when v_type in ('expense','interest','refund') then 'expense' end;
  if v_kind is null then v_cat := null;
  elsif v_cat is not null and not exists (select 1 from transaction_categories where id = v_cat and workspace_id = p_ws and kind = v_kind) then
    raise exception '카테고리를 찾을 수 없어요';
  end if;
  if v_item is not null and not exists (select 1 from budget_items where id = v_item and workspace_id = p_ws) then
    raise exception '예산 항목을 찾을 수 없어요';
  end if;
  if v_refund is not null and not exists (select 1 from transactions where id = v_refund and workspace_id = p_ws and type = 'expense') then
    raise exception '환불할 원래 지출을 찾을 수 없어요';
  end if;
  if v_liab is not null and not exists (select 1 from liabilities where id = v_liab and workspace_id = p_ws) then
    raise exception '부채를 찾을 수 없어요';
  end if;
  if v_actor is not null and not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = v_actor) then
    raise exception '거래자를 찾을 수 없어요';
  end if;

  if v_id is not null then
    select * into old from transactions where id = v_id and workspace_id = p_ws for update;
    if not found then raise exception '거래를 찾을 수 없어요'; end if;
    if old.repayment_id is not null then raise exception '대출 상환으로 만든 거래예요. 자산 관리 › 부채에서 상환 기록을 고쳐 주세요'; end if;
    perform _unpost(v_id);
    update transactions set type = v_type, title = p->>'title', amount = (p->>'amount')::bigint,
      occurred_on = coalesce((p->>'occurred_on')::date, occurred_on), category_id = v_cat, actor_id = v_actor,
      from_asset_id = v_from, to_asset_id = v_to, liability_id = v_liab, budget_item_id = v_item, refund_of = v_refund,
      payment_method = coalesce(p->>'payment_method',''), memo = coalesce(p->>'memo','')
    where id = v_id;
  else
    insert into transactions(workspace_id, type, title, amount, occurred_on, category_id, actor_id, from_asset_id, to_asset_id,
                             liability_id, budget_item_id, refund_of, payment_method, memo)
    values (p_ws, v_type, p->>'title', (p->>'amount')::bigint, coalesce((p->>'occurred_on')::date, current_date), v_cat, v_actor,
            v_from, v_to, v_liab, v_item, v_refund, coalesce(p->>'payment_method',''), coalesce(p->>'memo',''))
    returning id into v_id;
  end if;

  perform _post(v_id);
  -- 예산 항목과 연결한 결제는 그 항목을 '구매 완료'로 (금액은 예산에서 한 번만 계산돼요)
  if v_item is not null then update budget_items set status = 'purchased' where id = v_item; end if;
  return v_id;
exception
  when unique_violation then raise exception '이 예산 항목에는 이미 연결된 결제 내역이 있어요';
end $$;

create or replace function public.delete_transaction(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t transactions%rowtype;
begin
  select * into t from transactions where id = p_id for update;
  if not found or not is_member(t.workspace_id) then raise exception '거래를 찾을 수 없어요'; end if;
  if t.repayment_id is not null then raise exception '대출 상환으로 만든 거래예요. 자산 관리 › 부채에서 상환 기록을 지워 주세요'; end if;
  perform _unpost(p_id);
  delete from transactions where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- 11. 대출 상환 기록 (원금 상환과 이자 납부를 따로 거래로 남겨요)
-- ---------------------------------------------------------------------
create or replace function public.record_loan_payment(p_liability uuid, p_paid_on date, p_principal bigint, p_interest bigint,
                                                      p_from_asset uuid default null, p_actor uuid default null, p_memo text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare l liabilities%rowtype; v_rep uuid; v_tx uuid; v_cat uuid;
begin
  select * into l from liabilities where id = p_liability for update;
  if not found or not is_member(l.workspace_id) then raise exception '부채를 찾을 수 없어요'; end if;
  if coalesce(p_principal,0) < 0 or coalesce(p_interest,0) < 0 or coalesce(p_principal,0) + coalesce(p_interest,0) = 0 then
    raise exception '원금 또는 이자 금액을 넣어 주세요';
  end if;
  if p_from_asset is not null and not exists (select 1 from assets where id = p_from_asset and workspace_id = l.workspace_id) then
    raise exception '출금 계좌를 찾을 수 없어요';
  end if;
  insert into loan_repayments(workspace_id, liability_id, paid_on, principal, interest, memo)
  values (l.workspace_id, l.id, p_paid_on, coalesce(p_principal,0), coalesce(p_interest,0), coalesce(p_memo,''))
  returning id into v_rep;

  if coalesce(p_principal,0) > 0 then
    insert into transactions(workspace_id, type, title, amount, occurred_on, actor_id, from_asset_id, liability_id, repayment_id)
    values (l.workspace_id, 'loan_principal', l.name || ' 원금 상환', p_principal, p_paid_on, p_actor, p_from_asset, l.id, v_rep)
    returning id into v_tx;
    perform _post(v_tx);
  end if;
  if coalesce(p_interest,0) > 0 then
    select id into v_cat from transaction_categories where workspace_id = l.workspace_id and kind = 'expense' and name = '대출 이자';
    insert into transactions(workspace_id, type, title, amount, occurred_on, category_id, actor_id, from_asset_id, liability_id, repayment_id)
    values (l.workspace_id, 'interest', l.name || ' 이자', p_interest, p_paid_on, v_cat, p_actor, p_from_asset, l.id, v_rep)
    returning id into v_tx;
    perform _post(v_tx);
  end if;
  return v_rep;
end $$;

create or replace function public.delete_loan_payment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r loan_repayments%rowtype; t uuid;
begin
  select * into r from loan_repayments where id = p_id for update;
  if not found or not is_member(r.workspace_id) then raise exception '상환 기록을 찾을 수 없어요'; end if;
  for t in select id from transactions where repayment_id = p_id loop perform _unpost(t); end loop;
  delete from loan_repayments where id = p_id;   -- 연결된 거래도 함께 지워져요
end $$;

-- 카테고리 삭제: 쓰고 있는 카테고리는 거래에서 '미분류'가 돼요 (on delete set null)

revoke all on function public.save_transaction(uuid,jsonb) from public, anon;
revoke all on function public.delete_transaction(uuid) from public, anon;
revoke all on function public.record_loan_payment(uuid,date,bigint,bigint,uuid,uuid,text) from public, anon;
revoke all on function public.delete_loan_payment(uuid) from public, anon;
grant execute on function public.save_transaction(uuid,jsonb) to authenticated;
grant execute on function public.delete_transaction(uuid) to authenticated;
grant execute on function public.record_loan_payment(uuid,date,bigint,bigint,uuid,uuid,text) to authenticated;
grant execute on function public.delete_loan_payment(uuid) to authenticated;
grant select, update (calendar_sync) on public.workspaces to authenticated;
grant update (purchase_on, delivery_on, payment_due_on) on public.budget_items to authenticated;

-- ---------------------------------------------------------------------
-- 12. 실시간 동기화에 추가
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['transaction_categories','liabilities','assets','asset_holdings','loan_repayments',
                             'transactions','event_categories','calendar_events','workspaces'] loop
      if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
