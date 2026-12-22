import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import * as fs from 'fs';
import * as path from 'path';
import { generateSeoArtifacts } from './seo/generate';

/**
 * PDF.js loads its worker, WASM decoders, CMaps, standard fonts and ICC
 * profiles at runtime. In a Vite build those files live in node_modules and
 * are not part of the bundle, so production asked for /wasm/... and got the
 * SPA index.html instead. Copy them into public/pdfjs for dev and build.
 */
const copyPdfjsAssets = () => {
    const sourceRoot = path.resolve('node_modules/pdfjs-dist');
    const targetRoot = path.resolve('public/pdfjs');
    for (const dir of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) {
        const source = path.join(sourceRoot, dir);
        if (fs.existsSync(source)) {
            fs.cpSync(source, path.join(targetRoot, dir), { recursive: true });
        }
    }
};

export default defineConfig(({ mode }) => {
    // API keys are never injected into the client bundle. Browser requests
    // go through the backend proxy or use a user-provided key at runtime.
    const env = loadEnv(mode, '.', '');
    
    // Generate version string from timestamp for cache busting
    const buildVersion = new Date().toISOString().replace(/[:.]/g, '-');
    const localMetadata = {
      title: 'LandSurv.ai - AI for Surveying and Civil Engineering',
      description: 'Modern AI tools for surveyors and civil engineers: analyze plans and geospatial data, automate calculations, and move field work forward.',
      url: 'http://localhost:5173',
    };
    
    return {
      server: {
        port: 5173,
        host: '0.0.0.0',
        watch: {
          // civil3d-client build output (.NET obj/bin) gets locked by the
          // Visual Studio/MSBuild toolchain intermittently, which crashes
          // Vite's fs watcher with EBUSY. It's not app source, so exclude it.
          ignored: ['**/civil3d-client/obj/**', '**/civil3d-client/bin/**'],
        },
        proxy: {
          // Proxy API calls to local backend during development.
          // When the backend is offline (common during pure-frontend work),
          // Vite's default behavior is to return a noisy 500 for every /api
          // request. Instead, intercept proxy errors and return a structured
          // 503 with a safe stub body so callers can degrade silently.
          '/api': {
            target: env.VITE_BACKEND_URL || 'http://127.0.0.1:3001',
            changeOrigin: true,
            secure: false,
            configure: (proxy /* http-proxy server */) => {
              proxy.on('error', (err: NodeJS.ErrnoException, req, res) => {
                // Only handle real socket-level failures (backend offline).
                const isConnFail = err && (
                  err.code === 'ECONNREFUSED' ||
                  err.code === 'ECONNRESET' ||
                  err.code === 'ETIMEDOUT' ||
                  err.code === 'EHOSTUNREACH' ||
                  err.code === 'ENOTFOUND'
                );
                if (!isConnFail) return;
                // ServerResponse from Node http; may already be writable.
                const r = res as import('http').ServerResponse | undefined;
                if (!r || r.headersSent || r.writableEnded) return;
                const url = (req as import('http').IncomingMessage).url || '';
                // Endpoint-specific stub bodies so the client gets shape-valid
                // JSON and doesn't throw inside response parsers.
                let body: any = { error: 'backend offline', degraded: true };
                if (url.startsWith('/api/streets')) {
                  body = []; // fetchStreetLabels expects an array
                } else if (url.startsWith('/api/devops/public/global-settings')) {
                  body = { settings: {}, version: 0, updatedAt: new Date().toISOString(), degraded: true };
                } else if (url.startsWith('/api/debug/log')) {
                  body = { ok: true, degraded: true };
                }
                const shouldSoftSucceed =
                  url.startsWith('/api/streets') ||
                  url.startsWith('/api/devops/public/global-settings') ||
                  url.startsWith('/api/debug/log');
                r.statusCode = shouldSoftSucceed ? 200 : 503;
                r.setHeader('Content-Type', 'application/json');
                r.setHeader('X-Dev-Proxy-Degraded', '1');
                r.end(JSON.stringify(body));
              });
            },
          },
        },
      },
      plugins: [
        react(),
        {
          name: 'landsurv-pdfjs-assets',
          configureServer() {
            copyPdfjsAssets();
          },
          buildStart() {
            copyPdfjsAssets();
          },
        },
        {
          name: 'landsurv-local-metadata',
          apply: 'serve',
          transformIndexHtml(html) {
            return html
              .replaceAll('__LANDSURV_META_TITLE__', localMetadata.title)
              .replaceAll('__LANDSURV_META_DESCRIPTION__', localMetadata.description)
              .replaceAll('__LANDSURV_META_URL__', localMetadata.url)
              .replaceAll('__LANDSURV_META_ROBOTS__', 'index, follow');
          },
        },
        {
          // Emit per-host pre-rendered HTML shells, per-host sitemaps, and the
          // sitemap index after Vite has written dist/index.html. nginx serves
          // the shell for "/" and the sitemap for "/sitemap.xml" by Host.
          name: 'landsurv-seo-artifacts',
          apply: 'build',
          closeBundle() {
            const summary = generateSeoArtifacts({ distDir: path.resolve('dist') });
            console.log(
              `[SEO] Generated ${summary.shellCount} host shells and ${summary.sitemapCount} sitemaps`,
            );
          },
        },
      ],
      build: {
        // Sourcemap generation for the ~14 MB App chunk costs several GB of peak
        // memory during chunk rendering. Cloud Build workers are 8 GB (the
        // project cannot get a larger machine type in us-west1), so the Docker
        // build sets LANDSURV_SOURCEMAP=false. Local builds keep their maps.
        sourcemap: process.env.LANDSURV_SOURCEMAP !== 'false',
        modulePreload: {
          polyfill: false, // Disable preload polyfill to avoid crossorigin warnings
        },
        rollupOptions: {
          input: {
            main: './index.html',
            rinex: './rinex.html',
          },
          output: {
            // Browsers refuse a module worker served as application/octet-stream.
            // Emit the PDF.js worker (and any other .mjs asset) as .js so static
            // hosts without an .mjs MIME mapping still load it correctly.
            assetFileNames: (assetInfo) => {
              const fileName = assetInfo.names?.[0] ?? '';
              return fileName.endsWith('.mjs')
                ? 'assets/[name]-[hash].js'
                : 'assets/[name]-[hash][extname]';
            },
            manualChunks: {
              // Vendor chunks to reduce main bundle size
              'react': ['react', 'react-dom'],
              'google-genai': ['@google/genai'],
              'pdf': ['pdfjs-dist', 'jspdf', 'jspdf-autotable'],
              'geospatial': ['proj4', 'jszip'],
              'graphics': ['dxf-writer', 'qrcode', 'tesseract.js'],
              'docs': ['docx'],
            }
          }
        },
      },
      define: {
        // The browser has no `process`. Production builds already replace
        // `process.env` with an empty object, but dev left it untouched and
        // crashed at module load (for example gnssProcessingService.ts),
        // so the app never mounted and the static SEO shell stayed on screen.
        'process.env': '{}',
        'import.meta.env.VITE_APP_VERSION': JSON.stringify(buildVersion)
      }
    };
});
