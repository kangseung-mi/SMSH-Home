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

const BOOT = `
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
`;
await db.exec(BOOT);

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
const sum = (await as(B, () => q(`select sum(unit_price*quantity)::bigint s, (select total_budget from budget_projects) b from budget_items`)))[0];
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


// =====================================================================
console.log('\n[2차] 기본 카테고리');
const one = async (uid, sql, p) => (await as(uid, () => q(sql, p)))[0];
ok('수입 카테고리 6개', (await one(A, `select count(*)::int n from transaction_categories where kind='income'`)).n === 6);
ok('지출 카테고리 14개', (await one(A, `select count(*)::int n from transaction_categories where kind='expense'`)).n === 14);
ok('일정 카테고리 15개', (await one(A, `select count(*)::int n from event_categories`)).n === 15);

console.log('\n[2차] 자산·부채 등록');
const asset = async (name, type, value, extra = {}) => (await one(A,
  `insert into assets(workspace_id,name,type,current_value,owner_id) values ($1,$2,$3,$4,$5) returning id`, [wsA, name, type, value, extra.owner ?? null])).id;
const bank = await asset('생활비 통장', '입출금통장', 5000000, { owner: A });
const saving = await asset('청년 적금', '적금', 0);
const isa = await asset('ISA', 'ISA', 0, { owner: B });
const loan = (await one(A, `insert into liabilities(workspace_id,name,type,original_amount,remaining_principal,rate) values ($1,'전세자금대출','전세자금대출',100000000,100000000,3.5) returning id`, [wsA])).id;
const val = async (id) => Number((await one(A, `select current_value v from assets where id=$1`, [id])).v);
const pr = async (id) => Number((await one(A, `select principal v from assets where id=$1`, [id])).v);
const rem = async () => Number((await one(A, `select remaining_principal v from liabilities where id=$1`, [loan])).v);
const cat = async (kind, name) => (await one(A, `select id from transaction_categories where kind=$1 and name=$2`, [kind, name])).id;
const save = (uid, p, ws = wsA) => as(uid, async () => (await q(`select public.save_transaction($1,$2) id`, [ws, JSON.stringify(p)]))[0].id);
ok('배우자도 자산이 보여요', (await as(B, () => q('select id from assets'))).length === 3);
ok('다른 집은 자산이 안 보여요', (await as(C, () => q('select id from assets'))).length === 0);

console.log('\n[2차] 거래와 잔액');
await save(A, { type: 'income', title: '11월 월급', amount: 3000000, category_id: await cat('income', '월급'), to_asset_id: bank, actor_id: A });
ok('월급 들어오면 통장 +3,000,000 → 8,000,000', await val(bank) === 8000000);
const lunch = await save(B, { type: 'expense', title: '점심', amount: 50000, category_id: await cat('expense', '식비'), from_asset_id: bank });
ok('지출하면 통장 −50,000', await val(bank) === 7950000);
await save(A, { type: 'transfer', title: '적금 옮기기', amount: 1000000, from_asset_id: bank, to_asset_id: saving });
ok('이체: 통장 −1,000,000 · 적금 +1,000,000', await val(bank) === 6950000 && await val(saving) === 1000000);
await save(A, { id: lunch, type: 'expense', title: '점심', amount: 70000, category_id: await cat('expense', '식비'), from_asset_id: bank });
ok('지출을 70,000으로 고치면 잔액도 다시 계산 (6,930,000)', await val(bank) === 6930000);
await as(A, () => q(`select public.delete_transaction($1)`, [lunch]));
ok('지출을 지우면 잔액이 되돌아가요 (7,000,000)', await val(bank) === 7000000);
await throws('수입에 지출 카테고리는 못 써요', async () => save(A, { type: 'income', title: 'x', amount: 1, category_id: await cat('expense', '식비') }), /카테고리/);
await throws('이체는 출금·입금 계좌가 모두 필요해요', () => save(A, { type: 'transfer', title: 'x', amount: 1, from_asset_id: bank }), /모두/);
await throws('같은 계좌끼리는 이체할 수 없어요', () => save(A, { type: 'transfer', title: 'x', amount: 1, from_asset_id: bank, to_asset_id: bank }), /같아요/);
await throws('금액 0원은 저장할 수 없어요', () => save(A, { type: 'expense', title: 'x', amount: 0 }), /check/);

