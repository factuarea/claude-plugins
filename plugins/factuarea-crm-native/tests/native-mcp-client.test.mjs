// Synthetic HTTP responses prove probe behavior only, never hosted MCP parity.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { NativeMcpClient, assertDiscoveredDescriptor, assertNativeFailure } from './native-mcp-client.mjs';

const contract = JSON.parse(await readFile(new URL('../plugin-contract.json', import.meta.url), 'utf8'));
const sentinel = 'fact_test_offline_probe_sentinel';
const tools = new Map(contract.tools.map((tool) => [tool.name, tool]));
const info = { name: 'offline-sentinel', version: '0.0.0' };
const descriptor = (name) => {
  const tool = tools.get(name);
  return { name, inputSchema: { type: 'object', properties: Object.fromEntries([...tool.required_arguments, ...tool.optional_arguments].map((key) => [key, {}])), required: [...tool.required_arguments] } };
};
const json = (id, result) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'Content-Type': 'application/json' } });
const discover = (id = 1) => json(id, { capabilities: { tools: {} }, supportedVersions: ['2026-07-28'], _meta: { 'io.modelcontextprotocol/serverInfo': info } });
function transport(handler) {
  const calls = [];
  return { calls, fetch: async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, options, body });
    return handler(body, calls.length);
  } };
}

test('modern probe discovers first and sends complete modern metadata and method/name headers', async () => {
  const fake = transport((body) => body.method === 'server/discover' ? discover(body.id) : json(body.id, {}));
  const client = new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch);
  await client.initialize();
  await client.call({ name: 'find_lead', arguments: { id: 'offline-sentinel' } });
  assert.deepEqual(client.serverInfo, info);
  assert.deepEqual(fake.calls.map((call) => call.body.method), ['server/discover', 'tools/call']);
  for (const call of fake.calls) {
    assert.equal(call.options.headers['Mcp-Method'], call.body.method);
    assert.equal(call.body.params._meta['io.modelcontextprotocol/protocolVersion'], '2026-07-28');
    assert.deepEqual(call.body.params._meta['io.modelcontextprotocol/clientCapabilities'], {});
    assert.equal(call.options.redirect, 'error');
  }
  assert.equal(fake.calls[1].options.headers['Mcp-Name'], 'find_lead');
});

for (const protocol of contract.server.protocol_compatibility.legacy_initialize) {
  test(`legacy ${protocol} initializes without modern metadata and acknowledges initialization`, async () => {
    const fake = transport((body) => body.method === 'initialize'
      ? json(body.id, { protocolVersion: protocol, capabilities: { tools: {} }, serverInfo: info })
      : new Response(null, { status: 202 }));
    await new NativeMcpClient(sentinel, protocol, contract, fake.fetch).initialize();
    assert.deepEqual(fake.calls.map((call) => call.body.method), ['initialize', 'notifications/initialized']);
    assert.equal(fake.calls[0].body.params.protocolVersion, protocol);
    assert.equal(Object.hasOwn(fake.calls[0].body.params, '_meta'), false);
    assert.equal(Object.hasOwn(fake.calls[1].body, 'id'), false);
  });
}

test('probe rejects a live key before any HTTP call', () => {
  const fake = transport(() => { throw new Error('Must not reach HTTP'); });
  assert.throws(() => new NativeMcpClient('fact_live_offline_sentinel', '2026-07-28', contract, fake.fetch));
  assert.equal(fake.calls.length, 0);
});

test('modern discovery cannot silently accept another protocol or omit observed server version', async () => {
  for (const result of [
    { supportedVersions: ['2025-06-18'], capabilities: { tools: {} }, serverInfo: info },
    { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } },
  ]) {
    const fake = transport((body) => json(body.id, result));
    await assert.rejects(new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch).initialize());
  }
});

test('tools/list consumes every opaque cursor and compares discovered known schema fields', async () => {
  const fake = transport((body, number) => number === 1
    ? json(body.id, { tools: [descriptor('find_lead')], nextCursor: 'opaque-second-page' })
    : json(body.id, { tools: [descriptor('get_pipeline')] }));
  const listed = await new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch).list();
  assert.deepEqual([...listed.keys()], ['find_lead', 'get_pipeline']);
  assert.equal(fake.calls[1].body.params.cursor, 'opaque-second-page');
});

for (const cursor of ['', null, 1]) {
  test(`invalid native nextCursor ${JSON.stringify(cursor)} cannot truncate discovery to a passing first page`, async () => {
    const fake = transport((body) => json(body.id, { tools: [], nextCursor: cursor }));
    await assert.rejects(new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch).list());
    assert.equal(fake.calls.length, 1);
  });
}

test('repeated cursor and duplicate tool name fail discovery', async () => {
  for (const duplicate of [false, true]) {
    const fake = transport((body) => json(body.id, { tools: duplicate ? [descriptor('find_lead')] : [], nextCursor: 'same-cursor' }));
    await assert.rejects(new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch).list());
    assert.equal(fake.calls.length, 2);
  }
});

test('native schema drift fails while current sequence confirmation metadata is respected', () => {
  const changed = descriptor('find_lead');
  changed.inputSchema.properties.company_id = {};
  assert.throws(() => assertDiscoveredDescriptor(changed, tools.get('find_lead')));
  const sequence = descriptor('enrol_crm_sequence');
  sequence._meta = { 'factuarea/requires_confirmation': true };
  assert.throws(() => assertDiscoveredDescriptor(sequence, tools.get(sequence.name)));
  sequence.inputSchema.required.push('confirmed');
  assert.doesNotThrow(() => assertDiscoveredDescriptor(sequence, tools.get(sequence.name)));
});

test('denial uses its exact semantic code and rejects marker text in a validation error', () => {
  const expected = { native_error_marker: 'insufficient_scope' };
  assert.doesNotThrow(() => assertNativeFailure({ error: { data: { code: 'insufficient_scope' } } }, expected));
  assert.throws(() => assertNativeFailure({ error: { data: { code: 'invalid_param_value', hint: 'insufficient_scope' } } }, expected));
  assert.throws(() => assertNativeFailure({ result: { content: [] } }, expected));
});

test('SSE parser selects the matching JSON-RPC result and modern transport rejects a session', async () => {
  const fake = transport((body) => new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 999, result: {} })}\n\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [] } })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.equal((await new NativeMcpClient(sentinel, '2026-07-28', contract, fake.fetch).list()).size, 0);
  const session = transport((body) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }), { headers: { 'Mcp-Session-Id': 'offline-session' } }));
  await assert.rejects(new NativeMcpClient(sentinel, '2026-07-28', contract, session.fetch).rpc('tools/list'));
});
