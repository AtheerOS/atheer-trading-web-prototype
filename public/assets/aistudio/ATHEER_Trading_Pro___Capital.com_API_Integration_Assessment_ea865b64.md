


# **ATHEER Trading Pro — Capital.com API Integration Assessment**

**Assessment date: 26 November 2026**

I have reviewed Capital.com's current official API documentation and its latest published API guidance.

My assessment is that **Capital.com provides sufficient functionality to serve as ATHEER Pro's primary broker for Version 1**, including real-time prices, historical candles, account information, order creation, position management, and trade-history retrieval.

However, there are several limitations that should shape our architecture from the beginning.

In particular:

- Its streaming API currently supports a maximum of 40 instruments per subscription.
- Its public integration consists of REST and WebSocket APIs.
- Its API authentication keys have trading privileges; Capital.com does not currently offer read-only API keys.
- We must independently implement centralized risk authorization, persistent order management, and execution reconciliation.
- Its documented market streams provide prices and OHLC candles, not a full institutional order-book feed.

These are important architectural considerations, but they do not prevent us from building a capable first version.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+2



## **1. Capital.com API capabilities**

Capital.com publishes an API with two principal interfaces:

| Interface     | Technical purpose                                                   | ATHEER integration            |
| ------------- | ------------------------------------------------------------------- | ----------------------------- |
| REST API      | Account queries, market information, trading operations and history | Backend broker adapter        |
| WebSocket API | Live quotes and candle updates                                      | Real-time market data service |

The official documentation provides separate demo and live endpoints:

| Environment | API base URL                                              |
| ----------- | --------------------------------------------------------- |
| Demo        | `https://demo-api-capital.backend-capital.com/`           |
| Live        | `https://api-capital.backend-capital.com/`                |
| Streaming   | `wss://api-streaming-capital.backend-capital.com/connect` |

I recommend implementing both environments from the beginning, with an explicit environment selector and strict separation of their credentials, sessions, and persisted trading records.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com



### **1.1 Complete API functionality relevant to ATHEER**

Here is the integration inventory.

| Capital.com capability | API operation                           | What ATHEER can build                          |
| ---------------------- | --------------------------------------- | ---------------------------------------------- |
| Server time            | `GET /api/v1/time`                      | Broker connectivity and clock diagnostics      |
| Authentication         | `POST /api/v1/session`                  | Broker session management                      |
| Session keepalive      | `GET /api/v1/ping`                      | Automatic session maintenance                  |
| Encryption key         | `GET /api/v1/session/encryptionKey`     | Encrypted API password authentication          |
| Account list           | `GET /api/v1/accounts`                  | Account dashboard                              |
| Account preferences    | `GET /api/v1/accounts/preferences`      | Trading mode and leverage visibility           |
| Account selection      | `PUT /api/v1/session`                   | Supported account selection                    |
| Market categories      | `GET /api/v1/marketnavigation`          | Market browser                                 |
| Market instruments     | `GET /api/v1/markets`                   | Instrument discovery                           |
| Instrument details     | `GET /api/v1/markets/{epic}`            | Instrument information and trading constraints |
| Historical prices      | `GET /api/v1/prices/{epic}`             | Historical chart data                          |
| Open positions         | `GET /api/v1/positions`                 | Portfolio monitoring                           |
| Individual position    | `GET /api/v1/positions/{dealId}`        | Position details                               |
| Open position          | `POST /api/v1/positions`                | Market execution                               |
| Modify position        | `PUT /api/v1/positions/{dealId}`        | Stop-loss and take-profit management           |
| Close position         | `DELETE /api/v1/positions/{dealId}`     | Position closure                               |
| Open working orders    | `GET /api/v1/workingorders`             | Order monitoring                               |
| Create working order   | `POST /api/v1/workingorders`            | Limit and stop entries                         |
| Modify working order   | `PUT /api/v1/workingorders/{dealId}`    | Order amendments                               |
| Cancel working order   | `DELETE /api/v1/workingorders/{dealId}` | Order cancellation                             |
| Execution confirmation | `GET /api/v1/confirms/{dealReference}`  | Execution verification                         |
| Activity history       | `GET /api/v1/history/activity`          | Order and account activity                     |
| Transaction history    | `GET /api/v1/history/transactions`      | Financial activity and transaction history     |
| Client sentiment       | `GET /api/v1/clientsentiment`           | Market sentiment dashboard                     |
| Watchlists             | `/api/v1/watchlists`                    | Watchlist synchronization                      |

