import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

// 화면 테스트용: `npm run dev:mock` 일 때만 가짜 Supabase로 바꿔 끼워요
const mockSupabase = (on) => ({
  name: 'mock-supabase', enforce: 'pre',
  async resolveId(source, importer, opts) {
    if (!on || !/supabase\.js$/.test(source) || importer?.includes('scripts/mock')) return null;
    const r = await this.resolve(source, importer, { ...opts, skipSelf: true });
    return r && r.id.endsWith('src/lib/supabase.js') ? fileURLToPath(new URL('./scripts/mock/supabase-mock.js', import.meta.url)) : null;
  }
});

// 앱 설정 파일이에요. 보통은 고칠 일이 없어요.
export default defineConfig(({ mode }) => ({
  plugins: [
    mockSupabase(mode === 'mock'),
    react(),
    VitePWA({
      registerType: 'autoUpdate',          // 새 버전을 배포하면 앱이 알아서 업데이트돼요
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: '우리집',
        short_name: '우리집',
        description: '부부가 함께 쓰는 신혼집 예산·생활 관리',
        lang: 'ko',
        start_url: '/',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#35C5F0',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        navigateFallback: '/index.html',
        importScripts: ['sw-alerts.js'],   // 알림을 누르면 그 일정으로 가요
        // Supabase 데이터는 저장해 두지 않아요(항상 최신으로). 앱 화면 파일만 저장해요.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}']
      }
    })
  ]
}));