console.log('\n[2차] 투자');
await save(A, { type: 'invest_buy', title: 'ISA 입금', amount: 2000000, from_asset_id: bank, to_asset_id: isa });
ok('투자 매수: 통장 −2,000,000, ISA 평가액·원금 +2,000,000', await val(bank) === 5000000 && await val(isa) === 2000000 && await pr(isa) === 2000000);
const valTx = await save(A, { type: 'valuation', title: 'ISA 평가 상승', amount: 300000, to_asset_id: isa });
ok('평가액 조정 +300,000은 원금을 바꾸지 않아요', await val(isa) === 2300000 && await pr(isa) === 2000000);
await save(A, { type: 'invest_sell', title: 'ISA 일부 매도', amount: 1150000, from_asset_id: isa, to_asset_id: bank });
ok(`투자 매도 1,150,000: 원금은 비율대로 1,000,000 감소 (남은 원금 ${await pr(isa)})`, await pr(isa) === 1000000 && await val(isa) === 1150000 && await val(bank) === 6150000);
await as(A, () => q(`select public.delete_transaction($1)`, [valTx]));
ok('평가액 조정을 지우면 평가액만 되돌아가요', await val(isa) === 850000);
await throws('투자 계좌가 아닌 통장에는 종목을 못 넣어요', () => as(A, () => q(`insert into asset_holdings(workspace_id,asset_id,name) values ($1,$2,'삼성전자')`, [wsA, bank])), /투자 계좌/);
await as(A, () => q(`insert into asset_holdings(workspace_id,asset_id,name,code,quantity,avg_price,current_price) values ($1,$2,'KODEX 200','069500',10,35000,36000)`, [wsA, isa]));
ok('ISA에 종목을 넣을 수 있어요', (await as(B, () => q('select id from asset_holdings'))).length === 1);

console.log('\n[2차] 대출');
await save(A, { type: 'loan_draw', title: '대출 추가 실행', amount: 10000000, liability_id: loan, to_asset_id: bank });
ok('대출 실행: 남은 원금 +10,000,000, 통장 +10,000,000', await rem() === 110000000 && await val(bank) === 16150000);
const rep = await as(A, async () => (await q(`select public.record_loan_payment($1,'2026-11-25',500000,300000,$2,$3,'11월') id`, [loan, bank, A]))[0].id);
ok('상환 기록: 원금 −500,000, 통장 −800,000', await rem() === 109500000 && await val(bank) === 15350000);
const repTx = await as(A, () => q(`select type, amount from transactions where repayment_id=$1 order by type`, [rep]));
ok('원금 상환과 이자 납부가 거래 2개로 나뉘어요', repTx.map(r => r.type).join() === 'interest,loan_principal');
ok('이자는 대출 이자 카테고리로 들어가요', (await one(A, `select c.name from transactions t join transaction_categories c on c.id=t.category_id where t.repayment_id=$1 and t.type='interest'`, [rep])).name === '대출 이자');
const repTxId = (await one(A, `select id from transactions where repayment_id=$1 limit 1`, [rep])).id;
await throws('상환으로 만든 거래는 수입·지출에서 지울 수 없어요', () => as(A, () => q(`select public.delete_transaction($1)`, [repTxId])), /상환/);
await throws('남은 원금보다 많이 갚을 수 없어요 (전부 취소)', () => as(A, () => q(`select public.record_loan_payment($1,'2026-11-26',999999999,0,$2)`, [loan, bank])), /원금/);
ok('실패한 상환 뒤에도 잔액 그대로', await rem() === 109500000 && await val(bank) === 15350000 && (await one(A, `select count(*)::int n from loan_repayments`)).n === 1);
await as(B, () => q(`select public.delete_loan_payment($1)`, [rep]));
ok('상환 기록을 지우면 원금·통장·거래가 모두 되돌아가요', await rem() === 110000000 && await val(bank) === 16150000 && (await one(A, `select count(*)::int n from transactions where repayment_id is not null`)).n === 0);