This is a particularly useful API surface for our first broker integration because it covers the core order and position lifecycle without requiring us to invent a simulated broker interface for the actual Capital.com connection.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+5



## **2. Real-time market data: an excellent starting point**

Capital.com's streaming API is particularly valuable for the first version.

### **2.1 Live price streaming**

The WebSocket subscription is:

`marketData.subscribe`

Its messages provide fields including:

- Instrument Epic.
- Bid price.
- Ask/offer price.
- Bid quantity.
- Offer quantity.
- Timestamp.
- Instrument product type.

This means we can implement:

**ATHEER Market Data Module**

- Live instrument prices.
- Bid/ask spread.
- Price-change calculations.
- Watchlists.
- Live price alerts.
- Market status.
- Strategy input feeds.
- Real-time chart updates.

The provider documents a maximum of 40 instrument Epics for market streaming.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



My recommendation is to start with a curated 40-instrument subscription manager rather than attempt to stream every available market simultaneously.

The manager should prioritize instruments used by active strategies and visible charts.

### **2.2 Live candlestick streaming**

Capital.com also provides:

`OHLCMarketData.subscribe`

Supported resolutions:

| Resolution | Application      |
| ---------- | ---------------- |
| MINUTE     | 1-minute charts  |
| MINUTE_5   | 5-minute charts  |
| MINUTE_15  | 15-minute charts |
| MINUTE_30  | 30-minute charts |
| HOUR       | 1-hour charts    |
| HOUR_4     | 4-hour charts    |
| DAY        | Daily charts     |
| WEEK       | Weekly charts    |

It also supports classic and Heikin-Ashi candle types.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



This is sufficient for an initial professional charting system with multiple timeframes.

I would nevertheless calculate technical indicators inside ATHEER rather than depend on broker-provided indicator calculations.

### **2.3 Historical price retrieval**

Capital.com provides:

`GET /api/v1/prices/{epic}`

Historical data includes bid/ask OHLC information, with the documented resolutions above.

One important constraint is that an individual request can return a maximum of 1,000 historical price records.

Consequently, I would build a historical-data downloader that:

1. Requests the available history.
2. Stores it locally.
3. Checks the last stored timestamp.
4. Requests additional historical ranges when necessary.
5. Detects gaps and duplicates.
6. Maintains a synchronized local dataset.

The historical API should not be mistaken for a complete tick-history service. For finer-grained research, ATHEER should record incoming live quotes locally from the moment streaming is enabled.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



### **2.4 A limitation concerning market depth**

I would not advertise Version 1 as having institutional Level 2 market depth.

The documented streaming price messages include bid and offer information, but I have not found a documented full depth-of-book subscription with multiple price levels and queue positions.

We can therefore build a professional:

- Bid/ask display.
- Spread monitor.
- Current quote display.
- Price ladder based on available information.

But we should not represent that as an actual exchange order book.

## **3. Account, portfolio and trading integration**

I would integrate these capabilities directly into the ATHEER workstation.

### **3.1 Account dashboard**

Using `GET /api/v1/accounts`, we can retrieve the broker's account records, including information such as:

- Account identifier.
- Account type.
- Account currency.
- Account status.
- Balance.
- Available balance.
- Deposits.
- Profit and loss.

Using `GET /api/v1/accounts/preferences`, we can also retrieve relevant trading settings, including leverage and hedging mode.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+2



The ATHEER dashboard can then display:

| Dashboard metric          | Source                                 |
| ------------------------- | -------------------------------------- |
| Account balance           | Capital.com                            |
| Available funds           | Capital.com                            |
| Account currency          | Capital.com                            |
| Open positions            | Capital.com                            |
| Used capital and exposure | ATHEER calculations                    |
| Unrealized P&L            | Broker data, independently checked     |
| Realized P&L              | Local execution and transaction ledger |
| Daily loss                | ATHEER risk engine                     |
| Active orders             | Capital.com and local OMS              |

I would retain separate fields for broker-reported and internally calculated values.

This is important for reconciliation.

### **3.2 Automated position management**

Capital.com provides the basic operations needed to manage positions:

| Operation                      | Endpoint                     |
| ------------------------------ | ---------------------------- |
| Retrieve all positions         | `GET /positions`             |
| Retrieve a particular position | `GET /positions/{dealId}`    |
| Open a position                | `POST /positions`            |
| Modify stop/limit settings     | `PUT /positions/{dealId}`    |
| Close a position               | `DELETE /positions/{dealId}` |

