# Changelog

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
