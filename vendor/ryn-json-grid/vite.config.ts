import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig(({ mode }) => ({
  base: './',
  define: mode === 'toolbox' ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {},
  plugins: [react()],
  build: mode === 'toolbox' ? {
    lib: { entry: 'src/embed.tsx', formats: ['es'], fileName: () => 'json-workbench.js' },
    outDir: '../../ui/tools/jsonworkbench/bundle',
    emptyOutDir: true,
    sourcemap: false,
  } : { outDir: 'ui', emptyOutDir: true, sourcemap: false },
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'], include: ['tests/**/*.test.{ts,tsx}'] },
}));