We can build the following ATHEER functionality around these endpoints:

- Buy and sell execution.
- Automatic position opening.
- Position monitoring.
- Stop-loss management.
- Take-profit management.
- Position closure.
- Portfolio exposure calculation.
- Strategy-level position tracking.

An important product-specific qualification: Capital.com explicitly states that stop-loss and take-profit values cannot be set when trading real stocks. We must inspect instrument and account capabilities before enabling these controls for any particular product.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



### **3.3 Automated order management**

Capital.com supports limit and stop working orders.

We can integrate:

- Limit buy orders.
- Limit sell orders.
- Stop buy orders.
- Stop sell orders.
- Order amendments.
- Order cancellations.
- Good-till-date handling where supported.

An ATHEER order ticket can therefore provide a broker-backed order entry interface without requiring us to invent unsupported order types.

I would implement a capability validator that rejects unsupported instructions before submission.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+2



### **3.4 Execution confirmation is mandatory**

There is one particularly important implementation detail in Capital.com's documentation.

When we submit an order to open a position, the response contains a `dealReference`.

However, a successful HTTP response does not necessarily mean that the position was successfully opened.

Capital.com instructs clients to query:

`GET /api/v1/confirms/{dealReference}`

This endpoint returns the actual deal status and potentially multiple affected deals.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



I would consequently implement this workflow:

```
ATHEER Order Intent
        |
        v
Centralized Risk Engine
        |
        v
OMS Authorization
        |
        v
Capital.com POST /positions
        |
        v
Receive dealReference
        |
        v
Persist PENDING_CONFIRMATION
        |
        v
GET /confirms/{dealReference}
        |
        v
Validate Actual Execution Status
        |
     +--+--+
     |     |
     v     v
  Confirm  Reject
     |
     v
Update Position
     |
     v
Update Ledger and Portfolio
```

If the confirmation cannot be obtained, the order must remain unresolved. The system must not blindly submit another order.

This behavior is essential for reliable automated execution.

## **4. Capital.com limitations that we must account for**

These are the main constraints I would incorporate into the first-version specification.

| Constraint                | Published behavior                                         | Engineering response                 |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| Streaming instruments     | Maximum 40                                                 | Subscription prioritization          |
| General REST rate         | 10 requests/second per user                                | Central rate limiter                 |
| Position/order creation   | Maximum 1 request per 0.1 seconds                          | Execution queue                      |
| API session               | 10 minutes of inactivity                                   | Session keepalive                    |
| WebSocket session         | 10-minute duration                                         | Heartbeat and reconnect              |
| Demo trading              | 1,000 position/working-order creations per hour            | Controlled simulation                |
| History request           | Maximum 1,000 price records                                | Incremental history downloader       |
| API key permissions       | Trading permission only                                    | Application-side restrictions        |
| Full depth-of-book feed   | Not documented in the public API specification             | Do not promise Level 2               |
| Broker order-state stream | Not documented in the WebSocket subscription specification | REST confirmation and reconciliation |

The 40-instrument ceiling and session requirements are documented in Capital.com's official API guidance.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+2



### **The API key security issue**

This deserves special attention.

Capital.com currently states that it provides only one privilege type for API keys, which allows trading. It does not provide read-only API keys.

It also supports pausing and reactivating a key from the broker's platform.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com



My proposed security design:

1. Store the API key and custom password in macOS Keychain.
2. Never store broker credentials in application source code.
3. Keep temporary authentication tokens in protected process memory.
4. Separate demo and live credentials completely.
5. Implement an ATHEER read-only application mode that disables all write commands locally.
6. Require an explicit owner-controlled authorization to enable live execution.
7. Provide a local emergency execution lock.
8. Keep a procedure for pausing the API key through Capital.com itself.

An application-level read-only mode is not equivalent to broker-enforced read-only permissions. Anyone obtaining an active API key could potentially use its trading capabilities directly.

That is why Keychain protection, device security, and access restrictions are non-negotiable.

## **5. My recommended Capital.com integration for Version 1**

I would organize the broker integration into six modules.

