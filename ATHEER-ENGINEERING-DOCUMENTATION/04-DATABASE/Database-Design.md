# Database Design & PostgreSQL 16 Migration Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DB-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Target PostgreSQL 16) / Hybrid Firestore Workspace `IMPLEMENTED` & `VERIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Dual-Stage Persistence Architecture (Truthful Baseline)

Per `ATH-ADR-003`:
1. **Current Demo Hybrid Persistence (`IMPLEMENTED` & `VERIFIED`)**:
   - **Firebase Firestore** (`ai-studio-atheertradingpro-2dfc9c7e-257e-4c16-973e-84e68adc98d5`) stores authenticated owner workspace state under `users/{uid}/workspace/risk_policy`, `users/{uid}/workspace/lifecycle_config`, `users/{uid}/strategies/{strategyId}`, and `users/{uid}/audit/{eventId}`, enforced by verified `firestore.rules`.
   - **Server In-Memory Session Store** (`server/sessionManager.ts`) holds live Capital.com `CST`/`X-SECURITY-TOKEN`, open positions, working orders, candle caches, and intelligence snapshots.
2. **Target Authoritative Relational Store (`SPECIFIED` for Phase 5 / Gate G)**:
   - **PostgreSQL 16** (Cloud SQL with range partitioning on `market_data_ticks`, `historical_candles`, and `audit_logs`) is the canonical ACID ledger for all 26 tables defined below.

### Non-Negotiable Financial Database Rules
- All prices, quantities, margins, PnL, balances, spreads, and fees use **`NUMERIC(20, 8)`** — floating-point `REAL`/`DOUBLE PRECISION` is strictly prohibited for monetary or quantity fields.
- All timestamps use **`TIMESTAMPTZ`** (UTC).
- **Zero Plaintext Secrets**: `api_credential_refs` stores KMS / GCP Secret Manager key URIs only.
- **Immutable Audit & Ledger Tables**: `audit_logs`, `executions`, `position_events`, and `risk_evaluations` enforce append-only SQL `BEFORE UPDATE OR DELETE` trigger guards.

---

## 2. Target PostgreSQL 16 DDL Migration (`0001_init_atheer_core.sql`)

