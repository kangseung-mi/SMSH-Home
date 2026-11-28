// 오류를 사람이 읽을 수 있는 문장으로 바꿔요.
export function errorText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (/Email not confirmed/i.test(m)) return '이메일 인증이 아직 안 됐어요. 메일함에서 인증 링크를 눌러 주세요.';
  if (/User already registered/i.test(m)) return '이미 가입한 이메일이에요. 로그인해 주세요.';
  if (/Password should be at least/i.test(m)) return '비밀번호는 6자 이상이어야 해요.';
  if (/rate limit/i.test(m)) return '요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.';
  if (/Failed to fetch|NetworkError/i.test(m)) return '인터넷 연결을 확인해 주세요.';
  if (/row-level security/i.test(m)) return '이 작업을 할 권한이 없어요.';
  return m || '알 수 없는 오류가 생겼어요.';
}
