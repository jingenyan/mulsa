# Mulsa 架构

## 目标

Mulsa 要解决的不是“再做一个聊天壳”，而是三个原来分散的问题：

1. 人如何像管理团队一样分配、观察和验收 Agent 工作；
2. 同一份项目上下文如何服务多条并行会话；
3. 不同机器上的 Agent 与 Magpie 模型能力如何安全地形成共享 API。

MVP 由交互控制面和跨机数据面组成。两者可以同机部署，也可以把 Relay 放到具有公网入口的控制节点，把 Connector 留在实际持有模型账号和开发环境的机器上。

## 启动与空状态

Relay 启动时同步扫描本机 `PATH` 中已安装的 Agent CLI，目前覆盖 Codex、Claude Code、Gemini CLI、OpenCode、Aider、Goose、Qwen Code 和 Cursor Agent。扫描结果通过 `/api/local-agents` 与 `/api/gateway/state` 暴露。

除本机设备和探测到的 Agent 外，团队、项目、会话、任务和共享路由都从空状态开始。插件目录默认不安装任何条目；安装记录持久化到本机 `~/.mulsa/plugins.json`。

## 四个核心对象

### Session

Session 是用户发起协作的第一类对象，包含目标、消息、过程事件、Diff、产物和任务关联。

Session 不归属某个 Agent 类型，而是保存当前执行资源：

```ts
type SessionResource =
  | { ownerType: 'agent'; ownerId: string }
  | { ownerType: 'team'; ownerId: string }

interface AgentSession {
  id: string
  ownerType: 'agent' | 'team'
  ownerId: string
  agentId: string      // 当前执行 Agent；团队会话中为团队选出的成员
  modelRoute: string   // Agent 的本机路由，或 team/auto
  // ...
}
```

在执行资源变化时，Mulsa 不复制会话，也不创建隐式新会话。它更新当前会话的执行资源，之前的消息和产物保持原样；切换只影响后续轮次，不向对话流注入系统消息。

UI 中单个 Agent 与其反代 API 是一个组合入口，例如 `Codex · /g/models-codex`；未开启反代时显示 `Codex · 本机运行`。团队是独立入口，不要求用户再选择模型。

### Agent

Agent 是本机扫描与 Magpie 状态合并得到的执行者，同时自己也可能拥有独立会话集合。它不决定会话列表的分组方式。默认 `shared=false`、`proxyEnabled=false`，不会创建虚构经理或演示角色。

启动时，Mulsa 只读读取 Magpie 配置和 Agent 状态，并探测本机 Magpie `/v1/models`。Agent 的当前模型、effort、provider 名称和配置文件路径来自 Magpie；供应商 Key 不进入前端状态，也不复制到 Mulsa。当前界面只能展示这些字段，尚不回写 Magpie。

### Team

团队是一组 Agent 的编排关系，默认数量为零。可通过后续 Workflow 插件或用户配置建立。团队会话由团队自行选择成员与模型，因此入口不再要求用户指定模型。团队不是网关鉴权主体，实际调用仍然落到具体 Agent 与设备。

### Shared Model API

可反代 Agent 对应的模型 API 是网关从 Agent 配置派生的资源：

```text
Agent: Codex
  shared      = true
  proxyEnabled = true
  modelRoute   = group/daily-coding
        │
        ▼
Shared API /g/models-codex
        │
        ▼
Magpie 127.0.0.1:3425/v1
```

“共享”控制目录可见性，“可反代”控制网关是否派生入口。二者分开，避免“能看见 Agent”意外等于“能远程调用它的模型能力”。

## 网关数据面

```mermaid
flowchart LR
  C[任意地点的客户端<br/>Codex / Claude Code / CI] -->|HTTPS + Mulsa API Key| R[Mulsa Gateway<br/>鉴权 · 路由 · 策略]
  R -->|查路由与 Agent 可见性| D[(控制面状态)]
  R -->|WebSocket 出站隧道| T[Connector<br/>Studio Mac]
  T -->|127.0.0.1| M[Magpie]
  M --> P[订阅账号池 / API Key / 本地模型]
  R -.->|同一入口也可发布组合路由| T2[Connector<br/>Build Mini]
  T2 --> M2[Magpie]
```

Relay 不保存供应商账号和原始模型 Key。它只保存 Mulsa 入口 Key、路由策略和设备在线状态。设备侧 Connector 负责把入口 Key 替换为当前设备访问 Magpie 所需的本地密钥。

## 反代流程

1. 客户端请求 `https://gateway/g/<route>/<upstream-path>`。
2. Relay 检查路由是否启用、入口 Key 是否有效。
3. Relay 根据路由找到目标设备，并确认它已有活跃的出站 WebSocket。
4. Relay 生成请求 ID，把方法、路径、头和请求体发送给 Connector。
5. Connector 请求本机 Magpie，并把状态、响应头和响应块流式送回。
6. Relay 写回客户端，直到流结束、取消或超时。

当前 WebSocket 帧使用 JSON 包装 base64 数据，适合 MVP 和协议验证。生产实现应改为二进制帧、显式背压、流量整形和连接级并发限制。

## Connector 鉴权边界

Connector 只允许转发已发布路由对应的路径前缀，不拥有网关管理 API。

- Relay → Connector：使用 `MULSA_TUNNEL_TOKEN` 建立出站隧道。
- 外部客户端 → Relay：使用每条共享路由独立的 Mulsa API Key。
- Connector → Magpie：把请求中的外部鉴权头替换为本地 `MAGPIE_API_KEY`，默认值 `magpie`。
- Magpie → 模型供应商：继续由 Magpie 管理账号池、路由组、故障转移、配额与脱敏。

MVP 没有实现完整配额执行、密钥持久化与多租户角色系统。`rateLimit` 当前是路由元数据，后续应接入令牌桶或集中配额服务。

## 当前实现边界

已经运行的部分：

- React 交互控制面与本地状态；
- 本机 Agent CLI 自动发现与空状态启动；
- Magpie 配置、当前模型、effort 与 Agent 目录的只读接入；
- 插件目录、安装、卸载和本地持久化；
- Relay HTTP 控制面与会话状态 API；
- WebSocket 出站隧道；
- 共享入口鉴权；
- Agent 共享 / 可反代开关与派生入口；
- 正常 Agent 式对话流、问题原文历史列表与浏览器本地持久化；
- Codex 与 Gemini CLI 的无界面执行、流式文本回传和原生会话续聊；
- Connector 到 OpenAI 兼容上游的流式转发；
- 端到端自动化测试。

明确尚未完成：

- 数据库持久化、迁移与多实例一致性；
- 用户登录、组织、RBAC 与成员邀请；
- 除 Codex 与 Gemini CLI 外的 Agent 执行器、工具审批界面与团队自动调度；
- 任意第三方插件下载、签名校验与沙箱执行；
- Magpie Agent 配置回写；
- 配额、账单、审计存储与断线续传；
- TLS 终止、证书签发与公网部署清单；
- Connector 自动更新与平台安装包。

这些边界被单独列出，避免把“可验证的结构”误称为“已经完成的生产系统”。
