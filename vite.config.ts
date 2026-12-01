import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import viteCompression from 'vite-plugin-compression';
import { VitePWA } from 'vite-plugin-pwa';

function prebuiltMathEnginesPlugin(): Plugin {
  const cePkgDir = path.resolve(__dirname, 'node_modules/@cortex-js/compute-engine');
  const cePkgJsonPath = path.join(cePkgDir, 'package.json');
  const ceEsmMinDir = path.join(cePkgDir, 'dist', 'esm-min');

  const msPkgDir = path.resolve(__dirname, 'node_modules/@taskbase/mathsteps');
  const msPkgJsonPath = path.join(msPkgDir, 'package.json');
  const msEntryPath = path.join(msPkgDir, 'index.js');

  const ceVersion = fs.existsSync(cePkgJsonPath)
    ? (JSON.parse(fs.readFileSync(cePkgJsonPath, 'utf8')).version as string) || '0.0.0'
    : '0.0.0';
  const msVersion = fs.existsSync(msPkgJsonPath)
    ? (JSON.parse(fs.readFileSync(msPkgJsonPath, 'utf8')).version as string) || '0.0.0'
    : '0.0.0';

  const hasCe = fs.existsSync(ceEsmMinDir);
  const hasMs = fs.existsSync(msEntryPath);

  const ceAssetPrefix = `assets/compute-engine-${ceVersion}`;
  const msAssetPrefix = `assets/mathsteps-${msVersion}`;

  return {
    name: 'prebuilt-math-engines',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) {
      if (hasCe && source === '@cortex-js/compute-engine') {
        return { id: `/${ceAssetPrefix}/compute-engine.js`, external: true };
      }
      if (hasMs && source === '@taskbase/mathsteps') {
        return { id: `/${msAssetPrefix}/mathsteps.js`, external: true };
      }
      return null;
    },
    async writeBundle(outputOptions) {
      const outDir = outputOptions.dir || path.resolve(__dirname, 'dist');
      if (hasCe) {
        const targetCeDir = path.join(outDir, ceAssetPrefix);
        fs.mkdirSync(path.dirname(targetCeDir), { recursive: true });
        fs.cpSync(ceEsmMinDir, targetCeDir, { recursive: true });
      }
      if (hasMs) {
        const targetMsDir = path.join(outDir, msAssetPrefix);
        fs.mkdirSync(targetMsDir, { recursive: true });
        await esbuild.build({
          stdin: {
            contents: [
              'const pkg = require("./index.js");',
              'export const simplifyExpression = pkg.simplifyExpression;',
              'export const solveEquation = pkg.solveEquation;',
              'export default pkg;',
            ].join('\n'),
            resolveDir: msPkgDir,
            loader: 'js',
          },
          bundle: true,
          format: 'esm',
          platform: 'browser',
          target: 'es2020',
          minify: true,
          define: {
            'process.env.NODE_ENV': '"production"',
          },
          outfile: path.join(targetMsDir, 'mathsteps.js'),
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      prebuiltMathEnginesPlugin(),
      react(),
      tailwindcss(),
      viteCompression({
        algorithm: 'brotliCompress',
        ext: '.br',
      }),
      viteCompression({
        algorithm: 'gzip',
        ext: '.gz',
      }),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'mask-icon.svg'],
        workbox: {
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // 4MB
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          globIgnores: [
            '**/assets/aistudio/**',
            '**/assets/compute-engine-*/**',
            '**/assets/mathsteps-*/**',
          ],
          runtimeCaching: [
            {
              urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|avif)$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'image-cache',
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24 * 30 // 30 days
                }
              }
            },
            {
              urlPattern: /\/assets\/(?:compute-engine|mathsteps)-[^/]+\/.*\.js$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'math-engines-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30 // 30 days
                }
              }
            }
          ]
        },
        manifest: {
          name: 'Unified Agentic Workspace',
          short_name: 'UAW',
          description: 'A high-performance agentic workspace',
          theme_color: '#ffffff',
          icons: [
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any'
            },
            {
              src: 'mask-icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable'
            }
          ]
        }
      })
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'src/**/*.{ts,tsx}'],
      include: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-dom/client',
        '@base-ui/react/button',
        '@base-ui/react/dialog',
        '@base-ui/react/input',
        '@base-ui/react/menu',
        '@base-ui/react/popover',
        '@base-ui/react/select',
        '@base-ui/react/separator',
        '@base-ui/react/slider',
        '@base-ui/react/switch',
        '@base-ui/react/tabs',
        '@base-ui/react/tooltip',
        'lucide-react',
        'sonner',
        'motion/react',
        'cmdk',
        'react-diff-viewer-continued',
        'mathlive',
        'react-markdown',
        'rehype-highlight',
        'd3',
        'katex',
        'yjs',
        'y-indexeddb',
        '@tanstack/react-virtual',
      ],
    },
    build: {
      minify: 'esbuild',
      cssMinify: true,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (/[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/.test(id)) {
                return 'react-vendor';
              }
              if (id.includes('@tiptap') || id.includes('prosemirror')) {
                return 'tiptap-vendor';
              }
              if (id.includes('d3') || id.includes('d3-')) {
                return 'graph-vendor';
              }
              if (
                id.includes('/mafs/') ||
                id.includes('\\mafs\\') ||
                id.includes('react-geogebra')
              ) {
                return 'math-engine-vendor';
              }
              if (id.includes('katex')) {
                return 'math-vendor';
              }
              if (id.includes('@xterm') || id.includes('xterm') || id.includes('@webcontainer')) {
                return 'terminal-vendor';
              }
              if (
                id.includes('highlight.js') ||
                id.includes('lowlight') ||
                id.includes('rehype-highlight')
              ) {
                return 'syntax-vendor';
              }
              if (id.includes('react-diff-viewer-continued')) {
                return 'diff-vendor';
              }
              if (id.includes('jszip')) {
                return 'archive-vendor';
              }
              if (id.includes('lucide-react') || id.includes('motion') || id.includes('@base-ui')) {
                return 'ui-vendor';
              }
              if (
                id.includes('react-markdown') ||
                id.includes('remark') ||
                id.includes('rehype') ||
                id.includes('micromark') ||
                id.includes('mdast') ||
                id.includes('hast') ||
                id.includes('unified') ||
                id.includes('unist') ||
                id.includes('vfile')
              ) {
                return 'markdown-vendor';
              }
              if (
                id.includes('idb') ||
                id.includes('clsx') ||
                id.includes('tailwind-merge') ||
                id.includes('@tanstack/react-virtual') ||
                id.includes('sonner')
              ) {
                return 'utils-vendor';
              }
            }
          },
        },
      },
    },
    server: {
      hmr: process.env.ENABLE_HMR === 'true',
      headers: {
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Opener-Policy': 'same-origin',
      },
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
    },
  };
});
