'use strict';

// Persistence under Electron's userData directory. Plain Node so it can be tested without Electron.
//   ide.json                        projects and settings
//   chats/<sha1(project)>/<id>.json one file per chat
//   steps/<sha1(project)>.json      the project's steps (defaults until first saved)
//   skills/                         global skill library (owned by lib/skills.js)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { AGENT_IDS, isAgent, isValidModel, isValidEffort } = require('./agents');

const PERMISSION_MODES = ['acceptEdits', 'auto', 'bypassPermissions', 'manual', 'dontAsk', 'plan'];
const DEFAULT_SETTINGS = { lastProject: null, defaultAgent: 'claude', permissionMode: 'acceptEdits' };

// Model and effort per agent. An empty string means the CLI's own default (no flag).
function cleanAgentOptions(stored) {
  const out = {};
  for (const agent of AGENT_IDS) {
    const entry = stored && typeof stored === 'object' ? stored[agent] : null;
    out[agent] = {
      model: isValidModel(entry?.model) ? entry.model : '',
      effort: isValidEffort(agent, entry?.effort) ? entry.effort : '',
    };
  }
  return out;
}
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// Upgrade only the exact built-in prompts saved alongside custom steps in 0.4.x.
const legacyPrompts = {
  triage: 'd32ecf24f8396c860e50d3350544a141fe2aeaf81f530f862768479a309d7e16',
  plan: '8053f469b23ab3c43cf646eb6b79ea951b34b0c25a9154f0c30d8005a7cd8130',
  build: '109551102a84343b6906d97f2acaedd67873568a3b4755b93593069de8a8c783',
  review: '7989c15d7b90153da2d680d5917e561ee81c326dd6c6488b8b1ed69390530a78',
};

const DEFAULT_STEPS = [
  {
    id: 'triage',
    name: 'Triage',
    prompt: [
      'Triage a request, check for duplicates and clarify acceptance criteria in beads using bd.',
      '',
      'How to work:',
      '1. Read the user\'s request carefully and look at the code and at `bd list --all --json` so you understand the context.',
      '2. Check whether a bead already covers the request. If so, update it instead of creating a duplicate.',
      '3. Otherwise create a new bead with a clear title, a short description of the problem or request, and acceptance criteria as a checklist.',
      '4. Set the type (bug, feature, task, epic or chore) and priority (P0 to P4), and briefly explain your choice.',
      '5. If anything is unclear, ask the user before guessing. Prefer one or two concrete questions over many.',
      '',
      'Do not change production code in this step. Finish with a short summary: which beads you created or changed (id and title) and what still needs to be clarified.',
    ].join('\n'),
    agent: null,
    skills: [],
  },
  {
    id: 'plan',
    name: 'Plan',
    prompt: [
      'Break a request into beads with clear dependencies and acceptance criteria.',
      '',
      'How to work:',
      '1. Start from the bead or request the user points to and read the relevant code.',
      '2. Break the work into small, self-contained beads that can each be built and reviewed on their own. Larger pieces become an epic with beads under it (parent).',
      '3. Record dependencies between beads with bd dep add CHILD BLOCKER so the order is clear, and give every bead clear acceptance criteria.',
      '4. Set type and priority on every new bead and leave the status as open.',
      '5. Raise risks, open questions and assumptions with the user instead of guessing.',
      '',
      'Do not change production code in this step. Finish with the plan as a short list: id, title and what blocks what.',
    ].join('\n'),
    agent: null,
    skills: [],
  },
  {
    id: 'build',
    name: 'Build',
    prompt: [
      'Implement the selected task from beads in this project.',
      '',
      'How to work:',
      '1. Pick the bead the user names, or else the highest-priority bead that is not blocked, and read it carefully.',
      '2. Set the bead\'s status to in_progress before you start.',
      '3. Make the smallest change that meets the acceptance criteria. Follow the project\'s existing style and conventions.',
      '4. Run the project\'s tests, lint or build and fix what breaks. Add tests where it makes sense.',
      '5. Tick off the criteria you met in the bead and write a short note about what was done.',
      '6. Set the status to closed only when everything is done and verified. If you cannot finish, leave it in_progress and write down what remains.',
      '',
      'Finish with a short summary: which files changed, how it was verified, and the bead\'s new status.',
    ].join('\n'),
    agent: null,
    skills: [],
  },
  {
    id: 'review',
    name: 'Review',
    prompt: [
      'Review changes against the bead, run tests and record findings in beads using bd.',
      '',
      'How to work:',
      '1. Read the bead the changes are for and its acceptance criteria.',
      '2. Go through the changes in the working directory (e.g. `git diff` if the project uses git) and the code they affect.',
      '3. Check that every criterion is met, and look for bugs, missing tests, security problems and departures from the project\'s style. Run the tests.',
      '4. Do not change the code yourself. Write your findings in the bead, and create new beads for larger problems that need fixing.',
      '',
      'Finish with a report: approved or not, a prioritized list of findings with file and line, and which beads you created or updated.',
    ].join('\n'),
    agent: null,
    skills: [],
  },
];

