import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import readline from 'node:readline'

const MAX_ERROR_LENGTH = 2000

function cleanOutput(value) {
  return String(value ?? '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[已隐藏]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [已隐藏]')
}

function lastMessage(value) {
  return cleanOutput(value).trim().slice(-MAX_ERROR_LENGTH)
}

function processError(code, stderr, failure) {
  if (failure) return new Error(cleanOutput(failure).trim())
  const detail = lastMessage(stderr)
  return new Error(detail || `Agent 进程退出，状态码 ${code ?? 'unknown'}`)
}

function runProcess({
  command,
  args,
  prompt,
  cwd,
  env,
  signal,
  onLine,
}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderr = ''
    let failure = ''
    let aborted = false

    const abort = () => {
      aborted = true
      child.kill('SIGTERM')
    }
    signal?.addEventListener('abort', abort, { once: true })

    const lines = readline.createInterface({ input: child.stdout })
    lines.on('line', (line) => {
      const result = onLine(line)
      if (result?.failure) failure = result.failure
    })

    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-MAX_ERROR_LENGTH * 3)
    })
    child.on('error', reject)
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort)
      if (aborted) {
        resolve({ aborted: true })
        return
      }
      if (code === 0 && !failure) {
        resolve({ aborted: false })
        return
      }
      reject(processError(code, stderr, failure))
    })
    child.stdin.end(prompt)
  })
}

async function runCodex({
  agent,
  prompt,
  cwd,
  env,
  runtimeSessionId,
  signal,
  onEvent,
}) {
  let sessionId = runtimeSessionId || ''
  const args = runtimeSessionId
    ? [
        'exec',
        'resume',
        '--json',
        '--skip-git-repo-check',
        runtimeSessionId,
        '-',
      ]
    : [
        'exec',
        '--json',
        '--skip-git-repo-check',
        '--sandbox',
        'workspace-write',
        '-C',
        cwd,
        '-',
      ]

  await runProcess({
    command: agent.binary,
    args,
    prompt,
    cwd,
    env,
    signal,
    onLine(line) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (event.type === 'thread.started' && typeof event.thread_id === 'string') {
        sessionId = event.thread_id
        if (sessionId !== runtimeSessionId) {
          onEvent({ type: 'runtime_session', sessionId })
        }
      }
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
        const text = cleanOutput(event.item.text)
        if (text) onEvent({ type: 'delta', text })
      }
      if (event.type === 'turn.failed') {
        return {
          failure: event.error?.message || 'Codex 本轮执行失败',
        }
      }
      if (event.type === 'error') {
        return { failure: event.message || 'Codex 返回错误' }
      }
      return null
    },
  })
  return { sessionId: runtimeSessionId || sessionId }
}

async function runGemini({
  agent,
  prompt,
  cwd,
  env,
  runtimeSessionId,
  signal,
  onEvent,
}) {
  const sessionId = runtimeSessionId || randomUUID()
  let streamed = false
  const args = [
    ...(runtimeSessionId
      ? ['--resume', runtimeSessionId]
      : ['--session-id', sessionId]),
    '--skip-trust',
    '--output-format',
    'stream-json',
    '-p',
    prompt,
  ]

  await runProcess({
    command: agent.binary,
    args,
    prompt: '',
    cwd,
    env,
    signal,
    onLine(line) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (event.type === 'init' && typeof event.session_id === 'string') {
        onEvent({ type: 'runtime_session', sessionId: event.session_id })
      }
      if (
        event.type === 'message' &&
        event.role === 'assistant' &&
        typeof event.content === 'string'
      ) {
        if (event.delta) {
          streamed = true
          onEvent({ type: 'delta', text: cleanOutput(event.content) })
        } else if (!streamed && event.content) {
          streamed = true
          onEvent({ type: 'delta', text: cleanOutput(event.content) })
        }
      }
      if (event.type === 'result') {
        if (event.status && event.status !== 'success') {
          return {
            failure:
              event.error?.message ||
              event.error ||
              'Gemini CLI 本轮执行失败',
          }
        }
        if (!streamed && typeof event.response === 'string' && event.response) {
          streamed = true
          onEvent({ type: 'delta', text: cleanOutput(event.response) })
        }
      }
      return null
    },
  })
  return { sessionId }
}

async function runClaude({
  agent,
  prompt,
  cwd,
  env,
  runtimeSessionId,
  signal,
  onEvent,
}) {
  let sessionId = runtimeSessionId || ''
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    ...(runtimeSessionId ? ['--resume', runtimeSessionId] : []),
    prompt,
  ]
  await runProcess({
    command: agent.binary,
    args,
    prompt: '',
    cwd,
    env,
    signal,
    onLine(line) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (typeof event.session_id === 'string' && event.session_id && event.session_id !== sessionId) {
        sessionId = event.session_id
        onEvent({ type: 'runtime_session', sessionId })
      }
      if (event.type === 'assistant' && Array.isArray(event.message?.content)) {
        for (const block of event.message.content) {
          if (block?.type === 'text' && block.text) {
            onEvent({ type: 'delta', text: cleanOutput(block.text) })
          }
        }
      }
      if (event.type === 'result' && event.is_error) {
        return { failure: event.result || 'Claude Code 本轮执行失败' }
      }
      return null
    },
  })
  return { sessionId }
}

