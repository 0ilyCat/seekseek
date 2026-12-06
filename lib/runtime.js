import { spawn } from 'node:child_process';
import { accessSync, constants, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve, delimiter } from 'node:path';

const require = createRequire(import.meta.url);
const windows = process.platform === 'win32';

function executable(candidates) {
  for (const file of candidates.filter(Boolean)) {
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch {
      // Try the next installation location.
    }
  }
}

function onPath(...names) {
  return (process.env.PATH ?? '').split(delimiter).filter(Boolean)
    .flatMap(dir => names.map(name => join(dir.replace(/^"|"$/g, ''), name)));
}

function chromePath() {
  if (windows) {
    const locations = [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter(Boolean).map(dir => join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    return executable([...locations, ...onPath('chrome.exe')]);
  }
  return executable([
    process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined,
    ...onPath('google-chrome', 'chromium', 'chromium-browser'),
  ]);
}

function githubPath() {
  if (!windows) return executable(onPath('gh'));
  const winget = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet');
  const packages = winget && join(winget, 'Packages');
  let wingetCandidates = [];
  if (packages) {
    try {
      wingetCandidates = readdirSync(packages)
        .filter(name => name.startsWith('GitHub.cli_'))
        .map(name => join(packages, name, 'bin', 'gh.exe'));
    } catch {
      // WinGet's portable package directory may be absent.
    }
  }
  return executable([
    ...onPath('gh.exe'),
    winget && join(winget, 'Links', 'gh.exe'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'GitHub CLI', 'gh.exe'),
    ...wingetCandidates,
  ]);
}

function capture(file, args, options = {}) {
  if (!file) return Promise.resolve({ errorCode: 'ENOENT', stdout: '' });
  return new Promise(resolve => {
    const child = spawn(file, args, { env: options.env, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    let errorCode;
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.once('error', error => { errorCode ||= error.code; });
    const timer = setTimeout(() => {
      errorCode = 'TIMEOUT';
      child.kill();
    }, 25_000);
    child.once('close', code => {
      clearTimeout(timer);
      resolve({ code, stdout, errorCode });
    });
  });
}

function runInteractive(file, args, env) {
  return new Promise(resolve => {
    const child = spawn(file, args, { env, stdio: 'inherit' });
    child.once('error', () => resolve(1));
    child.once('close', code => resolve(code ?? 1));
  });
}

function launch(file, args) {
  return new Promise(resolve => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore' });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

export function createRuntime() {
  const stateDir = resolve(process.env.SEEKSEEK_HOME || join(homedir(), '.seekseek'));
  const opencliEntry = require.resolve('@jackwener/opencli');
  const opencliConfigDir = process.env.OPENCLI_CONFIG_DIR || join(stateDir, 'opencli');
  const opencliEnv = {
    ...process.env,
    OPENCLI_CONFIG_DIR: opencliConfigDir,
  };
  const gh = githubPath();
  return {
    getEnvInfo() {
      return {
        stateDir,
        opencliConfigDir,
        chromePath: chromePath(),
        ghPath: gh,
      };
    },
    opencli: args => capture(process.execPath, [opencliEntry, ...args], { env: opencliEnv }),
    forward: args => runInteractive(process.execPath, [opencliEntry, ...args], opencliEnv),
    gh: args => capture(gh, args),
    async openChrome(urls) {
      const chrome = chromePath();
      if (!chrome) return false;
      const profileDir = join(stateDir, 'chrome');
      try {
        mkdirSync(profileDir, { recursive: true, mode: 0o700 });
      } catch {
        return false;
      }
      return launch(chrome, [`--user-data-dir=${profileDir}`, '--new-window', ...urls]);
    },
    async loginGithub(interactive) {
      if (!gh) return 'manual';
      const args = ['auth', 'login', '--hostname', 'github.com', '--web'];
      if (interactive) return await runInteractive(gh, args) === 0 ? 'completed' : 'manual';
      if (!windows) return 'manual';
      const result = await capture('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        "Start-Process -FilePath $env:SEEKSEEK_GH_EXE -ArgumentList @('auth','login','--hostname','github.com','--web')",
      ], { env: { ...process.env, SEEKSEEK_GH_EXE: gh } });
      return result.code === 0 && !result.errorCode ? 'opened' : 'manual';
    },
  };
}
