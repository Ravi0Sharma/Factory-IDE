'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { findBinary } = require('./agents');
const { writeJson } = require('./store');

const targets = {
  claude: ['.claude', 'settings.local.json', 'PreToolUse', 'Bash'],
  codex: ['.codex', 'hooks.json', 'PreToolUse', 'Bash'],
  gemini: ['.gemini', 'settings.json', 'BeforeTool', 'run_shell_command'],
};

function config(project, agent) {
  if (!Object.hasOwn(targets, agent)) throw new Error('Unknown agent.');
  const [dir, name, event, matcher] = targets[agent];
  const folder = path.join(project, dir);
  const file = path.join(folder, name);
  for (const target of [folder, file]) {
    if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Cannot modify linked hook files.');
  }
  const settings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid settings in ' + file);
  settings.hooks ??= {};
  if (typeof settings.hooks !== 'object' || Array.isArray(settings.hooks)) throw new Error('Invalid hooks in ' + file);
  const entries = settings.hooks[event] ??= [];
  if (!Array.isArray(entries)) throw new Error('Invalid hook list in ' + file);
  const command = 'rtk hook ' + agent;
  const installed = entries.some((entry) => entry.matcher === matcher &&
    entry.hooks?.some((hook) => hook.command === command));
  return { settings, file, entries, matcher, command, installed };
}

async function probe(env) {
  const binary = findBinary('rtk', env);
  if (!binary) return false;
  const { stdout } = await promisify(execFile)(binary, ['hook', 'check', 'git status'], { env, timeout: 5000 });
  return stdout.trim() === 'rtk git status';
}

async function savings(project, env) {
  const { stdout } = await promisify(execFile)(findBinary('rtk', env),
    ['gain', '--project', '--format', 'json'], { cwd: project, env, timeout: 5000 });
  const { summary } = JSON.parse(stdout);
  return { commands: summary.total_commands, saved: summary.total_saved };
}

async function install(project, agent, env) {
  if (!await probe(env)) throw new Error('Install or upgrade rtk first.');
  const { file, settings, entries, matcher, command, installed } = config(project, agent);
  if (installed) return;
  entries.push({ matcher, hooks: [{ type: 'command', command }] });
  writeJson(file, settings);
}

function status(project, agent) {
  try { return config(project, agent).installed ? 'Configured' : 'Available'; }
  catch (error) { return error.message; }
}

module.exports = { install, probe, status, savings };