console.log('\n[2차] 예산 항목 연결 · 환불');
const item = (await one(A, `select id from budget_items where name like '%냉장고%'`)).id;
await as(A, () => q(`update budget_items set status='decided' where id=$1`, [item]));
const pay = await save(A, { type: 'expense', title: '냉장고 결제', amount: 2560700, category_id: await cat('expense', '신혼집 구매'), from_asset_id: bank, budget_item_id: item });
ok('예산 항목과 연결하면 그 항목이 구매 완료가 돼요', (await one(A, `select status from budget_items where id=$1`, [item])).status === 'purchased');
await throws('같은 예산 항목에 결제를 두 번 연결할 수 없어요', () => save(A, { type: 'expense', title: '중복', amount: 1, budget_item_id: item }), /이미 연결/);
await save(A, { type: 'refund', title: '냉장고 부분 환불', amount: 100000, refund_of: pay, to_asset_id: bank, category_id: await cat('expense', '신혼집 구매') });
ok('환불은 통장으로 다시 들어와요', await val(bank) === 16150000 - 2560700 + 100000);

console.log('\n[2차] 보안');
await throws('거래 표에 직접 넣을 수 없어요 (함수로만)', () => as(A, () => q(`insert into transactions(workspace_id,type,title,amount) values ($1,'income','몰래',1)`, [wsA])), /row-level security|permission/);
await throws('잔액 장부를 직접 고칠 수 없어요', () => as(A, () => q(`insert into transaction_entries(workspace_id,transaction_id,asset_id,value_delta) values ($1,$2,$3,1)`, [wsA, pay, bank])), /row-level security|permission/);
ok('다른 집은 거래가 안 보여요', (await as(C, () => q('select id from transactions'))).length === 0);
await throws('다른 집 공간에 거래를 넣을 수 없어요', () => save(C, { type: 'income', title: 'x', amount: 1 }), /권한/);
const cBank = (await one(C, `insert into assets(workspace_id,name,type,current_value) values ($1,'C통장','입출금통장',100) returning id`, [wsC])).id;
await throws('다른 집 자산으로 거래를 만들 수 없어요', () => save(A, { type: 'expense', title: 'x', amount: 1, from_asset_id: cBank }), /자산/);
ok('그 시도로 다른 집 통장은 바뀌지 않아요', Number((await one(C, `select current_value v from assets where id=$1`, [cBank])).v) === 100);
await throws('다른 집이 우리 거래를 지울 수 없어요', () => as(C, () => q(`select public.delete_transaction($1)`, [pay])), /찾을 수 없/);
await throws('거래가 있는 자산은 삭제할 수 없어요', () => as(A, () => q(`delete from assets where id=$1`, [bank])), /foreign key|violates/);

console.log('\n[2차] 공유 캘린더');
const ecat = (await one(B, `select id from event_categories where name='가전·가구 배송'`)).id;
await as(B, () => q(`insert into calendar_events(workspace_id,title,starts_at,ends_at,all_day,category_id) values ($1,'냉장고 배송','2026-12-05','2026-12-05',true,$2)`, [wsA, ecat]));
ok('배우자가 등록한 일정이 나에게도 보여요', (await as(A, () => q('select title from calendar_events'))).map(r => r.title).join() === '냉장고 배송');
ok('다른 집은 일정이 안 보여요', (await as(C, () => q('select id from calendar_events'))).length === 0);
await throws('다른 집 일정 카테고리는 쓸 수 없어요', () => as(C, () => q(`insert into calendar_events(workspace_id,title,starts_at,ends_at,category_id) values ($1,'x',now(),now(),$2)`, [wsC, ecat])), /카테고리/);
await throws('끝나는 시간이 시작보다 빠를 수 없어요', () => as(A, () => q(`insert into calendar_events(workspace_id,title,starts_at,ends_at) values ($1,'x','2026-12-05','2026-12-04')`, [wsA])), /check/);
ok('캘린더 자동 표시 설정을 바꿀 수 있어요', (await as(B, () => q(`update workspaces set calendar_sync = calendar_sync || '{"loan":false}' where id=$1 returning calendar_sync`, [wsA])))[0].calendar_sync.loan === false);


