const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

const PLATFORM_LABELS = {
  twitter: 'X (Twitter)',
  reddit: 'Reddit',
  xiaohongshu: '小红书',
  bilibili: 'B站',
  'linux-do': 'LINUX DO',
  github: 'GitHub',
  telegram: 'Telegram',
  chrome: 'Chrome',
};

const BRIDGE_STATES = {
  connected: {
    icon: '✓',
    tone: 'green',
    label: '已连接',
    detail: 'Browser Bridge 扩展通信正常',
  },
  disconnected: {
    icon: '✗',
    tone: 'red',
    label: '未连接',
    detail: '未检测到可用的 Chrome Browser Bridge 连接，请安装扩展或打开授权窗口',
  },
  profile_unavailable: {
    icon: '!',
    tone: 'yellow',
    label: '配置不可用',
    detail: '当前选中的 Chrome 配置未连接或存在多个可用配置，请先选择目标配置',
  },
  probe_failed: {
    icon: '✗',
    tone: 'red',
    label: '探测失败',
    detail: 'Chrome 桥接探针返回异常状态，请检查扩展连接或重启浏览器',
  },
};

const SITE_STATES = {
  authenticated: { icon: '✓', tone: 'green', label: '已授权' },
  login_required: { icon: '!', tone: 'yellow', label: '需要登录' },
  bridge_required: { icon: '!', tone: 'yellow', label: '等待桥接' },
  probe_failed: { icon: '✗', tone: 'red', label: '探测失败' },
  tool_missing: { icon: '✗', tone: 'red', label: '缺少工具' },
  disabled: { icon: '-', tone: 'dim', label: '已停用' },
};

const ERROR_EXPLANATIONS = {
  AUTH_REQUIRED: '需要登录后才能访问',
  NEED_LOGIN: '尚未登录或会话已过期',
  SECURITY_BLOCK: '触发站点安全拦截',
  NETWORK_BLOCK: '网络访问受限或被拦截',
  BROWSER_CONNECT: '浏览器桥接连接失败',
  NEED_SETUP: 'Browser Bridge 尚未完成初始化',
  BRIDGE_UNHEALTHY: '桥接扩展状态异常',
  TIMEOUT: '探针执行超时',
  INVALID_OUTPUT: '上游命令输出格式无效',
  INVALID_IDENTITY: '未能识别有效登录身份',
  GITHUB_AUTH_CHECK_FAILED: 'GitHub CLI 认证状态检查失败',
  ENOENT: '未找到所需可执行文件',
};

const ACTION_STATES = {
  pending: { label: '待处理', tone: 'yellow' },
  opened: { label: '已打开', tone: 'cyan' },
  completed: { label: '已完成', tone: 'green' },
  manual: { label: '需手动', tone: 'red' },
};

const ACTION_TYPES = {
  install_bridge: '安装 OpenCLI 浏览器扩展',
  select_profile: '选择 Chrome 浏览器配置',
  browser_login: '浏览器网页登录',
  install_gh: '安装 GitHub CLI (gh)',
  device_oauth: 'GitHub OAuth 设备授权',
};

const ACTION_HINTS = {
  'Run seekseek profile and then seekseek profile use <connected-profile>, or reconnect the selected profile.':
    '请先运行 `seekseek profile` 查看已连接配置，再执行 `seekseek profile use <配置ID>`，或重新连接当前配置。',
  'Sign in here only if this Chrome profile needs an account.':
    '仅当该 Chrome 配置需要访问此平台时才需登录。',
  'Install GitHub CLI and rerun seekseek setup github.':
    '请先安装 GitHub CLI (gh)，完成后重新运行 `seekseek setup github`。',
  'Open these links in one Chrome profile and enable Browser Bridge.':
    '请在同一个 Chrome 窗口中打开上述链接并启用 Browser Bridge 扩展。',
  'Open this URL in the Chrome profile connected to Browser Bridge.':
    '请在已连接 Browser Bridge 的 Chrome 配置中打开该链接并完成登录。',
  'Run seekseek login github in an interactive terminal.':
    '请在交互式终端中运行 `seekseek login github` 完成 GitHub 登录。',
};

