-- =====================================================================
-- 우리집 보완: 실수로 빈 공간을 만든 사람도 초대 코드로 옮겨 갈 수 있게
-- (1차·2차 SQL 다음에 실행하세요. 여러 번 실행해도 안전해요.)
-- =====================================================================

-- 이 공간이 '혼자 있고 아무것도 적지 않은' 빈 공간인지
create or replace function public.is_empty_solo_workspace(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from workspace_members where workspace_id = p_ws) = 1
     and not exists (select 1 from budget_items    where workspace_id = p_ws)
     and not exists (select 1 from assets          where workspace_id = p_ws)
     and not exists (select 1 from liabilities     where workspace_id = p_ws)
     and not exists (select 1 from transactions    where workspace_id = p_ws)
     and not exists (select 1 from calendar_events where workspace_id = p_ws)
     and coalesce((select total_budget from budget_settings where workspace_id = p_ws), 0) = 0;
$$;
revoke all on function public.is_empty_solo_workspace(uuid) from public, anon;
grant execute on function public.is_empty_solo_workspace(uuid) to authenticated;

-- 초대 코드로 참여: 이미 다른 공간에 있어도, 그 공간이 비어 있고 혼자라면 그 공간을 지우고 옮겨 가요.
create or replace function public.join_workspace(p_code text, p_display_name text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv workspace_invites%rowtype; v_uid uuid := auth.uid(); v_old uuid; v_name text;
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  select * into v_inv from workspace_invites where code = upper(trim(p_code)) for update;
  if not found then raise exception '초대 코드를 찾을 수 없어요'; end if;
  if v_inv.used_at is not null then raise exception '이미 사용한 초대 코드예요'; end if;
  if v_inv.expires_at < now() then raise exception '초대 코드가 만료됐어요. 새 코드를 받아 주세요'; end if;

  select workspace_id, display_name into v_old, v_name from workspace_members where user_id = v_uid;
  if v_old = v_inv.workspace_id then raise exception '이미 이 우리집에 참여하고 있어요'; end if;
  if v_old is not null then
    if not is_empty_solo_workspace(v_old) then
      raise exception '지금 공간에 적어 둔 내용이 있어서 옮길 수 없어요. 백업 파일을 저장한 뒤 문의해 주세요';
    end if;
    delete from workspaces where id = v_old;   -- 비어 있는 공간만 지워요
  end if;

  if (select count(*) from workspace_members where workspace_id = v_inv.workspace_id) >= 2 then
    raise exception '이미 두 사람이 참여 중이에요';
  end if;
  insert into workspace_members(workspace_id, user_id, role, display_name)
    values (v_inv.workspace_id, v_uid, 'member', left(coalesce(nullif(trim(p_display_name),''), v_name, ''), 20));
  update workspace_invites set used_by = v_uid, used_at = now() where code = v_inv.code;
  return v_inv.workspace_id;
end $$;
revoke all on function public.join_workspace(text,text) from public, anon;
grant execute on function public.join_workspace(text,text) to authenticated;
