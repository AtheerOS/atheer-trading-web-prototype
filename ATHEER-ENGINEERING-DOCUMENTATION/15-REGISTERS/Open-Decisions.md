# Open Engineering & Product Decisions (`DEC-*`)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REG-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

| Decision ID | Topic | Options | Owner / Target Gate | Status |
| :--- | :--- | :--- | :--- | :--- |
| `DEC-001` | Gate F DEMO Verification Instrument | Auto-pick 24/7 tradeable Crypto CFD (`BTCUSD`) vs Gold/Indices during market hours | Platform Owner | **Resolved**: Auto-pick 24/7 tradeable Crypto CFD |
| `DEC-002` | Phase 5 PostgreSQL Hosting | Google Cloud SQL PostgreSQL 16 (Developer/Enterprise) vs external managed PG | Platform Owner / Gate G | `PROPOSED` (Cloud SQL PG 16) |
| `DEC-003` | Phase 6 ML Model Runtime | Offline Python Vertex/Container training -> JSON/ONNX scoring in Node vs separate Python scoring microservice | Chief Architect / Phase 6 | `OPEN` |
| `DEC-004` | Gate H Initial LIVE Capital Allocation & Risk Cap | Specific funded equity limit + `0.5%` max risk per trade | Platform Owner / Gate H | `BLOCKED` (Pre-Gate H) |
