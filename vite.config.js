// Dev-only: Vite injects its HMR client into every served HTML page, and that
// client force-reloads the page when its websocket flaps or a watched file
// changes. The preview serves the frozen standalone game.html, so HMR can
// never apply an update — every reload just wipes a running round back to the
// menu ("Preparing the city…" flash, Start Hunt reset). Strip the tag so the
// served page never reloads itself.
const stripHmrClient = () => ({
  name: 'strip-hmr-client',
  apply: 'serve',
  transformIndexHtml: {
    order: 'post',
    handler: html => html.replace(/<script type="module" src="\/@vite\/client"><\/script>\s*/i, ''),
  },
});

// Vite 8 dev serves source modules without applying user `define` (bare
// __DEV__ survives in /src/main.js), so fold the flag in during dev
// transforms; the shipped build gets __DEV__: false from scripts/build.mjs.
const devDefineFlag = {
  name: 'dev-define-flag',
  apply: 'serve',
  transform(code) {
    return code.includes('__DEV__') ? code.replace(/\b__DEV__\b/g, 'true') : null;
  },
};

export default ({ command }) => ({
  plugins: command === 'serve' ? [stripHmrClient(), devDefineFlag] : [],
  server: { host: true, allowedHosts: true },
  build: { outDir: 'dist' },
  // Round 23: GLB character models are imported as URLs (dataurl in the
  // standalone via esbuild's loader; the Vite stage needs assetsInclude to
  // pass them through instead of trying to parse them as source).
  assetsInclude: ['**/*.glb', '**/*.ogg', '**/*.hdr'],
  define: { __DEV__: JSON.stringify(command === 'serve') },
});
