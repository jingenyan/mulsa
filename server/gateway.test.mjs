import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { connectConnector } from './connector.mjs'
import { createInitialGatewayState } from './gateway-state.mjs'
import { createGatewayServer } from './gateway-server.mjs'
import { discoverLocalAgents } from './local-agents.mjs'
import { discoverMagpie, parseMagpieLs } from './magpie.mjs'
import { createPluginRegistry } from './plugin-registry.mjs'
import { runSessionTurn } from './session-runner.mjs'

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

async function waitFor(predicate, timeoutMs = 3000) {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('Timed out while waiting for gateway state')
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

function createTestState() {
  return {
    machines: [
      {
        id: 'studio-mac',
        name: 'Studio Mac',
        platform: 'test',
        address: 'local',
        status: 'offline',
        connectorVersion: 'test',
        latencyMs: 0,
        magpieStatus: 'connected',
        magpieEndpoint: '127.0.0.1:3425',
        protocols: [],
        agentIds: ['quill'],
      },
    ],
    agents: [
      {
        id: 'quill',
        name: 'Quill',
        role: 'test agent',
        machineId: 'studio-mac',
        runtime: 'test',
        modelRoute: 'group/fast-review',
        visibility: 'private',
        shared: false,
        proxyEnabled: false,
        status: 'online',
        requestsToday: 0,
      },
    ],
    routes: [
      {
        id: 'forge-shared',
        slug: 'forge',
        name: 'Forge test route',
        machineId: 'studio-mac',
        service: 'magpie',
        upstream: 'http://127.0.0.1:3425/v1',
        protocols: ['OpenAI Chat'],
        allowedAgentIds: ['quill'],
        active: true,
        requestsToday: 0,
        errorRate: 0,
        latencyMs: 0,
        keyPreview: 'test',
        rateLimit: '120 req/min',
        authRequired: true,
      },
    ],
  }
}

test('forwards a streaming shared API request through the outbound connector', async (t) => {
  let seenByUpstream
  const upstream = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ data: [{ id: 'test/model' }] }))
      return
    }
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      seenByUpstream = {
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        body: JSON.parse(body),
      }
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('data: first\\n\\n')
      setTimeout(() => {
        response.end('data: second\\n\\n')
      }, 20)
    })
  })
  const upstreamPort = await listen(upstream)

  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map([['forge-shared', 'msk_test_forge']]),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const relayPort = address.port

  const connector = connectConnector({
    relayUrl: `ws://127.0.0.1:${relayPort}/tunnel/connect`,
    machineId: 'studio-mac',
    token: 'mulsa-dev-connector-token',
    localTargets: { magpie: `http://127.0.0.1:${upstreamPort}` },
    reconnect: false,
    logger: { log() {}, warn() {}, error() {} },
  })
  t.after(async () => {
    connector.close()
    await gateway.stop()
    await new Promise((resolve) => upstream.close(resolve))
  })

  await waitFor(() => gateway.machineSockets.has('studio-mac'))

  const response = await fetch(
    `http://127.0.0.1:${relayPort}/g/forge/chat/completions`,
    {
      method: 'POST',
      headers: {
        authorization: 'Bearer msk_test_forge',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'group/daily-coding',
        messages: [{ role: 'user', content: 'ping' }],
      }),
    },
  )

  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/event-stream')
  assert.match(await response.text(), /first[\s\S]*second/)
  assert.equal(seenByUpstream.method, 'POST')
  assert.equal(seenByUpstream.url, '/v1/chat/completions')
  assert.equal(seenByUpstream.authorization, 'Bearer magpie')
  assert.equal(
    JSON.stringify(seenByUpstream).includes('msk_test_forge'),
    false,
  )
  assert.deepEqual(seenByUpstream.body, {
    model: 'group/daily-coding',
    messages: [{ role: 'user', content: 'ping' }],
  })

})

test('rejects missing shared API keys before reaching the connector', async (t) => {
  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map([['forge-shared', 'msk_test_forge']]),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const response = await fetch(
    `http://127.0.0.1:${address.port}/g/forge/chat/completions`,
  )
  assert.equal(response.status, 401)
  assert.equal((await response.json()).error, 'invalid_api_key')
  await gateway.stop()
})

