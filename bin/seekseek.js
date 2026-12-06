#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { inspect, startLogin, platforms } from '../lib/health.js';
import { createRuntime } from '../lib/runtime.js';
import { formatError, formatReport, formatUsage, shouldUseColor } from '../lib/format.js';

async function run(args) {
  const [command, ...rest] = args;
  const color = shouldUseColor(process.stdout);

  if (!command || ['--help', '-h', 'help'].includes(command)) {
    console.log(formatUsage(platforms, { color }));
    return;
  }

  if (command === 'opencli') {
    const [site, action, ...actionArgs] = rest;
    if (!site || !Object.hasOwn(platforms, site)) {
      throw new Error(`不支持的平台 "${site ?? ''}"。请运行 \`seekseek --help\` 查看受支持平台。`);
    }
    const readActions = platforms[site].read;
    if (!readActions?.length) {
      throw new Error(`平台 "${site}" 未开放 \`seekseek opencli\` 只读采集动作。`);
    }
    if (!action || !readActions.includes(action)) {
      throw new Error(
        `平台 "${site}" 仅支持只读动作：${readActions.join(', ')}。如需完整能力请直接调用 \`opencli\`。`,
      );
    }
    const runtime = createRuntime();
    process.exitCode = await runtime.forward([site, action, ...actionArgs]);
    return;
  }

  if (command === 'profile') {
    if (rest.length && (rest.length !== 2 || rest[0] !== 'use' || rest[1].startsWith('-'))) {
      throw new Error('用法：seekseek profile [use <配置ID>]');
    }
    const runtime = createRuntime();
    process.exitCode = await runtime.forward(['profile', ...(rest.length ? rest : ['list'])]);
    return;
  }

  if (!['status', 'doctor', 'setup', 'login'].includes(command)) {
    throw new Error(`未知命令：${command}。请运行 \`seekseek --help\` 查看可用命令。`);
  }

  const { values, positionals } = parseArgs({
    args: rest,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(formatUsage(platforms, { color }));
    return;
  }

  const sites = [...new Set(positionals.length ? positionals : Object.keys(platforms))];
  for (const site of sites) {
    if (!Object.hasOwn(platforms, site)) {
      throw new Error(`不支持的平台：${site}。受支持平台：${Object.keys(platforms).join(', ')}`);
    }
  }

  const runtime = createRuntime();
  const report = await inspect(sites, runtime);
  if (command === 'setup' || command === 'login') {
    await startLogin(report, runtime, { interactive: command === 'login' && !values.json && process.stdin.isTTY });
  }
  if (values.json) {
    console.log(JSON.stringify(report));
    return;
  }
  const envInfo = command === 'doctor' ? runtime.getEnvInfo() : undefined;
  console.log(formatReport(report, { command, color, envInfo }));
}

run(process.argv.slice(2)).catch(error => {
  console.error(formatError(error.message, { color: shouldUseColor(process.stderr) }));
  process.exitCode = 1;
});
