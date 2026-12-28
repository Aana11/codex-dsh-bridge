# DSH Bridge

[简体中文](README.md) · [Download](https://github.com/Aana11/codex-dsh-bridge/releases/latest) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

Delegate a task from Codex to a running DeepSeek Harness (DSH) instance. Codex can work on other tasks while DSH uses its own models and tools. Keep planning, model choice and final review in Codex. Inspect sessions and permissions in DSH.

![Dispatch policy and model settings in DSH (Chinese UI)](docs/policy.png)

## Install and start

Use an existing configured DSH installation, a plugin-capable Codex CLI and Node.js 24+. Check `dsh --version`, `codex plugin --help` and `node -v`. No runtime npm packages are required.

Install Git and use DSH 0.4.0-rc.1 with its matching Custom plugin indexes bundle. For legacy links see migration below.

1. Under Plugins → Experimental plugins, enable Custom plugin indexes. In Discover add `https://aana11.github.io/codex-dsh-bridge/index.json` as a source.
2. Select **DSH Bridge** and confirm the Aana11/codex-dsh-bridge release commit. The project maintains this opt-in index. No build approval is needed.
3. Install the Codex skill and MCP server from the GitHub release branch. The marketplace retains its original identifier.

```sh
codex plugin marketplace add Aana11/codex-dsh-bridge --ref stable
codex plugin add dsh-bridge@dsh-bridge-local
```

Keep DSH running. Choose a model in Settings → **codex桥接设置**. In a fresh Codex chat call `dsh_doctor` and compare hostVersion and mcpVersion. Enable one Host per data directory.

### Update and migrate

Refresh Discover, open the available update and confirm after tasks finish. Sync Codex separately.

```sh
codex plugin marketplace upgrade dsh-bridge-local
codex plugin add dsh-bridge@dsh-bridge-local
```

Restart DSH and start a new Codex chat. Hot reload can retain a blank description on the first upgrade. If Codex still reports an old version, remove the plugin and add it again. Align both versions before use.

**v0.1.0 linked installs** should finish tasks, exit DSH, run the uninstall commands below and repeat installation above. Substitute web for desktop for Web-only profiles. Keep the old folder until verified. Preserve `~/.codex-dsh-bridge`, DSH data and custom home paths. Preferences, history and sessions live outside the package.

```sh
dsh plugin --profile desktop remove codex-dsh-bridge
codex plugin remove dsh-bridge@dsh-bridge-local
codex plugin marketplace remove dsh-bridge-local
```

Native Git updates require a full commit in the same repository. Branches, tags, links and downloaded archives lack that capability. Releases include the standard DSH tgz, full ZIP and SHA256SUMS. No npm registry publication yet. See [packaging](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md) and [indexes](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md).

An example prompt for Codex follows.

> Ask DSH to read this repository’s package.json in read-only mode. First list the available models and select an enabled one. While it works, check the README yourself, then compare the two versions.

## Dispatch policy

In **codex桥接设置 → Models**, select a policy and save. New installs and upgrades default to Smart. Projects sharing the bridge directory share this setting. Model preferences, concurrency, history and sessions are retained.

| Mode | How Codex coordinates work |
| --- | --- |
| Manual | Delegate only on explicit DSH requests. |
| Smart (recommended) | Consider complexity, independent work, context cost and enabled models. Usually handle simple tasks locally. |
| Required collaboration | Involve DSH in substantive development through coding or simple support. Keep Q&A and review-only requests local. |

**Codex leads review, integration and final verification.** DSH can implement a module, write a test or gather specific facts. Explicit choices such as “work alone this time” or a specific model and effort override preferences within existing permissions. Report relevant connection, approval or model failures and continue independently where possible.

[Implicit skill selection](https://developers.openai.com/codex/skills/) and MCP initialization provide cross-project guidance. On compatible clients review and trust SessionStart and UserPromptSubmit in [Codex hooks](https://developers.openai.com/codex/hooks/) via `/hooks`. They request only the policy from the local Host and never forward prompts or transcripts. The skill and MCP remain available without trusted hooks. Approve individual tool requests as needed.

Initialization is a snapshot. Existing chats can read live `config.dispatchPolicy` through `dsh_models` after a save. Trusted hooks refresh on the next turn. These modes guide model behavior. They cannot guarantee a lookup or dispatch, or prevent direct MCP calls. MCP-only installs omit the skill and hooks.

## Configuration

- **Models** reads live providers, models, badges, descriptions and supported reasoning efforts. Hover a name for details. Unsupported or undeclared effort choices stay unavailable. Refresh after changing models in DSH. Refresh discards unsaved changes.
- Enable or disable models individually, select default efforts and a dispatch model, and set a parallel limit of 1–32 (initially 2). Save to apply settings to new tasks. Queued tasks keep their selection and recheck availability before launch. Reducing the limit leaves active tasks alone.
- Model and effort each follow explicit user choice, Codex choice, then panel defaults. DSH supplies any remaining effort default. With “Let Codex choose”, the caller must provide a model ID. Missing or disabled models, unsupported efforts and detected request mismatches produce errors. Catalog presence does not guarantee working credentials or quota.
- **Tasks** shows the latest 100 jobs. Expand a row for IDs, folder, permission, result, error and cancellation. **Connection** verifies the catalog, permissions and model selection in a blank read-only session without sending a model request.

## Tools

| Tool | Purpose |
| --- | --- |
| `dsh_models` | Read the live catalog and bridge settings |
| `dsh_dispatch` | Enqueue work asynchronously and get a taskId |
| `dsh_status` | Inspect progress by taskId or list recent summaries |
| `dsh_wait` | Wait 1–60 seconds, default 30, returning current state on timeout |
| `dsh_continue` | Add a new turn using the latest settled taskId for a session |
| `dsh_cancel` | Request cancellation and poll for confirmation |
| `dsh_doctor` | Probe the connection and catalog. Use `probe: true` to check readiness |

Example arguments for `dsh_dispatch` follow. Use a real absolute folder, a unique key and an ID from your own catalog.

```json
{
  "requestKey": "check-version-001",
  "cwd": "D:\\projects\\example",
  "goal": "Read package.json. Return only the package name and version.",
  "context": "Pre-release consistency check.",
  "permission": "read-only",
  "model": "opencode-go/deepseek-v4.1-flash",
  "effort": "low"
}
```

Default mode lists live DSH agent presets including custom ones. Read IDs from `dsh_models.modes`. New tasks use `userMode` (explicit user choice), then `mode` (Codex choice), then the panel default, then DSH's own default. An unavailable choice blocks dispatch. Continuations keep the original mode. Start a new task to change it.

Put explicit user choices in `userModel` and `userEffort`. Use `model` and `effort` for Codex choices. Retry a transport failure with identical arguments and the same requestKey. Assign a new key to each new instruction. Call `dsh_wait` with `{"taskId":"<id>","seconds":20}`. To continue, pass the following to `dsh_continue`. It keeps the folder and permission and resolves model settings for the new turn.

```json
{"taskId":"<id>","requestKey":"check-version-002","model":"opencode-go/deepseek-v4.1-flash","goal":"Now compare this with the version in README."}
```

## Architecture and boundaries

```text
Codex → stdio MCP → Windows named pipe / Unix socket → DSH Host plugin
                                                      ├─ models, agents, workspaces and sessions
                                                      ├─ SQLite preferences and jobs
                                                      └─ native DSH settings
```

- The Host reuses or creates a workspace for the canonical directory and attaches the session to the sidebar. Agents share files. Chat context comes from the submitted goal, optional context and DSH session. There is no automatic branching, file copying or Git isolation. Avoid overlapping writes.
- Default access is `read-only`. Use `workspace-write` only when authorized. The bridge applies DSH presets to new sessions and denies operations needing extra approval. It checks sandbox and approval events before submitting. DSH enforces its own policy. Codex sandbox rules and approvals do not automatically cross process boundaries. Enable only for trusted projects. Avoid manual model changes, permission changes or extra prompts in active delegated sessions.
- The Codex plugin exposes MCP tools and a skill. This version has no public registration path for external tasks as built-in Codex subagent cards. Progress polls DSH session events roughly every 0.65 seconds for steps, tools and text results. There is no token stream. States are waiting, running, completed, failed, cancelled and disconnected.
- The bridge persists a delivery marker before sending a prompt. Recovery reads events by original request ID without automatic replay. An interrupted Host can leave a failed turn. Inspect partial work before continuing. If delivery is uncertain, retain the original key and investigate. Only sessions created through this bridge are eligible.
- State lives in `~/.codex-dsh-bridge`. Set `DSH_BRIDGE_HOME` identically on both sides to override it. One DSH Host owns the directory. Codex conversations under the same account share records. SQLite stores paths, results and pending instructions in plain text. DSH retains sessions independently. Keep endpoint files, databases and logs private.

## Troubleshooting

![Native connection diagnostic](docs/diagnostic.png)

**Missing tools?** Check `codex plugin list`, Node on PATH and a fresh chat. For MCP-only compatibility use `codex mcp add dsh_bridge -- node /absolute/path/to/src/main.js` instead of installing the Codex plugin.

**Disconnected?** Check that DSH is running with the plugin enabled and both ends use the same OS account and state directory. Query the original taskId after reconnecting. The settings diagnostic checks the Host. The CLI also tests local IPC. Only a live dispatch verifies inference.

## Compatibility and testing

Windows tested with Codex CLI 0.178.0-alpha.5, DSH 0.3.0-rc.3 and Node 24.16. Checks covered Codex App Server calls, native settings and sidebar, discovery, parallel work, workspace writes, read-only rejection, cancellation and continuation. A separate DSH test instance covered forced interruption, recovery and deduplication. macOS and Linux use Unix sockets and still need real-client acceptance. DSH preview APIs may change. See [Contributing](CONTRIBUTING.md).

## References and license

Built against [Codex plugins](https://developers.openai.com/plugins/build/plugins), [MCP](https://developers.openai.com/codex/mcp/) and [DSH source](https://github.com/deepseek-ai/DeepSeek-Harness/tree/d87fa15ef2c744cab21b4684eb7bd3d882c36a39). These MIT projects informed the design. The bridge is independently implemented and redistributes no code or assets from them.

| Project | Design reference |
| --- | --- |
| [dsh-in-codex](https://github.com/more-nico/dsh-in-codex/tree/9e8b590b099d2865c78cc23f0da014b9df3c0486) | Asynchronous delegation and skill guidance |
| [dsh-crew](https://github.com/ZSeven-W/dsh-crew/tree/b00cc6d039cdecf8563b8863aa4b5404285f6e83) | In-Host execution and task management |
| [dsh-subagent-bridge](https://github.com/Dogtiti/dsh-subagent-bridge/tree/8d7c1594b6d7ebcc9e7b4fabae77b33ebc02661b) | Event correlation, workspace membership and session-local models |
| [cospan](https://github.com/keli-wen/cospan/tree/84e99592dacbd4c4fd64e4a0b8c4509a0bbd5bd7) | Marketplace layout and external runtime boundaries |

[MIT](LICENSE). Independent community project, unaffiliated with OpenAI or DeepSeek.