const TITLES = {
  status: 'SeekSeek 状态总览',
  doctor: 'SeekSeek 环境诊断',
  setup: 'SeekSeek 授权向导',
  login: 'SeekSeek 平台登录',
};

function isWideCodePoint(code) {
  return (
    (code >= 0x1100 && code <= 0x115f)
    || (code >= 0x2e80 && code <= 0x9fff)
    || (code >= 0xac00 && code <= 0xd7a3)
    || (code >= 0xf900 && code <= 0xfaff)
    || (code >= 0xfe10 && code <= 0xfe19)
    || (code >= 0xfe30 && code <= 0xfe6f)
    || (code >= 0xff00 && code <= 0xff60)
    || (code >= 0xffe0 && code <= 0xffe6)
  );
}

export function shouldUseColor(stream = process.stdout, env = process.env) {
  if (env.NO_COLOR != null && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR === '0' || env.FORCE_COLOR === 'false') return false;
  if (env.FORCE_COLOR != null && env.FORCE_COLOR !== '') return true;
  if (env.TERM === 'dumb') return false;
  return Boolean(stream?.isTTY);
}

export function stripAnsi(text) {
  return String(text).replace(ANSI_PATTERN, '');
}

export function displayWidth(text) {
  let width = 0;
  for (const ch of stripAnsi(text)) {
    const code = ch.codePointAt(0);
    width += isWideCodePoint(code) ? 2 : 1;
  }
  return width;
}

export function padEndDisplay(text, targetWidth) {
  const padding = Math.max(0, targetWidth - displayWidth(text));
  return `${text}${' '.repeat(padding)}`;
}

export function createStyler(color = false) {
  const wrap = code => (text => (color ? `\x1b[${code}m${text}\x1b[0m` : String(text)));
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    red: wrap('31'),
    green: wrap('32'),
    yellow: wrap('33'),
    cyan: wrap('36'),
  };
}

function platformLabel(platform) {
  return PLATFORM_LABELS[platform] ?? platform;
}

function formatErrorNote(code, detailed) {
  if (!code) return '';
  if (!detailed) return code;
  const explanation = ERROR_EXPLANATIONS[code];
  return explanation ? `${explanation} (${code})` : code;
}

function translateHint(action) {
  if (!action.hint) {
    if (action.type === 'device_oauth' && action.state === 'pending') {
      return '运行 `seekseek login github` 或 `seekseek setup github` 启动授权';
    }
    return '';
  }
  return ACTION_HINTS[action.hint] ?? action.hint;
}

function formatPlatformSummary(statuses, styler) {
  const counts = {
    authenticated: 0,
    login_required: 0,
    issue: 0,
    disabled: 0,
  };
  for (const item of statuses) {
    if (item.state === 'authenticated') counts.authenticated += 1;
    else if (item.state === 'login_required' || item.state === 'bridge_required') counts.login_required += 1;
    else if (item.state === 'disabled') counts.disabled += 1;
    else counts.issue += 1;
  }
  const parts = [];
  if (counts.authenticated) parts.push(styler.green(`${counts.authenticated} 可用`));
  if (counts.login_required) parts.push(styler.yellow(`${counts.login_required} 需登录`));
  if (counts.issue) parts.push(styler.red(`${counts.issue} 异常`));
  if (counts.disabled) parts.push(styler.dim(`${counts.disabled} 已停用`));
  return parts.length ? ` (${parts.join(' · ')})` : '';
}

function formatEnvironmentSection(envInfo, styler) {
  const rows = [
    ['状态目录', envInfo.stateDir],
    ['OpenCLI 配置', envInfo.opencliConfigDir],
    ['Chrome 浏览器', envInfo.chromePath ? `${styler.green('已检测到')} ${styler.dim(`(${envInfo.chromePath})`)}` : styler.yellow('未找到可执行文件')],
    ['GitHub CLI', envInfo.ghPath ? `${styler.green('已检测到')} ${styler.dim(`(${envInfo.ghPath})`)}` : styler.yellow('未安装 (gh)')],
  ];
  return [
    styler.bold('运行环境'),
    ...rows.map(([label, value]) => `  ${padEndDisplay(label, 14)} ${value}`),
  ];
}