| Module                         | Responsibilities                                         | Priority                  |
| ------------------------------ | -------------------------------------------------------- | ------------------------- |
| Capital Authentication Service | API key handling, sessions, tokens, keepalive            | Essential                 |
| Capital Market Data Adapter    | Quotes, OHLC, subscriptions, reconnects                  | Essential                 |
| Capital Instrument Service     | Markets, Epics, trading constraints                      | Essential                 |
| Capital Account Adapter        | Accounts, balances, preferences                          | Essential                 |
| Capital Execution Adapter      | Position and working-order operations                    | Essential, initially demo |
| Capital Reconciliation Service | Confirmations, positions, orders and transaction history | Essential                 |

These should sit behind internal application interfaces rather than leak Capital.com-specific fields into every ATHEER component.

For example, ATHEER should represent an instrument using its own canonical ID while retaining the corresponding Capital.com Epic as the broker-specific identifier.

The same principle applies to order IDs, execution references, account IDs, and instrument specifications.

That is how we keep the architecture extensible for future broker integrations.

## **6. The local Mac architecture I recommend**

Your decision to avoid cloud infrastructure changes one important part of my earlier technology recommendation.

For Version 1, I would build ATHEER as a **local-first macOS trading application with a locally hosted execution service and database**.

The Mac becomes the application's operational host.

The only essential external financial connection is Capital.com.

### **Proposed architecture**

```mermaid


flowchart TB
    subgraph MAC["ATHEER — Local Mac Environment"]
        subgraph APP["Native macOS Workstation"]
            UI["SwiftUI / AppKit"]
            CHART["Trading Charts"]
            MON["Trading and Risk Monitoring"]
        end

        subgraph CORE["ATHEER Local Trading Core"]
            GATE["Local Command Gateway"]
            AUTH["Local Access Control"]
            MARKET["Market Data Processor"]
            STRAT["Strategy Runtime"]
            RISK["Central Risk Engine"]
            OMS["Order Management System"]
            BROKER["Capital.com Adapter"]
            RECON["Reconciliation Service"]
        end

        DB[("Local SQLite Database")]
        ARCH["Local Historical Data Archive"]
        KEY["macOS Keychain"]
        AUDIT["Local Audit Ledger"]

        UI <--> GATE
        CHART <--> GATE
        MON <--> GATE
        GATE --> AUTH
        AUTH --> CORE
        MARKET --> DB
        STRAT --> RISK
        RISK --> OMS
        OMS --> BROKER
        BROKER --> RECON
        RECON --> DB
        CORE --> AUDIT
        DB --> ARCH
        KEY --> BROKER
    end

    subgraph EXTERNAL["External Connection — Internet Required"]
        CAP["Capital.com REST API"]
        WS["Capital.com WebSocket"]
    end

    BROKER <--> CAP
    MARKET <--> WS


```

The application and its database remain local. Capital.com connectivity necessarily uses the internet.

This is therefore a cloud-independent application architecture, not an offline trading system.

### **6.1 Database recommendation: SQLite**

For a single-Mac, single-user first version, I recommend **SQLite as the initial authoritative local database**, instead of deploying PostgreSQL, Redis, and TimescaleDB immediately.

Reasons:

- No database server to install or operate.
- Data remains on the Mac.
- Transactional order and execution records.
- Simple backup and restoration.
- Low operational complexity.
- Suitable for the initial instrument and strategy scope.

I would use:

| Data                            | Storage                                    |
| ------------------------------- | ------------------------------------------ |
| Accounts and account snapshots  | SQLite                                     |
| Orders and order events         | SQLite                                     |
| Executions and confirmations    | SQLite                                     |
| Positions and portfolio records | SQLite                                     |
| Risk decisions and reservations | SQLite                                     |
| Strategy configurations         | SQLite                                     |
| Historical candles              | SQLite                                     |
| Market snapshots                | In-memory, with selected local persistence |
| Audit records                   | SQLite append-only event tables            |
| Larger research datasets        | Local Parquet archives when needed         |

The database would use WAL mode, foreign-key enforcement, durable transaction settings, controlled write access, and a defined backup mechanism.

I would implement the financial event ledger and its current-state projections separately. This allows us to reconstruct positions and order states from recorded events instead of trusting a single mutable status field.

The market data service should not write every transient quote into the financial transaction tables. Live quotes can be processed in memory, while candles, selected snapshots, and necessary events are persisted.

**An important reliability condition:** SQLite's single-writer model means we should centralize database writes through the local core service rather than allow every module to write independently.

We can move to local PostgreSQL later if measured concurrency or workload justifies it. We do not need a cloud database to achieve that upgrade.

### **6.2 Local services and infrastructure**

