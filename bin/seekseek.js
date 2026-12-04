#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { inspect, startLogin, platforms } from '../lib/health.js';
import { createRuntime } from '../lib/runtime.js';

const usage = `seekseek status [platform...] [--json]
seekseek doctor [platform...] [--json]
seekseek setup [platform...] [--json]
seekseek login [platform...] [--json]
seekseek profile [use <profile>]
seekseek opencli <platform> <action> [args...]

Platforms: ${Object.keys(platforms).join(', ')}
status/doctor probe live authorization. setup/login also start missing logins.
Telegram is disabled by default. To select a connected Chrome profile, use 'seekseek profile use <profile>'.`;

async function run(args) {
  const [command, ...rest] = args;
  if (!command || ['--help', '-h', 'help'].includes(command)) {
    console.log(usage);
    return;
  }
  const runtime = createRuntime();
  if (command === 'opencli') {
    const [site, action, ...actionArgs] = rest;
    if (!Object.hasOwn(platforms, site) || !platforms[site].read?.includes(action)) {
      throw new Error('Expected a supported platform and read action. See seekseek --help.');
    }
    process.exitCode = await runtime.forward([site, action, ...actionArgs]);
    return;
  }
  if (command === 'profile') {
    if (rest.length && (rest.length !== 2 || rest[0] !== 'use' || rest[1].startsWith('-'))) {
      throw new Error('Usage: seekseek profile [use <profile>]');
    }
    process.exitCode = await runtime.forward(['profile', ...(rest.length ? rest : ['list'])]);
    return;
  }
  if (!['status', 'doctor', 'setup', 'login'].includes(command)) {
    throw new Error(`Unknown command: ${command}`);
  }
  const { values, positionals } = parseArgs({
    args: rest,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const sites = [...new Set(positionals.length ? positionals : Object.keys(platforms))];
  for (const site of sites) {
    if (!Object.hasOwn(platforms, site)) throw new Error(`Unknown platform: ${site}`);
  }
  const report = await inspect(sites, runtime);
  if (command === 'setup' || command === 'login') {
    await startLogin(report, runtime, { interactive: command === 'login' && !values.json && process.stdin.isTTY });
  }
  if (values.json) {
    console.log(JSON.stringify(report));
    return;
  }
  if (report.bridge.state !== 'not_checked') console.log(`Chrome Bridge: ${report.bridge.state}`);
  for (const site of report.platforms) {
    console.log(`${site.platform.padEnd(13)} ${site.state}${site.code ? ` (${site.code})` : ''}`);
  }
  for (const action of report.actions) {
    console.log(`${action.state}: ${action.platform} ${action.type}${action.url ? ` ${action.url}` : ''}${action.hint ? ` — ${action.hint}` : ''}`);
  }
}

run(process.argv.slice(2)).catch(error => {
  console.error(`seekseek: ${error.message}`);
  process.exitCode = 1;
});
