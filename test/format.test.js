import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  displayWidth,
  formatError,
  formatReport,
  formatUsage,
  padEndDisplay,
  shouldUseColor,
  stripAnsi,
} from '../lib/format.js';
import { platforms } from '../lib/health.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliPath = join(__dirname, '..', 'bin', 'seekseek.js');

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [cliPath, ...args], {
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      code: error.status ?? 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

const sampleDoctorReport = {
  bridge: { state: 'connected' },
  platforms: [
    { platform: 'twitter', state: 'authenticated' },
    { platform: 'reddit', state: 'probe_failed', code: 'SECURITY_BLOCK' },
    { platform: 'xiaohongshu', state: 'authenticated' },
    { platform: 'bilibili', state: 'authenticated' },
    { platform: 'linux-do', state: 'login_required', code: 'AUTH_REQUIRED' },
    { platform: 'github', state: 'login_required' },
    { platform: 'telegram', state: 'disabled' },
  ],
  actions: [
    { platform: 'linux-do', type: 'browser_login', url: 'https://linux.do/login', state: 'pending' },
    { platform: 'github', type: 'device_oauth', state: 'pending' },
  ],
};

const sampleEnvInfo = {
  stateDir: 'C:\\Users\\dwx\\.seekseek',
  opencliConfigDir: 'C:\\Users\\dwx\\.seekseek\\opencli',
  chromePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ghPath: 'C:\\Program Files\\GitHub CLI\\gh.exe',
};

test('displayWidth and padEndDisplay account for CJK double-width and ANSI sequences', () => {
  assert.equal(displayWidth('小红书'), 6);
  assert.equal(displayWidth('X (Twitter)'), 11);
  assert.equal(displayWidth('\x1b[32m✓ 已授权\x1b[0m'), 8);
  const padded = padEndDisplay('\x1b[32m✓ 已授权\x1b[0m', 12);
  assert.equal(displayWidth(padded), 12);
  assert.ok(padded.endsWith('    '));
});

test('shouldUseColor respects NO_COLOR, FORCE_COLOR, TERM=dumb, and TTY state', () => {
  assert.equal(shouldUseColor({ isTTY: true }, {}), true);
  assert.equal(shouldUseColor({ isTTY: false }, {}), false);
  assert.equal(shouldUseColor({ isTTY: true }, { NO_COLOR: '1' }), false);
  assert.equal(shouldUseColor({ isTTY: false }, { FORCE_COLOR: '1' }), true);
  assert.equal(shouldUseColor({ isTTY: true }, { FORCE_COLOR: '0' }), false);
  assert.equal(shouldUseColor({ isTTY: true }, { TERM: 'dumb' }), false);
});

test('formatReport in doctor mode renders Chinese sections, preserved codes, and aligned rows', () => {
  const output = formatReport(sampleDoctorReport, {
    command: 'doctor',
    color: false,
    envInfo: sampleEnvInfo,
  });
  assert.ok(output.includes('SeekSeek 环境诊断'));
  assert.ok(output.includes('运行环境'));
  assert.ok(output.includes('C:\\Users\\dwx\\.seekseek'));
  assert.ok(output.includes('Chrome 桥接'));
  assert.ok(output.includes('✓ 已连接'));
  assert.ok(output.includes('平台授权状态 (3 可用 · 2 需登录 · 1 异常 · 1 已停用)'));
  assert.ok(output.includes('触发站点安全拦截 (SECURITY_BLOCK)'));
  assert.ok(output.includes('需要登录后才能访问 (AUTH_REQUIRED)'));
  assert.ok(output.includes('待处理操作 (2)'));
  assert.ok(output.includes('[待处理] LINUX DO · 浏览器网页登录'));
  assert.ok(output.includes('https://linux.do/login'));
  assert.ok(output.includes('[待处理] GitHub · GitHub OAuth 设备授权'));

  const tableLines = output.split('\n').filter(line => line.startsWith('  X (Twitter)') || line.startsWith('  小红书') || line.startsWith('  Telegram'));
  assert.equal(tableLines.length, 3);
  const statusCols = tableLines.map(line => line.indexOf('✓') !== -1 ? line.indexOf('✓') : line.indexOf('-'));
  assert.equal(new Set(statusCols.map((idx, i) => displayWidth(tableLines[i].slice(0, idx)))).size, 1);
});

test('formatReport differentiates status overview from doctor diagnostic mode', () => {
  const statusOut = formatReport(sampleDoctorReport, {
    command: 'status',
    color: false,
    envInfo: sampleEnvInfo,
  });
  assert.ok(statusOut.includes('SeekSeek 状态总览'));
  assert.ok(!statusOut.includes('运行环境'));
  assert.ok(!statusOut.includes('待处理操作 (2)'));
  assert.ok(statusOut.includes('共有 2 项待处理操作，可运行 seekseek doctor 查看详情'));
  assert.ok(statusOut.includes('SECURITY_BLOCK'));
});

test('formatReport emits ANSI sequences only when color is enabled', () => {
  const plain = formatReport(sampleDoctorReport, { command: 'doctor', color: false });
  const colored = formatReport(sampleDoctorReport, { command: 'doctor', color: true });
  assert.equal(/\x1b\[[0-9;]*m/.test(plain), false);
  assert.equal(/\x1b\[[0-9;]*m/.test(colored), true);
  assert.equal(stripAnsi(colored), plain);
});

test('formatReport handles disconnected bridge, profile_unavailable, setup results, and healthy state', () => {
  const disconnectedOut = formatReport({
    bridge: { state: 'disconnected' },
    platforms: [{ platform: 'reddit', state: 'bridge_required' }],
    actions: [{
      platform: 'chrome',
      type: 'install_bridge',
      url: 'https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk',
      state: 'opened',
    }],
  }, { command: 'setup', color: false });
  assert.ok(disconnectedOut.includes('SeekSeek 授权向导'));
  assert.ok(disconnectedOut.includes('✗ 未连接'));
  assert.ok(disconnectedOut.includes('操作结果 (1)'));
  assert.ok(disconnectedOut.includes('[已打开] Chrome · 安装 OpenCLI 浏览器扩展'));

  const profileOut = formatReport({
    bridge: { state: 'profile_unavailable', profiles: ['p1', 'p2'] },
    platforms: [{ platform: 'twitter', state: 'bridge_required' }],
    actions: [{
      platform: 'chrome',
      type: 'select_profile',
      state: 'manual',
      hint: 'Run seekseek profile and then seekseek profile use <connected-profile>, or reconnect the selected profile.',
    }],
  }, { command: 'doctor', color: false });
  assert.ok(profileOut.includes('已发现配置    p1, p2'));
  assert.ok(profileOut.includes('[需手动] Chrome · 选择 Chrome 浏览器配置'));
  assert.ok(profileOut.includes('seekseek profile use <配置ID>'));

  const healthyOut = formatReport({
    bridge: { state: 'connected' },
    platforms: [
      { platform: 'twitter', state: 'authenticated' },
      { platform: 'telegram', state: 'disabled' },
    ],
    actions: [],
  }, { command: 'doctor', color: false });
  assert.ok(healthyOut.includes('✓ 所有已检查平台均已就绪，可直接开始调研。'));
});

test('formatUsage and formatError render Chinese help and error prefix', () => {
  const usage = formatUsage(platforms, { color: false });
  assert.ok(usage.includes('SeekSeek CLI'));
  assert.ok(usage.includes('seekseek status'));
  assert.ok(usage.includes('seekseek doctor'));
  assert.ok(usage.includes('小红书'));
  assert.ok(formatError('未知命令', { color: false }).startsWith('seekseek 错误：'));
});

test('CLI subprocess handles Chinese help and argument validation without runtime dependencies', () => {
  const helpRes = runCli(['--help']);
  assert.equal(helpRes.code, 0);
  assert.ok(helpRes.stdout.includes('常用命令'));

  const doctorHelpRes = runCli(['doctor', '--help']);
  assert.equal(doctorHelpRes.code, 0);
  assert.ok(doctorHelpRes.stdout.includes('seekseek doctor'));

  const badCmdRes = runCli(['bogus']);
  assert.equal(badCmdRes.code, 1);
  assert.ok(badCmdRes.stderr.includes('seekseek 错误：未知命令：bogus'));

  const badSiteRes = runCli(['status', 'weibo']);
  assert.equal(badSiteRes.code, 1);
  assert.ok(badSiteRes.stderr.includes('不支持的平台：weibo'));

  const badOpencliSiteRes = runCli(['opencli', 'weibo', 'search']);
  assert.equal(badOpencliSiteRes.code, 1);
  assert.ok(badOpencliSiteRes.stderr.includes('不支持的平台 "weibo"'));

  const badOpencliActionRes = runCli(['opencli', 'reddit', 'post']);
  assert.equal(badOpencliActionRes.code, 1);
  assert.ok(badOpencliActionRes.stderr.includes('仅支持只读动作'));

  const badProfileRes = runCli(['profile', 'invalid']);
  assert.equal(badProfileRes.code, 1);
  assert.ok(badProfileRes.stderr.includes('用法：seekseek profile'));
});
