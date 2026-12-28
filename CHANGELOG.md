# Changelog

## 0.3.0 — 2026-12-28

- Read available DSH agent modes, including custom presets. Respect user, Codex and panel choices for new tasks and keep the original mode for continuations.
- Restore task event reading on DSH 0.4 and use the native settings scrollbar.

## 0.2.1 — 2026-12-28

- Support DSH 0.4.0-rc.1 while retaining the 0.3 compatibility range. Verified the Web settings panel, model catalog and read-only session probe on Windows.

## 0.2.0 — 2026-12-17

- 新增手动派发、智能派发（默认）与强制协作。Codex 负责主审与验收，DSH 负责编码或简单辅助工作。保留原配置和历史记录。
- MCP 初始化、Skill 和可选的受信任钩子提供跨项目策略提示。会话指令优先，强制协作属于行为指引。升级两端后重启 DSH 并新建 Codex 会话。
- Manual, Smart (default) and Required collaboration guide delegation across projects. Codex leads review and verification. DSH handles coding or simple support.
- Upgrade both sides, restart DSH and open a new chat. Review optional hooks in `/hooks`. Existing preferences and sessions are preserved. [Installation and limits](https://github.com/Aana11/codex-dsh-bridge/blob/v0.2.0/README.en.md).

## 0.1.1 — 2026-12-17

- 修复插件列表描述，新增中英文元数据。通过 [DSH 自定义索引](https://aana11.github.io/codex-dsh-bridge/index.json)安装和更新固定提交的 Git 包。
- Codex 市场改用 stable 分支，诊断显示两端版本。旧链接请按 [README](https://github.com/Aana11/codex-dsh-bridge/blob/v0.1.1/README.md) 迁移，保留数据目录并重启 DSH。
- Localized plugin metadata, commit-pinned Git installs and native updates via the project index. Releases include a DSH tgz, full ZIP, index and checksums.
- Sync MCP and skill via the stable Codex marketplace branch. See [migration](https://github.com/Aana11/codex-dsh-bridge/blob/v0.1.1/README.en.md) for legacy links. Protocol 1 remains compatible.

## 0.1.0 — 2026-12-17

- Codex marketplace plugin, stdio MCP server, seven tools and delegation skill.
- DSH Host extension with a native codex桥接设置 section, model configuration, recent jobs and connection diagnostics.
- Live model and reasoning discovery, user overrides, per-model preferences and bounded parallel execution.
- Workspace-linked native sessions, event-driven progress snapshots, task results, continuation, cancellation and persistent recovery without automatic prompt replay.
- Windows named pipes and Unix sockets. Windows live acceptance, offline CI on Windows, Linux and macOS.
