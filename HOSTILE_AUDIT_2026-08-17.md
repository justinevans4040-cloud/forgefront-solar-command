# DCE Solar Sales V1 — Hostile Audit and Repair

Date: 2026-08-17
Scope: DCE Command Center V3 Solar Sales V1 package, Nancy/Jeff sales behavior engine, local/realtime server boundary, and Vercel deployability.

## Verified findings repaired

1. **Invalid call-state jumps were accepted.** `applyEvent()` previously changed stages without checking whether an event was legal from the current stage. Repaired with deterministic transition enforcement and `invalid_transition` audit records.
2. **Bill receipt path broke after bill request.** `bill_requested` moved the call to VERIFICATION, but `bill_received` was not available there. Repaired; bill receipt remains actionable in VERIFICATION and guidance changes based on receipt state.
3. **Qualification prompt did not advance.** The Live Call guidance kept asking for the highest bill even after it had been captured. Repaired with progressive qualification guidance: highest bill -> yearly average/pattern -> utility -> sun/shade -> future load -> roof screen -> savings bridge.
4. **Jeff example-call concerns were missing.** Payment/monthly-obligation and household/succession concerns from Arthur's example were not modeled. Added first-class branches and handoff fields without inventing contract answers.
5. **Caller-identification guardrail was incomplete.** Added required rep ID plus explicit confirmation that the configured company/vendor identity is approved.
6. **Nearby-work wording could be asserted from a free-text street field.** Added a lead-level `Nearby Work Verified` flag. The engine uses the local-work opener only when that flag is true; otherwise it uses a neutral program opener.
7. **DNC was only a lead status and could be bypassed.** Added persistent `solarDnc` records keyed by normalized phone/email/address; call start is blocked for matching DNC identities even if the original lead is later deleted or duplicated.
8. **Appointment format was ambiguous.** Added explicit appointment type (Phone / Zoom / In-person / Other), required at booking, with a warning against describing one format while scheduling another.
9. **Shared server exposed state without an access token.** Added `DCE_API_TOKEN` protection for shared API routes and a browser session-token flow. Default server bind is now loopback-only; non-loopback binds fail closed without a token unless explicitly overridden.
10. **Generated state/access JSON could be served as static files.** Repaired with a static-file allowlist; state, access tokens, config, tests, and other package files are not exposed by the Node static server.
11. **Inbound webhook failed open when no secret was configured.** Repaired: inbound webhook returns unavailable unless `DCE_WEBHOOK_SECRET` is configured and rejects a wrong secret.
12. **HTTP hosting was assumed to mean the realtime API existed.** Repaired with `/api/health` probing. Static hosts, including Vercel preview, remain local-only instead of repeatedly attempting nonexistent `/api/state` sync.
13. **Vercel deployment shape was undefined.** Added `vercel.json` and `.vercelignore` for a safe static/local-only preview. Full realtime V3 is intentionally not represented as serverless-ready while persistence remains file-backed.
14. **GitHub source-of-truth was a patch instead of a complete integrated artifact.** The obsolete pre-audit patch was removed and the complete hostile-audited ZIP is committed to the feature branch as the canonical integrated artifact; hardened loose engine/server/test/config files are also synchronized.
15. **A duplicate legacy `save()` implementation remained in the integrated HTML.** Removed the stale duplicate so persistence/realtime writes have one implementation path.
16. **CSV exports allowed spreadsheet-formula injection.** String cells beginning with formula-trigger characters are now neutralized before CSV quoting while numeric values remain numeric text.
17. **ICS exports allowed CRLF/property injection.** Calendar text now escapes newlines, commas, semicolons, and backslashes; calendar dates are reduced to eight digits before export.
18. **Workspace backup import could introduce unsafe record identifiers / prototype keys.** Added a workspace-state trust boundary that rejects unsafe IDs and prototype-pollution keys on local load, backup import, BroadcastChannel updates, and remote server state before rendering.

## Sales-source rule retained

Nancy and Jeff example calls remain the behavioral basis. Exact offer claims are still separated from call behavior. Utility/program affiliation, nearby-work references, savings percentages, funding/payment claims, roof-warranty terms, transfer terms, and rate-hike figures remain claim-gated until supported by the current approved source for that claim.

## Vercel boundary

The Vercel account currently has no DCE project to inspect or repair in production. The audited package is prepared for static preview deployment from `artifacts/DCE_Command_Center_V3/`. Full multi-device shared state should remain on the hardened local/Tailscale Node server until the file-backed state and SSE coordination are replaced by Vercel-compatible persistent/realtime services.

## Verification result

- Solar engine/integration/export safety: **27/27 passed**.
- Hardened server: **4/4 passed**.
- Engine/server/embedded V3 JavaScript syntax checks: passed.
- `V3.html` and `DCE_Command_Center_V3.html`: byte-identical.
- ZIP integrity: tested after packaging.

The final ZIP SHA-256 is recorded externally in the GitHub/Drive handoff rather than inside the ZIP itself; embedding a ZIP hash inside a file contained by that ZIP would invalidate the hash.

## Verification commands

```text
node solar_call_engine.test.js
node --test DCE_V3_server.test.js
node --check solar_call_engine.js
node --check DCE_V3_server.js
node --check <extracted V3 inline script>
```