test('returns a clear error when the target machine is offline', async () => {
  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map([['forge-shared', 'msk_test_forge']]),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const response = await fetch(
    `http://127.0.0.1:${address.port}/g/forge/chat/completions`,
    { headers: { authorization: 'Bearer msk_test_forge' } },
  )
  assert.equal(response.status, 503)
  assert.equal((await response.json()).error, 'machine_offline')
  await gateway.stop()
})

test('derives and removes a model API when an agent proxy switch changes', async () => {
  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map(),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const baseUrl = `http://127.0.0.1:${address.port}`

  let response = await fetch(`${baseUrl}/api/gateway/agents/quill`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ proxyEnabled: true }),
  })
  let agent = await response.json()
  assert.equal(agent.shared, true)
  assert.equal(agent.proxyEnabled, true)
  assert.ok(
    gateway.state.routes.some(
      (route) =>
        route.id === 'agent-proxy-quill' &&
        route.slug === 'models-quill' &&
        route.autoGenerated === true,
    ),
  )
  assert.ok(gateway.routeKeys.has('agent-proxy-quill'))

  response = await fetch(`${baseUrl}/api/gateway/agents/quill`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ shared: false }),
  })
  agent = await response.json()
  assert.equal(agent.shared, false)
  assert.equal(agent.proxyEnabled, false)
  assert.equal(
    gateway.state.routes.some((route) => route.id === 'agent-proxy-quill'),
    false,
  )
  assert.equal(gateway.routeKeys.has('agent-proxy-quill'), false)
  await gateway.stop()
})

test('discovers local agent CLIs from PATH without creating demo agents', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mulsa-agents-'))
  const binary = path.join(directory, 'codex')
  fs.writeFileSync(
    binary,
    ['#!/bin/sh', 'echo "codex 1.2.3"', ''].join('\n'),
  )
  fs.chmodSync(binary, 0o755)

  const agents = discoverLocalAgents({
    env: { PATH: directory },
    machineId: 'test-machine',
  })

  assert.equal(agents.length, 1)
  assert.equal(agents[0].id, 'codex')
  assert.equal(agents[0].version, '1.2.3')
  assert.equal(agents[0].machineId, 'test-machine')
  assert.equal(agents[0].proxyEnabled, false)
  assert.equal(agents[0].shared, false)
  fs.rmSync(directory, { recursive: true, force: true })
})

test('persists plugin installation in the local Mulsa state directory', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mulsa-plugins-'))
  const stateFile = path.join(directory, 'plugins.json')
  const registry = createPluginRegistry({ stateFile })

  assert.equal(
    registry.list().filter((plugin) => plugin.installed).length,
    0,
  )
  const installed = registry.install('mcp-github')
  assert.equal(installed.installed, true)
  assert.equal(createPluginRegistry({ stateFile }).list()[1].installed, true)

  registry.uninstall('mcp-github')
  assert.equal(createPluginRegistry({ stateFile }).list()[1].installed, false)
  fs.rmSync(directory, { recursive: true, force: true })
})

function createMagpieFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mulsa-magpie-'))
  const configDir = path.join(root, 'config')
  const cacheDir = path.join(root, 'cache')
  fs.mkdirSync(configDir, { recursive: true })
  fs.mkdirSync(cacheDir, { recursive: true })
  fs.writeFileSync(
    path.join(configDir, 'gateway.json'),
    JSON.stringify({ addr: '127.0.0.1:3425', version: '0.1.7941' }),
  )
  fs.writeFileSync(
    path.join(configDir, 'providers.json'),
    JSON.stringify({
      providers: [
        {
          id: 'acme',
          name: 'Acme',
          host: 'api.acme.test',
          chat: 'https://api.acme.test/v1',
          key: 'sk-never-expose',
          models: ['gpt-x'],
        },
      ],
    }),
  )
  fs.writeFileSync(
    path.join(cacheDir, 'agents-state.json'),
    JSON.stringify({
      version: '0.1.7941',
      state: {
        gateway: 'http://127.0.0.1:3425',
        options: [
          {
            value: 'magpie/acme/gpt-x',
            label: 'GPT X',
            ref: 'acme/gpt-x',
            group: 'Acme',
          },
          { value: 'high', note: '' },
        ],
        optionLists: [[0], [1]],
        agents: [
          {
            id: 'codex',
            name: 'Codex',
            path: '~/.codex/config.toml',
            fields: [
              { key: 'model', label: 'model', value: 'acme/gpt-x', list: 0 },
              { key: 'effort', label: 'effort', value: 'high', list: 1 },
            ],
          },
          {
            id: 'antigravity',
            name: 'Antigravity',
            path: '~/.antigravity/settings.json',
            fields: [{ key: 'model', label: 'model', value: '', list: 0 }],
          },
        ],
      },
    }),
  )
  return { root, configDir, cacheDir }
}