function hash(projectPath) {
  return crypto.createHash('sha1').update(projectPath).digest('hex');
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

function newId() {
  return crypto.randomUUID();
}

function validId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function titleFrom(text) {
  const line = String(text).replace(/\s+/g, ' ').trim();
  return line.length > 60 ? line.slice(0, 60).trimEnd() + '…' : line || 'New chat';
}

function summary(chat) {
  const { id, title, agent, stepId, beadId, createdAt, updatedAt } = chat;
  return { id, title, agent, stepId: stepId ?? null, beadId: beadId ?? chat.beanId ?? null, createdAt, updatedAt,
    ...(chat.buildRequested ? { buildRequested: true } : {}) };
}

function createStore(dir) {
  const ideFile = path.join(dir, 'ide.json');
  const skillsDir = path.join(dir, 'skills');
  const chatsDir = (projectPath) => path.join(dir, 'chats', hash(projectPath));
  const chatFile = (projectPath, chatId) => {
    if (!validId(chatId)) throw new Error('Invalid chat id.');
    return path.join(chatsDir(projectPath), chatId + '.json');
  };
  const stepsFile = (projectPath) => path.join(dir, 'steps', hash(projectPath) + '.json');

  function readIde() {
    const data = readJson(ideFile, {});
    return {
      projects: Array.isArray(data.projects) ? data.projects.filter((p) => p && typeof p.path === 'string') : [],
      settings: { ...DEFAULT_SETTINGS, ...(data.settings && typeof data.settings === 'object' ? data.settings : {}) },
    };
  }

  // Projects

  function listProjects() {
    return readIde().projects.sort((a, b) => (b.lastOpened || '').localeCompare(a.lastOpened || ''));
  }

  function hasProject(projectPath) {
    return typeof projectPath === 'string' && readIde().projects.some((p) => p.path === projectPath);
  }

  function addProject(projectPath) {
    const data = readIde();
    const project = { ...data.projects.find((p) => p.path === projectPath), path: projectPath, name: path.basename(projectPath) || projectPath, lastOpened: new Date().toISOString() };
    data.projects = [project, ...data.projects.filter((p) => p.path !== projectPath)];
    data.settings.lastProject = projectPath;
    writeJson(ideFile, data);
    return project;
  }

  function setMemory(projectPath, { vault, auto }) {
    const data = readIde();
    const project = data.projects.find((p) => p.path === projectPath);
    if (!project) throw new Error('Project is no longer open.');
    if (vault !== undefined) project.vault = vault;
    if (typeof auto === 'boolean') project.autoMemory = auto;
    writeJson(ideFile, data);
  }

  function touchProject(projectPath) {
    const data = readIde();
    const project = data.projects.find((p) => p.path === projectPath);
    if (!project) return;
    project.lastOpened = new Date().toISOString();
    data.settings.lastProject = projectPath;
    writeJson(ideFile, data);
  }

  function removeProject(projectPath) {
    const data = readIde();
    data.projects = data.projects.filter((p) => p.path !== projectPath);
    if (data.settings.lastProject === projectPath) data.settings.lastProject = null;
    writeJson(ideFile, data);
  }

  // Settings

  function getSettings() {
    const { settings } = readIde();
    return {
      lastProject: typeof settings.lastProject === 'string' ? settings.lastProject : null,
      defaultAgent: isAgent(settings.defaultAgent) ? settings.defaultAgent : DEFAULT_SETTINGS.defaultAgent,
      permissionMode: PERMISSION_MODES.includes(settings.permissionMode) ? settings.permissionMode : DEFAULT_SETTINGS.permissionMode,
      agentOptions: cleanAgentOptions(settings.agentOptions),
    };
  }

  function saveSettings(patch) {
    const data = readIde();
    const next = { ...getSettings() };
    if (patch && typeof patch === 'object') {
      if ('lastProject' in patch) {
        if (patch.lastProject !== null && !data.projects.some((p) => p.path === patch.lastProject)) {
          throw new Error('This project is not in the list.');
        }
        next.lastProject = patch.lastProject;
      }
      if ('defaultAgent' in patch) {
        if (!isAgent(patch.defaultAgent)) throw new Error('Unknown agent.');
        next.defaultAgent = patch.defaultAgent;
      }
      if ('permissionMode' in patch) {
        if (!PERMISSION_MODES.includes(patch.permissionMode)) throw new Error('Unknown permission mode.');
        next.permissionMode = patch.permissionMode;
      }
      // { agentOptions: { codex: { model: 'x', effort: 'high' } } } changes only the agents and fields given.
      if ('agentOptions' in patch) {
        const options = patch.agentOptions;
        if (!options || typeof options !== 'object') throw new Error('Invalid model settings.');
        for (const [agent, change] of Object.entries(options)) {
          if (!isAgent(agent)) throw new Error('Unknown agent.');
          if (!change || typeof change !== 'object') throw new Error('Invalid model settings.');
          const current = { ...next.agentOptions[agent] };
          if ('model' in change) {
            const model = typeof change.model === 'string' ? change.model.trim() : change.model;
            if (model !== '' && !isValidModel(model)) throw new Error('Invalid model name.');
            current.model = model;
          }
          if ('effort' in change) {
            if (change.effort !== '' && !isValidEffort(agent, change.effort)) throw new Error('This agent does not support that effort level.');
            current.effort = change.effort;
          }
          next.agentOptions = { ...next.agentOptions, [agent]: current };
        }
      }
    }
    data.settings = next;
    writeJson(ideFile, data);
    return next;
  }

  // Chats

  function listChats(projectPath) {
    let files = [];
    try {
      files = fs.readdirSync(chatsDir(projectPath)).filter((name) => name.endsWith('.json'));
    } catch { /* No chats yet. */ }
    return files.map((name) => readJson(path.join(chatsDir(projectPath), name), null))
      .filter((chat) => chat && validId(chat.id))
      .map(summary)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  function getChat(projectPath, chatId) {
    const chat = readJson(chatFile(projectPath, chatId), null);
    if (!chat) return null;
    if (chat.beanId && !chat.beadId) chat.beadId = chat.beanId;
    if (!Array.isArray(chat.messages)) chat.messages = [];
    return chat;
  }

  function saveChat(projectPath, chat) {
    chat.updatedAt = new Date().toISOString();
    writeJson(chatFile(projectPath, chat.id), chat);
    return chat;
  }

  function createChat(projectPath, { agent, stepId = null, title = '', beadId = null } = {}) {
    if (!isAgent(agent)) throw new Error('Unknown agent.');
    const step = stepId ? listSteps(projectPath).find((s) => s.id === stepId) : null;
    if (stepId && !step) throw new Error('Step not found.');
    const explicit = cleanText(title, 200).trim();
    const now = new Date().toISOString();
    const chat = {
      id: newId(),
      title: explicit || (step ? step.name : 'New chat'),
      autoTitle: !explicit,
      agent,
      stepId: step ? step.id : null,
      beadId: typeof beadId === 'string' && beadId ? beadId.slice(0, 120) : null,
      sessionId: null,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    writeJson(chatFile(projectPath, chat.id), chat);
    return chat;
  }

  function renameChat(projectPath, chatId, title) {
    const chat = getChat(projectPath, chatId);
    if (!chat) throw new Error('Chat not found.');
    const next = cleanText(title, 200).trim();
    if (!next) throw new Error('The title cannot be empty.');
    chat.title = next;
    chat.autoTitle = false;
    return saveChat(projectPath, chat);
  }

  function deleteChat(projectPath, chatId) {
    fs.rmSync(chatFile(projectPath, chatId), { force: true });
  }

  // Steps

  function listSteps(projectPath) {
    const steps = readJson(stepsFile(projectPath), null);
    if (!Array.isArray(steps)) return DEFAULT_STEPS.map((step) => ({ ...step, skills: [...step.skills] }));
    return steps.filter((step) => step && validId(step.id)).map(normalizeStep).map((step) => {
      if (legacyPrompts[step.id] === crypto.createHash('sha256').update(step.prompt).digest('hex')) {
        step.prompt = DEFAULT_STEPS.find((item) => item.id === step.id).prompt;
      }
      return step;
    });
  }

  function normalizeStep(step) {
    return {
      id: step.id,
      name: cleanText(step.name, 80).trim() || 'Untitled step',
      prompt: cleanText(step.prompt, 20000),
      agent: isAgent(step.agent) ? step.agent : null,
      skills: Array.isArray(step.skills) ? [...new Set(step.skills.filter((id) => typeof id === 'string' && id.length <= 120))] : [],
    };
  }

  function saveStep(projectPath, step) {
    if (!step || typeof step !== 'object') throw new Error('Invalid step.');
    if (step.id != null && !validId(step.id)) throw new Error('Invalid step id.');
    if (!cleanText(step.name, 80).trim()) throw new Error('The step needs a name.');
    const steps = listSteps(projectPath);
    const next = normalizeStep({ ...step, id: step.id || newId() });
    const index = steps.findIndex((s) => s.id === next.id);
    if (index >= 0) steps[index] = next; else steps.push(next);
    writeJson(stepsFile(projectPath), steps);
    return next;
  }

  function deleteStep(projectPath, stepId) {
    writeJson(stepsFile(projectPath), listSteps(projectPath).filter((s) => s.id !== stepId));
  }

  return {
    dir, skillsDir,
    listProjects, setMemory, hasProject, addProject, touchProject, removeProject,
    getSettings, saveSettings,
    listChats, getChat, saveChat, createChat, renameChat, deleteChat,
    listSteps, saveStep, deleteStep,
  };
}

module.exports = { createStore, DEFAULT_STEPS, titleFrom, writeJson };