console.log('\n[보완] 빈 공간에서 초대 코드로 옮겨 가기');
const D = '44444444-4444-4444-4444-444444444444', E = '55555555-5555-5555-5555-555555555555';
const wsD = await as(D, async () => (await q(`select public.create_workspace('우리집','디') id`))[0].id);
const wsE = await as(E, async () => (await q(`select public.create_workspace('이집','이') id`))[0].id);
const codeD = await as(D, async () => (await q(`select public.create_invite($1) c`, [wsD]))[0].c);
await as(C, () => q(`insert into budget_items(workspace_id,category_id,name) values ($1,$2,'C의 물건')`, [wsC, catC]));
await throws('데이터가 있는 공간에서는 옮길 수 없어요', () => as(C, () => q(`select public.join_workspace($1,'씨')`, [codeD])), /적어 둔 내용/);
ok('실패한 뒤에도 C의 공간과 데이터 그대로', (await as(C, () => q('select id from budget_items'))).length === 1);
const moved = await as(E, async () => (await q(`select public.join_workspace($1,'') id`, [codeD]))[0].id);
ok('빈 공간에 혼자 있던 사람은 초대 코드로 옮겨 가요', moved === wsD);
ok('옮긴 뒤 원래 빈 공간은 지워져요', (await q(`select id from workspaces where id=$1`, [wsE])).length === 0);
ok('이름 칸을 비우면 원래 쓰던 이름을 그대로 써요', (await as(D, () => q(`select display_name n from workspace_members where user_id=$1`, [E])))[0].n === '이');
ok('옮겨 온 사람에게 그 집 분야가 보여요', (await as(E, () => q('select id from budget_categories'))).length === 4);

console.log('\n[3차-1] 자산 기록 · 저축 목표 · 예산 변경 이력');
await as(A, () => q(`insert into asset_snapshots(workspace_id,snapshot_on,total_assets,total_debt,net_worth) values ($1,'2026-10-31',100,40,60)`, [wsA]));
ok('배우자도 자산 기록이 보여요', (await as(B, () => q('select id from asset_snapshots'))).length === 1);
ok('다른 집은 자산 기록이 안 보여요', (await as(C, () => q('select id from asset_snapshots'))).length === 0);
await throws('같은 날 기록은 하나만', () => as(B, () => q(`insert into asset_snapshots(workspace_id,snapshot_on,total_assets,total_debt,net_worth) values ($1,'2026-10-31',1,0,1)`, [wsA])), /duplicate|unique/);
await throws('순자산 = 총자산 − 총부채가 아니면 거절', () => as(A, () => q(`insert into asset_snapshots(workspace_id,snapshot_on,total_assets,total_debt,net_worth) values ($1,'2026-11-01',100,40,99)`, [wsA])), /check/);
const goal = (await one(A, `insert into savings_goals(workspace_id,name,target_amount) values ($1,'비상금',10000000) returning id`, [wsA])).id;
await as(B, () => q(`insert into goal_allocations(workspace_id,goal_id,asset_id) values ($1,$2,$3)`, [wsA, goal, saving]));
ok('배우자가 목표에 자산을 연결할 수 있어요', (await as(A, () => q('select id from goal_allocations'))).length === 1);
await throws('다른 집 자산은 목표에 연결할 수 없어요', () => as(A, () => q(`insert into goal_allocations(workspace_id,goal_id,asset_id) values ($1,$2,$3)`, [wsA, goal, cBank])), /찾을 수 없/);
await throws('목표 금액 0원은 안 돼요', () => as(A, () => q(`insert into savings_goals(workspace_id,name,target_amount) values ($1,'x',0)`, [wsA])), /check/);
ok('다른 집은 목표가 안 보여요', (await as(C, () => q('select id from savings_goals'))).length === 0);
await as(A, () => q(`update budget_projects set total_budget = 30000000 where workspace_id=$1`, [wsA]));
const adj = await as(B, () => q(`select old_total, new_total, project_id from budget_adjustments order by changed_at desc limit 1`));
ok('총 예산을 바꾸면 이력이 자동으로 남아요 (29,000,000 → 30,000,000)', Number(adj[0]?.old_total) === 29000000 && Number(adj[0]?.new_total) === 30000000 && !!adj[0]?.project_id);
await throws('예산 변경 이력은 직접 쓸 수 없어요', () => as(A, () => q(`insert into budget_adjustments(workspace_id,old_total,new_total) values ($1,1,2)`, [wsA])), /row-level security|permission/);
ok('다른 집은 예산 변경 이력이 안 보여요', (await as(C, () => q('select id from budget_adjustments'))).length === 0);
await as(A, () => q(`update workspaces set snapshot_day = 25 where id=$1`, [wsA]));
await throws('자동 기록일은 1~28일', () => as(A, () => q(`update workspaces set snapshot_day = 31 where id=$1`, [wsA])), /check/);

