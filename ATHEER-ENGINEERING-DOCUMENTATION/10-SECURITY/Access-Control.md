# Access Control & Authentication Flow

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-SEC-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Session Token + Firebase Auth) + `SPECIFIED` (RBAC Roles) |
| **Date** | `2026-11-30` |

---

## 1. Role-Based Access Control (RBAC) Matrix

| Role | View Markets & Audit | Edit Strategies / Backtest | Connect DEMO & Trade DEMO | Kill Switch | Authorize / Trade LIVE |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `OWNER` | Yes | Yes | Yes | Yes | Only post-Gate H (`CAP_ALLOW_LIVE_TRADING=true`) |
| `OPERATOR` | Yes | Yes | Yes | Yes | **No** |
| `AUDITOR` | Yes (Read-Only) | No | No | No | **No** |

## 2. Diagram 20 — Authentication and Authorization Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Platform Owner
    participant UI as React Workstation
    participant FB as Firebase Auth (Google Sign-In)
    participant API as Express /api/broker/connect
    participant SM as SessionManager
    participant CAP as Capital.com REST API

    User->>FB: Sign In with Google (Workspace Persistence)
    FB-->>UI: Firebase ID Token (UID verified by Firestore Rules)
    User->>UI: Enter Capital.com Credentials + Select DEMO
    UI->>API: POST /api/broker/connect (apiKey, identifier, password, environment)
    API->>API: Check Live Lock Guard (Block LIVE if Flag != true)
    API->>CAP: GET /encryptionKey + POST /session (RSA Encrypted Password)
    CAP-->>API: 200 OK + Headers (CST, X-SECURITY-TOKEN)
    API->>SM: Store CST/SecurityToken Server-Side; Issue Opaque SessionToken
    API-->>UI: { sessionToken, accounts, environment: 'demo' }
    UI->>UI: Clear Raw Password/API Key from Form State
    UI->>API: Subsequent Calls Include x-session-token Header
```