```sql
-- Migration: 0001_init_atheer_core.sql (PostgreSQL 16)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Roles
CREATE TABLE roles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT NOT NULL UNIQUE CHECK (code IN ('OWNER', 'OPERATOR', 'AUDITOR', 'SYSTEM_WORKER')),
  description     TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Permissions
CREATE TABLE permissions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  resource        TEXT NOT NULL,
  action          TEXT NOT NULL CHECK (action IN ('READ', 'WRITE', 'ARM', 'EXECUTE_DEMO', 'EXECUTE_LIVE', 'KILL_SWITCH', 'ADMIN')),
  UNIQUE (role_id, resource, action)
);

-- 3. Users
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid    TEXT UNIQUE,
  email           TEXT NOT NULL UNIQUE,
  display_name    TEXT NOT NULL,
  role_id         UUID NOT NULL REFERENCES roles(id),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enforced    BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Account Environments (DEMO / LIVE strict separation)
CREATE TABLE account_environments (
  code            TEXT PRIMARY KEY CHECK (code IN ('DEMO', 'LIVE')),
  rest_base_url   TEXT NOT NULL,
  ws_base_url     TEXT NOT NULL,
  execution_guard BOOLEAN NOT NULL DEFAULT FALSE, -- FALSE unless Gate H + CAP_ALLOW_LIVE_TRADING=true
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. API Credential References (Zero Plaintext Secrets)
CREATE TABLE api_credential_refs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  broker_name         TEXT NOT NULL DEFAULT 'CAPITAL_COM',
  kms_secret_uri      TEXT NOT NULL, -- e.g., projects/.../secrets/cap-demo-api-key/versions/latest
  key_fingerprint     TEXT NOT NULL, -- SHA-256 prefix for verification only
  is_revoked          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at          TIMESTAMPTZ
);

-- 6. Broker Connections
CREATE TABLE broker_connections (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id),
  credential_ref_id   UUID NOT NULL REFERENCES api_credential_refs(id),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  status              TEXT NOT NULL CHECK (status IN ('CONNECTING', 'ACTIVE', 'EXPIRED', 'DISCONNECTED', 'ERROR')),
  last_keepalive_at   TIMESTAMPTZ,
  token_expires_at    TIMESTAMPTZ, -- Capital.com CST idle expiry (10 minutes)
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at           TIMESTAMPTZ
);

-- 7. Broker Accounts
CREATE TABLE broker_accounts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id       UUID NOT NULL REFERENCES broker_connections(id),
  external_account_id TEXT NOT NULL,
  account_name        TEXT NOT NULL,
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  currency            TEXT NOT NULL,
  is_preferred        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (external_account_id, environment_code)
);

-- 8. Instruments
CREATE TABLE instruments (
  epic                TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  instrument_type     TEXT NOT NULL,
  currency            TEXT NOT NULL,
  market_status       TEXT NOT NULL CHECK (market_status IN ('TRADEABLE', 'EDITS_ONLY', 'CLOSED', 'SUSPENDED')),
  min_deal_size       NUMERIC(20, 8) NOT NULL,
  max_deal_size       NUMERIC(20, 8) NOT NULL,
  size_increment      NUMERIC(20, 8) NOT NULL,
  min_stop_distance   NUMERIC(20, 8) NOT NULL,
  margin_factor       NUMERIC(20, 8) NOT NULL,
  streaming_prices    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Market Data Ticks (Range Partitioned by day/month)
CREATE TABLE market_data_ticks (
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  tick_time           TIMESTAMPTZ NOT NULL,
  bid                 NUMERIC(20, 8) NOT NULL,
  ask                 NUMERIC(20, 8) NOT NULL,
  mid                 NUMERIC(20, 8) NOT NULL,
  spread              NUMERIC(20, 8) NOT NULL,
  spread_pct          NUMERIC(20, 8) NOT NULL,
  source              TEXT NOT NULL CHECK (source IN ('WS_STREAM', 'REST_POLL')),
  PRIMARY KEY (epic, tick_time)
) PARTITION BY RANGE (tick_time);

-- 10. Historical Candles (OHLCV)
CREATE TABLE historical_candles (
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  resolution          TEXT NOT NULL CHECK (resolution IN ('MINUTE', 'MINUTE_5', 'MINUTE_15', 'MINUTE_30', 'HOUR', 'HOUR_4', 'DAY')),
  candle_time         TIMESTAMPTZ NOT NULL,
  open_price          NUMERIC(20, 8) NOT NULL,
  high_price          NUMERIC(20, 8) NOT NULL,
  low_price           NUMERIC(20, 8) NOT NULL,
  close_price         NUMERIC(20, 8) NOT NULL,
  volume              NUMERIC(20, 8) NOT NULL DEFAULT 0,
  PRIMARY KEY (epic, resolution, candle_time)
) PARTITION BY RANGE (candle_time);

-- 11. Indicators (Computed Quantitative Snapshots)
CREATE TABLE indicators (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  resolution          TEXT NOT NULL,
  computed_at         TIMESTAMPTZ NOT NULL,
  regime_label        TEXT NOT NULL CHECK (regime_label IN ('TRENDING', 'RANGING', 'HIGH_VOLATILITY', 'LOW_LIQUIDITY', 'ABNORMAL')),
  volatility_level    TEXT NOT NULL CHECK (volatility_level IN ('LOW', 'MEDIUM', 'HIGH')),
  trend_direction     TEXT NOT NULL CHECK (trend_direction IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
  values_json         JSONB NOT NULL, -- SMA, EMA, KAMA, VWAP, RSI, MACD, ATR, Bollinger, ADX, ZScore, BOS/CHoCH
  UNIQUE (epic, resolution, computed_at)
);

-- 12. Strategies
CREATE TABLE strategies (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id       UUID NOT NULL REFERENCES users(id),
  name                TEXT NOT NULL,
  template_type       TEXT NOT NULL CHECK (template_type IN (
    'SMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'BOLLINGER_MEAN_REVERSION', 'ATR_BREAKOUT', 'VWAP_EMA_MOMENTUM'
  )),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  resolution          TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('DRAFT', 'BACKTESTED', 'ARMED', 'RUNNING', 'PAUSED', 'DISABLED', 'ARCHIVED')),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Strategy Configurations (Versioned Parameters)
CREATE TABLE strategy_configurations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id         UUID NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  version_num         INT NOT NULL,
  params_json         JSONB NOT NULL,
  allowed_regimes     TEXT[] NOT NULL,
  min_confidence      NUMERIC(10, 4) NOT NULL DEFAULT 0.6000,
  cooldown_seconds    INT NOT NULL DEFAULT 60,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (strategy_id, version_num)
);

-- 14. Trading Signals
CREATE TABLE trading_signals (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id         UUID NOT NULL REFERENCES strategies(id),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  direction           TEXT NOT NULL CHECK (direction IN ('BUY', 'SELL', 'FLAT')),
  confidence          NUMERIC(10, 4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  regime_at_signal    TEXT NOT NULL,
  signal_price        NUMERIC(20, 8) NOT NULL,
  suggested_stop      NUMERIC(20, 8),
  suggested_target    NUMERIC(20, 8),
  orchestrator_status TEXT NOT NULL CHECK (orchestrator_status IN ('ACCEPTED', 'SUPPRESSED_CONFLICT', 'SUPPRESSED_COOLDOWN', 'SUPPRESSED_REGIME')),
  reason              TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. AI Decisions (Advisory Only — Never Direct Execution)
CREATE TABLE ai_decisions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  model_name          TEXT NOT NULL,
  model_version       TEXT NOT NULL,
  advisory_type       TEXT NOT NULL CHECK (advisory_type IN ('REGIME_NARRATION', 'PARAMETER_REVIEW', 'ANOMALY_CONTEXT', 'ML_CONFIDENCE_SCORE')),
  advisory_only       BOOLEAN NOT NULL DEFAULT TRUE CHECK (advisory_only = TRUE),
  confidence_score    NUMERIC(10, 4) NOT NULL,
  summary             TEXT NOT NULL,
  payload_json        JSONB NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Risk Evaluations (Append-Only Gatekeeper Ledger)
CREATE TABLE risk_evaluations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key     TEXT NOT NULL UNIQUE,
  signal_id           UUID REFERENCES trading_signals(id),
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  decision            TEXT NOT NULL CHECK (decision IN ('APPROVE', 'REJECT', 'CLAMP')),
  failed_rule_codes   TEXT[] NOT NULL DEFAULT '{}',
  requested_size      NUMERIC(20, 8) NOT NULL,
  approved_size       NUMERIC(20, 8) NOT NULL,
  risk_amount_ccy     NUMERIC(20, 8) NOT NULL,
  equity_snapshot     NUMERIC(20, 8) NOT NULL,
  daily_pnl_snapshot  NUMERIC(20, 8) NOT NULL,
  checks_detail_json  JSONB NOT NULL,
  evaluated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Orders (OMS Authoritative Order State)
CREATE TABLE orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_order_id     TEXT NOT NULL UNIQUE,
  idempotency_key     TEXT NOT NULL UNIQUE,
  risk_evaluation_id  UUID NOT NULL REFERENCES risk_evaluations(id),
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  strategy_id         UUID REFERENCES strategies(id),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  order_type          TEXT NOT NULL CHECK (order_type IN ('MARKET', 'LIMIT', 'STOP', 'MODIFY_POSITION', 'CLOSE_POSITION')),
  direction           TEXT NOT NULL CHECK (direction IN ('BUY', 'SELL')),
  requested_size      NUMERIC(20, 8) NOT NULL,
  limit_price         NUMERIC(20, 8),
  stop_distance       NUMERIC(20, 8),
  profit_distance     NUMERIC(20, 8),
  deal_reference      TEXT,
  status              TEXT NOT NULL CHECK (status IN (
    'CREATED', 'RISK_CHECKING', 'RISK_REJECTED', 'SUBMITTED', 'PENDING_CONFIRMATION',
    'CONFIRMED', 'PARTIAL_OR_MODIFIED', 'REJECTED_BY_BROKER', 'CANCELLED', 'RECONCILE_REQUIRED'
  )),
  error_code          TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Executions (Immutable Broker Fill/Confirm Events)
CREATE TABLE executions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            UUID NOT NULL REFERENCES orders(id),
  deal_reference      TEXT NOT NULL,
  deal_id             TEXT,
  affected_deal_id    TEXT,
  deal_status         TEXT NOT NULL CHECK (deal_status IN ('ACCEPTED', 'REJECTED')),
  fill_price          NUMERIC(20, 8),
  filled_size         NUMERIC(20, 8),
  fee_amount          NUMERIC(20, 8) DEFAULT 0,
  raw_confirm_json    JSONB NOT NULL,
  executed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. Positions
CREATE TABLE positions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_deal_id      TEXT NOT NULL UNIQUE,
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  strategy_id         UUID REFERENCES strategies(id),
  epic                TEXT NOT NULL REFERENCES instruments(epic),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  direction           TEXT NOT NULL CHECK (direction IN ('BUY', 'SELL')),
  size                NUMERIC(20, 8) NOT NULL,
  entry_price         NUMERIC(20, 8) NOT NULL,
  stop_level          NUMERIC(20, 8),
  limit_level         NUMERIC(20, 8),
  lifecycle_stage     TEXT NOT NULL CHECK (lifecycle_stage IN ('OPEN', 'BREAKEVEN_PROTECTED', 'TRAILING', 'CLOSING', 'CLOSED', 'ORPHANED')),
  realized_pnl        NUMERIC(20, 8) DEFAULT 0,
  opened_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at           TIMESTAMPTZ
);

-- 20. Position Events (Immutable Lifecycle History)
CREATE TABLE position_events (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  position_id         UUID NOT NULL REFERENCES positions(id),
  event_type          TEXT NOT NULL CHECK (event_type IN ('OPENED', 'BREAKEVEN_MOVED', 'TRAILING_TIGHTENED', 'TIME_EXIT', 'INVALIDATED_CLOSE', 'MANUAL_MODIFY', 'CLOSED')),
  old_stop_level      NUMERIC(20, 8),
  new_stop_level      NUMERIC(20, 8),
  trigger_price       NUMERIC(20, 8) NOT NULL,
  reason              TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. Transactions
CREATE TABLE transactions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  broker_deal_id      TEXT,
  tx_type             TEXT NOT NULL,
  amount              NUMERIC(20, 8) NOT NULL,
  currency            TEXT NOT NULL,
  occurred_at         TIMESTAMPTZ NOT NULL,
  raw_tx_json         JSONB NOT NULL
);

-- 22. Account Snapshots
CREATE TABLE account_snapshots (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  balance             NUMERIC(20, 8) NOT NULL,
  equity              NUMERIC(20, 8) NOT NULL,
  deposit             NUMERIC(20, 8) NOT NULL,
  available           NUMERIC(20, 8) NOT NULL,
  unrealized_pnl      NUMERIC(20, 8) NOT NULL,
  margin_utilization  NUMERIC(10, 4) NOT NULL,
  captured_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. Notifications
CREATE TABLE notifications (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id),
  severity            TEXT NOT NULL CHECK (severity IN ('INFO', 'WARN', 'CRITICAL')),
  category            TEXT NOT NULL,
  title               TEXT NOT NULL,
  message             TEXT NOT NULL,
  is_acknowledged     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 24. Audit Logs (Append-Only Cryptographically Chained Log)
CREATE TABLE audit_logs (
  id                  BIGSERIAL,
  event_uuid          UUID NOT NULL DEFAULT gen_random_uuid(),
  actor_user_id       UUID REFERENCES users(id),
  actor_component     TEXT NOT NULL,
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  event_type          TEXT NOT NULL,
  entity_type         TEXT NOT NULL,
  entity_id           TEXT NOT NULL,
  payload_json        JSONB NOT NULL,
  prev_hash           TEXT NOT NULL,
  entry_hash          TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- 25. System Settings
CREATE TABLE system_settings (
  setting_key         TEXT PRIMARY KEY,
  setting_value_json  JSONB NOT NULL,
  updated_by_user_id  UUID REFERENCES users(id),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 26. Reconciliation Records
CREATE TABLE reconciliation_records (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES broker_accounts(id),
  environment_code    TEXT NOT NULL REFERENCES account_environments(code),
  local_open_count    INT NOT NULL,
  broker_open_count   INT NOT NULL,
  discrepancy_count   INT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('MATCHED', 'REPAIRED', 'HALTED_MISMATCH')),
  diff_json           JSONB NOT NULL,
  reconciled_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutability Trigger Function
CREATE OR REPLACE FUNCTION prevent_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE are prohibited', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_risk_evaluations BEFORE UPDATE OR DELETE ON risk_evaluations FOR EACH ROW EXECUTE FUNCTION prevent_mutation();
CREATE TRIGGER trg_immutable_executions BEFORE UPDATE OR DELETE ON executions FOR EACH ROW EXECUTE FUNCTION prevent_mutation();
CREATE TRIGGER trg_immutable_position_events BEFORE UPDATE OR DELETE ON position_events FOR EACH ROW EXECUTE FUNCTION prevent_mutation();
CREATE TRIGGER trg_immutable_audit_logs BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION prevent_mutation();
```