For the first version, I would avoid Kubernetes, cloud hosting, Redis and a distributed message broker.

I would use:

- A local Rust-based core service.
- Python strategy workers.
- A local SQLite database.
- Local process communication using a protected Unix domain socket.
- macOS Keychain.
- macOS service supervision and restart recovery.
- Encrypted local backups to an external storage device.

We should also configure the Mac so that the trading service does not silently sleep while armed for trading.

The Mac will be a single point of operational failure. A power failure, network outage, hardware failure, or operating-system restart can interrupt trading. On every restart, ATHEER must reconcile broker orders and positions before enabling new execution.

### **6.3 No-cloud AI**

I would not introduce hosted AI services into this version.

When we reach the AI phase, we can evaluate:

- Apple Core ML.
- MLX-based local inference.
- A locally hosted model runtime.

The appropriate model size will depend on the Mac's processor and unified memory.

For the first release, deterministic quantitative strategies and the risk engine are more important than AI agents.

## **7. Apple macOS design guidelines for 2026**

I checked Apple's current official Human Interface Guidelines.

Apple's *Designing for macOS* guidance was updated on **October 28, 2026**. It emphasizes the characteristics of Mac productivity applications, including large displays, keyboard and pointing-device interaction, flexible windows, menu-bar integration and personalization.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://developer.apple.com\&sz=32)

Apple Developer Documentation



I recommend using a native macOS architecture:

**SwiftUI + AppKit**, with a dedicated chart-rendering component.

This is my preferred direction over making the entire first version a web application inside a desktop wrapper.

### **7.1 Proposed ATHEER interface**

```

ATHEER TRADING PRO
──────────────────────────────────────────────────────
Menu Bar: ATHEER | File | Edit | View | Trading | Window

┌───────────────┬──────────────────────────────────────┐
│ WORKSPACES    │ MAIN TRADING WORKSPACE               │
│               │                                      │
│ Overview      │ Account | Equity | Available | P&L   │
│ Markets       │                                      │
│ Charts        │ ┌──────────────────────────────────┐ │
│ Strategies    │ │                                  │ │
│ Orders        │ │           LIVE CHART             │ │
│ Positions     │ │                                  │ │
│ Risk Center   │ └──────────────────────────────────┘ │
│ Activity      │                                      │
│ Settings      │ ┌────────────────┬─────────────────┐ │
│               │ │ WATCHLIST      │ MARKET DETAILS  │ │
│               │ └────────────────┴─────────────────┘ │
│               │                                      │
│               │ ┌──────────────────────────────────┐ │
│               │ │ OPEN ORDERS / EXECUTIONS         │ │
│               │ └──────────────────────────────────┘ │
├───────────────┴──────────────────────────────────────┤
│ SYSTEM HEALTH | CAPITAL.COM | DATA | RISK | ENGINE  │
└──────────────────────────────────────────────────────┘

```

This would be a customizable workspace, not a fixed dashboard.

### **7.2 Design implementation**

I would establish these design rules:

| Apple design consideration | ATHEER implementation                          |
| -------------------------- | ---------------------------------------------- |
| Native navigation          | macOS sidebar                                  |
| System toolbar             | Native window toolbar                          |
| Menu-bar conventions       | Standard macOS menu structure                  |
| Keyboard operation         | Trading and navigation shortcuts               |
| Multiple windows           | Independent chart and monitoring windows       |
| Flexible layouts           | Resizable and customizable panels              |
| Full-screen support        | Dedicated trading workspace                    |
| System appearance          | Light and dark appearance support              |
| Accessibility              | VoiceOver and keyboard accessibility           |
| Touch guidance             | Appropriate controls on compatible Mac devices |

Apple's guidelines also address toolbars, sidebar placement and familiar menu structures.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://developer.apple.com\&sz=32)

Apple Developer Documentation+3



For ATHEER, I would use Apple's contemporary materials and visual effects selectively. Navigation and toolbars can use system-appropriate materials, but financial tables, prices, charts, and order status information should prioritize contrast and readability.

The workstation needs to be information-dense without becoming visually overwhelming.

## **8. The actual Capital.com Version 1 feature set**

I would divide the initial release into three operational levels.

### **Level A — Broker-connected market workstation**

This is the first usable milestone.

**Included:**

- Capital.com authentication.
- Demo and live environment configuration.
- Account information.
- Available instrument discovery.
- 40-instrument subscription manager.
- Real-time quotes.
- Historical candles.
- Live charts.
- Watchlists.
- Bid/ask spread monitoring.
- Market status.
- Local historical storage.
- Connection monitoring.

