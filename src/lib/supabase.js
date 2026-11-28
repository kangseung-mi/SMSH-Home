// Supabase(무료 데이터베이스)에 연결하는 파일이에요.
// 주소와 키는 .env.local(내 컴퓨터) 또는 Vercel 환경 변수(배포)에서 읽어 와요.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);
export const supabase = isConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export { errorText } from './supabase-errors.js';
