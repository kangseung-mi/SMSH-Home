// 2차 화면 테스트: 가짜 Supabase(npm run dev:mock)로 띄운 앱을 실제 브라우저로 눌러 봐요.
import { chromium } from 'playwright';
const URL = process.env.APP_URL || 'http://localhost:5199';
const out = process.argv[2] || '.';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch()).catch(() => chromium.launch({ channel: 'chrome' }));
const errors = [];
let bad = 0;
const check = (name, cond) => { console.log(cond ? '  ✓' : '  ✗', name); if (!cond) bad++; };
const num = (s) => Number(String(s).replace(/[^\d-]/g, ''));
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|Failed to load resource/i.test(m.text())) errors.push(`${label}: ${m.text()}`); });
  const go = async (path) => { await page.goto(URL + path); };
  const stat = async (name) => num(await page.locator('.stat', { hasText: name }).first().locator('.v').textContent());
  console.log(`\n[${label} ${viewport.width}px]`);

  // ---------- 홈 ----------
  await go('/'); await page.waitForSelector('.dash');
  check('홈: 부부 전체 자산 카드에 순자산', /순자산/.test(await page.textContent('.card:has-text("부부 전체 자산")')));
  check('홈: 이번 달 수입 3,800,000', (await page.textContent('.card:has-text("이번 달 수입·지출")')).includes('3,800,000'));
  check('홈: 다가오는 일정에 입주 청소', (await page.textContent('.card:has-text("다가오는 일정")')).includes('입주 청소'));
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p2-${label}-home.png`, fullPage: true });

  // ---------- 수입·지출 ----------
  await go('/cashflow'); await page.waitForSelector('.quick');
  await page.waitForSelector('.item.tx');
  check('수입 3,800,000 (이체·저축 제외)', await stat('수입') === 3800000);
  check('지출 236,400 (환불 32,000 차감)', await stat('지출') === 236400);
  check('저축·투자 납입 700,000 (이체 500,000은 제외)', await stat('저축·투자') === 700000);
  await page.fill('#quick-amount', '12000');
  check('빠른 입력 금액에 쉼표', (await page.inputValue('#quick-amount')) === '12,000');
  await page.selectOption('#quick-cat', { label: '식비' });
  await page.fill('#quick-title', '점심');
  await page.click('.quick-form button:has-text("기록")');
  await page.waitForSelector('.item.tx:has-text("점심")');
  await page.waitForTimeout(300);
  check('빠른 입력하면 지출 248,400', await stat('지출') === 248400);
  // 자세히 기록: 이체
  await page.click('text=이체·저축·투자 등 자세히 기록');
  await page.click('.sheet .seg button:has-text("계좌 간 이체")');
  await page.fill('#tx-amount', '100000');
  await page.click('.sheet button.primary:has-text("기록")');
  check('이체는 출금·입금 계좌 없이 저장되지 않아요', await page.isVisible('.sheet'));
  await page.selectOption('#tx-from', { index: 1 });
  await page.selectOption('#tx-to', { index: 2 });
  await page.screenshot({ path: `${out}/p2-${label}-tx-sheet.png` });
  await page.click('.sheet button.primary:has-text("기록")');
  await page.waitForSelector('.sheet', { state: 'detached' });
  await page.waitForTimeout(300);
  check('이체를 기록해도 수입·지출은 그대로', await stat('수입') === 3800000 && await stat('지출') === 248400);
  // 수정
  await page.locator('.item.tx', { hasText: '마트 장보기' }).locator('.item-open').click();
  await page.fill('#tx-amount', '90000');
  await page.click('.sheet button.primary:has-text("저장")');
  await page.waitForSelector('.sheet', { state: 'detached' }); await page.waitForTimeout(300);
  check('지출을 고치면 합계 다시 계산 (252,000)', await stat('지출') === 252000);
  // 삭제
  await page.locator('.item.tx', { hasText: '점심' }).locator('.item-open').click();
  await page.click('.sheet button:has-text("삭제")'); await page.click('.sheet button:has-text("정말 삭제")');
  await page.waitForTimeout(400);
  check('삭제하면 목록·합계에서 빠져요 (240,000)', await stat('지출') === 240000 && (await page.locator('.item.tx:has-text("점심")').count()) === 0);
  // 사람 필터
  await page.click('.chips button:has-text("공동")');
  check('공동 필터: 공동 거래만 (수입 0)', await stat('수입') === 0);
  await page.click('.chips button:has-text("전체")');
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p2-${label}-cashflow.png`, fullPage: true });

  // ---------- 자산 ----------
  await go('/assets'); await page.waitForSelector('.assets .summary');
  const total0 = await stat('총자산');
  check('총부채 148,500,000', await stat('총부채') === 148500000);
  check('순자산 = 총자산 − 총부채', await stat('순자산') === total0 - 148500000);
  check('ISA = 예수금 + 종목(KODEX·Apple 환율 반영)', num(await page.locator('.item', { hasText: 'ISA 계좌' }).locator('.item-price').textContent()) === 150000 + 50 * 37150 + Math.round(5 * 228 * 1390));
  check('오래된 평가에 표시', await page.locator('.item', { hasText: 'ISA 계좌' }).locator('.warn-tag').count() === 1);
  check('금 10돈 × 520,000 = 5,200,000', num(await page.locator('.item', { hasText: '금 10돈' }).locator('.item-price').textContent()) === 5200000);
  await page.click('button:has-text("자산 추가")');
  await page.selectOption('#asset-type', '예금');
  await page.fill('#asset-name', '비상금 예금');
  await page.fill('#asset-value', '1000000');
  await page.screenshot({ path: `${out}/p2-${label}-asset-sheet.png` });
  await page.click('.sheet button.primary:has-text("추가")');
  await page.waitForSelector('.item:has-text("비상금 예금")'); await page.waitForTimeout(300);
  check('자산을 추가하면 총자산 +1,000,000', await stat('총자산') === total0 + 1000000);
  await page.locator('.item', { hasText: 'ISA 계좌' }).locator('.item-open').click();
  check('ISA 수정 창에 종목 2개', (await page.locator('.sheet .holding').count()) === 2);
  await page.click('.sheet button:has-text("취소")');
  await page.click('.chips button:has-text("공동")');
  check('공동 필터: 공동 자산만 (생활비 통장 숨김)', (await page.locator('.item:has-text("생활비 통장")').count()) === 0 && (await page.locator('.item:has-text("청년도약계좌")').count()) === 1);
  await page.click('.chips button:has-text("전체")');
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p2-${label}-assets.png`, fullPage: true });
  // 부채
  await page.click('[role=tab]:has-text("부채")');
  await page.locator('.item', { hasText: '버팀목' }).locator('.item-open').click();
  await page.click('.sheet [role=tab]:has-text("상환 예정")');
  check('상환 예정표가 보여요', (await page.locator('.sched tbody tr').count()) > 10);
  await page.screenshot({ path: `${out}/p2-${label}-loan-plan.png` });
  await page.click('.sheet [role=tab]:has-text("상환 기록")');
  await page.fill('#rep-principal', '1000000'); await page.fill('#rep-interest', '300000');
  await page.click('.repay-form button.primary');
  await page.waitForSelector('.sheet .item:has-text("원금 1,000,000원")');
  check('상환 기록하면 남은 원금 147,500,000', (await page.textContent('.sheet .room-head')).includes('147,500,000'));
  await page.click('.sheet .icon-btn[aria-label="닫기"]');
  check('목록의 남은 원금도 바뀌어요', num(await page.locator('.item', { hasText: '버팀목' }).locator('.item-price').textContent()) === 147500000);

  // ---------- 캘린더 ----------
  await go('/calendar'); await page.waitForSelector('.month-grid');
  check('월간 캘린더 6주 이하', (await page.locator('.cell').count()) <= 42 && (await page.locator('.cell').count()) >= 28);
  const t = new Date(); const d2 = new Date(t); d2.setDate(t.getDate() + 2);
  const d2s = `${d2.getMonth() + 1}월 ${d2.getDate()}일`;
  if (d2.getMonth() !== t.getMonth()) await page.click('button[aria-label="다음 달"]');
  await page.locator(`.cell-hit[aria-label^="${d2s}"]`).click();
  check('날짜를 누르면 아래에 그날 일정 (입주 청소)', (await page.textContent('.day-panel')).includes('입주 청소'));
  if (d2.getMonth() !== t.getMonth()) await page.click('button:has-text("오늘")');
  const hasAuto = (await page.locator('.ev-bar.auto, .dots i.auto').count()) > 0;
  check('자동 표시(적금 납입·대출 상환)가 보여요', hasAuto);
  await page.click('.cal-actions button:has-text("일정")');
  await page.fill('#ev-title', '가구 조립');
  await page.selectOption('#ev-cat', { label: '설치 및 시공' });
  await page.screenshot({ path: `${out}/p2-${label}-event-sheet.png` });
  await page.click('.sheet button.primary:has-text("추가")');
  await page.waitForSelector('.sheet', { state: 'detached' }); await page.waitForTimeout(300);
  check('일정을 추가하면 오늘 칸 아래 목록에 보여요', (await page.textContent('.day-panel')).includes('가구 조립'));
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p2-${label}-calendar.png`, fullPage: true });
  await page.click('.seg button:has-text("주간")');
  check('주간 보기 7일', (await page.locator('.week-day').count()) === 7);
  await page.click('.seg button:has-text("목록")');
  check('목록 보기에 일정이 날짜별로', (await page.locator('.calendar .room').count()) > 0);
  await page.screenshot({ path: `${out}/p2-${label}-calendar-list.png`, fullPage: true });
  await page.click('.seg button:has-text("월간")');
  await page.click('text=자동 표시 설정');
  check('자동 표시 설정 6개', (await page.locator('.toggle-list li').count()) === 6);
  await page.click('#sync-loan');
  await page.click('.sheet button:has-text("완료")');
  await page.waitForTimeout(200);
  check('대출 상환 자동 표시를 끄면 사라져요', (await page.locator('.ev-bar.auto:has-text("대출 상환"), .day-panel :text("대출 상환 ·")').count()) === 0);

  // ---------- 설정 ----------
  await go('/settings'); await page.waitForSelector('.settings');
  check('설정에 지출 카테고리 14개', (await page.locator('.tag-manager:has(h3:text("지출")) .tag-edit').count()) === 14);
  check('설정에 일정 카테고리 15개', (await page.locator('.set-sec:has(h2:text("일정 카테고리")) .tag-edit').count()) === 15);
  check('가로 스크롤 없음', await noHScroll(page));
  await ctx.close();
}

await run('pc', { width: 1280, height: 860 });
await run('mobile', { width: 390, height: 844 });
const dctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', timezoneId: 'Asia/Seoul' });
const dp = await dctx.newPage(); await dp.goto(URL + '/calendar'); await dp.waitForSelector('.month-grid');
await dp.screenshot({ path: `${out}/p2-mobile-calendar-dark.png` });
await browser.close();
console.log(errors.length ? `\n콘솔 오류:\n${errors.join('\n')}` : '\n콘솔 오류 없음');
console.log(bad ? `\n${bad}개 실패` : '\n2차 화면 테스트 모두 통과');
process.exit(bad || errors.length ? 1 : 0);