At this point, ATHEER can operate as a real broker-connected market monitoring application without submitting orders.

### **Level B — Automated trading and execution**

This is the core automated trading milestone.

**Included:**

- Strategy runtime.
- Signal generation.
- Order intent creation.
- Centralized risk authorization.
- Market orders through supported position operations.
- Limit and stop working orders.
- Stop-loss and take-profit operations where instrument eligibility permits.
- Order state machine.
- Execution confirmation.
- Partial execution handling where reported by the broker.
- Position management.
- Local portfolio ledger.
- Execution reconciliation.
- Emergency trading lock.
- Paper trading and broker demo testing.

I would not activate live automatic execution until this level passes its required integration and failure-recovery tests.

### **Level C — Advanced intelligence and research**

**Included:**

- Quantitative indicators.
- Strategy backtesting.
- Performance analytics.
- Execution-quality analytics.
- Client sentiment.
- Strategy optimization.
- Local AI research assistance.
- Risk analysis.
- Local agent orchestration.

These capabilities should extend the execution platform, not interfere with its authority.

## **9. A revised implementation sequence**

Based on the decisions you have now established, I would adjust the earlier roadmap as follows.

| Phase | Deliverable                           | Completion condition                                |
| ----- | ------------------------------------- | --------------------------------------------------- |
| 0     | Capital.com integration specification | API contracts and constraints documented            |
| 1     | Native macOS foundation               | Application starts and local services operate       |
| 2     | Local database and financial ledger   | Persistent records and recovery verified            |
| 3     | Capital.com authentication            | Demo session and keepalive verified                 |
| 4     | Market data engine                    | Live quotes and candles correctly normalized        |
| 5     | Workstation                           | Charts, watchlists and account dashboard functional |
| 6     | Strategy runtime                      | Strategies execute against authentic market events  |
| 7     | Central risk engine                   | All order intents pass risk authorization           |
| 8     | Capital execution adapter             | Complete demo order lifecycle verified              |
| 9     | OMS and reconciliation                | Recovery and broker synchronization verified        |
| 10    | Controlled live readiness             | Formal testing, security and owner approval         |
| 11    | Advanced analytics and local AI       | Additional intelligence capabilities integrated     |

One change is particularly important: I would establish the local financial ledger and broker reconciliation before introducing live automated execution.

## **10. Important broker and regulatory qualification**

There are two conditions I would verify before considering Capital.com a fully approved production dependency.

**First: account eligibility.**

Capital.com's published list of restricted countries, updated August 18, 2026, does not include Egypt. However, that is not a guarantee of onboarding eligibility for a particular applicant or legal entity. The actual registration process, supported country selection, account verification, and applicable contracting entity must be checked.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://help.capital.com\&sz=32)

Capital.com+1



**Second: the financial instruments offered.**

Capital.com's risk disclosure states that between 74% and 89% of retail accounts lose money when trading spread bets and CFDs with the provider.

We should therefore distinguish CFDs, spread bets, and any supported real-stock products in our instrument model. They have different contractual and risk characteristics.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://help.capital.com\&sz=32)

Capital.com



I would make the product type, leverage, currency, trading status, and broker-provided restrictions mandatory instrument metadata in ATHEER.

## **11. What must happen before implementation**

I consider the broker selection and local-first architecture sufficiently defined for us to proceed with a formal integration specification.

There are, however, several external prerequisites:

| Prerequisite        | Required action                                           |
| ------------------- | --------------------------------------------------------- |
| Capital.com account | Verify eligibility and account type                       |
| Demo account        | Enable the Capital.com demo environment                   |
| API authentication  | Enable 2FA and generate a demo API key                    |
| API credentials     | Store them securely in macOS Keychain                     |
| Mac environment     | Establish hardware, storage and operating-system baseline |
| Database            | Create local database and backup policy                   |
| Apple development   | Establish the macOS application project                   |
| Market instruments  | Select the initial supported instruments                  |

Never send API keys or broker passwords in this conversation or commit them to Git.

## **12. My final recommendation**

I approve the technical direction of using Capital.com for the first broker integration, subject to account eligibility and the instrument-specific constraints above.

For the first version, I would make these architectural choices:

