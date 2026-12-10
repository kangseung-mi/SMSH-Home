// 4차 화면 테스트: 예산 프로젝트, 일정 체크리스트·공유, 개인 일정, 알림
import { chromium } from 'playwright';
const URL = process.env.APP_URL || 'http://localhost:5199';
const out = process.argv[2] || '.';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch()).catch(() => chromium.launch({ channel: 'chrome' }));
const errors = [];
let bad = 0;
const check = (name, cond) => { console.log(cond ? '  ✓' : '  ✗', name); if (!cond) bad++; };
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|Failed to load resource/i.test(m.text())) errors.push(`${label}: ${m.text()}`); });
  console.log(`\n[${label} ${viewport.width}px]`);

  // ---------- 알림 ----------
  await page.goto(URL + '/'); await page.waitForSelector('.dash');
  const bell = page.locator('button.bell:visible').first();
  check('알림 종에 안 읽은 알림 1개', (await bell.getAttribute('aria-label')).includes('1개'));
  check('홈: 예산 프로젝트 카드에 신혼집', (await page.textContent('.card.wide')).includes('신혼집'));
  await bell.click();
  await page.waitForSelector('.notif-list');
  const first = await page.textContent('.notif.unread');
  check('공유 알림: 누가·무엇을·한마디·체크리스트', first.includes('일정을 공유했어요') && first.includes('입주 청소') && first.includes('열쇠는 내가 받을게') && first.includes('체크리스트 1/2'));
  check('추가 알림도 보여요', (await page.textContent('.notif-list')).includes('일정을 추가했어요'));
  await page.screenshot({ path: `${out}/p4-${label}-alerts.png` });
  await page.click('.notif.unread .notif-open');
  await page.waitForSelector('.sheet[aria-label="일정 수정"]');
  check('알림을 누르면 그 일정이 열려요', (await page.inputValue('#ev-title')) === '입주 청소');
  check('알림을 읽으면 종 숫자가 사라져요', (await page.locator('button.bell:visible').first().getAttribute('aria-label')) === '알림');

  // ---------- 체크리스트 ----------
  check('일정 수정 창에 체크리스트 2개', (await page.locator('.checklist.edit li').count()) === 2);
  await page.fill('#ev-check-new', '쓰레기봉투 사 두기');
  await page.press('#ev-check-new', 'Enter');
  check('엔터로 체크리스트 추가', (await page.locator('.checklist.edit li').count()) === 3);
  await page.screenshot({ path: `${out}/p4-${label}-checklist-edit.png` });
  await page.click('.sheet button.primary:has-text("저장")');
  await page.waitForSelector('.sheet', { state: 'detached' }); await page.waitForTimeout(300);
  const mini = page.locator('.day-panel .checklist.mini');
  check('그날 목록에 체크리스트가 보여요 (3개)', (await mini.locator('li').count()) === 3);
  check('진행률 표시 1/3', (await page.textContent('.day-panel')).includes('체크리스트 1/3'));
  await mini.locator('li', { hasText: '열쇠 받기' }).locator('input').check();
  await page.waitForTimeout(300);
  check('목록에서 바로 체크하면 2/3', (await page.textContent('.day-panel')).includes('체크리스트 2/3'));

  // ---------- 공유하기 ----------
  await page.click('.day-panel button[aria-label="입주 청소 공유하기"]');
  await page.waitForSelector('.share-preview');
  const pv = await page.textContent('.share-preview');
  check('공유 내용에 제목·체크리스트', pv.includes('입주 청소') && pv.includes('☑ 열쇠 받기') && pv.includes('☐ 쓰레기봉투 사 두기'));
  check('배우자가 없으면 알림 보내기는 꺼져 있고 안내가 보여요', await page.isDisabled('.sheet button.primary') && (await page.textContent('.sheet')).includes('배우자를 초대하면'));
  await page.screenshot({ path: `${out}/p4-${label}-share.png` });
  await page.click('.sheet button[aria-label="닫기"]');

  // ---------- 개인 일정 ----------
  await page.click('.cal-actions button:has-text("일정")');
  await page.fill('#ev-title', '치과 정기검진');
  await page.click('.sheet .seg button:has-text("개인")');
  await page.click('.sheet button.primary:has-text("추가")');
  await page.waitForSelector('.sheet', { state: 'detached' }); await page.waitForTimeout(300);
  check('개인 일정은 목록에 "승미 개인"으로', (await page.textContent('.day-panel')).includes('승미 개인'));
  await page.click('.who-filter button:has-text("함께")');
  check('"함께" 보기에서는 개인 일정이 빠져요', !(await page.textContent('.day-panel')).includes('치과 정기검진'));
  await page.click('.who-filter button:has-text("승미 일정")');
  check('"내 일정" 보기에서는 개인 일정만', (await page.textContent('.day-panel')).includes('치과 정기검진'));
  await page.click('.who-filter button:has-text("전체")');
  check('가로 스크롤 없음 (캘린더)', await noHScroll(page));
  await page.screenshot({ path: `${out}/p4-${label}-calendar.png`, fullPage: true });

  // ---------- 예산 프로젝트 ----------
  await page.goto(URL + '/budget'); await page.waitForSelector('.project-card');
  await page.click('button:has-text("새 프로젝트")');
  await page.click('.kind-pick:has-text("결혼 준비")');
  check('종류를 고르면 이름이 바뀌어요', (await page.inputValue('#proj-name')) === '결혼 준비');
  await page.fill('#proj-total', '20000000');
  await page.click('.sheet button.primary:has-text("만들기")');
  await page.waitForSelector('.project-head');
  check('만들면 그 프로젝트로 들어가요', (await page.textContent('.project-head h2')).includes('결혼 준비'));
  check('결혼 준비 기본 분야 5개', (await page.textContent('.subnav')).replace(/\s|\d/g, '') === '전체예식장스드메예물·예단신혼여행기타');
  await page.click('text=항목 추가');
  check('항목 분야는 이 프로젝트 것만', (await page.locator('#item-cat option').count()) === 5);
  await page.fill('#item-name', '웨딩홀 계약금');
  await page.fill('#item-price', '3000000');
  await page.click('.sheet button:has-text("추가")');
  await page.waitForSelector('.item:has-text("웨딩홀 계약금")'); await page.waitForTimeout(300);
  check('합계 3,000,000원', (await page.textContent('.totals .grand')).includes('3,000,000'));
  await page.screenshot({ path: `${out}/p4-${label}-project.png`, fullPage: true });
  await page.click('.back-link');
  await page.waitForSelector('.project-card:has-text("결혼 준비")');
  check('프로젝트 목록에 2개 + 전체 요약', (await page.locator('.project-card').count()) === 2 && await page.isVisible('.summary[aria-label="전체 프로젝트 요약"]'));
  check('신혼집 합계는 그대로 15,965,372', (await page.textContent('.project-card:has-text("신혼집")')).includes('15,965,372'));
  check('가로 스크롤 없음 (프로젝트)', await noHScroll(page));
  await page.screenshot({ path: `${out}/p4-${label}-projects.png`, fullPage: true });

  // 프로젝트 설정: 분야 추가 · 보관
  await page.click('.project-card:has-text("결혼 준비")'); await page.waitForSelector('.project-head');
  await page.click('button:has-text("프로젝트 설정")');
  check('설정에 분야 5개', (await page.locator('.cat-row').count()) === 5);
  await page.fill('#new-cat', '예복'); await page.click('.sheet .inline-form button:has-text("추가")');
  await page.waitForTimeout(400);
  check('분야 추가', (await page.locator('.cat-row').count()) === 6);
  check('항목이 있으면 삭제 대신 보관', await page.isDisabled('button:has-text("프로젝트 삭제")'));
  await page.click('button:has-text("프로젝트 보관")'); await page.waitForTimeout(300);
  await page.click('.sheet button[aria-label="닫기"]');
  await page.click('.back-link'); await page.waitForSelector('.project-card');
  check('보관하면 진행 중 목록에서 빠져요', (await page.locator('.project-cards').first().locator('.project-card').count()) === 1 && await page.isVisible('text=보관한 프로젝트 1개 보기'));

  // 예전 주소 → 프로젝트 주소
  await ctx.close();
}

await run('pc', { width: 1280, height: 860 });
await run('mobile', { width: 390, height: 844 });
await browser.close();
console.log(errors.length ? `\n콘솔 오류:\n${errors.join('\n')}` : '\n콘솔 오류 없음');
console.log(bad ? `\n${bad}개 실패` : '\n4차 화면 테스트 모두 통과');
process.exit(bad || errors.length ? 1 : 0);
