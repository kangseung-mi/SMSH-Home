// 가짜 Supabase로 띄운 앱(npm run dev:mock)을 실제 브라우저로 눌러 보며 확인해요.
import { chromium } from 'playwright';
const URL = process.env.APP_URL || 'http://localhost:5199';
const out = process.argv[2] || '.';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch()).catch(() => chromium.launch({ channel: 'chrome' }));
const errors = [];
let bad = 0;
const check = (name, cond) => { console.log(cond ? '  ✓' : '  ✗', name); if (!cond) bad++; };

async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'ko-KR' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|Failed to load resource/i.test(m.text())) errors.push(`${label}: ${m.text()}`); });
  console.log(`\n[${label} ${viewport.width}px]`);

  await page.goto(URL); await page.waitForSelector('.dash');
  check('홈 대시보드가 떠요 (예산 프로젝트 카드)', await page.isVisible('text=예산 프로젝트'));
  check('홈 예산 합계 15,965,372원', (await page.textContent('.card.wide')).includes('15,965,372'));
  const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('가로 스크롤 없음', noScroll);
  await page.screenshot({ path: `${out}/${label}-home.png`, fullPage: true });

  // 금액 숨기기
  await page.locator('button[aria-label="금액 숨기기"]:visible').first().click();
  check('금액 숨기기를 누르면 금액이 가려져요', !(await page.textContent('.card.wide')).includes('15,965,372'));
  await page.screenshot({ path: `${out}/${label}-home-hidden.png` });
  await page.locator('button[aria-label="금액 보이기"]:visible').first().click();

  // 예산 관리
  await page.locator(label === 'pc' ? '.sidebar >> text=예산 관리' : '.bottombar >> text=예산').click();
  await page.waitForSelector('.project-card');
  check('예산 관리: 프로젝트 목록에 신혼집 1개', (await page.locator('.project-card').count()) === 1 && (await page.textContent('.project-card')).includes('신혼집'));
  await page.click('.project-card:has-text("신혼집")');
  await page.waitForSelector('.groups');
  check('예산 하위 메뉴: 전체·가구·가전·생활용품·시공', (await page.textContent('.subnav')).replace(/\s|\d/g, '') === '전체가구가전생활용품시공');
  check('전체 탭: 분야 요약 카드 4개', (await page.locator('.cat-card').count()) === 4);
  check('전체 탭: 항목이 한 번만 보여요 (17줄)', (await page.locator('.item').count()) === 17);
  check('최종 합계 15,965,372원', (await page.textContent('.totals .grand')).includes('15,965,372'));
  check('가전 할인 −850,000원 표시', (await page.textContent('.totals .calc')).includes('850,000'));
  check('줄마다 수정·삭제 버튼이 없어요', (await page.locator('.item button:has-text("삭제")').count()) === 0);
  check('가로 스크롤 없음', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.screenshot({ path: `${out}/${label}-budget.png`, fullPage: true });

  // 항목 추가
  await page.click('text=항목 추가');
  await page.fill('#item-name', '테스트 러그');
  await page.selectOption('#item-cat', { label: '생활용품' });
  await page.selectOption('#item-room', '거실');
  await page.fill('#item-price', '129000');
  check('가격 입력에 쉼표가 붙어요', (await page.inputValue('#item-price')) === '129,000');
  await page.click('.sheet button:has-text("추가")');
  await page.waitForSelector('.item:has-text("테스트 러그")');
  await page.waitForTimeout(400);
  check('추가하면 목록과 합계에 반영돼요', (await page.textContent('.totals .grand')).includes('16,094,372'));

  // 상태 바꾸기
  const row = page.locator('.item', { hasText: '테스트 러그' });
  await row.locator('.pill').click();
  await page.waitForTimeout(200);
  check('상태를 누르면 고민 중 → 결정', (await row.locator('.pill').textContent()) === '결정');

  // 상태별 보기
  await page.click('.seg button:has-text("상태별")');
  const heads = (await page.locator('.room-head h3').allTextContents()).map((t) => t.replace(/\s*\d+$/, ''));
  check(`상태별 보기: ${heads.join(', ')}`, heads.join() === '고민 중,결정,구매 완료');
  await page.screenshot({ path: `${out}/${label}-budget-status.png` });
  await page.click('.seg button:has-text("공간별")');

  // 줄을 누르면 수정 창, 삭제는 그 안에서
  await page.locator('.item', { hasText: '테스트 러그' }).locator('.item-open').click();
  check('줄을 누르면 수정 창이 열려요', (await page.inputValue('#item-name')) === '테스트 러그');
  await page.screenshot({ path: `${out}/${label}-edit.png` });
  await page.click('.sheet button:has-text("삭제")');
  await page.click('.sheet button:has-text("정말 삭제")');
  await page.waitForTimeout(400);
  check('수정 창에서 삭제하면 지워져요', (await page.locator('.item:has-text("테스트 러그")').count()) === 0);

  // 분야 탭과 할인
  await page.click('.cat-card:has-text("가전")');
  await page.waitForSelector('.summary[aria-label="가전 요약"]');
  check('요약 카드를 누르면 그 분야 탭으로 가요 (4줄)', (await page.locator('.item').count()) === 4);
  check('가전: 할인 칸이 열려 있어요 (850,000)', (await page.inputValue('#disc-amt-' + (await page.locator('[id^=disc-amt-]').getAttribute('id')).slice(9))) === '850,000');
  await page.click('.subnav >> text=시공');
  check('시공: 할인이 없으면 링크 한 줄만', await page.isVisible('text=시공 전체 할인 추가') && (await page.locator('.disc-box').count()) === 0);
  await page.screenshot({ path: `${out}/${label}-budget-cat.png`, fullPage: true });

  // 준비 중 메뉴
  await page.locator(label === 'pc' ? '.sidebar >> text=캘린더' : '.bottombar >> text=일정').click();
  await page.waitForSelector('.month-grid');
  check('캘린더 메뉴가 열려요', await page.isVisible('.month-grid'));

  // 설정
  if (label === 'pc') await page.click('.sidebar >> text=설정'); else await page.click('.topbar a[aria-label="설정"]');
  await page.waitForSelector('.settings');
  if (await page.isVisible('text=배우자 초대 코드 만들기')) await page.click('text=배우자 초대 코드 만들기');
  await page.waitForSelector('.code');
  check('초대 코드가 보여요', (await page.textContent('.code')) === 'K7MQ2P');
  check('설정 › 예산에 신혼집 프로젝트 링크', await page.isVisible('.settings a:has-text("신혼집")'));
  check('가로 스크롤 없음', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.screenshot({ path: `${out}/${label}-settings.png`, fullPage: true });
  await ctx.close();
}

await run('pc', { width: 1280, height: 860 });
await run('mobile', { width: 390, height: 844 });

// 다크 모드 한 장
const dctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const dp = await dctx.newPage(); await dp.goto(URL + '/budget'); await dp.click('.project-card'); await dp.waitForSelector('.groups');
await dp.screenshot({ path: `${out}/mobile-budget-dark.png` });

await browser.close();
console.log(errors.length ? `\n콘솔 오류:\n${errors.join('\n')}` : '\n콘솔 오류 없음');
console.log(bad ? `\n${bad}개 실패` : '\n화면 테스트 모두 통과');
process.exit(bad || errors.length ? 1 : 0);
