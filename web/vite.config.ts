import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  const base = process.env.VITE_BASE || (process.env.BUILD_TARGET === 'gh-pages' ? '/classx-platform/' : '/');
  const outDir = process.env.BUILD_OUT_DIR
    ? path.resolve(__dirname, '..', process.env.BUILD_OUT_DIR)
    : path.resolve(__dirname, '..', 'server', 'public');

  return {
    root: __dirname,
    base,
    resolve: {
      alias: {
        '@mermaid-js/parser': path.resolve(__dirname, 'src/lib/mermaidParserStub.ts'),
      },
    },
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://localhost:8787',
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            const normalized = id.split('\\').join('/');
            if (normalized.includes('/lucide-react/')) return 'vendor-icons';
            if (normalized.includes('/react-router')) return 'vendor-router';
            if (normalized.includes('/react/') || normalized.includes('/react-dom/') || normalized.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (normalized.includes('/node_modules/d3/') || normalized.includes('/node_modules/d3-')) return 'vendor-d3';
            if (normalized.includes('/node_modules/dagre-d3-es/')) return 'vendor-dagre';
            if (normalized.includes('/node_modules/es-toolkit/')) return 'vendor-es-toolkit';
            if (normalized.includes('/node_modules/lodash-es/')) return 'vendor-lodash';
            if (normalized.includes('/node_modules/marked/')) return 'vendor-marked';
            if (normalized.includes('/node_modules/dompurify/')) return 'vendor-dompurify';
            if (normalized.includes('/node_modules/roughjs/')) return 'vendor-rough';
            if (normalized.includes('/node_modules/@iconify/')) return 'vendor-iconify';
            if (normalized.includes('/node_modules/@upsetjs/')) return 'vendor-upset';
            if (normalized.includes('/node_modules/khroma/') || normalized.includes('/node_modules/dayjs/')
              || normalized.includes('/node_modules/stylis/') || normalized.includes('/node_modules/ts-dedent/')
              || normalized.includes('/node_modules/uuid/') || normalized.includes('/node_modules/@braintree/')
              || normalized.includes('/node_modules/fastdom/')) return 'vendor-mermaid-misc';
            return;
          },
        },
      },
    },
  };
});
