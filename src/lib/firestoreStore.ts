import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  BrokerEnvironment,
  LifecycleEventRecord,
  MarketIntelligenceReport,
  OrderLedgerRecord,
  ReconciliationReport,
  RiskDecisionAudit,
  RiskPolicy,
  StrategyConfig,
} from '../types/trading';
import { db, handleFirestoreError, OperationType } from './firebase';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      clean[k] = v;
    }
  }
  return clean;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'id';
}

export async function ensureUserWorkspaceDocs(
  user: User,
  preferredEnvironment: BrokerEnvironment = 'demo',
): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        ownerId: uid,
        preferredEnvironment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const profilePath = `users/${uid}/profile/private`;
  try {
    const profileRef = doc(db, 'users', uid, 'profile', 'private');
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(
        profileRef,
        stripUndefined({
          ownerId: uid,
          email: user.email ?? 'unknown@example.com',
          displayName: user.displayName ?? undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function loadHydrationPayload(uid: string): Promise<{
  strategies: StrategyConfig[];
  riskPolicy?: Partial<RiskPolicy>;
  orderLedger: OrderLedgerRecord[];
  riskAudits: RiskDecisionAudit[];
  lifecycleEvents: LifecycleEventRecord[];
}> {
  const strategies: StrategyConfig[] = [];
  let riskPolicy: Partial<RiskPolicy> | undefined;
  const orderLedger: OrderLedgerRecord[] = [];
  const riskAudits: RiskDecisionAudit[] = [];
  const lifecycleEvents: LifecycleEventRecord[] = [];

  const stratPath = `users/${uid}/strategies`;
  try {
    const q = query(
      collection(db, 'users', uid, 'strategies'),
      where('ownerId', '==', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      strategies.push({
        id: String(data.strategyId),
        name: String(data.name),
        template: data.template,
        epic: String(data.epic),
        resolution: data.resolution,
        orderSize: Number(data.orderSize),
        maxCapitalExposure: Number(data.maxCapitalExposure),
        enabled: Boolean(data.enabled),
        armed: Boolean(data.armed),
        version: Number(data.version ?? 1),
        orchestratorStatus: data.orchestratorStatus,
        lastBacktest: data.lastBacktest ?? null,
        parameters: data.parameters,
        lastIndicator: null,
        lastSignal: null,
        lastEvaluatedAt: null,
        lastOrderAt: null,
        ordersSubmittedCount: 0,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, stratPath);
  }

  const policyPath = `users/${uid}/riskPolicies/active`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'riskPolicies', 'active'));
    if (snap.exists()) {
      const d = snap.data();
      riskPolicy = {
        killSwitchActive: Boolean(d.killSwitchActive),
        maxDailyLoss: Number(d.maxDailyLoss),
        maxGrossExposure: Number(d.maxGrossExposure),
        maxSingleOrderSize: Number(d.maxSingleOrderSize),
        maxOpenPositions: Number(d.maxOpenPositions),
        maxFeedStalenessMs: Number(d.maxFeedStalenessMs),
        minSecondsBetweenStrategyOrders: Number(d.minSecondsBetweenStrategyOrders),
        haltOnReconciliationMismatch: Boolean(d.haltOnReconciliationMismatch),
        maxCorrelationExposure:
          d.maxCorrelationExposure !== undefined ? Number(d.maxCorrelationExposure) : 2,
        autoLifecycleManagement:
          d.autoLifecycleManagement !== undefined ? Boolean(d.autoLifecycleManagement) : true,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, policyPath);
  }

  const ledgerPath = `users/${uid}/orderLedger`;
  try {
    const q = query(
      collection(db, 'users', uid, 'orderLedger'),
      where('ownerId', '==', uid),
      orderBy('createdAtMs', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      orderLedger.push({
        internalOrderId: String(data.internalOrderId),
        idempotencyKey: String(data.idempotencyKey),
        source: data.source,
        action: data.action,
        strategyId: data.strategyId,
        strategyName: data.strategyName,
        epic: String(data.epic),
        orderKind: data.orderKind,
        direction: data.direction,
        size: Number(data.size),
        requestedLevel: data.requestedLevel !== undefined ? Number(data.requestedLevel) : undefined,
        stopLevel: data.stopLevel !== undefined ? Number(data.stopLevel) : undefined,
        profitLevel: data.profitLevel !== undefined ? Number(data.profitLevel) : undefined,
        state: data.state,
        dealReference: data.dealReference,
        dealId: data.dealId,
        reservedExposure:
          data.reservedExposure !== undefined ? Number(data.reservedExposure) : undefined,
        reason: data.reason,
        createdAt: Number(data.createdAtMs),
        updatedAt: Number(data.updatedAtMs),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ledgerPath);
  }

  const auditPath = `users/${uid}/riskAudits`;
  try {
    const q = query(
      collection(db, 'users', uid, 'riskAudits'),
      where('ownerId', '==', uid),
      orderBy('timestampMs', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      riskAudits.push({
        id: String(data.auditId),
        timestamp: Number(data.timestampMs),
        internalOrderId: String(data.internalOrderId),
        source: data.source,
        strategyId: data.strategyId,
        epic: String(data.epic),
        direction: data.direction,
        size: Number(data.size),
        approved: Boolean(data.approved),
        reasons: Array.isArray(data.reasons) ? data.reasons.map(String) : [],
        estimatedExposure: Number(data.estimatedExposure),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, auditPath);
  }

  const lifecyclePath = `users/${uid}/lifecycleEvents`;
  try {
    const q = query(
      collection(db, 'users', uid, 'lifecycleEvents'),
      where('ownerId', '==', uid),
      orderBy('timestampMs', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      lifecycleEvents.push({
        eventId: String(data.eventId),
        dealId: String(data.dealId),
        epic: String(data.epic),
        stage: data.stage,
        action: String(data.action),
        reason: String(data.reason),
        previousStopLevel:
          data.previousStopLevel !== undefined ? Number(data.previousStopLevel) : undefined,
        newStopLevel: data.newStopLevel !== undefined ? Number(data.newStopLevel) : undefined,
        previousProfitLevel:
          data.previousProfitLevel !== undefined ? Number(data.previousProfitLevel) : undefined,
        newProfitLevel: data.newProfitLevel !== undefined ? Number(data.newProfitLevel) : undefined,
        unrealizedPnl: data.unrealizedPnl !== undefined ? Number(data.unrealizedPnl) : undefined,
        orderId: data.orderId,
        timestamp: Number(data.timestampMs),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, lifecyclePath);
  }

  return { strategies, riskPolicy, orderLedger, riskAudits, lifecycleEvents };
}

export async function syncStrategyToFirestore(
  uid: string,
  strategy: StrategyConfig,
): Promise<void> {
  const sid = sanitizeId(strategy.id);
  const path = `users/${uid}/strategies/${sid}`;
  try {
    const ref = doc(db, 'users', uid, 'strategies', sid);
    const snap = await getDoc(ref);
    const payload = stripUndefined({
      ownerId: uid,
      strategyId: sid,
      name: strategy.name.slice(0, 120),
      template: strategy.template,
      epic: strategy.epic.slice(0, 40),
      resolution: strategy.resolution,
      orderSize: strategy.orderSize,
      maxCapitalExposure: strategy.maxCapitalExposure,
      enabled: strategy.enabled,
      armed: strategy.armed,
      version: strategy.version ?? 1,
      parameters: stripUndefined(strategy.parameters as unknown as Record<string, unknown>),
      orchestratorStatus: strategy.orchestratorStatus,
      lastBacktest: strategy.lastBacktest
        ? stripUndefined(strategy.lastBacktest as unknown as Record<string, unknown>)
        : undefined,
    });

    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStrategyFromFirestore(uid: string, strategyId: string): Promise<void> {
  const sid = sanitizeId(strategyId);
  const path = `users/${uid}/strategies/${sid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'strategies', sid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncRiskPolicyToFirestore(uid: string, policy: RiskPolicy): Promise<void> {
  const path = `users/${uid}/riskPolicies/active`;
  try {
    const ref = doc(db, 'users', uid, 'riskPolicies', 'active');
    const snap = await getDoc(ref);
    const payload = stripUndefined({
      ownerId: uid,
      killSwitchActive: policy.killSwitchActive,
      maxDailyLoss: policy.maxDailyLoss,
      maxGrossExposure: policy.maxGrossExposure,
      maxSingleOrderSize: policy.maxSingleOrderSize,
      maxOpenPositions: policy.maxOpenPositions,
      maxFeedStalenessMs: policy.maxFeedStalenessMs,
      minSecondsBetweenStrategyOrders: policy.minSecondsBetweenStrategyOrders,
      haltOnReconciliationMismatch: policy.haltOnReconciliationMismatch,
      maxCorrelationExposure: policy.maxCorrelationExposure ?? 2,
      autoLifecycleManagement: policy.autoLifecycleManagement ?? true,
    });
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncOrderLedgerToFirestore(
  uid: string,
  order: OrderLedgerRecord,
): Promise<void> {
  const oid = sanitizeId(order.internalOrderId);
  const path = `users/${uid}/orderLedger/${oid}`;
  try {
    const ref = doc(db, 'users', uid, 'orderLedger', oid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(
        ref,
        stripUndefined({
          ownerId: uid,
          internalOrderId: oid,
          idempotencyKey: order.idempotencyKey,
          source: order.source,
          action: order.action,
          strategyId: order.strategyId,
          strategyName: order.strategyName,
          epic: order.epic,
          orderKind: order.orderKind,
          direction: order.direction,
          size: order.size,
          requestedLevel: order.requestedLevel,
          stopLevel: order.stopLevel,
          profitLevel: order.profitLevel,
          state: order.state,
          dealReference: order.dealReference,
          dealId: order.dealId,
          reservedExposure: order.reservedExposure,
          reason: order.reason?.slice(0, 500),
          createdAtMs: order.createdAt,
          updatedAtMs: order.updatedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      const existingState = snap.data().state;
      const isTerminal =
        existingState === 'CONFIRMED' ||
        existingState === 'REJECTED' ||
        existingState === 'BROKER_REJECTED';
      if (!isTerminal) {
        await updateDoc(
          ref,
          stripUndefined({
            state: order.state,
            dealReference: order.dealReference,
            dealId: order.dealId,
            reservedExposure: order.reservedExposure,
            reason: order.reason?.slice(0, 500),
            updatedAtMs: order.updatedAt,
            updatedAt: serverTimestamp(),
          }),
        );
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncRiskAuditToFirestore(
  uid: string,
  audit: RiskDecisionAudit,
): Promise<void> {
  const aid = sanitizeId(audit.id);
  const path = `users/${uid}/riskAudits/${aid}`;
  try {
    const ref = doc(db, 'users', uid, 'riskAudits', aid);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(
      ref,
      stripUndefined({
        ownerId: uid,
        auditId: aid,
        internalOrderId: audit.internalOrderId,
        source: audit.source,
        strategyId: audit.strategyId,
        epic: audit.epic,
        direction: audit.direction,
        size: audit.size,
        approved: audit.approved,
        reasons: (audit.reasons.length > 0 ? audit.reasons : ['Evaluated']).slice(0, 25).map((r) => r.slice(0, 500)),
        estimatedExposure: Math.max(0, audit.estimatedExposure),
        timestampMs: audit.timestamp,
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncLifecycleEventToFirestore(
  uid: string,
  evt: LifecycleEventRecord,
): Promise<void> {
  const eid = sanitizeId(evt.eventId);
  const path = `users/${uid}/lifecycleEvents/${eid}`;
  try {
    const ref = doc(db, 'users', uid, 'lifecycleEvents', eid);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(
      ref,
      stripUndefined({
        ownerId: uid,
        eventId: eid,
        dealId: evt.dealId,
        epic: evt.epic,
        stage: evt.stage,
        action: evt.action.slice(0, 64),
        reason: evt.reason.slice(0, 500),
        previousStopLevel: evt.previousStopLevel,
        newStopLevel: evt.newStopLevel,
        previousProfitLevel: evt.previousProfitLevel,
        newProfitLevel: evt.newProfitLevel,
        unrealizedPnl: evt.unrealizedPnl,
        orderId: evt.orderId,
        timestampMs: evt.timestamp,
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncRegimeSnapshotToFirestore(
  uid: string,
  report: MarketIntelligenceReport,
): Promise<void> {
  const sid = sanitizeId(`REG-${report.epic}-${report.resolution}-${report.timestamp}`);
  const path = `users/${uid}/regimeSnapshots/${sid}`;
  try {
    const ref = doc(db, 'users', uid, 'regimeSnapshots', sid);
    await setDoc(
      ref,
      stripUndefined({
        ownerId: uid,
        snapshotId: sid,
        epic: report.epic,
        resolution: report.resolution,
        regime: report.regime,
        confidence: report.confidence,
        trendDirection: report.trendDirection,
        volatilityState: report.volatilityState,
        momentumScore: report.momentumScore,
        timestampMs: report.timestamp,
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncReconciliationToFirestore(
  uid: string,
  report: ReconciliationReport,
): Promise<void> {
  const rid = sanitizeId(`REC-${report.checkedAt}`);
  const path = `users/${uid}/reconciliationRuns/${rid}`;
  try {
    const ref = doc(db, 'users', uid, 'reconciliationRuns', rid);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
      ownerId: uid,
      runId: rid,
      checkedAtMs: report.checkedAt,
      brokerPositionCount: report.brokerPositionCount,
      brokerWorkingOrderCount: report.brokerWorkingOrderCount,
      unresolvedOrdersCount: report.unresolvedOrdersCount,
      discrepancies: report.discrepancies.slice(0, 50).map((d) => d.slice(0, 500)),
      inSync: report.inSync,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
