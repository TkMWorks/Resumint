import { defineConfig } from 'vite';
import { basename } from 'node:path';

/**
 * The websites platform sends no CSP header (one policy can't fit every app), so the app
 * ships its own as a <meta> tag, injected at build time. `blob:` is needed for the in-page
 * PDF preview; nothing else may load from anywhere but this origin, and no inline script
 * or eval is allowed. `frame-ancestors` is not allowed in a <meta> CSP; the distribution's
 * own `X-Frame-Options: SAMEORIGIN` covers framing.
 */
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src blob:",
  "object-src blob:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Dev needs inline styles and a websocket for HMR, so the policy is added only to the production build. */
const cspMeta = {
  name: 'resumint-csp-meta',
  apply: 'build' as const,
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' as const },
  ],
};

export default defineConfig({
  plugins: [cspMeta],
  // Pre-bundle pdfmake up front so the dev server never reloads the page the first time it is used.
  optimizeDeps: { include: ['pdfmake/build/pdfmake'] },
  build: {
    target: 'es2022',
    sourcemap: false,
    minify: 'terser',
    assetsInlineLimit: 0, // fonts and the example stay separate files
    terserOptions: {
      compress: { drop_console: true, passes: 2 },
      mangle: { toplevel: true },
      format: { comments: false },
    },
    rollupOptions: {
      output: {
        // Stable, predictable chunk *roles* so scripts/obfuscate.mjs can target ours and skip vendors.
        manualChunks(id) {
          if (id.includes('/node_modules/')) return 'vendor';
          if (id.includes('/src/themes/')) return `tpl-${basename(id).replace(/\.[tj]s$/, '')}`;
          if (id.includes('/src/core/')) return 'core';
          return undefined;
        },
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
  preview: {
    // Only the e2e script (scripts/e2e.mjs) sets this, to serve the build under a foreign hostname.
    ...(process.env.E2E ? { allowedHosts: true as const } : {}),
  },
});
