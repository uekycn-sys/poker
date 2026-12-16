// @ts-expect-error node built-in without @types/node
import { createHash } from 'node:crypto';
// @ts-expect-error node built-in without @types/node
import fs from 'node:fs';
// @ts-expect-error node built-in without @types/node
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function collectFilesSorted(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesSorted(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files.sort();
}

function hashFiles(baseDir: string, files: string[]): string {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(path.relative(baseDir, file).replace(/\\/g, '/'));
    hash.update(fs.readFileSync(file));
  }
  return hash.digest('hex').slice(0, 12);
}

function swVersionPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sw-version-inject',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const allFiles = collectFilesSorted(outDir);
      const modelFiles = allFiles.filter((f) => f.endsWith('.df16'));
      const appFiles = allFiles.filter(
        (f) => f !== swPath && !f.endsWith('.df16'),
      );

      const buildHash = hashFiles(outDir, appFiles);
      const modelHash = modelFiles.length > 0 ? hashFiles(outDir, modelFiles) : buildHash;

      const content = fs
        .readFileSync(swPath, 'utf8')
        .replace(/__BUILD_HASH__/g, buildHash)
        .replace(/__MODEL_HASH__/g, modelHash);

      fs.writeFileSync(swPath, content, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), swVersionPlugin()],
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'zustand',
      'zustand/middleware',
      'zustand/react/shallow',
      'framer-motion',
      'lucide-react',
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|zustand|use-sync-external-store)[\\/]/.test(id)) {
            return 'vendor-react';
          }
          if (/[\\/]node_modules[\\/]framer-motion[\\/]/.test(id)) {
            return 'vendor-motion';
          }
          if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) {
            return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  test: {
    environment: 'node',
    globals: true,
  },
});
