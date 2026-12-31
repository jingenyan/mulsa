# Mulsa

**面向本机 Agent、可安装插件和跨机模型反代的 Kettu 风格协作工作台。**

Mulsa 在交互上参考 [Kettu](https://github.com/KettuAI/Kettu) 的干净工作台与并行会话，在团队协作上参考
[Multica](https://github.com/multica-ai/multica) 的共享任务和人工决策，并通过
[Magpie](https://github.com/yetone/magpie) 的本地上游模型组织跨机 API。

## 默认行为

- 启动时扫描本机 `PATH`，只列出真实存在且可执行的 Agent CLI。
- 当前内置识别 Codex、Claude Code、Gemini CLI、OpenCode、Aider、Goose、Qwen Code 和 Cursor Agent。
- 不创建虚构经理、默认团队、演示任务、示例会话或预置共享路由。
- 项目、会话、团队和路由默认都是空的。
- 插件默认不安装，但可以从本地插件目录显式安装并持久化。
- 本机 Agent 默认不共享、不可反代；开启后由同一网关派生 `/g/models-<agent>`。

## 核心体验

### Kettu 风格工作台

- 移除页面级任务标题和装饰性概览，界面直接进入会话。
- 中性纸面、白色圆角面板、紧凑侧栏和少量橙色状态强调。
- 多条独立 Session 并排展示，对话、工具调用、Diff 和人工确认留在同一工作流。

### Session-first 选择入口

新会话输入框只提供一个组合路由：

- 单个 Agent：显示“Agent 名称 + 反代模型 API”，未开启反代时明确显示“本机运行”。
- 团队：只选择团队，由团队自行调度成员和模型，不显示模型选择。
- 会话运行中也可以从底部输入框切换执行入口；只更换后续轮次的执行资源，不生成系统提示或切换日志，历史消息保持不变。

### 会话直接用问题显示

- 不提供“会话名称”输入框，也不生成摘要或标签。
- 并行会话标题和侧栏历史都直接显示用户输入的问题原文。
- 关闭会话标签只是收起，不会删除记录；可以从侧栏“历史会话”重新打开。
- 历史会话保存在当前浏览器的 `localStorage`（`mulsa.sessions.v1`），刷新后仍可恢复。
- 对话区只呈现正常 Agent 客户端式的消息流和底部输入框；不插入环境准备、自动读取、进度百分比、接手说明等装饰性系统记录。
- Codex 与 Gemini CLI 使用真实无界面模式执行并流式回传文本；同一 Agent 的后续轮次恢复它的原生会话，切换 Agent 时携带已有对话上下文。
- Mulsa 不代替用户写入 Gemini 认证，也不会自动把 Gemini CLI 切到 Magpie；未配置认证时会直接显示 CLI 的真实错误。

### 本机 Agent 自动发现

`npm run gateway` 启动时执行真实探测：

```text
GET /api/local-agents
```

探测结果进入 `/api/gateway/state`，前端据此生成可选择的 Agent。不会为了填满界面创建演示成员。

每个 Agent 有独立配置：

- `shared`：是否进入共享目录。
- `proxyEnabled`：是否允许统一网关派生模型 API。
- 开启可反代会同时开启共享并派生 `/g/models-<agent>`。
- 关闭共享会撤销反代与派生路由。

### 插件系统

侧栏“插件”页面提供一个空的已安装列表和可安装目录：

- MCP：Filesystem、GitHub、Memory。
- Skill：Code Review。
- Workflow：Code Delivery。
- Channel：Feishu。
- Provider：OpenAI Compatible、Anthropic。

安装状态写入：

```text
~/.mulsa/plugins.json
```

可用 `MULSA_STATE_DIR` 或 `MULSA_PLUGIN_STATE_FILE` 修改位置。当前插件实现负责目录、安装状态和本地持久化，尚未自动下载或执行第三方任意代码。

### 跨机 Magpie 反代

- 启动时只读读取 Magpie 的 `gateway.json`、`providers.json` 和 Agent 状态，并实时探测 `/v1/models`；不可用时回退到 `magpie ls`。
- 本机 Agent 条目展示 Magpie 中真实的当前模型、effort、provider 和配置文件路径；Mulsa 不复制或下发 provider Key。
- 设备通过出站 WebSocket Connector 连接 Relay，不需要开放入站端口。
- Relay 校验 Mulsa 入口 Key 后，把请求经隧道交给目标设备。
- Connector 将入口鉴权替换为设备本机 `MAGPIE_API_KEY`。
- 支持流式响应，入口密钥不会传给上游。

## 快速开始

环境要求：Node.js 22+。本地完整运行需要三个终端。

终端 1：

```bash
npm install
npm run dev
```

打开 <http://127.0.0.1:4173>。

终端 2：

```bash
npm run gateway
```

Relay 监听 `http://127.0.0.1:8787`。网关会扫描并返回本机识别到的 Agent。

终端 3：

```bash
npm run connector
```

Connector 默认使用本机 hostname 生成设备 ID，并把反代目标指向：

```text
http://127.0.0.1:3425
```

如需覆盖：

```bash
MULSA_MACHINE_ID=my-mac \
MULSA_MACHINE_NAME="My Mac" \
MAGPIE_URL=http://127.0.0.1:3425 \
MAGPIE_API_KEY=magpie \
npm run connector
```

## 为本机 Agent 配置模型路由

Codex、Gemini CLI 等本地 Agent 会自动合并 Magpie 中已配置的当前模型，仍默认不共享、不反代。没有发现 Magpie 配置时，才使用本机探测结果和占位模型路由。

Magpie 配置默认从以下位置读取：

```text
~/.config/magpie/gateway.json
~/.config/magpie/providers.json
~/.cache/magpie/agents-state.json
```

可用 `MUSLA_MAGPIE_CONFIG_DIR`、`MAGPIE_CONFIG_DIR`、`MUSLA_MAGPIE_CACHE_DIR` 或 `MAGPIE_URL` 覆盖。Mulsa 只向界面暴露模型、effort、provider 名称和配置路径等只读元数据，不暴露供应商 Key。

可在启动网关前为某个 Agent 指定 Magpie 路由：

```bash
MULSA_CODEX_MODEL_ROUTE=group/daily-coding \
MULSA_GEMINI_MODEL_ROUTE=group/fast-review \
npm run gateway
```

然后在“跨机网关 → 可见 Agent 目录”开启“共享”和“可反代”。对应模型 API 会出现在“统一模型 API 与共享路由”中，例如：

```text
/g/models-codex
/g/models-gemini
```

再次回到“并行会话”，新会话入口会从：

```text
Codex · 本机运行
```

更新为：

```text
Codex · /g/models-codex
```

该派生入口会使用当前 Magpie 端点与协议。Agent 配置目前是只读展示，界面尚不能把模型或 effort 修改回写到 Magpie。

## 验证

```bash
npm run typecheck
npm run build
npm run test:gateway
```

自动化测试覆盖：

- 本机 Agent CLI 探测；
- 插件安装、持久化、卸载；
- 流式共享 API 反代；
- 入口鉴权隔离；
- 设备离线错误；
- 可反代开关与模型 API 自动派生/撤销。

## 项目结构

```text
src/
  App.tsx                    本地发现、会话与页面状态
  components/
    ParallelWorkbench.tsx    Kettu 风格并行会话与组合路由选择
    TeamWorkbench.tsx        团队空间空状态与协作界面
    GatewayView.tsx          本机 Agent、共享/反代和模型 API
    PluginsView.tsx          插件目录与安装
server/
  local-agents.mjs           本机 Agent CLI 探测
  magpie.mjs                 读取 Magpie 配置、模型目录并过滤敏感信息
  plugin-registry.mjs        插件目录与本地持久化
  gateway-state.mjs          本机设备、Agent 与空路由状态
  gateway-server.mjs         控制面、鉴权、共享路由与 WebSocket Relay
  connector.mjs              出站 Connector 与本机 Magpie 转发
docs/
  architecture.md
  interaction-design.md
```

## 当前边界

这是一个可运行的交互与网关 MVP。当前已接入 Codex 与 Gemini CLI 的真实执行器，其他已探测 Agent 仍只展示、不能发起会话；团队编排、项目持久化、工具审批界面、Magpie Agent 配置回写、RBAC、配额审计、任意第三方插件下载与沙箱执行尚未完成。模型目录和网关配置以 Magpie 与 Connector 的只读真实数据为准。

## 开源协议

Mulsa 使用 [MIT License](LICENSE)。Multica、Kettu 与 Magpie 仅作为设计思路和互操作目标，相关名称与商标归各自项目所有。
