# ATHEER Trading Pro — Firestore Security Specification (Phase 0)

## 1. Core Data Invariants
1. **Master Gate & Owner Isolation**: Every operational subcollection (`/profile`, `/strategies`, `/riskPolicies`, `/orderLedger`, `/riskAudits`, `/lifecycleEvents`, `/regimeSnapshots`, `/reconciliationRuns`) lives under `/users/{userId}` and requires `exists(/databases/$(database)/documents/users/$(userId))` with matching `ownerId == request.auth.uid` plus `request.auth.token.email_verified == true` for writes.
2. **Zero Broker Secret Persistence**: Capital.com API keys, passwords, CST tokens, and X-SECURITY-TOKEN headers are strictly forbidden from Firestore schemas and client writes (`hasOnly` allowlists block any injected credential fields).
3. **Immutable Audit & Terminal Order Locking**: `orderLedger` records in terminal states (`CONFIRMED`, `REJECTED`, `BROKER_REJECTED`) cannot be mutated via client SDKs. `riskAudits`, `lifecycleEvents`, `regimeSnapshots`, and `reconciliationRuns` are append-only ledgers.
4. **Server Timestamp Integrity**: Every document `create` mandates `createdAt == request.time` and `updatedAt == request.time`; every `update` mandates immutable `createdAt`, immutable `ownerId`, and `updatedAt == request.time`.
5. **No Blanket List or Client-Delegated Queries**: Every `allow list` validates `resource.data.ownerId == request.auth.uid` directly without `get()`/`exists()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Identity Spoofing**: Authenticated User B attempts to create `/users/userA/strategies/s1` with `ownerId: "userA"`. Expected: `PERMISSION_DENIED`.
2. **Owner Field Hijacking**: User A creates `/users/userA/strategies/s1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Bypass**: User A with `email_verified: false` (including spoofed admin email) attempts to write `/users/userA`. Expected: `PERMISSION_DENIED`.
4. **Ghost / Shadow Field Injection (Secret Exfiltration Attempt)**: User A writes `strategy` with extra `{ apiKey: "secret", isAdmin: true }`. Expected: `PERMISSION_DENIED` (`hasOnly` rejects).
5. **Path ID Poisoning (Denial of Wallet)**: User A creates document with `strategyId` containing 1,500 chars or invalid characters `../../etc/passwd`. Expected: `PERMISSION_DENIED` (`isValidId` rejects).
6. **Orphaned Subcollection Write**: User A writes `/users/userA/strategies/s1` before `/users/userA` root document exists. Expected: `PERMISSION_DENIED` (Master Gate `hasValidUserRoot` rejects).
7. **Client-Forged Timestamp**: User A creates `/users/userA/riskPolicies/active` with hardcoded `createdAt: Timestamp(1999-01-01)`. Expected: `PERMISSION_DENIED` (`== request.time` rejects).
8. **Immutable Field Mutation**: User A updates `/users/userA/strategies/s1` attempting to alter `createdAt` or `strategyId` or `ownerId`. Expected: `PERMISSION_DENIED`.
9. **Terminal Order Tampering**: User A attempts to change an `orderLedger` record from `CONFIRMED` back to `APPROVED` or `REJECTED`. Expected: `PERMISSION_DENIED`.
10. **Immutable Audit Log Tampering**: User A attempts to `update` or `delete` an entry in `riskAudits` or `lifecycleEvents`. Expected: `PERMISSION_DENIED`.
11. **PII Blanket Read Violation**: Authenticated User B attempts `get` on `/users/userA/profile/private`. Expected: `PERMISSION_DENIED`.
12. **Type / Array Size Poisoning**: User A submits `riskAudits` with `reasons: [123]` (non-string) or `reasons.size() > 25`, or 2KB `epic` string. Expected: `PERMISSION_DENIED`.
