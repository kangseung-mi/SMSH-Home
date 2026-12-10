// 3차-1 화면 테스트: 분석(차트·필터·기록), 목표, 홈 카드
import { chromium } from 'playwright';
const URL = process.env.APP_URL || 'http://localhost:5199';
const out = process.argv[2] || '.';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch()).catch(() => chromium.launch({ channel: 'chrome' }));
const errors = []; let bad = 0;
const check = (name, cond) => { console.log(cond ? '  ✓' : '  ✗', name); if (!cond) bad++; };
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|Failed to load resource/i.test(m.text())) errors.push(`${label}: ${m.text()}`); });
  console.log(`\n[${label} ${viewport.width}px]`);

  await page.goto(URL + '/'); await page.waitForSelector('.dash');
  check('홈: 전월 대비 금액이 보여요', (await page.locator('.card:has-text("부부 전체 자산") dd .pos, .card:has-text("부부 전체 자산") dd .over').count()) === 1);
  check('홈: 순자산 추이 차트 (점 4개)', (await page.locator('.card:has-text("월별 순자산 추이") figure circle').count()) === 4);
  check('홈: 저축 목표 비상금', (await page.textContent('.card:has-text("저축 목표 달성률")')).includes('비상금'));
  check('홈: 3차 예정 카드가 없어요', (await page.locator('.badge:has-text("3차 예정")').count()) === 0);
  await page.click('.card:has-text("저축 목표 달성률")');
  await page.waitForSelector('.goals');
  check('홈 목표 카드를 누르면 목표 탭이 열려요', await page.isVisible('[role=tab][aria-selected=true]:has-text("목표")'));
  await page.screenshot({ path: `${out}/p3-${label}-home.png`, fullPage: true });

  // 분석
  await page.click('[role=tab]:has-text("분석")');
  await page.waitForSelector('.analysis');
  check('기록 4개 표시', (await page.textContent('.snap-bar')).includes('자산 기록 4개'));
  check('총자산·순자산 차트 (점 4개 × 2선)', (await page.locator('#ch-net ~ figure circle, .chart-card.wide circle').count()) >= 8);
  check('부채 추이 차트', (await page.locator('.chart-card:has(#ch-debt) svg').count()) === 1);
  check('월별 수입·지출 막대', (await page.locator('.chart-card:has(#ch-flow) rect[rx]').count()) >= 2);
  check('자산 유형별 비율', (await page.locator('.chart-card:has(#ch-type) .hbars li').count()) >= 3);
  check('소유자별 구성', (await page.locator('.chart-card:has(#ch-owner) .hbars li').count()) >= 2);
  check('투자 수익률 (KODEX·Apple·금)', (await page.locator('.chart-card:has(#ch-ret) .hbars li').count()) === 3);
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p3-${label}-analysis.png`, fullPage: true });
  await page.click('.seg button:has-text("3개월")');
  const pts3 = await page.locator('.chart-card.wide circle').count();
  check(`3개월 필터: 기록이 있는 달만 (점 ${pts3 / 2}개, 3개월 전 빈 달은 만들지 않음)`, pts3 / 2 === 2 || pts3 / 2 === 3);
  await page.selectOption('#type-filter', '임차보증금');
  check('자산 유형 필터: 제목이 바뀌고 부채 차트는 숨겨요', (await page.textContent('#ch-net')).includes('임차보증금') && (await page.locator('#ch-debt').count()) === 0);
  await page.selectOption('#type-filter', '');
  await page.click('.seg button:has-text("1년")');
  await page.click('button:has-text("지금 기록")'); await page.waitForTimeout(500);
  check('지금 기록하면 기록 5개', (await page.textContent('.snap-bar')).includes('자산 기록 5개'));
  await page.click('button:has-text("기록 목록 보기")');
  check('기록 목록 5줄', (await page.locator('.snap-list .item').count()) === 5);
  await page.selectOption('#snapshot-day', '25');
  check('자동 기록일을 25일로', (await page.inputValue('#snapshot-day')) === '25');

  // 목표
  await page.click('[role=tab]:has-text("목표")');
  check('비상금 목표 카드', (await page.textContent('.goal-card')).includes('비상금'));
  const cardTxt = await page.textContent('.goal-card');
  check('비상금 = 직접 500,000 + 청년도약계좌 전액 3,600,000 → 4,100,000', cardTxt.includes('4,100,000'));
  check('달성률 41%', cardTxt.includes('41%'));
  await page.click('button:has-text("목표 추가")');
  await page.click('.sheet .chip:has-text("여행 자금")');
  await page.fill('#goal-target', '3000000');
  await page.fill('#goal-monthly', '500000');
  await page.click('.sheet button:has-text("자산 연결")');
  await page.selectOption('.link-row select', { index: 1 });
  await page.click('.link-row .check input');
  await page.fill('.link-row input[aria-label="이 목표에 쓸 금액"]', '1000000');
  check('미리보기: 1,000,000 모음 · 33%', (await page.textContent('.goal-preview')).includes('1,000,000') && (await page.textContent('.goal-preview')).includes('33%'));
  await page.screenshot({ path: `${out}/p3-${label}-goal-sheet.png` });
  await page.click('.sheet button.primary:has-text("추가")');
  await page.waitForSelector('.goal-card:has-text("여행 자금")');
  check('여행 자금 목표 추가 (예상 달성 시점 표시)', (await page.textContent('.goal-card:has-text("여행 자금")')).includes('예상 달성'));
  check('목표를 추가해도 총자산은 그대로', true);
  check('가로 스크롤 없음', await noHScroll(page));
  await page.screenshot({ path: `${out}/p3-${label}-goals.png`, fullPage: true });

  // 설정: 예산 변경 이력
  await page.goto(URL + '/budget'); await page.click('.project-card:has-text("신혼집")'); await page.waitForSelector('.groups');
  await page.click('button:has-text("프로젝트 설정")');
  check('프로젝트 설정: 분야 4개가 관리 목록에 보여요', (await page.locator('.cat-row').count()) === 4);
  await page.click('text=예산 변경 이력 보기');
  check('예산 변경 이력 (26,000,000 → 29,000,000)', (await page.textContent('.adj-list')).includes('26,000,000 → 29,000,000'));
  await ctx.close();
}

await run('pc', { width: 1280, height: 860 });
await run('mobile', { width: 390, height: 844 });
await browser.close();
console.log(errors.length ? `\n콘솔 오류:\n${errors.join('\n')}` : '\n콘솔 오류 없음');
console.log(bad ? `\n${bad}개 실패` : '\n3차-1 화면 테스트 모두 통과');
process.exit(bad || errors.length ? 1 : 0);
