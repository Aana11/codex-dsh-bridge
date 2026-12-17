# Contributing

Use Node 24 or newer and a Git checkout. No dependency install or compile step is needed.

- Run `npm test` for offline tests. These include simulated job events, permission checks, concurrency, retry deduplication, disconnect recovery and an MCP subprocess.
- Commit the intended files locally and run `npm run build`. The ZIP and checksum under dist are built from HEAD. Inspect the archive before distributing it.
- Keep DSH APIs in src/host.js, durable job state in src/bridge.js, the DSH extension in src/plugin.js and src/client.js, local transport in src/ipc.js and tool definitions in src/tools.js. Do not print diagnostics to MCP stdout.

## Live acceptance

These checks create DSH sessions and workspaces, can incur charges, and require a trusted DSH profile. Use a separate test profile and a unique DSH_BRIDGE_HOME shared by that Host and its test clients. Never use a production Host for forced termination. Install the local plugin as documented in the README. Enable an available model supporting low and max and allow at least two parallel tasks.

1. Open codex桥接设置. Change the parallel limit, model enablement, default and effort. Save, refresh, reopen, and check `node src/main.js doctor`.
2. Set BRIDGE_TEST_MODEL to the full provider/model ID. Run `node tests/live.js`. This creates a temporary folder and visible DSH workspace. Check marker reads, contextual continuation, permitted writes, blocked writes, cancellation, parallelism and recorded request headers.
3. Install the Codex plugin in an isolated CODEX_HOME. Run `node tests/codex.js` from this repository. It starts an ephemeral Codex App Server thread. With BRIDGE_TEST_MODEL set, it sends a real read-only package metadata task. Without that variable it checks tool inventory and model discovery.
4. In an expendable test Host, stop the Host while a long task is running. Check disconnected status. Restart, query the original task, retry with identical requestKey and parameters, and verify the same ID. Confirm the interrupted outcome before continuing the session with a new key.
5. Record actual OS and client versions, model IDs and observed outcomes. Never attach endpoint files, account information or raw session logs.

## Release

Keep package.json, plugin manifest, MCP serverInfo and UI versions aligned. Update both READMEs and CHANGELOG.md. Review staged paths, screenshots and secrets. Push main and check CI. After live acceptance, create an annotated vX.Y.Z tag on the verified commit, push it, and publish the matching ZIP and SHA-256 with release notes. Download and verify the published artifact.
