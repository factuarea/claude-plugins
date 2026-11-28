// Real-server harness only. No mock server, auth, Company selection or write execution.
// Operator-owned fixture is mandatory; no fixture credentials or IDs are shipped.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateDiscoveryFixture } from './discovery-fixture.mjs';
import { NativeMcpClient, assertNativeFailure as nativeFailure } from './native-mcp-client.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contract = JSON.parse(await readFile(path.join(root, 'plugin-contract.json'), 'utf8'));
const live = process.env.FACTUAREA_CRM_LIVE === '1';
let prepared;

async function setup() {
  if (prepared) return prepared;
  const filename = process.env.FACTUAREA_CRM_FIXTURE;
  assert.ok(filename, 'A private fixture from actual native resources is required');
  const mode = (await stat(filename)).mode & 0o777;
  assert.equal(mode, 0o600, 'Fixture must have mode 0600');
  const fixture = JSON.parse(await readFile(filename, 'utf8'));
  const credentials = validateDiscoveryFixture(fixture, contract);
  const clients = [];
  const seenTokens = new Set();
  // Resolve and distinguish all credentials before the first network operation.
  const tokens = credentials.map((credential) => {
    const token = process.env[credential.token_env];
    assert.ok(typeof token === 'string' && token.startsWith('fact_test_'), 'Probe requires isolated fact_test_ API keys in the private environment');
    assert.ok(!seenTokens.has(token), 'Read/write and Companies A/B need distinct native credentials');
    seenTokens.add(token);
    return token;
  });
  for (const token of tokens) {
    const client = new NativeMcpClient(token, fixture.protocol_version, contract);
    await client.initialize();
    clients.push(client);
  }
  prepared = { fixture, readA: clients[0], writeA: clients[1], readB: clients[2] };
  return prepared;
}

function payload(response) {
  assert.ok(response.result && !response.error && response.result.isError !== true, 'Actual native read must succeed');
  const texts = response.result.content?.filter((item) => item.type === 'text');
  assert.ok(texts?.length === 1, 'Exactly one native JSON resource response required');
  return JSON.parse(texts[0].text);
}

test('real authenticated tools/list distinguishes read and write grants, including original WRITE queries', { skip: !live }, async () => {
  const { fixture, readA, writeA } = await setup();
  const reads = await readA.list();
  const writes = await writeA.list();
  assert.ok(reads.has(fixture.read_call.name), 'Actual native read tool should be available');
  assert.ok(writes.has(fixture.write_tool), 'Actual qualified native write tool should be available');
  for (const tool of contract.tools.filter((item) => item.scope.endsWith(':write') || item.scope.endsWith(':delete'))) {
    assert.ok(!reads.has(tool.name), 'READ credential cannot discover writer privilege, even for original queries');
  }
});

test('real toolcall returns the actual Company A resource and never mutates with read scope', { skip: !live }, async () => {
  const { fixture, readA } = await setup();
  const visible = await readA.list();
  assert.ok(visible.has(fixture.read_call.name));
  // Each test can run independently; refuse the denial probe if discovery
  // already reveals that the intended read credential has writer privilege.
  for (const tool of contract.tools.filter((item) => item.scope.endsWith(':write') || item.scope.endsWith(':delete'))) {
    assert.ok(!visible.has(tool.name), 'Read credential exposes writer privilege; refuse the denial probe');
  }
  assert.equal(payload(await readA.call(fixture.read_call)).data.id, fixture.read_call.expected_id);
  nativeFailure(await readA.call(fixture.denied_write_call), fixture.denied_write_failure);
});

test('Company B actual credential cannot read the same Company A private resource', { skip: !live }, async () => {
  const { fixture, readB } = await setup();
  assert.ok((await readB.list()).has(fixture.read_call.name), 'Company B needs its own current read grant before the tenant probe');
  nativeFailure(await readB.call(fixture.read_call), fixture.cross_company_failure);
});

test('an actually unavailable provider is absent or a typed failure, never fabricated empty data', { skip: !live }, async () => {
  const { fixture, writeA } = await setup();
  const call = fixture.provider_unavailable.call;
  const visible = await writeA.list();
  if (!visible.has(call.name)) return;
  nativeFailure(await writeA.call(call), fixture.provider_unavailable.failure);
});
