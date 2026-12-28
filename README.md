# DSH Bridge

[English](README.en.md) · [下载安装包](https://github.com/Aana11/codex-dsh-bridge/releases/latest) · [更新日志](CHANGELOG.md) · [安全反馈](SECURITY.md)

让 Codex 把一项工作交给正在运行的 DeepSeek Harness（DSH），继续处理其他事，再取回结果。工作区、会话、模型和实际工具调用都在 DSH 内。Codex 负责拆解、选模与验收。

![DSH 任务派发策略与模型配置实机截图](docs/policy.png)

## 快速安装

需要已配置的 DSH、支持插件的 Codex CLI 和 Node.js 24+。确认 `dsh --version`、`codex plugin --help` 和 `node -v` 可用。没有 npm 运行时依赖。

需要 Git。推荐使用 DSH 0.4.0-rc.1 及对应版本的「自定义插件索引」。旧版链接用户先看下方迁移步骤。

1. DSH → 插件 → 实验性插件，开启「自定义插件索引」。在「发现」添加索引源 `https://aana11.github.io/codex-dsh-bridge/index.json`。
2. 选择 **DSH Bridge**，确认来源为 Aana11/codex-dsh-bridge 和发布提交后安装。此索引由项目维护，DSH 不预置。无需批准构建脚本。
3. 在终端安装 Codex 端。保留原市场标识以兼容旧配置，来源为 GitHub 发布分支。

```sh
codex plugin marketplace add Aana11/codex-dsh-bridge --ref stable
codex plugin add dsh-bridge@dsh-bridge-local
```

保持 DSH 运行，在设置 → **codex桥接设置** 选好模型。新建 Codex 会话并调用 `dsh_doctor`，确认 hostVersion 和 mcpVersion 相同。每个数据目录只启用一个 Host。

### 更新与迁移

在 DSH「发现」刷新索引，打开可更新的插件，确认新版。等待任务结束后升级，再同步 Codex 技能和 MCP。

```sh
codex plugin marketplace upgrade dsh-bridge-local
codex plugin add dsh-bridge@dsh-bridge-local
```

重启 DSH 并新建 Codex 会话。特别是首次从旧版升级，热更新可能暂时沿用空描述。若 Codex 仍显示旧版，先移除插件再重新 add。两端独立更新，协议不兼容时请先对齐版本。

**v0.1.0 本地链接用户**先等任务结束，退出 DSH。执行以下命令移除旧安装及本地市场，再按快速安装操作。仅使用 Web 时把 desktop 改为 web。请保留原目录直到验证完成，勿删除 `~/.codex-dsh-bridge`、DSH 数据或更改自定义数据路径。模型偏好、任务和会话均在安装包外。仅卸载也可用以下命令。

```sh
dsh plugin --profile desktop remove codex-dsh-bridge
codex plugin remove dsh-bridge@dsh-bridge-local
codex plugin marketplace remove dsh-bridge-local
```

Git 版原生更新依赖同一仓库的完整提交哈希。分支、标签、链接、Release 压缩包都不具备此更新能力。Release 提供 DSH 标准 tgz、完整 ZIP 和 SHA256SUMS，未发布到 npm 注册表。参见 [DSH 打包说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)和[索引规范](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)。

可以直接这样请 Codex 执行任务。

> 用 DSH 只读检查当前仓库的 package.json，先列出可用模型，选择一个启用的模型执行。你同时检查 README，最后核对两者版本。

## 任务派发策略

打开 **codex桥接设置 → 模型配置**，选中策略后点「保存配置」。首次使用和旧版升级默认采用智能派发，模型偏好、并行上限、历史任务及会话保持不变。使用同一桥接目录的项目共享策略。

| 策略 | Codex 如何分工 |
| --- | --- |
| 手动派发 | 只有明确要求使用 DSH 才派发。 |
| 智能派发（推荐） | 结合复杂度、可并行性、上下文成本和可用模型判断。简单任务通常独立完成。 |
| 强制协作 | 实质性开发原则上安排 DSH 编码或完成简单辅助任务。普通问答和纯审查由 Codex 处理。 |

**Codex 负责主审、集成和最终验收**。可把单个模块实现、补测试或收集指定事实交给 DSH。可以说「这次独立完成」或明确指定模型与推理强度。会话中的要求优先于全局偏好，权限边界仍然有效。DSH 无法连接、模型禁用或审批未通过时，Codex 应说明限制，继续可独立完成的工作。

插件通过 [Skill 隐式匹配](https://developers.openai.com/codex/skills/)和 MCP 初始化说明提供跨项目提示。支持[插件钩子](https://developers.openai.com/codex/hooks/)的客户端可在 `/hooks` 审查并信任 SessionStart 和 UserPromptSubmit。钩子只向本地 Host 请求策略，不转发提示词或会话记录。未信任时，MCP 和 Skill 仍可使用。请在需要时批准具体工具调用。

初始化说明是快照。保存后，现有会话可用 `dsh_models` 查看实时 `config.dispatchPolicy`，受信任的钩子在下一轮重新获取。所有模式均为模型行为指引，插件不能保证模型每次都读取策略或派发，不能强制阻止直接 MCP 调用。仅安装 MCP 不包含 Skill 和钩子。

## 配置

- **模型配置**从 DSH 实时读取供应商、模型、徽标、说明和可选推理强度。将鼠标停在模型名上可看说明。目录未声明的推理选项不开放。更改 DSH 模型后点「刷新模型和模式」，未保存的修改会被重新读取的配置覆盖。
- 打开或关闭每个模型，选择默认强度，设置默认派发模型和 1–32 的并行上限（初始 2），然后点「保存配置」。新任务立即使用新配置。已排队任务保留选模，启动前再次检查可用性，降低并行数不会终止正在执行的任务。
- 模型和强度分别按用户明确指定、Codex 主动选择、面板默认的次序取值。未设强度时尊重 DSH 默认。选「由 Codex 选择」时调用者必须给出模型 ID。禁用、缺失、强度不支持或实际请求不匹配都会报错。目录可见不保证供应商额度或凭据有效。
- **任务记录**展示最近 100 条，展开查看任务 ID、会话 ID、目录、权限、结果和错误，可请求取消。**连接诊断**创建只读空会话，验证接口、权限和选模，不产生推理请求。

## 工具与调用示例

| MCP 工具 | 用途 |
| --- | --- |
| `dsh_models` | 读取实时目录和桥接偏好 |
| `dsh_dispatch` | 异步提交，返回 taskId |
| `dsh_status` | 按 taskId 查进度，省略时列最近记录摘要 |
| `dsh_wait` | 等待 1–60 秒，默认 30 秒，超时返回当前状态 |
| `dsh_continue` | 用该会话最新的已结束 taskId 追加一轮 |
| `dsh_cancel` | 请求取消，继续查询直到确认终态 |
| `dsh_doctor` | 检查通信和目录，加 `probe: true` 检查派发准备 |

以下为工具参数，模型 ID 必须来自本机目录。用实际绝对路径和唯一请求键替换示例。

```json
{
  "requestKey": "check-version-001",
  "cwd": "D:\\projects\\example",
  "goal": "读取 package.json，只返回项目名和版本。",
  "context": "用于发布前一致性检查。",
  "permission": "read-only",
  "model": "opencode-go/deepseek-v4.1-flash",
  "effort": "low"
}
```

新任务的「默认派发模式」从 DSH 实时读取，包含可用的自定义模式。用户指定的模式 ID 填 `userMode`，Codex 自选填 `mode`，两者都省略时使用面板默认模式。面板选择「由 Codex 选择」且请求未指定时，沿用 DSH 默认模式。用 `dsh_models` 查看 `modes` 中的 ID。模式不可用时停止派发，接续会话保持原模式，切换模式请新建任务。

用户点名时填 `userModel` 和 `userEffort`。Codex 自选时填 `model` 和 `effort`。同一请求通信重试须复用相同参数和 requestKey。新指令使用新键。对返回的 ID 调用 `dsh_wait`，例如 `{"taskId":"<id>","seconds":20}`。接续调用 `dsh_continue`，沿用目录和权限，再按当前偏好或传参选模。

```json
{"taskId":"<id>","requestKey":"check-version-002","model":"opencode-go/deepseek-v4.1-flash","goal":"接着检查 README 中的版本是否一致。"}
```

## 架构与边界

```text
Codex → stdio MCP → Windows 命名管道 / Unix socket → DSH Host 插件
                                                   ├─ 模型目录、Agent、工作区与会话
                                                   ├─ SQLite 偏好和任务记录
                                                   └─ DSH 原生设置页
```

- 工作目录按真实路径复用或创建 DSH 工作区，会话挂到其侧栏。文件共享，聊天上下文只传入明确提供的目标、上下文及 DSH 自身会话。没有自动分支、文件复制或 Git 隔离。不要让多个任务同时改同一批文件。
- 默认 `read-only`，仅在授权后指定 `workspace-write`。新会话采用 DSH 对应预设，需额外审批的操作自动拒绝。派发前核对沙箱和审批记录。DSH 独立执行权限策略，Codex 的沙箱和审批不会自动跨进程传递。只在可信项目启用。避免在正在派发的会话里手动改模型、权限或插入指令。
- Codex 插件提供技能和 MCP 工具。本版没有公开接口把外部任务注册成 Codex 的内置子代理卡片。进度来自 DSH 会话事件，通常每 0.65 秒轮询，记录步骤、工具和文本结果，不提供逐字流。状态包括 waiting、running、completed、failed、cancelled、disconnected。
- 请求在提交前记录派发边界，恢复后仅按原请求 ID 读取，不自动重放。Host 被终止时，未完成任务可能显示 interrupted。先检查已有文件再接续。投递无法确认时保留异常，不要换键盲目重试。只能接续本桥接创建的会话。
- 数据默认保存在 `~/.codex-dsh-bridge`。两端可设置一致的 `DSH_BRIDGE_HOME`。只允许一个 DSH Host 拥有该目录。同一用户的 Codex 会话共享记录。SQLite 明文保存任务结果、路径和等待中的指令，DSH 自行保存会话。不要公开数据库、连接文件或日志。

## 诊断与常见问题

![DSH 中的连接诊断](docs/diagnostic.png)

**找不到工具？** 检查 `codex plugin list` 和 Node 的 PATH，在新会话中使用插件。手动 MCP 兼容入口为 `codex mcp add dsh_bridge -- node /absolute/path/to/src/main.js`，与 Codex 插件二选一。

**disconnected？** 确认 DSH 端插件已启用、进程仍在运行、两端使用相同系统账户和数据目录。重新连接后用原 taskId 查询。设置页诊断检查 Host，本机 CLI 诊断还会经过管道。端到端验证需实际派发一次。

## 兼容与验证

Windows 实测 Codex CLI 0.178.0-alpha.5、DSH 0.3.0-rc.3、Node 24.16。验证了 Codex App Server 工具调用、桌面设置和侧栏、目录读取、并行、工作区写入、只读拒写、取消和接续。另用独立 DSH 测试实例验证强制中断、恢复和重复请求。macOS、Linux 提供 Unix socket 实现，尚未完成真实客户端联调。DSH 预览版接口可能变化。见 [贡献指南](CONTRIBUTING.md)。

## 参考与许可

依据 [Codex 插件文档](https://developers.openai.com/plugins/build/plugins)、[MCP](https://developers.openai.com/codex/mcp/) 和 [DSH 源码](https://github.com/deepseek-ai/DeepSeek-Harness/tree/d87fa15ef2c744cab21b4684eb7bd3d882c36a39) 开发。参考以下 MIT 项目的设计，独立实现，无复制或捆绑其代码与资源。

| 项目 | 参考内容 |
| --- | --- |
| [dsh-in-codex](https://github.com/more-nico/dsh-in-codex/tree/9e8b590b099d2865c78cc23f0da014b9df3c0486) | 异步任务和 Codex 技能 |
| [dsh-crew](https://github.com/ZSeven-W/dsh-crew/tree/b00cc6d039cdecf8563b8863aa4b5404285f6e83) | Host 内执行和任务管理 |
| [dsh-subagent-bridge](https://github.com/Dogtiti/dsh-subagent-bridge/tree/8d7c1594b6d7ebcc9e7b4fabae77b33ebc02661b) | 会话事件关联、工作区归属和会话级选模 |
| [cospan](https://github.com/keli-wen/cospan/tree/84e99592dacbd4c4fd64e4a0b8c4509a0bbd5bd7) | 插件市场结构和外部运行时边界 |

[MIT](LICENSE) · 社区项目，与 OpenAI、DeepSeek 无官方隶属关系。
