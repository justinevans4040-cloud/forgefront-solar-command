# DCE Solar Command — Hostile Audit 2026-08-21

## Findings

1. CRITICAL: Server bound to 0.0.0.0 with DCE_ALLOW_UNAUTHENTICATED=1 — LAN clients could read/write /api/state and use copilot endpoints without a token.
2. CRITICAL: /api/solar/copilot/live GET/PUT ran before the auth gate — live sync stayed open even when DCE_API_TOKEN was set.
3. HIGH: Operator README was served as a static file over HTTP.
4. MEDIUM: Inbound webhook secret compared with non-timing-safe !==.
5. MEDIUM: Static path join used weak prefix checks.

## Repairs applied

1. Bind restored to 127.0.0.1 only. Lenovo reaches the app via SSH tunnel :18787 -> :8787.
2. Generated/rotated DCE_API_TOKEN in ~/.config/forgefront/solar-command.env (mode 600); systemd EnvironmentFile wired.
3. Live sync moved behind the API token gate.
4. Added loopback-only /api/session/bootstrap so Firefox on Ubuntu/tunnel can obtain the token without LAN exposure.
5. Client HTML uses apiFetch + x-dce-api-token.
6. Removed README_SOLAR_COMMAND.md from static allowlist.
7. Timing-safe webhook secret compare; hardened static path resolution.
8. DCE_V3_server.test.js: 13/13 pass including new live-auth and bootstrap tests.

## Verification evidence

- health authRequired=true
- unauthenticated /api/state = 401
- unauthenticated /api/solar/copilot/live = 401
- LAN 192.168.0.133:8787 unreachable
- listen socket 127.0.0.1:8787 only
- README_SOLAR_COMMAND.md = 404

## Residual risk (for security talk)

- Token bootstrap is available to any process on the Ubuntu loopback.
- HTTP (not HTTPS) on the private path; tunnel protects Lenovo transit if SSH is trusted.
- Ollama/whisper still local-trust once authenticated; no per-operator RBAC yet.
- Portal capability URLs remain bearer links if issued.
- Browser localStorage holds the API token after bootstrap.