| Area                    | ATHEER Version 1 decision                |
| ----------------------- | ---------------------------------------- |
| Primary broker          | Capital.com                              |
| Broker interfaces       | REST + WebSocket                         |
| Application platform    | macOS                                    |
| User interface          | SwiftUI + AppKit                         |
| Backend core            | Rust                                     |
| Quantitative strategies | Python                                   |
| Database                | Local SQLite                             |
| Credential storage      | macOS Keychain                           |
| Market data             | Capital.com streaming                    |
| Historical data         | Capital.com API + local archives         |
| Trading                 | Centralized OMS                          |
| Risk                    | Independent deterministic risk authority |
| Execution testing       | Capital.com Demo                         |
| AI                      | Deferred; local inference only           |
| Cloud infrastructure    | None                                     |

**The first engineering deliverable I recommend is the ATHEER–Capital.com Broker Integration Specification (Version 1.0).**

It should define every supported endpoint, authentication state machine, WebSocket lifecycle, canonical market-data schema, broker order mapping, OMS transitions, rate limiter, error handling, recovery protocol, reconciliation rules and automated acceptance tests.

After that, we can implement the connector against the demo environment without exposing live capital.

That is the foundation I would use to turn the broker selection and Mac-local architecture into a working first release.


-----------


I agree with the business plan, and regarding the Atheer Pro application, we will rely on

Broker and Data Provider: Capital.com will be our only broker and market data provider.

API Integration:

   - Use the API capabilities currently provided by Capital.com.
   - Support Demo API access for testing and development.
   - Support Live API access for real-account operations.
   - Allow switching between Demo and Live environments as 

supported by Capital.com.

   - We do NOT need a read-only API.
   - We do NOT need a separate read-only account.
   - Do not introduce additional API requirements that Capital.com does not support.


Implementation: Design the first version around the actual API capabilities available from Capital.com today. Do not assume unsupported features or introduce unnecessary external data providers or services.




Understood. These are now the binding engineering constraints for **ATHEER Trading Pro Version 1**. I will use them as the baseline for all subsequent architecture, specifications, and implementation decisions.

I have also checked Capital.com's official API documentation again. The documented REST and WebSocket interfaces support the Demo and Live environments, and the API capabilities are sufficient to define our initial broker integration without introducing another provider.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



## **1. Approved architectural decisions**

| Area                       | Approved decision                                     |
| -------------------------- | ----------------------------------------------------- |
| Broker                     | Capital.com only                                      |
| Market data                | Capital.com only                                      |
| API                        | Capital.com official REST and WebSocket APIs          |
| Demo                       | Supported                                             |
| Live                       | Supported                                             |
| Environment switching      | Supported through Capital.com's environment endpoints |
| Read-only API              | Not required                                          |
| Separate read-only account | Not required                                          |
| Additional brokers         | Not included                                          |
| Additional data providers  | Not included                                          |
| Hosting                    | Local Mac                                             |
| Database                   | Local database                                        |
| Cloud infrastructure       | Not included                                          |
| Desktop application        | Native macOS                                          |
| Design                     | Apple's 2026 Human Interface Guidelines               |
| Trading authority          | ATHEER centralized execution and risk architecture    |

## **2. How Demo and Live switching will work**

There is an important implementation distinction.

Capital.com provides different REST base URLs for Demo and Live:

```
DEMO
https://demo-api-capital.backend-capital.com/

LIVE
https://api-capital.backend-capital.com/
```

The application will provide an environment selector:

```

ATHEER TRADING PRO

Broker: CAPITAL.COM

Environment:
    [ DEMO ]  [ LIVE ]

Connection:
    Authentication
    Account Selection
    Market Data
    Trading Status

Current Environment: DEMO
Broker Connection: CONNECTED
Trading Engine: READY

```

Selecting an environment will trigger a controlled connection transition:

1. Suspend new order submissions.
2. Resolve outstanding order states.
3. Disconnect the existing streaming session.
4. Select the appropriate Capital.com REST endpoint.
5. Authenticate against that environment.
6. Establish a new WebSocket connection using the returned session information.
7. Retrieve account information.
8. Synchronize positions and working orders.
9. Restore the required market subscriptions.
10. Enable the selected environment.

A crucial distinction: the Demo/Live selector is an environment selection implemented using Capital.com's supported endpoints. It is not an assumption that Capital.com provides a special API command for switching between Demo and Live.

The documented `PUT /session` operation switches the active financial account within the authenticated environment. Capital.com also documents that changing the financial account interrupts WebSocket streaming, which means subscriptions must be restored.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



