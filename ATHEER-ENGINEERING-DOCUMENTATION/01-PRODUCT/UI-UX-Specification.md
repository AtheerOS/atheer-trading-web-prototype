# UI/UX Professional Workstation Specification

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-PRD-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Core 7 Workspaces) / `SPECIFIED` (Phase 7 Extensions) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Principal Frontend & Workstation Architect |
| **Dependencies** | `PRD.md`, `User-Journeys.md` |
| **Related Documents** | `API-Specification.md`, `WebSocket-Contracts.md` |

---

## 1. Visual System & Information Architecture

- **Design Language:** High-density institutional dark slate canvas (`#0B1120` background, `#0F172A` chrome, `#11192C` surface cards, crisp `1px` `border-slate-400/15` boundaries).
- **Typography Discipline:** Sans UI font (`Inter`), Display headings, and strict `font-mono tabular-nums` on every price, spread, P&L, exposure, size, and latency readout to prevent horizontal jitter during live tick streaming.
- **Zero-Pill Discipline:** Status indicators use clean monochrome or muted semantic color text/borders without decorative rounded pill spam or telemetry logs cluttering charts.
- **3-Zone TopBar (`src/components/TopBar.tsx`):**
  1. Left: Brand & Active Workspace Title.
  2. Center: Live Environment Guard Indicator (`DEMO` / `LIVE (LOCKED)`), Account Selector (`PUT /api/broker/account`), WS Stream status.
  3. Right: Persistent Global Kill Switch toggle (`Kill Switch Active` / `Arm Kill Switch`) + Connection quick-link.

---

## 2. Diagram 6 — Frontend Architecture

```mermaid
flowchart TB
    Root["main.tsx + ErrorBoundary"] --> App["App.tsx<br/>(WorkspaceSnapshot + WS + Firebase Auth/Hydration)"]
    App --> TopBar["TopBar.tsx (3-Zone Header + Kill Switch)"]
    App --> Sidebar["Sidebar.tsx (Navigation + Equity Summary + Google Sync)"]
    App --> Router{"Active Tab & Broker Connected?"}

    Router -->|Disconnected / connect| Connect["BrokerConnectView.tsx"]
    Router -->|terminal| Terminal["TerminalWorkspace.tsx<br/>(Lightweight Charts v5 + Order Ticket)"]
    Router -->|intelligence| Intel["MarketIntelligenceWorkspace.tsx<br/>(Regime + MTF + Correlation + Gemini Advisory)"]
    Router -->|markets| Markets["MarketsWorkspace.tsx<br/>(Search + Navigation Tree + Pin Stream)"]
    Router -->|strategies| Strat["StrategiesWorkspace.tsx<br/>(8 Templates + Backtest + Arming)"]
    Router -->|orders| Orders["OrdersPositionsWorkspace.tsx<br/>(Positions + Lifecycle Health + Working Orders + Ledger)"]
    Router -->|risk| Risk["RiskCenterWorkspace.tsx<br/>(Policy Controls + Reconciliation + Risk Audits)"]

    App <-->|"REST + Bearer sessionToken"| API["src/lib/api.ts"]
    App <-->|"WSS /ws?token="| WS["Workspace WebSocket Client"]
    App <-->|"Verified User Sync"| FS["src/lib/firestoreStore.ts + firebase.ts"]
```

---

## 3. Screen Inventory & Navigation Hierarchy

| Route/Tab Key | Label | Component | Session Gated? | Phase 7 Target Enhancements |
| :--- | :--- | :--- | :--- | :--- |
| `connect` | Broker Connection | `BrokerConnectView.tsx` | No (Entry) | MFA session banner, credential expiry hints |
| `terminal` | Trading Terminal | `TerminalWorkspace.tsx` | Yes | Multi-chart split layout, indicator overlays on canvas |
| `intelligence` | Market Intelligence | `MarketIntelligenceWorkspace.tsx` | Yes | Rolling ML regime probability timeline, macro calendar hook |
| `markets` | Market Explorer | `MarketsWorkspace.tsx` | Yes | Custom watchlist folders, spread percentile column |
| `strategies` | Strategy Studio | `StrategiesWorkspace.tsx` | Yes | Parameter editor modal, walk-forward OOS report viewer |
| `orders` | Orders & Positions | `OrdersPositionsWorkspace.tsx` | Yes | Realized P&L attribution by strategy, CSV/JSON audit export |
| `risk` | Risk & Reconciliation | `RiskCenterWorkspace.tsx` | Yes | Equity drawdown curve, margin stress simulator |
| `notifications` / `settings` | Notifications & Settings | `SPECIFIED` (Phase 7) | Yes | Persistent alert feed drawer & notification webhook settings |

---

## 4. UI State Definitions, Responsiveness & Accessibility

- **States Handled:** Disconnected (`connect` lock), Loading (`chartLoading` spinner/skeleton), Empty (explicit instructive placeholders when 0 positions/signals exist), Error (inline banner with server `errorCode` — never `window.alert`), Degraded WS (`Reconnecting` indicator).
- **Accessibility:** Keyboard-focusable controls, `aria-label` on icon-only delete/select controls, high-contrast semantic colors (`emerald-400`, `red-400`, `amber-300`), minimum `xs/sm` legible typography.
- **Truthfulness Constraint:** Every displayed metric originates strictly from live server snapshots, Capital.com REST/WS responses, or verified historical backtests—zero fabricated mock prices in runtime workspaces.
