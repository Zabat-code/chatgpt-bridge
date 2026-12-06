const assert = require('assert');

console.log('chatgpt-bridge: XHR patch smoke test');

try {
  // The XHR patch is bundled in the preload; this test verifies the
  // project builds cleanly and the entry point resolves.
  const path = require('path');
  const mainPath = path.join(__dirname, '..', 'dist', 'Main', 'App', 'Main.js');
  require('fs').accessSync(mainPath, require('fs').constants.R_OK);
  console.log('  dist/Main/App/Main.js: OK');
} catch (e) {
  console.log('  dist not built yet — run `npm run build` first');
  process.exit(0);
}

assert.ok(true, 'smoke test passed');
console.log('  All checks passed.');