## **3. The definitive Capital.com integration scope**

I will organize the integration into these components:

| Component              | Capital.com functionality                   |
| ---------------------- | ------------------------------------------- |
| Authentication Manager | Session creation and authentication         |
| Session Manager        | Session monitoring and ping                 |
| Account Manager        | Accounts, preferences and account selection |
| Instrument Manager     | Market navigation, instruments and Epics    |
| Market Data Engine     | Real-time quotes                            |
| Candle Engine          | Streaming OHLC updates                      |
| Historical Data Engine | Historical prices                           |
| Trading Engine         | Position opening and closure                |
| Working Order Manager  | Limit and stop orders                       |
| Position Manager       | Modification and monitoring                 |
| Execution Confirmation | Deal-reference confirmation                 |
| Reconciliation Engine  | Broker positions, orders and history        |
| Watchlist Manager      | Broker watchlist retrieval                  |
| Sentiment Module       | Capital.com client sentiment                |

The integration will use the actual documented API operations, not invented endpoints or hypothetical broker capabilities.

## **4. Technical restrictions we will encode**

These limits must be incorporated into the implementation itself.

| Capital.com restriction                      | ATHEER implementation                     |
| -------------------------------------------- | ----------------------------------------- |
| 40 subscribed instruments                    | Subscription manager with a maximum of 40 |
| 10 REST requests/second                      | Central API rate limiter                  |
| 1 position/order creation per 0.1 seconds    | Serialized order submission queue         |
| 10-minute REST session inactivity            | Automatic session maintenance             |
| WebSocket ping at least every 10 minutes     | Streaming heartbeat                       |
| 1,000 Demo position/order creations per hour | Demo execution quota monitoring           |
| Historical requests limited to 1,000 records | Incremental historical data retrieval     |

These are documented Capital.com constraints.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://open-api.capital.com\&sz=32)

open-api.capital.com+1



## **5. What we will deliberately not build into Version 1**

To prevent unnecessary complexity and unsupported assumptions, the following are outside the approved scope:

- A second broker integration.
- An alternative market-data feed.
- An independent exchange connectivity layer.
- An invented Level 2 order-book integration.
- An external market-data aggregation service.
- Cloud databases or cloud-hosted trading services.
- Mandatory distributed messaging infrastructure.
- Unsupported broker order types.
- A separate authentication system imposed on Capital.com.
- An additional read-only brokerage account requirement.

ATHEER will still have its own internal security, risk authorization, order management, and audit mechanisms. Those are application responsibilities, not additional broker API requirements.

## **6. Engineering implementation baseline**

The first version will follow this structure:

```
ATHEER TRADING PRO
│
├── Native macOS Application
│   ├── Trading Dashboard
│   ├── Market Charts
│   ├── Watchlists
│   ├── Orders
│   ├── Positions
│   ├── Portfolio
│   └── Risk Center
│
├── ATHEER Trading Core
│   ├── Capital.com Integration
│   ├── Market Data Engine
│   ├── Instrument Manager
│   ├── Strategy Runtime
│   ├── Central Risk Engine
│   ├── Order Management System
│   ├── Execution Engine
│   └── Reconciliation Engine
│
├── Local Data Layer
│   ├── SQLite Database
│   ├── Market History
│   ├── Order Ledger
│   ├── Execution Records
│   ├── Portfolio Records
│   └── Audit Records
│
└── macOS Security
    └── Keychain
```

The Mac remains the local application host and database. Internet connectivity is used only where required for Capital.com services.

## **7. Next engineering milestone**

I recommend formally establishing:

**ATHEER–Capital.com Integration Architecture and Technical Specification — V1.0**

Its contents should include:

1. Official Capital.com API endpoint inventory.
2. Demo/Live environment architecture.
3. Authentication and session state machines.
4. WebSocket connection and recovery.
5. Market-data normalization.
6. Instrument and Epic management.
7. Trading and working-order contracts.
8. OMS and execution state machines.
9. Centralized risk authorization.
10. Local database schema.
11. Broker reconciliation.
12. Error handling and rate limiting.
13. macOS security architecture.
14. Automated test and acceptance criteria.

**My engineering commitment is to build against the actual Capital.com API contract, preserve the Mac-local architecture, and avoid introducing infrastructure or dependencies without a demonstrated technical requirement.**

We will develop one connected, testable trading platform—not a collection of disconnected demonstrations.
