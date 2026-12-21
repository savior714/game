/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

/**
 * source/index.html은 개발 서버(source/) 기준으로 홈 링크를 쓴다.
 * 산출물은 games/astro-voxel-math/ 에 놓여 한 단계 위로 올라가면 되므로, 빌드 때만 경로를 줄인다.
 */
function fixHomeLinkForArtifact(): Plugin {
  return {
    name: 'fix-home-link-for-artifact',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replaceAll('../../../index.html', '../../index.html');
    },
  };
}

export default defineConfig({
  root: rootDir,
  // Repo-root `astro-voxel-math/` is the served artifact, like `ocean-rescue/`.
  build: {
    outDir: fileURLToPath(new URL('../../astro-voxel-math', import.meta.url)),
    // outDir이 source/의 부모라서 비우면(source emptyOutDir) 소스 전체가 지워진다.
    // 산출물은 index.html 하나뿐이므로 비우지 않는다.
    emptyOutDir: false,
    target: 'es2022',
  },
  plugins: [viteSingleFile(), fixHomeLinkForArtifact()],
  // Arena 미리보기는 프록시 도메인(*.e2b.app)으로 접속한다.
  // dev 서버 기본 host 허용목록이 이를 403으로 막으므로 명시적으로 허용한다.
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
