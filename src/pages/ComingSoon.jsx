// 2차·3차에서 만들 메뉴 자리. 가짜 숫자 없이 무엇이 들어올지만 알려 줘요.
const PLAN = {
  cashflow: {
    title: '수입·지출', phase: '2차',
    items: ['수입·지출·이체·저축·투자·대출 등 11가지 거래 유형 등록', '본인 / 배우자 / 공동 구분', '카테고리 직접 추가·수정', '이체·대출 실행은 수입·지출에 중복 집계하지 않기', '환불은 기존 지출에서 차감']
  },
  assets: {
    title: '자산 관리', phase: '2차 · 3차',
    items: ['통장, 예적금, 주식·ETF, ISA·연금, 금, 부동산 등 자산 등록 (2차)', '대출·부채 등록과 상환 기록 (2차)', '공동 소유 자산 중복 없이 합산 (2차)', '월별 자산 스냅샷과 순자산 추이 차트 (3차)', '저축·재정 목표 관리 (3차)']
  },
  calendar: {
    title: '캘린더', phase: '2차',
    items: ['부부 공유 월간·주간 캘린더와 일정 목록', '이사, 배송·설치, 기념일 등 카테고리와 색상', '날짜를 누르면 그날 일정이 아래에 보여요 (모바일)', '배송일·월급날·납입일 자동 표시 (선택)']
  }
};

export default function ComingSoon({ which }) {
  const p = PLAN[which];
  return (
    <div className="page narrow">
      <div className="soon-hero">
        <span className="badge">{p.phase} 업데이트 예정</span>
        <h2>{p.title}은(는) 아직 준비 중이에요</h2>
        <p className="muted">지금은 예산 관리부터 쓸 수 있어요. 다음 업데이트에 아래 기능이 들어와요.</p>
      </div>
      <ul className="plan">{p.items.map((t) => <li key={t}>{t}</li>)}</ul>
    </div>
  );
}
