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
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
