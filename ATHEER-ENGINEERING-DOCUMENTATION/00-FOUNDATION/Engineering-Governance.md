# Engineering Governance & Decision Management

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-FND-003` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Engineering Governance Lead |
| **Dependencies** | `Project-Vision.md` |
| **Related Documents** | `Open-Decisions.md`, `Live-Trading-Authorization.md`, `Requirements-Traceability-Matrix.md` |

---

## 1. Governance Mandate

ATHEER Trading Pro manages live market integrations and potentially real financial capital. Accordingly, engineering rigor must match institutional financial software standards rather than prototype app habits.

---

## 2. Core Governance Laws

1. **Build Once, Develop Continuously:** Every phase builds incrementally on verified artifacts. Existing passing modules and tests must be preserved unless a documented defect or ADR supersedes them.
2. **Repository as Single Source of Truth:** Only committed specifications, versioned schemas, executable code, and logged test outputs constitute valid project state.
3. **Full Bidirectional Traceability:** Every requirement (`FR-*`, `NFR-*`, `TRD-*`, `RSK-*`, `SEC-*`) maps forward to architecture components, code files, API endpoints, and test cases, and backward to PRD business objectives.
4. **Strict Separation of Engineering Authority vs. Financial Authority:**
   - **Engineering Team May Decide:** Languages, design patterns, modular monolith boundaries, database indexing, test harnesses, observability tools.
   - **Owner Only May Authorize:** Risk-per-trade limits, maximum daily loss, maximum leverage/exposure caps, live API credentials, and enabling LIVE order routing (`Gate H`).
5. **Zero Unverified Claims:** No test is marked `VERIFIED` without execution logs; no broker integration is marked `VERIFIED` without real Capital.com DEMO round-trip deal references and reconciliations.

---

## 3. Decision Classification Standard

All engineering and product decisions in `Architecture-Decision-Records/` and `15-REGISTERS/Open-Decisions.md` carry one of six states:

| Classification | Definition |
| :--- | :--- |
| `APPROVED` | Accepted by the Platform Owner or delegated technical lead within scope. |
| `PROPOSED` | Recommended by architecture review with trade-off analysis; awaiting gate review. |
| `CONDITIONAL` | Approved subject to explicit runtime or verification constraints (e.g., DEMO-only). |
| `DEFERRED` | Intentionally scheduled for a subsequent phase (`Gate G` / Phase 6+). |
| `REJECTED` | Formally ruled out with documented rationale (e.g., unconstrained LLM execution). |
| `REQUIRES_OWNER_AUTHORIZATION` | Financial exposure limits, production custody, or LIVE activation. |

---

## 4. Document Control & Versioning Standard

- Semantic versioning (`MAJOR.MINOR.PATCH`):
  - `MAJOR`: Breaking domain, API, DB schema, or risk-boundary change.
  - `MINOR`: New strategy template, endpoint, requirement, or non-breaking column addition.
  - `PATCH`: Clarification, typo fix, or verification evidence update.
- All documents must carry the standard 9-field header block (`Document ID`, `Version`, `Status`, `Date`, `Owner`, `Authoring Role`, `Dependencies`, `Related Documents`).