function formatBridgeSection(bridge, detailed, styler) {
  const meta = BRIDGE_STATES[bridge.state] ?? {
    icon: '?',
    tone: 'yellow',
    label: bridge.state,
    detail: '',
  };
  const badge = styler[meta.tone](`${meta.icon} ${meta.label}`);
  const codeText = bridge.code ? ` ${styler.dim(`(${formatErrorNote(bridge.code, detailed)})`)}` : '';
  if (!detailed) {
    return [`${styler.bold('Chrome 桥接')}   ${badge}${codeText}`];
  }
  const lines = [
    styler.bold('Chrome 桥接'),
    `  状态          ${badge}${codeText}`,
  ];
  if (meta.detail) {
    lines.push(`  说明          ${meta.detail}`);
  }
  if (bridge.state === 'profile_unavailable' && Array.isArray(bridge.profiles) && bridge.profiles.length) {
    lines.push(`  已发现配置    ${bridge.profiles.join(', ')}`);
  }
  return lines;
}

function formatPlatformTable(statuses, detailed, styler) {
  const headerTitle = `${styler.bold('平台授权状态')}${formatPlatformSummary(statuses, styler)}`;
  const rows = statuses.map(site => {
    const meta = SITE_STATES[site.state] ?? { icon: '?', tone: 'yellow', label: site.state };
    const nameCol = platformLabel(site.platform);
    const idCol = site.platform;
    const statusPlain = `${meta.icon} ${meta.label}`;
    const statusStyled = styler[meta.tone](statusPlain);
    let noteCol = formatErrorNote(site.code, detailed);
    if (!noteCol && site.state === 'tool_missing') {
      noteCol = detailed ? '未检测到 GitHub CLI (gh)' : '缺少 gh';
    } else if (!noteCol && site.state === 'bridge_required') {
      noteCol = detailed ? '需先恢复 Chrome 桥接连接' : '等待桥接';
    } else if (!noteCol && site.state === 'disabled') {
      noteCol = detailed ? '默认停用' : '─';
    }
    return { nameCol, idCol, statusStyled, noteCol };
  });

  const nameWidth = Math.max(8, displayWidth('平台'), ...rows.map(r => displayWidth(r.nameCol)));
  const idWidth = Math.max(8, displayWidth('标识'), ...rows.map(r => displayWidth(r.idCol)));
  const statusWidth = Math.max(10, displayWidth('状态'), ...rows.map(r => displayWidth(r.statusStyled)));
  const noteHeader = detailed ? '说明' : '代码 / 说明';
  const noteWidth = Math.max(displayWidth(noteHeader), ...rows.map(r => displayWidth(r.noteCol)));
  const totalWidth = nameWidth + idWidth + statusWidth + noteWidth + 8;

  const lines = [
    headerTitle,
    `  ${padEndDisplay('平台', nameWidth)}  ${padEndDisplay('标识', idWidth)}  ${padEndDisplay('状态', statusWidth)}  ${noteHeader}`,
    `  ${'─'.repeat(Math.min(Math.max(totalWidth, 42), 78))}`,
  ];
  for (const row of rows) {
    const note = row.noteCol ? (row.noteCol === '─' ? styler.dim('─') : row.noteCol) : '';
    lines.push(
      `  ${padEndDisplay(row.nameCol, nameWidth)}  ${padEndDisplay(styler.dim(row.idCol), idWidth)}  ${padEndDisplay(row.statusStyled, statusWidth)}  ${note}`,
    );
  }
  return lines;
}

function formatActionLines(actions, command, styler) {
  const heading = command === 'setup' || command === 'login' ? '操作结果' : '待处理操作';
  const lines = [styler.bold(`${heading} (${actions.length})`)];
  actions.forEach((action, index) => {
    const stateMeta = ACTION_STATES[action.state] ?? { label: action.state, tone: 'yellow' };
    const badge = styler[stateMeta.tone](`[${stateMeta.label}]`);
    const target = platformLabel(action.platform);
    const typeLabel = ACTION_TYPES[action.type] ?? action.type;
    lines.push(`  ${index + 1}. ${badge} ${target} · ${typeLabel}`);
    if (action.url) {
      lines.push(`     链接：${styler.cyan(action.url)}`);
    }
    const hint = translateHint(action);
    if (hint) {
      lines.push(`     建议：${hint}`);
    }
  });
  return lines;
}