console.log('\n[4차] 예산 프로젝트');
const homeP = (await one(A, `select id, name, total_budget from budget_projects where workspace_id=$1`, [wsA]));
ok('처음엔 신혼집 프로젝트 하나', homeP.name === '신혼집');
ok('기존 분야는 모두 신혼집 프로젝트에 들어가요', (await one(A, `select count(*)::int n from budget_categories where project_id is distinct from $1`, [homeP.id])).n === 0);
const moveP = (await one(B, `select public.create_project($1,'이사','move',5000000,'2027-03-01') id`, [wsA])).id;
ok('배우자가 이사 프로젝트를 만들 수 있어요', !!moveP);
ok('이사 프로젝트에는 이사용 기본 분야가 생겨요', (await as(A, () => q(`select name from budget_categories where project_id=$1 order by sort_order`, [moveP]))).map(r => r.name).join() === '이사 업체,입주 청소,가구·가전,수리·시공,기타');
await as(A, () => q(`insert into budget_categories(workspace_id,project_id,name) values ($1,$2,'가전')`, [wsA, moveP]));
ok('다른 프로젝트에는 같은 분야 이름(가전)을 또 쓸 수 있어요', (await one(A, `select count(*)::int n from budget_categories where name='가전'`)).n === 2);
await throws('같은 프로젝트에는 같은 분야 이름을 못 써요', () => as(A, () => q(`insert into budget_categories(workspace_id,project_id,name) values ($1,$2,'가전')`, [wsA, moveP])), /duplicate|unique/);
await throws('같은 이름의 프로젝트는 못 만들어요', () => as(A, () => q(`select public.create_project($1,'이사')`, [wsA])), /같은 이름/);
await throws('다른 집에 프로젝트를 만들 수 없어요', () => as(C, () => q(`select public.create_project($1,'몰래')`, [wsA])), /권한/);
const cP = (await one(C, `select id from budget_projects where workspace_id=$1`, [wsC])).id;
await throws('다른 집 프로젝트에 분야를 붙일 수 없어요', () => as(A, () => q(`insert into budget_categories(workspace_id,project_id,name) values ($1,$2,'x')`, [wsA, cP])), /프로젝트/);
ok('다른 집은 우리 프로젝트가 안 보여요', (await as(C, () => q(`select id from budget_projects where workspace_id=$1`, [wsA]))).length === 0);
const noProj = (await one(A, `insert into budget_categories(workspace_id,name) values ($1,'예전 앱 분야') returning project_id`, [wsA])).project_id;
ok('프로젝트 없이 만든 분야는 첫 프로젝트(신혼집)로 들어가요', noProj === homeP.id);
const moveCat = (await one(A, `select id from budget_categories where project_id=$1 and name='이사 업체'`, [moveP])).id;
await as(A, () => q(`insert into budget_items(workspace_id,category_id,name,unit_price) values ($1,$2,'포장이사',1200000)`, [wsA, moveCat]));
await throws('항목이 남은 프로젝트는 지울 수 없어요', () => as(A, () => q(`select public.delete_project($1)`, [moveP])), /항목이 남아/);
const restored = await as(A, async () => (await q(`select public.restore_project($1,$2) r`, [moveP, JSON.stringify({ version: 1, budget: { total: 7000000 }, categories: [{ name: '이사 업체' }], items: [{ category: '이사 업체', name: '반포장', unit_price: 800000 }] })]))[0].r);
ok('프로젝트 하나만 복원해요 (다른 프로젝트 항목은 그대로)', restored.items === 1 && (await one(A, `select count(*)::int n from budget_items i join budget_categories c on c.id=i.category_id where c.project_id=$1`, [homeP.id])).n === backup.items.length);
ok('복원하면 그 프로젝트 예산이 바뀌어요', Number((await one(A, `select total_budget t from budget_projects where id=$1`, [moveP])).t) === 7000000);
await as(A, () => q(`delete from budget_items where category_id in (select id from budget_categories where project_id=$1)`, [moveP]));
await as(A, () => q(`select public.delete_project($1)`, [moveP]));
ok('빈 프로젝트는 분야와 함께 지워져요', (await one(A, `select count(*)::int n from budget_categories where project_id=$1`, [moveP])).n === 0);
const F = '66666666-6666-6666-6666-666666666666';
const wsF = await as(F, async () => (await q(`select public.create_workspace('빈집','에프') id`))[0].id);
const fP = (await one(F, `select id from budget_projects where workspace_id=$1`, [wsF])).id;
ok('새로 만든 우리집에도 신혼집 프로젝트가 생겨요', !!fP);
await throws('마지막 프로젝트는 지울 수 없어요', () => as(F, () => q(`select public.delete_project($1)`, [fP])), /마지막/);

