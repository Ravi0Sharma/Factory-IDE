#!/usr/bin/env node
// Starts AgentIde in its own profile and uses it from the command line. `node scripts/drive.mjs --help` says how.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = `Use AgentIde like a person does, from the command line. Every answer is one line of JSON.
Run from desktop/:  node scripts/drive.mjs COMMAND

  doctor                      What is installed, and whether the app is running
  start [--project DIR]       Build the app and open it with an empty profile. Without --project it opens a small demo project
  snapshot                    What is on screen. Everything you can click or fill in has a ref such as e12
  click REF [--times 2]       Click it
  type REF TEXT               Replace what is in a field, or pick a choice in a list
  press KEYS                  Press a key, such as Y, Enter, Escape or Cmd+N
  wait TEXT [--gone] [--timeout SECONDS]
                              Wait until the text is on screen, or gone
  screenshot FILE.png         Save a picture of the window
  dialog yes|no               Answer for the next native dialog. Without it the answer is no
  stop                        Close the app and remove its profile

REF is a ref from the latest snapshot, or the text on a button or field when only one has it: click Board.
Take a new snapshot after the page has changed.
An answer has "errors" when the page logged an error, and "dialogs" when a native dialog came up.
The profile is not yours, but agents are: a message sent in a chat uses your real account.
--dir DIR uses another folder than ${path.join(os.tmpdir(), 'agentide-drive')}, for more than one app at a time.`;

const desktop = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const binary = path.join(desktop, 'src-tauri/target/debug', process.platform === 'win32' ? 'agentide.exe' : 'agentide');
const args = process.argv.slice(2);
const option = (name, value = true) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return undefined;
  return value ? args.splice(i, 2)[1] : !!args.splice(i, 1);
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const say = result => { console.log(JSON.stringify(result)); process.exitCode = result.error ? 1 : 0; };
const has = (command, ...rest) => { try { return execFileSync(command, rest, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0]; } catch { return null; } };

const dir = path.resolve(option('dir') ?? path.join(os.tmpdir(), 'agentide-drive'));
const marker = path.join(dir, '.agentide-drive');
// Only ever empties a folder this script made itself.
function clear() {
  if (!fs.existsSync(marker)) {
    if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} has other files in it. Choose an empty folder.`);
    return;
  }
  fs.rmSync(dir, { recursive: true, force: true });
}
const pidFile = path.join(dir, 'pid');
function running() {
  try { const pid = Number(fs.readFileSync(pidFile, 'utf8')); process.kill(pid, 0); return pid; } catch { return null; }
}
async function send(command, timeout = 20_000) {
  if (!running()) throw new Error('The app is not running. Use start first.');
  const name = `${String(Date.now()).padStart(15, '0')}-${process.pid}.json`;
  const file = path.join(dir, 'in', name);
  fs.writeFileSync(file + '.part', JSON.stringify(command));
  fs.renameSync(file + '.part', file);
  const answer = path.join(dir, 'out', name);
  for (const until = Date.now() + timeout; Date.now() < until; await sleep(25)) {
    if (fs.existsSync(answer)) {
      const result = JSON.parse(fs.readFileSync(answer, 'utf8'));
      fs.rmSync(answer);
      return result;
    }
    if (!running()) throw new Error('The app closed. ' + log());
  }
  throw new Error('The app did not answer.');
}
const log = () => { try { return fs.readFileSync(path.join(dir, 'log'), 'utf8').slice(-1000); } catch { return ''; } };
function need(value, what) { if (value === undefined) throw new Error(`Missing ${what}. See --help.`); return value; }

const commands = {
  async doctor() {
    const overview = path.join(desktop, '../factory-overview/node_modules');
    const problems = [
      has('cargo', '--version') ? '' : 'Install Rust: https://rustup.rs',
      fs.existsSync(overview) ? '' : 'Run npm ci in factory-overview',
      process.platform === 'darwin' ? '' : 'Screenshots only work on macOS',
    ].filter(Boolean);
    return { ok: !problems.length, problems, cargo: has('cargo', '--version'), node: process.version, built: fs.existsSync(binary), running: !!running(), dir,
      optional: { beads: has('bd', '--version'), graphify: !!has('graphify', '--help'), claude: has('claude', '--version') } };
  },
  async start() {
    const project = option('project');
    if (running()) throw new Error('The app is already running. Use stop first.');
    const started = Date.now();
    const run = (command, ...rest) => {
      try { execFileSync(command, rest, { cwd: desktop, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
      catch (e) { throw new Error(`${command} ${rest.join(' ')} failed.\n${((e.stdout || '') + (e.stderr || '')).slice(-3000)}`); }
    };
    run('npm', 'run', 'build:overview');
    run('cargo', 'build', '--locked', '--manifest-path', 'src-tauri/Cargo.toml');
    clear();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(marker, '');
    const out = fs.openSync(path.join(dir, 'log'), 'a');
    const child = spawn(binary, ['--drive', dir, ...(project ? [path.resolve(project)] : [])], { detached: true, stdio: ['ignore', out, out] });
    child.unref();
    fs.writeFileSync(pidFile, String(child.pid));
    const inbox = path.join(dir, 'in');
    for (const until = Date.now() + 20_000; !fs.existsSync(inbox); await sleep(25)) {
      if (Date.now() > until || !running()) throw new Error('The app did not start. ' + log());
    }
    const built = Date.now() - started;
    // The page may not have loaded yet, so the first question is asked again.
    for (let i = 0; ; i++) {
      const result = await send({ action: 'ping', timeout: 1000 });
      if (!result.error) return { ...result, project: project ? path.resolve(project) : path.join(dir, 'Demo'), buildMs: built, totalMs: Date.now() - started };
      if (i > 10) throw new Error(result.error + ' ' + log());
    }
  },
  snapshot: () => send({ action: 'snapshot' }),
  click() { const times = Number(option('times') ?? 1); return send({ action: 'click', ref: need(args[0], 'REF'), times }); },
  type: () => send({ action: 'type', ref: need(args[0], 'REF'), text: need(args[1], 'TEXT') }),
  press: () => send({ action: 'press', keys: need(args[0], 'KEYS') }),
  wait() {
    const gone = option('gone', false), timeout = Number(option('timeout') ?? 10) * 1000;
    return send({ action: 'wait', text: need(args[0], 'TEXT'), gone, timeout }, timeout + 10_000);
  },
  screenshot: () => send({ action: 'screenshot', file: path.resolve(need(args[0], 'FILE')) }),
  dialog() {
    if (!['yes', 'no'].includes(args[0])) throw new Error('Say yes or no.');
    return send({ action: 'dialog', yes: args[0] === 'yes' });
  },
  async stop() {
    const pid = running();
    if (pid) {
      await send({ action: 'stop' }).catch(() => {});
      for (let i = 0; i < 100 && running(); i++) await sleep(50);
      if (running()) process.kill(pid, 'SIGKILL');
    }
    clear();
    return { ok: true, wasRunning: !!pid };
  },
};

const command = args.shift();
if (!command || ['--help', '-h', 'help'].includes(command)) console.log(HELP);
else if (!Object.hasOwn(commands, command)) say({ error: `Unknown command: ${command}. See --help.` });
else {
  try { say(await commands[command]()); } catch (error) { say({ error: error.message }); }
}
