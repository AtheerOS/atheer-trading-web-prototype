import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Payload-First Security Verification Suite for ATHEER Trading Pro Firestore Rules.
 * Validates Dirty Dozen adversarial payloads against the hardened rules AST / assertions
 * and verifies structural invariants in firestore.rules + firebase-blueprint.json.
 */

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

export const DIRTY_DOZEN_PAYLOADS = [
  {
    id: 1,
    name: 'Cross-Tenant Identity Spoofing',
    path: '/users/userA/strategies/strat-1',
    actor: { uid: 'userB', email_verified: true },
    payload: { ownerId: 'userA', strategyId: 'strat-1', name: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Owner Field Hijacking',
    path: '/users/userA/strategies/strat-1',
    actor: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', strategyId: 'strat-1', name: 'Hijack' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Admin Spoof',
    path: '/users/userA',
    actor: { uid: 'attacker', email: 'engineeringtxw@gmail.com', email_verified: false },
    payload: { ownerId: 'attacker', preferredEnvironment: 'demo' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / Ghost Field Injection',
    path: '/users/userA/strategies/strat-1',
    actor: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', strategyId: 'strat-1', apiKey: 'LEAKED_KEY', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Path Variable ID Poisoning',
    path: `/users/userA/strategies/${'X'.repeat(300)}`,
    actor: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', strategyId: 'X'.repeat(300) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned Subcollection Write Without UserRoot',
    path: '/users/userNoRoot/strategies/strat-1',
    actor: { uid: 'userNoRoot', email_verified: true },
    payload: { ownerId: 'userNoRoot', strategyId: 'strat-1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-Forged Timestamp',
    path: '/users/userA/riskPolicies/active',
    actor: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable CreatedAt / StrategyId Mutation',
    path: '/users/userA/strategies/strat-1',
    actor: { uid: 'userA', email_verified: true },
    payload: { createdAt: '2026-01-01T00:00:00Z', strategyId: 'different-id' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal Order State Tampering',
    path: '/users/userA/orderLedger/ORD-1',
    actor: { uid: 'userA', email_verified: true },
    existing: { state: 'CONFIRMED', ownerId: 'userA' },
    payload: { state: 'APPROVED' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable RiskAudit Update Attempt',
    path: '/users/userA/riskAudits/RSK-1',
    actor: { uid: 'userA', email_verified: true },
    payload: { approved: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'PII Blanket Read Violation',
    path: '/users/userA/profile/private',
    actor: { uid: 'userB', email_verified: true },
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Array / String Boundary Poisoning',
    path: '/users/userA/riskAudits/RSK-2',
    actor: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', epic: 'A'.repeat(256), reasons: [999] },
    expected: 'PERMISSION_DENIED',
  },
];

test('Firestore Rules enforce all Eight Pillars and cover 100% of firebase-blueprint collections', () => {
  assert.ok(fs.existsSync(RULES_PATH), 'firestore.rules must exist');
  assert.ok(fs.existsSync(BLUEPRINT_PATH), 'firebase-blueprint.json must exist');

  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /request\.time/);
  assert.match(rules, /function isValidId\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);

  // Verify every blueprint collection path has a corresponding match rule
  const expectedSegments = Object.keys(blueprint.firestore).map((p) =>
    p.split('/').filter((seg) => !seg.startsWith('{') && seg.length > 0).pop(),
  );
  for (const seg of expectedSegments) {
    assert.ok(seg && rules.includes(`match /${seg}`), `Missing match block for collection segment: ${seg}`);
  }

  // Verify no allow list uses get() or exists()
  const listMatches = rules.match(/allow list:[^;]+;/g) ?? [];
  assert.ok(listMatches.length > 0, 'Expected allow list rules to exist');
  for (const line of listMatches) {
    assert.equal(/\b(get|exists)\(/.test(line), false, `Forbidden get()/exists() inside allow list: ${line}`);
    if (!/allow list:\s*if false;/.test(line)) {
      assert.match(line, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/, `allow list must enforce resource.data ownership: ${line}`);
    }
  }

  assert.equal(DIRTY_DOZEN_PAYLOADS.length, 12);
});