console.log('\n[4차] 일정 체크리스트');
const ev = (await one(A, `select id from calendar_events where title='냉장고 배송'`)).id;
const ck = (await one(A, `insert into event_checklist_items(workspace_id,event_id,text,sort_order) values ($1,$2,'설치 공간 비우기',1) returning id, done_by`, [wsA, ev]));
ok('일정에 체크리스트를 붙일 수 있어요', !!ck.id && ck.done_by == null);
const ck2 = await one(B, `update event_checklist_items set done=true where id=$1 returning done_by, done_at`, [ck.id]);
ok('배우자가 체크하면 누가·언제 했는지 남아요', ck2.done_by === B && !!ck2.done_at);
ok('체크를 풀면 기록도 지워져요', (await one(A, `update event_checklist_items set done=false where id=$1 returning done_by`, [ck.id])).done_by == null);
ok('다른 집은 체크리스트가 안 보여요', (await as(C, () => q('select id from event_checklist_items'))).length === 0);
const evC = (await one(C, `insert into calendar_events(workspace_id,title,starts_at,ends_at) values ($1,'C 일정',now(),now()) returning id`, [wsC])).id;
await throws('다른 집 일정에는 체크리스트를 못 붙여요', () => as(A, () => q(`insert into event_checklist_items(workspace_id,event_id,text) values ($1,$2,'x')`, [wsA, evC])), /일정을 찾을 수/);
await as(A, () => q(`insert into event_checklist_items(workspace_id,event_id,text,sort_order,done) values ($1,$2,'콘센트 확인',2,true)`, [wsA, ev]));

