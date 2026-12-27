/**
 * games/origami/origami-sw.js
 * 종이접기 페이지의 오프라인 캐시 서비스 워커.
 *
 * 목적: 한 번 접속한 기기가 네트워크 없이도 종이접기를 열 수 있게 한다.
 * - 같은 출처 쉘(페이지·스타일·엔진 모듈·게이트·공용 연동)은 설치 시 사전 캐싱하고
 *   이후 요청은 캐시 우선 + 백그라운드 갱신(stale-while-revalidate)으로 받는다.
 * - 게이트가 불러오는 supabase-js CDN 스크립트도 함께 캐싱한다. 오프라인에서도
 *   세션 확인이 이루어져, 이미 로그인한 기기는 게이트가 열리고 처음 오는 기기는
 *   기존대로 fail-closed로 막힌다(게이트 계약 변경 없음).
 * - 구버전 캐시는 활성화 때 정리하고, 열려 있는 클라이언트는 바로 제어한다.
 */
'use strict';

const CACHE_NAME = 'origami-shell-v1';

// 페이지가 실제로 불러오는 같은 출처 쉘 전체.
const SHELL_ASSETS = [
  'index.html',
  'styles.css',
  'mesh3d.js',
  'fold.js',
  'solvers3d.js',
  'core.js',
  'scene.js',
  'finale-fx.js',
  'render-canvas.js',
  'art.js',
  'audio.js',
  'origami-storage.js',
  'origami-input.js',
  'origami.js',
  'origami-sw.js',
  '../../learning/auth/auth-gate.js',
  '../../learning/auth/auth.js',
  '../../shared/domain/play-allowance.js',
  '../../shared/ui/read-aloud.js',
  '../../shared/ui/fullscreen-toggle.js',
  '../../learning/sync/sync-engine.js'
];

// 게이트가 주입하는 크로스 오리진 스크립트. 오프라인 세션 확인에 필요하다.
const CROSS_ORIGIN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(SHELL_ASSETS.map((asset) =>
      cache.add(new Request(asset, { cache: 'reload' })).catch(() => { /* 일부 실패는 무시하고 나머지로 진행 */ })
    ));
    await Promise.all(CROSS_ORIGIN_ASSETS.map((url) =>
      cache.add(new Request(url, { mode: 'no-cors', cache: 'reload' })).catch(() => { /* CDN 실패는 무시 */ })
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isCrossOriginAsset = CROSS_ORIGIN_ASSETS.indexOf(request.url) !== -1;
  if (!isSameOrigin && !isCrossOriginAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: isSameOrigin });
    if (cached) {
      // 백그라운드에서 최신본을 받아 캐시를 갱신한다(다음 접속부터 반영).
      event.waitUntil(refresh(cache, request));
      return cached;
    }
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => { /* 저장 실패는 무시 */ });
      }
      return response;
    } catch (error) {
      // 오프라인이고 캐시도 없으면 기본 오류(게이트는 기존대로 fail-closed).
      throw error;
    }
  })());
});

async function refresh(cache, request) {
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(request, response);
    }
  } catch (_) { /* 오프라인이면 그대로 둔다 */ }
}