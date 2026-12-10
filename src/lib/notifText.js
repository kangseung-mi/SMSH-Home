// 알림 문구 만들기. DB에는 일정 내용(payload)만 담고, 날짜·시간은 받는 사람 기기의 시간대로 여기서 맞춰요.
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n) => String(n).padStart(2, '0');
const md = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const localDate = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// "12월 24일 (목)", "12월 24일 (목) 14:00–15:00", "12월 24일 (목) – 12월 26일 (토)"
export function whenText(p) {
  if (!p?.starts_at) return '';
  const s = new Date(p.starts_at), e = new Date(p.ends_at || p.starts_at);
  if (p.all_day) return sameDay(s, e) ? md(s) : `${md(s)} – ${md(e)}`;
  return sameDay(s, e) ? `${md(s)} ${hm(s)}–${hm(e)}` : `${md(s)} ${hm(s)} – ${md(e)} ${hm(e)}`;
}

// 누구 일정인지: 함께 / ○○ 개인 일정
export function whoText(p, nameOf) {
  if (!p || p.attendee === 'together' || !p.attendee_id) return '함께';
  return `${nameOf(p.attendee_id) || '배우자'} 개인 일정`;
}

export function checklistText(list) {
  if (!list?.length) return '';
  const done = list.filter((x) => x.done).length;
  return `체크리스트 ${done}/${list.length}`;
}

/** @returns {{ title: string, body: string }} */
export function notifText(n, nameOf = () => '') {
  const p = n.payload || {};
  const actor = nameOf(n.actor_id) || '배우자';
  const title = n.kind === 'event_shared' ? `${actor}님이 일정을 공유했어요` : `${actor}님이 일정을 추가했어요`;
  const parts = [p.title, whenText(p), p.location, whoText(p, nameOf), checklistText(p.checklist)].filter(Boolean);
  const body = (n.message ? `“${n.message}” ` : '') + parts.join(' · ');
  return { title, body };
}

// 알림을 누르면 갈 곳: 그 날짜의 캘린더 (일정이 남아 있으면 그 일정을 열어요)
export function notifLink(n) {
  const p = n.payload || {};
  const q = new URLSearchParams();
  if (p.starts_at) q.set('date', localDate(p.starts_at));
  if (n.event_id) q.set('event', n.event_id);
  const s = q.toString();
  return `/calendar${s ? `?${s}` : ''}`;
}

// 다른 앱(카카오톡 등)으로 보낼 글
export function shareText(ev, nameOf, checklist = [], message = '') {
  const lines = [message && `“${message}”`, `📅 ${ev.title}`, whenText(ev), ev.location && `📍 ${ev.location}`, whoText(ev, nameOf) !== '함께' ? `👤 ${whoText(ev, nameOf)}` : '',
    ...checklist.map((x) => `${x.done ? '☑' : '☐'} ${x.text}`), ev.memo && `메모: ${ev.memo}`];
  return lines.filter(Boolean).join('\n');
}

export function timeAgo(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
