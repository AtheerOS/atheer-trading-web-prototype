# ATHEER Trading Pro — Master Engineering Documentation Repository

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DOC-INDEX-001` |
| **Version** | `1.0.0` |
| **Baseline Status** | `PROPOSED` (Foundational Baseline) / Hybrid Demo Core `IMPLEMENTED` & `VERIFIED` (Mock/Unit) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner (`engineeringtxw@gmail.com`) |
| **Authoring Role** | Chief Systems Architect & Principal Engineering Lead |
| **Related Codebase** | React 19 + TypeScript + Vite SPA + Express 4 + Capital.com REST/WS + Firebase/Firestore (`server.ts`, `server/*`, `src/*`) |

---

## 1. Purpose and Authoritative Baseline Rule

This repository constitutes the authoritative engineering specification, architecture blueprint, requirements baseline, data/API contracts, security model, QA verification framework, and phased live-readiness governance package for **ATHEER Trading Pro** — a private, owner-controlled, fully Web-Based algorithmic and automated CFD trading platform.

> **Core Principle:** **Build Once. Develop Continuously. Verify Everything. Protect Capital.**
> Documentation approval (`Gate A–E`) does not constitute implementation completion; implementation completion does not constitute production readiness (`Gate G`); production readiness does not constitute authorization to trade live capital (`Gate H`).

---

## 2. Explicit Engineering Status Taxonomy

Every requirement, component, contract, and verification item across this package uses strict status labels:

| Label | Meaning |
| :--- | :--- |
| `SPECIFIED` | Formally defined in engineering documentation with measurable criteria and schemas. |
| `PROPOSED` | Architectural or technology decision recommended pending owner gate review. |
| `APPROVED` | Explicitly approved by the Platform Owner at a formal gate. |
| `IMPLEMENTED` | Code exists in the current repository (`server/`, `src/`, `firestore.rules`) and compiles cleanly. |
| `VERIFIED` | Automated tests, linters, or live DEMO verification evidence executed and recorded. |
| `ACCEPTED` | Formally accepted by the Owner against Gate acceptance criteria. |
| `BLOCKED` | Intentionally restricted by safety policy or missing external prerequisite (e.g., LIVE order execution while `CAP_ALLOW_LIVE_TRADING !== 'true'`). |
| `DEFERRED` | Scoped to a later implementation phase without impacting current MVP completeness. |

---

## 3. Repository Map & Document Inventory

| Folder | Document ID Range | Contents | Primary Status |
| :--- | :--- | :--- | :--- |
| `00-FOUNDATION/` | `ATH-FND-001..004` | Vision, Standalone Foundational Platform Specification, Governance, Glossary | `SPECIFIED` |
| `01-PRODUCT/` | `ATH-PRD-001..004` | PRD, Product Roadmap, User Journeys, UI/UX Workstation Specification | `SPECIFIED` / UI `IMPLEMENTED` |
| `02-REQUIREMENTS/` | `ATH-REQ-001..004` | SRS, Functional Requirements (`FR-*`), Non-Functional (`NFR-*`, `SEC-*`, `TRD-*`, `RSK-*`), Traceability Matrix | `SPECIFIED` |
| `03-ARCHITECTURE/` | `ATH-ARC-001..005` + ADRs | SAD, System Context, Component & Deployment Architecture, Technology Matrix, ADRs 001–006 | `PROPOSED` / Core `IMPLEMENTED` |
| `04-DATABASE/` | `ATH-DB-001..005` | Target PostgreSQL Relational Schema & Migrations, ERD, Data Dictionary, Firestore Hybrid Sync, Security | `SPECIFIED` (PG) / `IMPLEMENTED` (Firestore) |
| `05-API/` | `ATH-API-001..004` | REST & WS Specification, OpenAPI 3.1 YAML, WebSocket Event Contracts, Error Taxonomy | `IMPLEMENTED` + `SPECIFIED` |
| `06-BROKER-INTEGRATION/` | `ATH-BRK-001..005` | Capital.com REST/WS Integration, Broker Adapter Contract, RSA Auth, Order Lifecycle, Reconciliation | `IMPLEMENTED` (Adapter) / `SPECIFIED` |
| `07-TRADING-ENGINE/` | `ATH-TRD-001..006` | Market Data, Quantitative Indicators, Strategy Engine, Execution Gateway, OMS, Position Management | `IMPLEMENTED` (Core) / `SPECIFIED` |
| `08-RISK-ENGINE/` | `ATH-RSK-001..004` | Central Risk Engine Spec, Mathematical Formulas, Default Policies, Kill Switch & Fail-Closed Controls | `IMPLEMENTED` (Core) / `SPECIFIED` |
| `09-AI-ENGINE/` | `ATH-AI-001..004` | AI Advisory Architecture, ML Model Lifecycle, Analytical Agent Boundaries, AI Governance | `IMPLEMENTED` (Advisory) / `SPECIFIED` (ML) |
| `10-SECURITY/` | `ATH-SEC-001..005` | Security Architecture, STRIDE Threat Model, Secrets Management, RBAC & Auth, Incident Response | `SPECIFIED` / Rules `VERIFIED` |
| `11-QUALITY-ASSURANCE/` | `ATH-QA-001..005` | Testing Strategy (20 disciplines), Test Plan, Executable Test Cases, Acceptance Criteria, Verification Matrix | `SPECIFIED` / Unit & Rules `VERIFIED` |
| `12-OPERATIONS/` | `ATH-OPS-001..005` | Infrastructure, CI/CD Deployment, Observability/Metrics, Backup & DR, Production Readiness | `SPECIFIED` |
| `13-IMPLEMENTATION/` | `ATH-IMP-001..004` | 10-Phase Roadmap (Phases 0–9), Deliverables, Engineering Backlog, Definition of Done | `SPECIFIED` |
| `14-RELEASE-AND-AUTHORIZATION/` | `ATH-REL-001..003` | Demo Trading Acceptance Gate F, Production Checklist Gate G, Live Authorization Framework Gate H | `SPECIFIED` / Gate H `BLOCKED` |
| `15-REGISTERS/` | `ATH-REG-001..005` | Risk Register, Assumptions, Open Decisions (`DEC-*`), External Dependencies, Change Log | `SPECIFIED` |

---

## 4. Approval Gates Snapshot (Gates A–H)

| Gate | Title | Purpose | Current Status |
| :--- | :--- | :--- | :--- |
| **Gate A** | Product Foundation | Vision, scope, classification, governance established | `PROPOSED` (Ready for Owner Review) |
| **Gate B** | Requirements Baseline | Traceable `FR`/`NFR`/`TRD`/`RSK`/`SEC` requirements | `PROPOSED` (Ready for Owner Review) |
| **Gate C** | Architecture Baseline | Modular monolith, Node/TS + Postgres + Capital Adapter ADRs | `PROPOSED` (Ready for Owner Review) |
| **Gate D** | Detailed Engineering Design | DB migrations, OpenAPI, Risk formulas, QA & Security specs | `PROPOSED` (Ready for Owner Review) |
| **Gate E** | Implementation Readiness | Unambiguous backlog & runtime blueprint verified | `APPROVED` for Demo-Phase Hybrid Build |
| **Gate F** | Demo Trading Acceptance | End-to-end live Capital.com DEMO round-trip execution proof | `BLOCKED` (Awaiting valid DEMO API key execution in UI; mock suite 13/13 `VERIFIED`) |
| **Gate G** | Production Readiness | Security penetration, PostgreSQL HA, DR drill, monitoring | `DEFERRED` (Post-Gate F) |
| **Gate H** | Live Trading Authorization | Explicit Owner sign-off, approved capital limits, `CAP_ALLOW_LIVE_TRADING=true` | `BLOCKED` (Locked by server guard) |

---

## 5. Required Technical Diagrams Index (All 26 Diagrams Verified Against Spec)

1. Product Ecosystem Context Diagram — `00-FOUNDATION/Foundational-Platform-Specification.md`
2. System Context Diagram — `03-ARCHITECTURE/System-Context.md`
3. High-Level Architecture Diagram — `03-ARCHITECTURE/SAD.md`
4. Logical Component Architecture — `03-ARCHITECTURE/Component-Architecture.md`
5. Physical Deployment Architecture — `03-ARCHITECTURE/Deployment-Architecture.md`
6. Frontend Architecture — `01-PRODUCT/UI-UX-Specification.md`
7. Backend Architecture — `03-ARCHITECTURE/Component-Architecture.md`
8. Market-Data Ingestion Pipeline — `07-TRADING-ENGINE/Market-Data-Engine.md`
9. Quantitative Analysis Pipeline — `07-TRADING-ENGINE/Quantitative-Engine.md`
10. AI Subsystem Architecture — `09-AI-ENGINE/AI-Architecture.md`
11. Strategy Execution Architecture — `07-TRADING-ENGINE/Strategy-Engine.md`
12. Centralized Risk Engine Architecture — `08-RISK-ENGINE/Risk-Engine-Specification.md`
13. Broker Integration Architecture — `06-BROKER-INTEGRATION/Capital-Com-Integration.md`
14. Order Execution Sequence Diagram — `06-BROKER-INTEGRATION/Order-Lifecycle.md`
15. Order Lifecycle State Diagram — `07-TRADING-ENGINE/Order-Management.md`
16. Position Lifecycle State Diagram — `07-TRADING-ENGINE/Position-Management.md`
17. Demo/Live Environment Separation Diagram — `06-BROKER-INTEGRATION/Authentication.md`
18. Database Entity Relationship Diagram — `04-DATABASE/ERD.md`
19. API Integration Diagram — `05-API/API-Specification.md`
20. Authentication and Authorization Flow — `10-SECURITY/Access-Control.md`
21. End-to-End Trading Sequence Diagram — `14-RELEASE-AND-AUTHORIZATION/Demo-Trading-Acceptance.md`
22. Failure Recovery Diagram — `07-TRADING-ENGINE/Execution-Engine.md`
23. Emergency Stop Sequence Diagram — `08-RISK-ENGINE/Emergency-Controls.md`
24. CI/CD Pipeline — `12-OPERATIONS/Deployment.md`
25. Deployment Topology — `12-OPERATIONS/Infrastructure.md`
26. Development Roadmap Dependency Diagram — `13-IMPLEMENTATION/Implementation-Roadmap.md`