async function runDsh({
  agent,
  prompt,
  cwd,
  env,
  runtimeSessionId,
  signal,
  onEvent,
}) {
  let sessionId = runtimeSessionId || ''
  const args = [
    'headless',
    '--json',
    ...(runtimeSessionId ? ['--session-id', runtimeSessionId] : []),
    prompt,
  ]
  await runProcess({
    command: agent.binary,
    args,
    prompt: '',
    cwd,
    env,
    signal,
    onLine(line) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      if (typeof event.session_id === 'string' && event.session_id && event.session_id !== sessionId) {
        sessionId = event.session_id
        onEvent({ type: 'runtime_session', sessionId })
      }
      if (typeof event.delta === 'string' && event.delta) {
        onEvent({ type: 'delta', text: cleanOutput(event.delta) })
      } else if (typeof event.text === 'string' && event.text) {
        onEvent({ type: 'delta', text: cleanOutput(event.text) })
      } else if (event.type === 'error' || event.error) {
        return {
          failure:
            event.error?.message ||
            event.message ||
            String(event.error || 'DSH 执行失败'),
        }
      }
      return null
    },
  })
  return { sessionId }
}

function resolveMagpieModel(agent, modelOverride, fallbackModels = []) {
  const liveIds = fallbackModels
    .map((m) => (typeof m?.id === 'string' ? m.id : ''))
    .filter(Boolean)
  const candidates = [
    modelOverride,
    agent?.magpie?.model,
    agent?.modelRoute,
  ]
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue
    const cleaned = raw.trim().replace(/^magpie\//, '')
    if (
      !cleaned ||
      cleaned === 'default' ||
      cleaned === 'local/default' ||
      cleaned === 'magpie/default' ||
      cleaned === 'team/auto'
    ) {
      continue
    }
    if (liveIds.length === 0) return cleaned
    if (liveIds.includes(cleaned)) return cleaned
    const suffixMatch = liveIds.find(
      (id) => id.endsWith(`/${cleaned}`) || id.toLowerCase() === cleaned.toLowerCase(),
    )
    if (suffixMatch) return suffixMatch
  }
  const preferredFallback =
    liveIds.find(
      (id) => !/uncensored/i.test(id) && /deepseek-v4\.1-flash-1214$/i.test(id),
    ) ||
    liveIds.find((id) => !/uncensored|deepseek-flash$/i.test(id)) ||
    liveIds[0] ||
    ''
  return preferredFallback
}

export async function runViaMagpieGateway({
  agent,
  prompt,
  magpieEndpoint,
  modelOverride,
  fallbackModels = [],
  systemPrompt,
  signal,
  onEvent,
}) {
  if (!magpieEndpoint) {
    throw new Error('本机 Magpie 网关未配置或未在线')
  }
  const model = resolveMagpieModel(agent, modelOverride, fallbackModels)
  if (!model) {
    throw new Error(
      `${agent?.name || '该 Agent'} 尚未在 Magpie 中绑定模型，请先在「本机 Agent」中为其选择模型。`,
    )
  }

  const messages = []
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt })
  } else if (agent?.name) {
    messages.push({
      role: 'system',
      content: `你是运行在 Mulsa 工作区中的 ${agent.name}（通过 Magpie 网关路由模型 ${model}）。请直接、简洁、准确地完成用户的请求。`,
    })
  }
  messages.push({ role: 'user', content: prompt })

  const base = magpieEndpoint.replace(/\/+$/, '')
  const url = `${base}/chat/completions`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer magpie',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
    signal,
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(
      `Magpie 网关返回 ${response.status}（模型 ${model}）：${cleanOutput(errText).slice(0, 300) || response.statusText}`,
    )
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('text/event-stream') || !response.body) {
    const payload = await response.json().catch(() => null)
    const text =
      payload?.choices?.[0]?.message?.content ||
      payload?.output_text ||
      ''
    if (text) onEvent({ type: 'delta', text: cleanOutput(text) })
    return { sessionId: '' }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      let chunk
      try {
        chunk = JSON.parse(data)
      } catch {
        continue
      }
      const delta = chunk?.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta) {
        onEvent({ type: 'delta', text: cleanOutput(delta) })
      }
    }
  }
  return { sessionId: '' }
}

export async function runSessionTurn({
  agent,
  prompt,
  cwd,
  env = process.env,
  runtimeSessionId = '',
  magpieEndpoint = '',
  modelOverride = '',
  fallbackModels = [],
  systemPrompt = '',
  signal,
  onEvent,
}) {
  if (agent?.binary && !modelOverride) {
    if (agent.command === 'codex') {
      return runCodex({
        agent,
        prompt,
        cwd,
        env,
        runtimeSessionId,
        signal,
        onEvent,
      })
    }
    if (agent.command === 'gemini') {
      return runGemini({
        agent,
        prompt,
        cwd,
        env,
        runtimeSessionId,
        signal,
        onEvent,
      })
    }
    if (agent.command === 'claude') {
      return runClaude({
        agent,
        prompt,
        cwd,
        env,
        runtimeSessionId,
        signal,
        onEvent,
      })
    }
    if (agent.command === 'dsh') {
      try {
        return await runDsh({
          agent,
          prompt,
          cwd,
          env,
          runtimeSessionId,
          signal,
          onEvent,
        })
      } catch (error) {
        if (magpieEndpoint) {
          return runViaMagpieGateway({
            agent,
            prompt,
            magpieEndpoint,
            modelOverride,
            fallbackModels,
            systemPrompt,
            signal,
            onEvent,
          })
        }
        throw error
      }
    }
  }

  if (magpieEndpoint) {
    return runViaMagpieGateway({
      agent,
      prompt,
      magpieEndpoint,
      modelOverride,
      fallbackModels,
      systemPrompt,
      signal,
      onEvent,
    })
  }

  if (!agent?.binary) {
    throw new Error('这个 Agent 没有找到可执行的本机 CLI，且 Magpie 网关不可用')
  }
  throw new Error(`${agent.name} 的真实会话执行尚未接入`)
}
