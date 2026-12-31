import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function defaultStoreFile(env = process.env) {
  return (
    env.MULSA_STORE_FILE ||
    path.join(
      env.MULSA_STATE_DIR || path.join(os.homedir(), '.mulsa'),
      'store.json',
    )
  )
}

function defaultData() {
  return {
    sessions: [],
    tasks: [],
    artifacts: [],
    projects: [],
    requestLogs: [],
  }
}

function readStore(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return {
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      tasks: Array.isArray(parsed?.tasks) ? parsed.tasks : [],
      artifacts: Array.isArray(parsed?.artifacts) ? parsed.artifacts : [],
      projects: Array.isArray(parsed?.projects) ? parsed.projects : [],
      requestLogs: Array.isArray(parsed?.requestLogs) ? parsed.requestLogs : [],
    }
  } catch {
    return defaultData()
  }
}

function writeStore(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`)
  fs.renameSync(tmp, file)
}

export function inspectGitProject(dirPath) {
  const resolved = path.resolve(String(dirPath || '').trim())
  if (!resolved || !fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return { exists: false, isGit: false, branch: '', changedFiles: 0, path: resolved }
  }
  const hasGitDir = fs.existsSync(path.join(resolved, '.git'))
  if (!hasGitDir) {
    return { exists: true, isGit: false, branch: '', changedFiles: 0, path: resolved }
  }
  const branchRes = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: resolved,
    encoding: 'utf8',
    timeout: 2000,
  })
  const statusRes = spawnSync('git', ['status', '--short'], {
    cwd: resolved,
    encoding: 'utf8',
    timeout: 2000,
  })
  const branch = branchRes.status === 0 ? branchRes.stdout.trim() : ''
  const changedFiles =
    statusRes.status === 0
      ? statusRes.stdout.split(/\r?\n/).filter((line) => line.trim()).length
      : 0
  return {
    exists: true,
    isGit: true,
    branch,
    changedFiles,
    path: resolved,
  }
}

export function readProjectDiff(dirPath) {
  const resolved = path.resolve(String(dirPath || '').trim())
  if (!resolved || !fs.existsSync(path.join(resolved, '.git'))) {
    return { ok: false, files: [], diff: '', error: '该目录不是 Git 仓库或本机 git 暂不可用' }
  }
  const statusRes = spawnSync('git', ['status', '--short'], {
    cwd: resolved,
    encoding: 'utf8',
    timeout: 3000,
  })
  if (statusRes.status !== 0) {
    return {
      ok: false,
      files: [],
      diff: '',
      error: (statusRes.stderr || '无法读取 git status').trim().slice(0, 300),
    }
  }
  const files = statusRes.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => ({
      status: line.slice(0, 2).trim() || 'M',
      path: line.slice(3).trim(),
    }))
  const diffRes = spawnSync('git', ['diff', '--no-color'], {
    cwd: resolved,
    encoding: 'utf8',
    timeout: 4000,
    maxBuffer: 2 * 1024 * 1024,
  })
  return {
    ok: true,
    files,
    diff: (diffRes.stdout || '').slice(0, 60_000),
  }
}

export function createMulsaStore({
  env = process.env,
  storeFile = defaultStoreFile(env),
  ephemeral = false,
} = {}) {
  let data = ephemeral ? defaultData() : readStore(storeFile)

  function persist() {
    if (!ephemeral) writeStore(storeFile, data)
  }

  return {
    storeFile,
    getSessions() {
      return data.sessions
    },
    saveSessions(sessions) {
      if (!Array.isArray(sessions)) return data.sessions
      data.sessions = sessions.slice(-100)
      persist()
      return data.sessions
    },
    getTasks() {
      return data.tasks
    },
    createTask(input) {
      const nextNum =
        Math.max(
          140,
          ...data.tasks.map((t) => Number(String(t.id).split('-')[1]) || 140),
        ) + 1
      const task = {
        id: `MUL-${nextNum}`,
        title: String(input.title || input.description || '未命名任务').slice(0, 140),
        description: String(input.description || input.title || '').slice(0, 4000),
        status: input.status || 'todo',
        priority: input.priority || 'medium',
        assigneeId: String(input.assigneeId || ''),
        labels: Array.isArray(input.labels) ? input.labels : ['任务'],
        progress: Number(input.progress) || 0,
        updatedAt: '刚刚',
        acceptance: Array.isArray(input.acceptance)
          ? input.acceptance
          : [
              { label: '明确并记录期望结果', done: false },
              { label: '完成实现并补充验证', done: false },
              { label: '人工验收并同步产物', done: false },
            ],
        sessionIds: Array.isArray(input.sessionIds) ? input.sessionIds : [],
        comments: Number(input.comments) || 0,
      }
      data.tasks = [task, ...data.tasks]
      persist()
      return task
    },
    updateTask(taskId, patch) {
      let updated = null
      data.tasks = data.tasks.map((task) => {
        if (task.id !== taskId) return task
        updated = { ...task, ...patch, updatedAt: '刚刚' }
        return updated
      })
      if (updated) persist()
      return updated
    },
    deleteTask(taskId) {
      data.tasks = data.tasks.filter((t) => t.id !== taskId)
      persist()
      return data.tasks
    },
    getProjects() {
      return data.projects.map((project) => ({
        ...project,
        ...inspectGitProject(project.path),
      }))
    },
    addProject(dirPath, name) {
      const info = inspectGitProject(dirPath)
      if (!info.exists) {
        throw new Error(`目录不存在：${info.path}`)
      }
      const existing = data.projects.find((p) => p.path === info.path)
      if (existing) return { ...existing, ...info }
      const project = {
        id: `proj-${randomBytes(3).toString('hex')}`,
        name: String(name || path.basename(info.path) || '项目').slice(0, 60),
        path: info.path,
        addedAt: new Date().toISOString(),
      }
      data.projects = [project, ...data.projects]
      persist()
      return { ...project, ...info }
    },
    removeProject(projectId) {
      data.projects = data.projects.filter((p) => p.id !== projectId)
      persist()
      return this.getProjects()
    },
    recordRequestLog(entry) {
      data.requestLogs = [
        {
          id: `req-${Date.now()}-${randomBytes(2).toString('hex')}`,
          at: new Date().toISOString(),
          ...entry,
        },
        ...data.requestLogs,
      ].slice(0, 100)
      persist()
      return data.requestLogs[0]
    },
    getRequestLogs() {
      return data.requestLogs
    },
  }
}
