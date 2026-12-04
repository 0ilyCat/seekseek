import { strict as assert } from 'node:assert';
import test from 'node:test';
import { inspect, startLogin, parseOpenCli } from '../lib/health.js';

const success = data => ({ code: 0, stdout: JSON.stringify({ ok: true, data }) });
const failure = code => ({ code: 1, stdout: JSON.stringify({ ok: false, error: { code } }) });

test('a successful doctor envelope with a disconnected bridge skips all site probes and opens one login window', async () => {
  const commands = [];
  const windows = [];
  const runtime = {
    async opencli(args) {
      commands.push(args);
      return success({ extensionConnected: false, connectivity: { ok: false }, profiles: [] });
    },
    async openChrome(urls) {
      windows.push(urls);
      return true;
    },
  };
  const report = await inspect(['reddit', 'bilibili', 'xiaohongshu'], runtime);
  assert.deepEqual(commands, [['doctor']]);
  assert.deepEqual(report.platforms.map(site => site.state), Array(3).fill('bridge_required'));
  assert.equal(windows.length, 0);

  await startLogin(report, runtime, {});
  assert.equal(windows.length, 1);
  assert.equal(windows[0].length, 4);
  assert.equal(report.actions[0].type, 'install_bridge');
  assert.ok(report.actions.every(action => action.state === 'opened'));
  assert.deepEqual(commands, [['doctor']]);
});

test('with a working bridge, setup opens only the site explicitly requiring auth', async () => {
  const tabs = [];
  const runtime = {
    async opencli([site, action, verb, method, args]) {
      if (site === 'doctor') return success({ extensionConnected: true, connectivity: { ok: true } });
      if (site === 'browser') {
        assert.deepEqual([action, verb, method], ['chrome', 'call', 'tabs.create']);
        tabs.push(...JSON.parse(args));
        return success({ id: 17 });
      }
      if (site === 'reddit') return success([{ field: 'Username', value: 'u/private-test-account' }]);
      if (site === 'twitter') return failure('AUTH_REQUIRED');
      if (site === 'bilibili') return failure('NETWORK_BLOCK');
      assert.fail(`unexpected command: ${site}`);
    },
  };
  const report = await inspect(['reddit', 'twitter', 'bilibili'], runtime);
  assert.deepEqual(report.platforms.map(site => site.state), ['authenticated', 'login_required', 'probe_failed']);
  assert.ok(!JSON.stringify(report).includes('private-test-account'));
  await startLogin(report, runtime, {});
  assert.deepEqual(tabs, [{ url: 'https://x.com/i/flow/login' }]);
});

test('multiple Chrome profiles produce a selection action without opening another profile', async () => {
  const runtime = {
    async opencli(args) {
      assert.deepEqual(args, ['doctor']);
      return success({
        extensionConnected: false, connectivity: { ok: false },
        profiles: [{ contextId: 'a' }, { contextId: 'b' }],
      });
    },
  };
  const report = await inspect(['reddit'], runtime);
  await startLogin(report, runtime, {});
  assert.equal(report.bridge.state, 'profile_unavailable');
  assert.equal(report.actions[0].type, 'select_profile');
});

test('a connected extension with a failed probe is reported as unhealthy, not logged out', async () => {
  const runtime = {
    async opencli(args) {
      assert.deepEqual(args, ['doctor']);
      return success({ extensionConnected: true, connectivity: { ok: false }, profiles: [{ contextId: 'a' }] });
    },
  };
  const report = await inspect(['reddit'], runtime);
  assert.equal(report.platforms[0].state, 'probe_failed');
  assert.deepEqual(report.actions, []);
});

test('missing GitHub auth starts device OAuth without probing Chrome', async () => {
  const calls = [];
  const runtime = {
    async gh() { return { code: 0, stdout: '{"hosts":{}}' }; },
    async loginGithub(interactive) {
      calls.push(interactive);
      return 'opened';
    },
  };
  const report = await inspect(['github', 'telegram'], runtime);
  assert.deepEqual(report.platforms.map(site => site.state), ['login_required', 'disabled']);
  await startLogin(report, runtime, { interactive: false });
  assert.deepEqual(calls, [false]);
  assert.equal(report.actions[0].state, 'opened');
});

test('a revoked GitHub token prompts a login and a network error does not', async () => {
  for (const [error, state] of [['HTTP 401: Bad credentials', 'login_required'], ['HTTP 502', 'probe_failed']]) {
    const runtime = {
      async gh() {
        return { code: 0, stdout: JSON.stringify({ hosts: { 'github.com': [{ active: true, state: 'error', error }] } }) };
      },
    };
    const report = await inspect(['github'], runtime);
    assert.equal(report.platforms[0].state, state);
  }
});

test('plain help is not parsed as a successful JSON response', () => {
  assert.equal(parseOpenCli({ stdout: 'Usage: opencli ...' }).error.code, 'INVALID_OUTPUT');
});

test('unexpected GitHub JSON does not trigger OAuth', async () => {
  const runtime = { async gh() { return { code: 0, stdout: '{}' }; } };
  const report = await inspect(['github'], runtime);
  assert.equal(report.platforms[0].state, 'probe_failed');
  assert.deepEqual(report.actions, []);
});
