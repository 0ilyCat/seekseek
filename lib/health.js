const extensionUrl = 'https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk';
const githubCliUrl = 'https://cli.github.com/';
const authRequired = new Set(['AUTH_REQUIRED', 'NEED_LOGIN']);
const bridgeErrors = new Set(['BROWSER_CONNECT', 'NEED_SETUP']);

export const platforms = {
  twitter: { url: 'https://x.com/i/flow/login', read: ['search', 'thread', 'profile', 'tweets'] },
  reddit: { url: 'https://www.reddit.com/login/', read: ['search', 'read', 'subreddit'] },
  xiaohongshu: { url: 'https://creator.xiaohongshu.com/', read: ['search', 'note', 'comments'] },
  bilibili: { url: 'https://passport.bilibili.com/login', read: ['search', 'video', 'comments', 'subtitle'] },
  'linux-do': { url: 'https://linux.do/login', read: ['search', 'topic', 'topic-content'] },
  github: {},
  telegram: {},
};

export function parseOpenCli(result) {
  try {
    const payload = JSON.parse(result.stdout);
    if (typeof payload?.ok === 'boolean') return payload;
  } catch {
    // Plain help, transport errors and process failures do not have a JSON envelope.
  }
  return { ok: false, error: { code: result.errorCode ?? 'INVALID_OUTPUT' } };
}

async function inspectBridge(runtime) {
  const result = parseOpenCli(await runtime.opencli(['doctor']));
  if (!result.ok) return { state: 'probe_failed', code: result.error?.code };
  const { data } = result;
  if (data?.connectivity?.ok === true && data.extensionConnected === true) {
    return { state: 'connected' };
  }
  const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
  const disconnectedProfile = Array.isArray(data?.issues) && data.issues.some(
    issue => typeof issue === 'string' && issue.startsWith('Selected browser profile is not connected:'),
  );
  if (disconnectedProfile || (data?.extensionConnected === false && profiles.length > 1)) {
    return {
      state: 'profile_unavailable',
      profiles: profiles.map(profile => profile.contextId).filter(Boolean),
    };
  }
  if (data?.extensionConnected === false && data.connectivity?.ok !== true && !profiles.length) {
    return { state: 'disconnected' };
  }
  return { state: 'probe_failed', code: 'BRIDGE_UNHEALTHY' };
}

async function inspectGithub(runtime) {
  const result = await runtime.gh(['auth', 'status', '--hostname', 'github.com', '--active', '--json', 'hosts']);
  if (result.errorCode === 'ENOENT') return { state: 'tool_missing' };
  if (result.errorCode) return { state: 'probe_failed', code: result.errorCode };

  let accounts;
  try {
    const { hosts } = JSON.parse(result.stdout);
    if (!hosts || typeof hosts !== 'object' || Array.isArray(hosts)) {
      return { state: 'probe_failed', code: 'INVALID_OUTPUT' };
    }
    accounts = hosts['github.com'] ?? [];
  } catch {
    return { state: 'probe_failed', code: 'INVALID_OUTPUT' };
  }
  if (!Array.isArray(accounts)) return { state: 'probe_failed', code: 'INVALID_OUTPUT' };
  const active = accounts.find(account => account.active === true);
  if (active?.state === 'success') return { state: 'authenticated' };
  if (active?.state === 'refresh_expired') return { state: 'login_required' };
  if (active?.state === 'error') {
    const message = active.error ?? '';
    if (/HTTP 401\b|bad credentials|token.*(?:invalid|expired|revoked)/i.test(typeof message === 'string' ? message : '')) {
      return { state: 'login_required' };
    }
    return { state: 'probe_failed', code: 'GITHUB_AUTH_CHECK_FAILED' };
  }
  if (result.code === 0 && accounts.length === 0) return { state: 'login_required' };
  return { state: 'probe_failed', code: 'GITHUB_AUTH_CHECK_FAILED' };
}