test('reads real Magpie agents, models, and config without exposing keys', () => {
  const fixture = createMagpieFixture()
  const magpie = discoverMagpie({
    configDir: fixture.configDir,
    cacheDir: fixture.cacheDir,
    env: { PATH: '' },
  })

  assert.equal(magpie.version, '0.1.7941')
  assert.equal(magpie.endpoint, 'http://127.0.0.1:3425/v1')
  assert.equal(magpie.agents.length, 2)
  assert.equal(magpie.agents[0].id, 'codex')
  assert.equal(magpie.agents[0].model, 'acme/gpt-x')
  assert.equal(magpie.agents[0].effort, 'high')
  assert.equal(magpie.agents[0].configPath, '~/.codex/config.toml')
  assert.deepEqual(magpie.agents[0].modelOptions[0].ref, 'acme/gpt-x')
  assert.equal(magpie.providers[0].name, 'Acme')
  assert.ok(magpie.models.some((model) => model.id === 'acme/gpt-x'))
  assert.equal(JSON.stringify(magpie).includes('sk-never-expose'), false)
  fs.rmSync(fixture.root, { recursive: true, force: true })
})

test('merges Magpie configuration into gateway agents', () => {
  const fixture = createMagpieFixture()
  const magpie = discoverMagpie({
    configDir: fixture.configDir,
    cacheDir: fixture.cacheDir,
    env: { PATH: '' },
  })
  const state = createInitialGatewayState({
    machine: {
      id: 'studio-mac',
      name: 'Studio Mac',
      platform: 'test',
      address: 'local',
      status: 'offline',
      connectorVersion: 'test',
      latencyMs: 0,
      magpieStatus: 'disconnected',
      magpieEndpoint: '127.0.0.1:3425',
      protocols: [],
      agentIds: [],
    },
    agents: [
      {
        id: 'codex',
        name: 'Codex',
        role: '本机 Agent',
        machineId: 'studio-mac',
        runtime: 'Codex CLI',
        kind: 'builder',
        accent: '#202624',
        softAccent: '#eef0ef',
        command: 'codex',
        binary: '/bin/codex',
        version: '0.1.0',
        modelRoute: 'local/default',
        visibility: 'private',
        shared: false,
        proxyEnabled: false,
        status: 'online',
        requestsToday: 0,
      },
    ],
    magpie,
  })

  const codex = state.agents.find((agent) => agent.id === 'codex')
  assert.equal(codex.modelRoute, 'acme/gpt-x')
  assert.equal(codex.source, 'magpie+local')
  assert.equal(codex.magpie.effort, 'high')
  assert.equal(codex.magpie.configPath, '~/.codex/config.toml')
  assert.ok(state.agents.some((agent) => agent.id === 'antigravity'))
  assert.equal(state.magpie.endpoint, 'http://127.0.0.1:3425/v1')
  assert.deepEqual(
    state.machines[0].agentIds.sort(),
    state.agents.map((agent) => agent.id).sort(),
  )
  assert.equal(state.routes.length, 0)
  fs.rmSync(fixture.root, { recursive: true, force: true })
})

test('runs a real subprocess turn and resumes the native agent session', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mulsa-agent-'))
  const binary = path.join(directory, 'fake-codex')
  fs.writeFileSync(
    binary,
    `#!/usr/bin/env node
let prompt = ''
process.stdin.on('data', (chunk) => prompt += chunk)
process.stdin.on('end', () => {
  const resumed = process.argv.includes('resume')
  console.log(JSON.stringify({ type: 'thread.started', thread_id: resumed ? process.argv[process.argv.length - 2] : 'thread-123' }))
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: (resumed ? 'resume:' : 'start:') + prompt } }))
})
`,
    { mode: 0o755 },
  )
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const agent = {
    id: 'codex',
    name: 'Codex',
    command: 'codex',
    binary,
  }

  const events = []
  const first = await runSessionTurn({
    agent,
    prompt: '你好',
    cwd: directory,
    onEvent: (event) => events.push(event),
  })
  assert.equal(first.sessionId, 'thread-123')
  assert.deepEqual(events, [
    { type: 'runtime_session', sessionId: 'thread-123' },
    { type: 'delta', text: 'start:你好' },
  ])

  const resumedEvents = []
  const resumed = await runSessionTurn({
    agent,
    prompt: '继续',
    cwd: directory,
    runtimeSessionId: first.sessionId,
    onEvent: (event) => resumedEvents.push(event),
  })
  assert.equal(resumed.sessionId, 'thread-123')
  assert.deepEqual(resumedEvents, [
    { type: 'delta', text: 'resume:继续' },
  ])
})

