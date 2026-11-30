# Engineering Assumptions Register

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REG-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

| ID | Assumption | Impact if Invalidated |
| :--- | :--- | :--- |
| `ASM-001` | Platform Owner holds a valid 2FA-enabled Capital.com DEMO account with API key + custom password | Blocks Gate F live DEMO verification until generated in Capital.com Settings |
| `ASM-002` | Capital.com REST rate limits (10 req/s global, 1 req/0.1s order) remain sufficient for intraday M1–H4 CFD execution | Requires batching or multi-account sharding if sub-second HFT is ever attempted (out of scope) |
| `ASM-003` | Primary deployment serves a private owner-controlled account (`engineeringtxw@gmail.com`) rather than public multi-tenant retail SaaS | Multi-tenant billing/KYC modules are out of scope (`ATH-PRD-001`) |
| `ASM-004` | Cloud Run `europe-west3` network latency to Capital.com API remains within acceptable CFD swing/intraday tolerances (< 250 ms) | Can relocate region closer to broker edge if needed |