function allActiveAuthenticated(statuses) {
  const active = statuses.filter(site => site.state !== 'disabled');
  return active.length > 0 && active.every(site => site.state === 'authenticated');
}

export function formatReport(report, { command = 'doctor', color = false, envInfo } = {}) {
  const styler = createStyler(color);
  const detailed = command !== 'status';
  const title = TITLES[command] ?? TITLES.doctor;
  const sections = [[styler.bold(title)]];

  if (command === 'doctor' && envInfo) {
    sections.push(formatEnvironmentSection(envInfo, styler));
  }
  if (report.bridge?.state && report.bridge.state !== 'not_checked') {
    sections.push(formatBridgeSection(report.bridge, detailed, styler));
  }
  sections.push(formatPlatformTable(report.platforms ?? [], detailed, styler));

  const actions = report.actions ?? [];
  if (command === 'status') {
    if (actions.length) {
      sections.push([
        `${styler.yellow('提示：')}共有 ${actions.length} 项待处理操作，可运行 ${styler.cyan('seekseek doctor')} 查看详情，或运行 ${styler.cyan('seekseek setup')} 启动授权。`,
      ]);
    } else if (allActiveAuthenticated(report.platforms ?? [])) {
      sections.push([styler.green('✓ 所有已检查平台均已就绪，可直接开始调研。')]);
    } else if ((report.platforms ?? []).some(site => site.state === 'probe_failed')) {
      sections.push([
        `${styler.yellow('提示：')}部分平台探针异常，可运行 ${styler.cyan('seekseek doctor')} 查看诊断详情。`,
      ]);
    }
  } else if (actions.length) {
    sections.push(formatActionLines(actions, command, styler));
  } else if (allActiveAuthenticated(report.platforms ?? [])) {
    sections.push([styler.green('✓ 所有已检查平台均已就绪，可直接开始调研。')]);
  }

  return sections.map(block => block.join('\n')).join('\n\n');
}

export function formatUsage(supportedPlatforms, { color = false } = {}) {
  const styler = createStyler(color);
  const platformRows = Object.keys(supportedPlatforms)
    .map(id => `${padEndDisplay(id, 13)} ${platformLabel(id)}`)
    .join('\n  ');

  return [
    `${styler.bold('SeekSeek CLI')} — 跨平台调研与授权诊断工具`,
    '',
    styler.bold('常用命令'),
    `  ${padEndDisplay('seekseek status [平台...]', 34)} 快速查看桥接与各平台授权概览`,
    `  ${padEndDisplay('seekseek doctor [平台...]', 34)} 完整环境诊断、错误说明与排障建议`,
    `  ${padEndDisplay('seekseek setup [平台...]', 34)} 检查并自动打开缺失的授权/登录入口`,
    `  ${padEndDisplay('seekseek login [平台...]', 34)} 启动交互式登录流程（支持 GitHub 终端授权）`,
    `  ${padEndDisplay('seekseek profile [use <配置>]', 34)} 查看或切换已连接的 Chrome 配置`,
    `  ${padEndDisplay('seekseek opencli <平台> <动作> [...]', 34)} 转发受支持的只读站内采集命令到 OpenCLI`,
    '',
    styler.bold('常用选项'),
    `  ${padEndDisplay('--json', 34)} 输出原始英文状态码与结构化 JSON（供 Agent/脚本使用）`,
    `  ${padEndDisplay('-h, --help', 34)} 显示本帮助信息`,
    '',
    styler.bold('支持平台'),
    `  ${platformRows}`,
    '',
    styler.bold('说明'),
    '  • 终端默认输出结构化中文报告；设置 NO_COLOR=1 可关闭颜色高亮。',
    '  • Telegram 默认停用；多 Chrome 配置时请先用 `seekseek profile` 查看并选择。',
    '',
    styler.bold('示例'),
    `  ${styler.cyan('seekseek status')}`,
    `  ${styler.cyan('seekseek doctor reddit github')}`,
    `  ${styler.cyan('seekseek setup --json')}`,
    `  ${styler.cyan('seekseek opencli reddit search "AI agent" -f json')}`,
  ].join('\n');
}

export function formatError(message, { color = false } = {}) {
  const styler = createStyler(color);
  return `${styler.red('seekseek 错误：')}${message}`;
}
