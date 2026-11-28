// 마이그레이션 SQL과 보안 규칙(RLS)을 로컬 Postgres(PGlite)에서 검사해요.
// 실행: npm run test:db
// Supabase에만 있는 auth / storage 부분은 아주 작은 가짜(스텁)로 대신해요.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const migDir = join(root, 'supabase', 'migrations');
const db = new PGlite();
let failed = 0, passed = 0;
const ok = (name, cond) => { if (cond) { passed++; console.log('  ✓', name); } else { failed++; console.log('  ✗', name); } };
const throws = async (name, fn, re) => {
  try { await fn(); failed++; console.log('  ✗', name, '(오류가 나야 하는데 성공함)'); }
  catch (e) { const m = String(e.message); if (!re || re.test(m)) { passed++; console.log('  ✓', name); } else { failed++; console.log('  ✗', name, '→', m); } }
};

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant execute on function storage.foldername(text) to authenticated;
  grant usage on schema public to authenticated, anon;
`);

for (const f of readdirSync(migDir).filter(f => f.endsWith('.sql')).sort()) {
  const sql = readFileSync(join(migDir, f), 'utf8');
  await db.exec(sql);
  await db.exec(sql); // 두 번 실행해도 안전한지
  console.log(`마이그레이션 ${f}: 두 번 실행 OK`);
}

const as = async (uid, fn) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
};
const q = (sql, p) => db.query(sql, p).then(r => r.rows);

console.log('\n[워크스페이스]');
const wsA = await as(A, async () => (await q(`select public.create_workspace('우리집','승미') as id`))[0].id);
ok('A가 공간을 만들면 id가 나와요', !!wsA);
ok('기본 분야 4개(가구·가전·생활용품·시공)', (await as(A, () => q('select name from budget_categories order by sort_order'))).map(r => r.name).join() === '가구,가전,생활용품,시공');
await throws('A는 공간을 두 개 만들 수 없어요', () => as(A, () => q(`select public.create_workspace()`)), /이미 참여/);

console.log('\n[다른 사람 차단]');
const catA = (await as(A, () => q(`select id from budget_categories where name='가전'`)))[0].id;
await as(A, () => q(`insert into budget_items(workspace_id,category_id,room,name,unit_price) values ($1,$2,'주방','냉장고',2560700)`, [wsA, catA]));
ok('B는 A의 항목을 못 봐요', (await as(B, () => q('select * from budget_items'))).length === 0);
ok('B는 A의 공간을 못 봐요', (await as(B, () => q('select * from workspaces'))).length === 0);
await throws('B는 A의 공간에 항목을 넣을 수 없어요', () => as(B, () => q(`insert into budget_items(workspace_id,category_id,name) values ($1,$2,'몰래')`, [wsA, catA])), /row-level security|분야/);
ok('B가 A의 항목을 고쳐도 바뀌지 않아요', (await as(B, () => q(`update budget_items set unit_price=1 returning id`))).length === 0);
await throws('로그인 안 한 사람은 초대 코드를 못 만들어요', () => as('', () => q(`select public.create_invite($1)`, [wsA])), /권한|permission/);
await throws('B는 A의 공간 초대 코드를 못 만들어요', () => as(B, () => q(`select public.create_invite($1)`, [wsA])), /권한/);

console.log('\n[배우자 초대]');
const code = await as(A, async () => (await q(`select public.create_invite($1) as c`, [wsA]))[0].c);
ok('초대 코드는 6자리', /^[A-HJKMNP-Z2-9]{6}$/.test(code));
await throws('틀린 코드는 거절돼요', () => as(B, () => q(`select public.join_workspace('XXXXXX','배우자')`)), /찾을 수 없/);
const joined = await as(B, async () => (await q(`select public.join_workspace($1,'배우자') as id`, [code.toLowerCase()]))[0].id);
ok('B가 소문자로 입력해도 참여돼요', joined === wsA);
ok('이제 B도 냉장고가 보여요', (await as(B, () => q('select name from budget_items'))).map(r => r.name).join() === '냉장고');
await throws('쓴 코드는 다시 못 써요', () => as(C, () => q(`select public.join_workspace($1,'제3자')`, [code])), /이미 사용/);
await throws('두 사람이 차면 새 초대 코드를 못 만들어요', () => as(A, () => q(`select public.create_invite($1)`, [wsA])), /두 사람/);
await throws('B는 자기 역할을 owner로 못 바꿔요', () => as(B, () => q(`update workspace_members set role='owner' where user_id=$1`, [B])), /역할/);
ok('B는 자기 이름은 바꿀 수 있어요', (await as(B, () => q(`update workspace_members set display_name='남편' where user_id=$1 returning display_name`, [B])))[0]?.display_name === '남편');
ok('B가 A의 이름은 못 바꿔요', (await as(B, () => q(`update workspace_members set display_name='x' where user_id=$1 returning 1`, [A]))).length === 0);

console.log('\n[데이터 규칙]');
const wsC = await as(C, async () => (await q(`select public.create_workspace('C네','C') as id`))[0].id);
const catC = (await as(C, () => q(`select id from budget_categories limit 1`)))[0].id;
await throws('다른 집의 분야로는 항목을 못 만들어요', () => as(A, () => q(`insert into budget_items(workspace_id,category_id,name) values ($1,$2,'x')`, [wsA, catC])), /분야/);
await throws('링크는 http(s)만 돼요', () => as(A, () => q(`insert into budget_items(workspace_id,category_id,name,link) values ($1,$2,'x','javascript:alert(1)')`, [wsA, catA])), /check/);
await throws('항목이 남은 분야는 삭제할 수 없어요', () => as(A, () => q(`select public.delete_category($1)`, [catA])), /남아 있어요/);
const emptyCat = (await as(A, () => q(`select id from budget_categories where name='생활용품'`)))[0].id;
await as(A, () => q(`select public.delete_category($1)`, [emptyCat]));
ok('빈 분야는 삭제돼요', (await as(A, () => q(`select 1 from budget_categories where name='생활용품'`))).length === 0);

console.log('\n[백업 복원]');
const backup = JSON.parse(readFileSync(join(root, 'data', 'migration-from-claude.json'), 'utf8'));
const res = await as(A, async () => (await q(`select public.restore_budget($1,$2) as r`, [wsA, JSON.stringify(backup)]))[0].r);
ok(`기존 데이터 복원: 분야 ${res.categories}개, 항목 ${res.items}개`, res.items === backup.items.length && res.categories === backup.categories.length);
const sum = (await as(B, () => q(`select sum(unit_price*quantity)::bigint s, (select total_budget from budget_settings) b from budget_items`)))[0];
ok(`정가 합계 ${Number(sum.s).toLocaleString()}원, 예산 ${Number(sum.b).toLocaleString()}원`, Number(sum.s) === backup.items.reduce((a, i) => a + i.unit_price * i.quantity, 0) && Number(sum.b) === backup.budget.total);
const disc = (await as(A, () => q(`select discount_amount from budget_categories where name='가전'`)))[0];
ok('가전 할인 850,000원 유지', Number(disc.discount_amount) === 850000);
const before = (await as(A, () => q('select count(*)::int n from budget_items')))[0].n;
const bad = { ...backup, items: [...backup.items, { category: '없는분야', name: '오류 항목' }] };
await throws('잘못된 백업은 전체가 취소돼요', () => as(A, () => q(`select public.restore_budget($1,$2)`, [wsA, JSON.stringify(bad)])), /분야/);
ok('실패한 복원 뒤에도 기존 데이터 그대로', (await as(A, () => q('select count(*)::int n from budget_items')))[0].n === before);
await throws('다른 집 데이터는 복원할 수 없어요', () => as(C, () => q(`select public.restore_budget($1,$2)`, [wsA, JSON.stringify(backup)])), /권한/);

console.log('\n[썸네일 저장소]');
await as(A, () => q(`insert into storage.objects(bucket_id,name) values ('thumbnails',$1)`, [`${wsA}/a.jpg`]));
ok('구성원은 자기 집 폴더에 올릴 수 있어요', true);
await throws('다른 집 폴더에는 못 올려요', () => as(C, () => q(`insert into storage.objects(bucket_id,name) values ('thumbnails',$1)`, [`${wsA}/c.jpg`])), /row-level security/);
ok('다른 집 사진은 안 보여요', (await as(C, () => q(`select * from storage.objects`))).length === 0);
ok('배우자는 사진이 보여요', (await as(B, () => q(`select * from storage.objects`))).length === 1);

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