async function inspectSite(platform, bridge, runtime) {
  if (platform === 'github') return inspectGithub(runtime);
  if (platform === 'telegram') return { state: 'disabled' };
  if (bridge.state !== 'connected') {
    return { state: bridge.state === 'probe_failed' ? 'probe_failed' : 'bridge_required', code: bridge.code };
  }
  const result = parseOpenCli(await runtime.opencli([platform, 'whoami', '-f', 'json']));
  const identity = result.data;
  // OpenCLI 2.0.3 returns field/value rows for Reddit's identity probe.
  const hasRedditUsername = platform === 'reddit' && Array.isArray(identity) && identity.some(
    row => row?.field === 'Username' && typeof row.value === 'string' && /^u\/\S+$/.test(row.value),
  );
  if (result.ok && (identity?.logged_in === true || hasRedditUsername)) {
    return { state: 'authenticated' };
  }
  const code = result.error?.code;
  if (authRequired.has(code) || (result.ok && result.data?.logged_in === false)) {
    return { state: 'login_required', code };
  }
  if (bridgeErrors.has(code)) return { state: 'bridge_required', code };
  return { state: 'probe_failed', code: code ?? 'INVALID_IDENTITY' };
}

export async function inspect(sites, runtime) {
  const bridge = sites.some(site => platforms[site].url)
    ? await inspectBridge(runtime)
    : { state: 'not_checked' };
  const statuses = await Promise.all(sites.map(async platform => ({
    platform,
    ...await inspectSite(platform, bridge, runtime),
  })));
  const actions = [];
  if (bridge.state === 'disconnected') {
    actions.push({ platform: 'chrome', type: 'install_bridge', url: extensionUrl, state: 'pending' });
  }
  if (bridge.state === 'profile_unavailable') {
    actions.push({
      platform: 'chrome', type: 'select_profile', state: 'manual',
      hint: 'Run seekseek profile and then seekseek profile use <connected-profile>, or reconnect the selected profile.',
    });
  }
  for (const { platform, state } of statuses) {
    if (platforms[platform].url && (state === 'login_required' || bridge.state === 'disconnected')) {
      actions.push({
        platform, type: 'browser_login', url: platforms[platform].url, state: 'pending',
        ...(bridge.state === 'disconnected' ? { hint: 'Sign in here only if this Chrome profile needs an account.' } : {}),
      });
    }
    if (platform === 'github' && state === 'tool_missing') {
      actions.push({
        platform, type: 'install_gh', url: githubCliUrl, state: 'manual',
        hint: 'Install GitHub CLI and rerun seekseek setup github.',
      });
    }
    if (platform === 'github' && state === 'login_required') {
      actions.push({ platform, type: 'device_oauth', state: 'pending' });
    }
  }
  return { bridge, platforms: statuses, actions };
}

export async function startLogin(report, runtime, options) {
  const pending = report.actions.filter(action => action.state === 'pending');
  const browserActions = pending.filter(action => action.url);
  if (report.bridge.state === 'disconnected' && browserActions.length) {
    const opened = await runtime.openChrome(browserActions.map(action => action.url));
    for (const action of browserActions) action.state = opened ? 'opened' : 'manual';
    if (!opened) {
      browserActions[0].hint = 'Open these links in one Chrome profile and enable Browser Bridge.';
    }
  } else {
    for (const action of browserActions) {
      const result = parseOpenCli(await runtime.opencli([
        'browser', 'chrome', 'call', 'tabs.create', JSON.stringify([{ url: action.url }]),
      ]));
      action.state = result.ok ? 'opened' : 'manual';
      if (!result.ok) action.hint = 'Open this URL in the Chrome profile connected to Browser Bridge.';
    }
  }
  const github = pending.find(action => action.type === 'device_oauth');
  if (github) {
    github.state = await runtime.loginGithub(options.interactive);
    if (github.state === 'manual') github.hint = 'Run seekseek login github in an interactive terminal.';
  }
}
