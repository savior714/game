/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: rootDir,
  // Repo-root `astro-voxel-math/` is the served artifact, like `ocean-rescue/`.
  build: {
    outDir: fileURLToPath(new URL('../../astro-voxel-math', import.meta.url)),
    emptyOutDir: true,
    target: 'es2022',
  },
  plugins: [viteSingleFile()],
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
