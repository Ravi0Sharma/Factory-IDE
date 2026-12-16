'use strict';

// Locating the agent CLIs. No Electron imports, so the module can be tested with plain Node.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// efforts: the levels the CLI accepts (claude --help; Codex's models_cache.json). Gemini CLI has no effort setting.
// models: suggestions only; any name that passes isValidModel can be used.
const AGENTS = [
  { id: 'claude', label: 'Claude Code', binary: 'claude', instructionFile: 'CLAUDE.md',
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'], models: ['fable', 'opus', 'sonnet', 'haiku'] },
  { id: 'codex', label: 'Codex', binary: 'codex', instructionFile: 'AGENTS.md',
    efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], models: [] },
  { id: 'gemini', label: 'Gemini CLI', binary: 'gemini', instructionFile: 'GEMINI.md',
    efforts: [], models: [] },
];
const AGENT_IDS = AGENTS.map((agent) => agent.id);

function isAgent(id) {
  return AGENT_IDS.includes(id);
}

// A model name goes into argv on its own, so it must not look like a flag or carry anything but name characters.
const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:\/@\[\]-]{0,99}$/;

function isValidModel(model) {
  return typeof model === 'string' && MODEL_PATTERN.test(model);
}

function isValidEffort(agent, effort) {
  return typeof effort === 'string' && Boolean(agentInfo(agent)?.efforts.includes(effort));
}

// Codex keeps the models offered to the user in ~/.codex/models_cache.json; use them as suggestions.
function codexModels(home = os.homedir()) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(home, '.codex', 'models_cache.json'), 'utf8'));
    const list = Array.isArray(data) ? data : data?.models;
    if (!Array.isArray(list)) return [];
    return list.filter((m) => m && m.visibility !== 'hide').map((m) => m.slug || m.id).filter(isValidModel);
  } catch {
    return [];
  }
}

// Finder and the Dock launch apps without the user's interactive shell PATH.
function commandEnvironment(base = process.env, home = os.homedir(), platform = process.platform) {
  const env = { ...base };
  if (platform === 'win32') return env;
  const paths = [env.PATH, path.join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin',
    '/usr/bin', '/bin', path.join(home, '.npm-global/bin'), path.join(home, '.bun/bin'),
    path.join(home, '.cargo/bin'), path.join(home, 'go/bin')];
  if (platform === 'darwin') {
    paths.push('/Applications/Codex.app/Contents/Resources');
    const extensions = path.join(home, '.vscode/extensions');
    const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
    try {
      const versions = fs.readdirSync(extensions)
        .filter((name) => name.startsWith('openai.chatgpt-') && name.endsWith('darwin-' + process.arch))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      const bin = versions.map((name) => path.join(extensions, name, 'bin', 'macos-' + arch))
        .find((dir) => fs.existsSync(path.join(dir, 'codex')));
      if (bin) paths.push(bin);
    } catch { /* The VS Code extension is optional. */ }
  }
  const seen = new Set();
  env.PATH = paths.filter(Boolean).flatMap((entry) => entry.split(path.delimiter))
    .filter((entry) => entry && !seen.has(entry) && seen.add(entry)).join(path.delimiter);
  return env;
}

function findBinary(name, env = commandEnvironment()) {
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of (env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      const candidate = path.join(dir, name + extension);
      try {
        const stat = fs.statSync(candidate);
        if (!stat.isFile()) continue;
        if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch { /* Not here. */ }
    }
  }
  return null;
}

function listAgents(env = commandEnvironment(), home = os.homedir()) {
  return AGENTS.map(({ id, label, binary, instructionFile, efforts, models }) => {
    const found = findBinary(binary, env);
    const suggestions = id === 'codex' ? codexModels(home) : models;
    return { id, label, available: Boolean(found), path: found, instructionFile, efforts: [...efforts], models: [...suggestions] };
  });
}

function agentInfo(id) {
  return AGENTS.find((agent) => agent.id === id) || null;
}

module.exports = {
  AGENTS, AGENT_IDS, isAgent, agentInfo, isValidModel, isValidEffort, commandEnvironment, findBinary, listAgents,
};