test('parses magpie ls output as a fallback source', () => {
  const agents = parseMagpieLs(
    [
      '  Codex                acme/gpt-x  ·  effort high           ~/.codex/config.toml',
      '  Gemini CLI           auth —  ·  —                          ~/.gemini/settings.json',
    ].join('\n'),
  )
  assert.equal(agents[0].id, 'codex')
  assert.equal(agents[0].model, 'acme/gpt-x')
  assert.equal(agents[0].effort, 'high')
  assert.equal(agents[1].id, 'gemini')
  assert.equal(agents[1].model, null)
  assert.equal(agents[1].provider, 'auth')
})

test('streams a session turn through the local Magpie gateway for non-CLI agents', async (t) => {
  const upstream = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: '你好，' } }] })}\n\n`,
      )
      response.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: '来自 Magpie' } }] })}\n\n`,
      )
      response.end('data: [DONE]\n\n')
      return
    }
    response.writeHead(404)
    response.end()
  })
  const port = await listen(upstream)
  t.after(() => new Promise((resolve) => upstream.close(resolve)))

  const events = []
  await runSessionTurn({
    agent: {
      id: 'dsh',
      name: 'DeepSeek Harness',
      command: 'dsh',
      binary: '',
      magpie: { model: 'magpie/acme/deepseek' },
    },
    prompt: '测试',
    cwd: os.tmpdir(),
    magpieEndpoint: `http://127.0.0.1:${port}/v1`,
    onEvent: (event) => events.push(event),
  })
  assert.deepEqual(events, [
    { type: 'delta', text: '你好，' },
    { type: 'delta', text: '来自 Magpie' },
  ])
})

test('creates and deletes Multica agent teams via /api/teams', async (t) => {
  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map(),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const baseUrl = `http://127.0.0.1:${address.port}`
  t.after(() => gateway.stop())

  let res = await fetch(`${baseUrl}/api/teams`)
  assert.deepEqual((await res.json()).teams, [])

  res = await fetch(`${baseUrl}/api/teams`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: '架构小队',
      description: '协作测试',
      leadAgentId: 'quill',
      agentIds: ['quill'],
    }),
  })
  assert.equal(res.status, 201)
  const created = await res.json()
  assert.equal(created.team.name, '架构小队')
  assert.equal(created.teams.length, 1)

  res = await fetch(`${baseUrl}/api/teams/${created.team.id}`, {
    method: 'DELETE',
  })
  assert.equal(res.status, 200)
  assert.equal((await res.json()).teams.length, 0)
})

test('dynamically registers a second remote machine and its agents over the tunnel', async (t) => {
  const gateway = createGatewayServer({
    port: 0,
    quiet: true,
    apiKeys: new Map(),
    initialState: createTestState(),
  })
  const address = await gateway.start()
  const baseUrl = `http://127.0.0.1:${address.port}`

  const inviteRes = await fetch(`${baseUrl}/api/gateway/invite`)
  assert.equal(inviteRes.status, 200)
  const invite = await inviteRes.json()
  assert.match(invite.joinCommand, /connector\.mjs/)

  const remoteConnector = connectConnector({
    relayUrl: `ws://127.0.0.1:${address.port}/tunnel/connect`,
    machineId: 'office-linux-gpu',
    token: 'mulsa-dev-connector-token',
    reconnect: false,
    logger: { log() {}, warn() {}, error() {} },
  })
  t.after(async () => {
    remoteConnector.close()
    await gateway.stop()
  })

  await waitFor(() =>
    gateway.state.machines.some(
      (m) => m.id === 'office-linux-gpu' && m.status === 'online',
    ),
  )
  const stateRes = await fetch(`${baseUrl}/api/gateway/state`)
  const liveState = await stateRes.json()
  assert.equal(liveState.machines.length, 2)
  assert.ok(
    liveState.machines.some(
      (m) => m.id === 'office-linux-gpu' && m.status === 'online',
    ),
  )
})
