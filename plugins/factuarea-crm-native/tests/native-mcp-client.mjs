// Operator probe transport. Offline tests exercise this client, never server parity.
import assert from 'node:assert/strict';

export function assertDiscoveredDescriptor(descriptor, expected) {
  const schema = descriptor.inputSchema;
  assert.equal(schema?.type, 'object', 'Native object inputSchema required');
  assert.ok(schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties));
  assert.deepEqual(Object.keys(schema.properties).sort(),
    [...expected.required_arguments, ...expected.optional_arguments].sort(),
    `${expected.name} fields differ from the pinned source contract`);
  const required = [...expected.required_arguments];
  // Sequence metadata may strengthen the base Source schema for the current operation.
  if (expected.confirmation === 'current-descriptor'
      && descriptor._meta?.['factuarea/requires_confirmation'] === true) required.push('confirmed');
  const actual = schema.required ?? [];
  assert.ok(Array.isArray(actual) && new Set(actual).size === actual.length, 'Unique native required fields required');
  assert.deepEqual([...actual].sort(), required.sort(), `${expected.name} required fields differ from the native contract`);
}

export function assertNativeFailure(response, expected) {
  assert.ok(response.error || response.result?.isError === true, 'A denial must fail explicitly');
  let code = response.error?.data?.code;
  if (code === undefined && response.result?.isError === true) {
    const texts = response.result.content?.filter((item) => item.type === 'text') ?? [];
    assert.equal(texts.length, 1, 'One typed native failure envelope required');
    const envelope = JSON.parse(texts[0].text);
    code = envelope.error?.code ?? envelope.code;
  }
  assert.equal(code, expected.native_error_marker, 'Exact native error code required; message substrings are not proof');
}

export class NativeMcpClient {
  #token;
  #session;
  #protocol;
  #contract;
  #fetch;
  #modern;
  #nextId = 0;
  serverInfo = null;

  constructor(token, protocol, contract, fetcher = fetch) {
    assert.ok(token.startsWith('fact_test_'), 'Probe credentials must be isolated fact_test_ API keys');
    this.#token = token;
    this.#protocol = protocol;
    this.#contract = contract;
    this.#fetch = fetcher;
    this.#modern = contract.server.protocol_compatibility.modern.includes(protocol);
    assert.ok(this.#modern || contract.server.protocol_compatibility.legacy_initialize.includes(protocol), 'Unsupported probe protocol');
  }

  async rpc(method, params = {}, notification = false) {
    const id = ++this.#nextId;
    const headers = { Authorization: `Bearer ${this.#token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': this.#protocol };
    let nativeParams = params;
    if (this.#modern) {
      headers['Mcp-Method'] = method;
      if (method === 'tools/call') headers['Mcp-Name'] = params.name;
      nativeParams = { ...params, _meta: {
        'io.modelcontextprotocol/protocolVersion': this.#protocol,
        'io.modelcontextprotocol/clientCapabilities': {},
        'io.modelcontextprotocol/clientInfo': { name: this.#contract.package, version: this.#contract.package_version },
      } };
    } else if (this.#session) headers['Mcp-Session-Id'] = this.#session;
    const body = notification ? { jsonrpc: '2.0', method, params: nativeParams } : { jsonrpc: '2.0', id, method, params: nativeParams };
    const response = await this.#fetch(this.#contract.server.url, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30000) });
    assert.equal(response.ok, true, `MCP transport failed with HTTP ${response.status}`);
    const session = response.headers.get('mcp-session-id');
    if (this.#modern) assert.equal(session, null, 'Modern Factuarea transport is sessionless');
    else if (session) {
      assert.ok(!this.#session || this.#session === session, 'Native MCP session changed');
      this.#session = session;
    }
    if (notification && [202, 204].includes(response.status)) return null;
    const text = await response.text();
    let message;
    if ((response.headers.get('content-type') || '').includes('text/event-stream')) {
      const messages = text.split(/\r?\n\r?\n/).flatMap((event) => {
        const data = event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        return data ? [JSON.parse(data)] : [];
      });
      message = messages.find((item) => item.id === id);
    } else message = JSON.parse(text);
    assert.ok(message && message.id === id && message.jsonrpc === '2.0', 'Matching native JSON-RPC response required');
    return message;
  }

  async initialize() {
    const response = this.#modern
      ? await this.rpc('server/discover')
      : await this.rpc('initialize', { protocolVersion: this.#protocol, capabilities: {}, clientInfo: { name: this.#contract.package, version: this.#contract.package_version } });
    assert.ok(response.result && !response.error, 'MCP discovery/initialization must succeed');
    assert.ok(response.result.capabilities?.tools, 'Native MCP tools capability required');
    if (this.#modern) assert.ok(response.result.supportedVersions?.includes(this.#protocol), 'Native modern protocol not advertised');
    else assert.equal(response.result.protocolVersion, this.#protocol, 'Unexpected legacy negotiation');
    const info = response.result.serverInfo ?? response.result._meta?.['io.modelcontextprotocol/serverInfo'];
    assert.ok(typeof info?.name === 'string' && info.name.length > 0 && typeof info.version === 'string' && info.version.length > 0,
      'Observed native serverInfo/name/version required for release evidence');
    this.serverInfo = { name: info.name, version: info.version };
    if (!this.#modern) await this.rpc('notifications/initialized', {}, true);
  }

  async list() {
    const discovered = new Map();
    const cursors = new Set();
    const expected = new Map(this.#contract.tools.map((tool) => [tool.name, tool]));
    let cursor;
    do {
      const response = await this.rpc('tools/list', cursor === undefined ? {} : { cursor });
      assert.ok(response.result && !response.error && Array.isArray(response.result.tools), 'Authenticated tools/list required');
      for (const tool of response.result.tools) {
        assert.ok(typeof tool.name === 'string' && tool.inputSchema?.type === 'object', 'Native tool name/schema required');
        assert.ok(!discovered.has(tool.name), 'Duplicate discovery name');
        if (expected.has(tool.name)) assertDiscoveredDescriptor(tool, expected.get(tool.name));
        discovered.set(tool.name, tool);
      }
      cursor = response.result.nextCursor;
      if (cursor !== undefined) {
        assert.ok(typeof cursor === 'string' && cursor.length > 0 && !cursors.has(cursor), 'Advancing nonempty native cursor required');
        cursors.add(cursor);
      }
    } while (cursor !== undefined);
    return discovered;
  }

  async call(call) {
    return this.rpc('tools/call', { name: call.name, arguments: call.arguments });
  }
}
