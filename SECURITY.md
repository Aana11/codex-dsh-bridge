# Security

Report vulnerabilities privately using [GitHub Security Advisories](https://github.com/Aana11/codex-dsh-bridge/security/advisories/new). Include sanitized reproduction steps and versions. Do not post credentials, endpoint files, screenshots with account details, databases or raw logs. Security fixes target the latest release.

请通过上方私密入口反馈安全问题，提供脱敏复现步骤和版本。仅维护最新版本的安全修复。

The plugin runs inside DSH with access to its agent services. The local pipe uses a per-start random endpoint and bearer secret. Keep the data directory private. Processes with the same OS identity can access the bridge. Only link trusted plugin directories. A linked source update can change executable code.

Remote DSH access remains subject to DSH authentication. Do not expose your Host or its owner session to untrusted users. Keep one Host per data directory. Project instructions and model outputs are untrusted inputs. Authorize only the required files, directory and permission. The bridge cannot enforce Codex's sandbox inside DSH. Review changes before accepting them.
