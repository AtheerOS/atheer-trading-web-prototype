# Engineering Definition of Done (DoD)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-IMP-004` |
| **Version** | `1.0.0` |
| **Status** | `APPROVED` |
| **Date** | `2026-11-30` |

---

## Universal Engineering DoD Checklist

A feature, PR, or phase milestone is **Done** ONLY when ALL applicable criteria pass:
1. **No Safety Regression**: `CentralRiskEngine` remains non-bypassable; `CAP_ALLOW_LIVE_TRADING` remains `false`/unset unless explicitly authorized at Gate H.
2. **Type Safety & Lint**: `npm run lint` (`tsc --noEmit`) and `npx eslint firestore.rules` pass with 0 errors.
3. **Build & Runtime**: `npm run build` succeeds and Express + React health check returns HTTP `200`.
4. **Automated Tests**: `npm test` and `firestore.rules.test.ts` pass 100% with new assertions covering added logic.
5. **Documentation Sync**: OpenAPI YAML, Traceability Matrix, Change Log, and Verification Matrix reflect exact truth (no mock-to-live conflation).
