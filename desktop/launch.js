'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// VS Code can export this flag to its integrated terminal.
delete process.env.ELECTRON_RUN_AS_NODE;
const args = process.argv.slice(2);
const smokeDir = args[0] === 'smoke.js' ? fs.mkdtempSync(path.join(os.tmpdir(), 'agentide-smoke-')) : null;
try {
  const env = smokeDir ? { ...process.env, AGENTIDE_SMOKE_DIR: fs.realpathSync(smokeDir) } : process.env;
  const result = spawnSync(require('electron'), args, { stdio: 'inherit', env });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // Only the parent owns cleanup. Chromium may keep writing until Electron exits.
  if (smokeDir) fs.rmSync(smokeDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}