console.log('\n[4차] 일정 알림 · 공유');
const before4 = (await one(B, `select count(*)::int n from notifications`)).n;
await as(A, () => q(`insert into calendar_events(workspace_id,title,starts_at,ends_at,all_day,attendee,attendee_id) values ($1,'치과','2026-12-20T05:00:00Z','2026-12-20T06:00:00Z',false,'owner',$2)`, [wsA, A]));
const nB = await as(B, () => q(`select kind, actor_id, payload, read_at from notifications order by created_at desc`));
ok('A가 일정을 만들면 B에게 알림이 가요', nB.length === before4 + 1 && nB[0].kind === 'event_created' && nB[0].actor_id === A);
ok('알림에 일정 내용(제목·시간·개인 일정)이 담겨요', nB[0].payload.title === '치과' && nB[0].payload.all_day === false && nB[0].payload.attendee_id === A);
ok('만든 사람 자신에게는 알림이 가지 않아요', (await as(A, () => q(`select id from notifications where payload->>'title'='치과'`))).length === 0);
ok('다른 집 사람은 알림을 못 봐요', (await as(C, () => q(`select id from notifications where workspace_id=$1`, [wsA]))).length === 0);
const sent = (await one(A, `select public.share_event($1,'배송 기사님 오후에 온대') n`, [ev])).n;
const shared = await one(B, `select kind, message, payload from notifications where kind='event_shared' order by created_at desc limit 1`);
ok('공유하면 상대에게 한마디와 함께 알림이 가요', sent === 1 && shared.message === '배송 기사님 오후에 온대');
ok('공유 알림에 체크리스트 내용도 담겨요', shared.payload.checklist.length === 2 && shared.payload.checklist[1].text === '콘센트 확인' && shared.payload.checklist[1].done === true);
await throws('혼자인 집에서는 공유할 사람이 없다고 알려 줘요', () => as(C, () => q(`select public.share_event($1,'')`, [evC])), /함께 쓰는 사람/);
await throws('다른 집 일정은 공유할 수 없어요', () => as(C, () => q(`select public.share_event($1,'')`, [ev])), /찾을 수 없/);
await throws('알림을 직접 만들 수는 없어요', () => as(A, () => q(`insert into notifications(workspace_id,recipient_id,kind) values ($1,$2,'event_shared')`, [wsA, B])), /permission|row-level/);
ok('받은 사람은 읽음 표시를 할 수 있어요', (await as(B, () => q(`update notifications set read_at=now() where read_at is null returning id`))).length >= 2);
await throws('알림 내용은 고칠 수 없어요', () => as(B, () => q(`update notifications set message='조작'`)), /permission/);
ok('남의 알림은 읽음 표시할 수 없어요', (await as(A, () => q(`update notifications set read_at=now() where recipient_id=$1 returning id`, [B]))).length === 0);
await as(A, () => q(`delete from calendar_events where id=$1`, [ev]));
ok('일정을 지워도 받은 알림 내용은 남아요', (await as(B, () => q(`select payload->>'title' t, event_id from notifications where kind='event_shared'`)))[0].event_id == null);
ok('일정을 지우면 체크리스트도 함께 지워져요', (await as(A, () => q('select id from event_checklist_items'))).length === 0);

// 이미 쓰던 DB(1~3차 + 데이터)에 4차를 올렸을 때
console.log('\n[4차] 기존 데이터가 있는 DB에 올리기');
{
  const db2 = new PGlite();
  await db2.exec(BOOT);
  const files = readdirSync(migDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files.slice(0, 4)) await db2.exec(readFileSync(join(migDir, f), 'utf8'));
  await db2.exec(`select set_config('request.jwt.claim.sub', '${A}', false); set role authenticated;`);
  const w = (await db2.query(`select public.create_workspace('우리집','승미') id`)).rows[0].id;
  await db2.query(`update budget_settings set total_budget=29000000 where workspace_id=$1`, [w]);
  const cat0 = (await db2.query(`select id from budget_categories where name='가전'`)).rows[0].id;
  await db2.query(`insert into budget_items(workspace_id,category_id,name,unit_price) values ($1,$2,'냉장고',2560700)`, [w, cat0]);
  await db2.exec('reset role;');
  const sql5 = readFileSync(join(migDir, files[4]), 'utf8');
  await db2.exec(sql5); await db2.exec(sql5);
  const p = (await db2.query(`select id, name, total_budget from budget_projects where workspace_id=$1`, [w])).rows;
  ok('기존 우리집에 신혼집 프로젝트가 하나 생겨요 (두 번 실행해도 하나)', p.length === 1 && p[0].name === '신혼집');
  ok('기존 총 예산 29,000,000원이 프로젝트 예산으로 옮겨져요', Number(p[0].total_budget) === 29000000);
  ok('기존 분야 4개·항목이 그 프로젝트 안에 그대로 있어요', (await db2.query(`select count(*)::int n from budget_categories where project_id=$1`, [p[0].id])).rows[0].n === 4
    && (await db2.query(`select count(*)::int n from budget_items`)).rows[0].n === 1);
}
console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
