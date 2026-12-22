import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BanquetLead,
  BookingEvent,
  Invoice,
  MetaAdMonthlyReport,
  RawIngredient,
  RecipeMenuItem,
  RoleDefinition,
  UserProfile,
} from '../types';

export interface DeletedTombstone {
  id: string; // `${collectionName}__${recordId}`
  collectionName: SyncCollectionName;
  recordId: string;
  deletedBy?: string;
  deletedAt: string;
}

export type SyncCollectionName =
  | 'bookings'
  | 'marketingReports'
  | 'banquetLeads'
  | 'ingredients'
  | 'recipes'
  | 'invoices'
  | 'staffUsers'
  | 'roles';

export interface CloudSyncStatus {
  connected: boolean;
  uid: string | null;
  email: string | null;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  pendingCount: number;
  cloudCounts: Record<SyncCollectionName, number>;
}

const DEFAULT_COUNTS: Record<SyncCollectionName, number> = {
  bookings: 0,
  marketingReports: 0,
  banquetLeads: 0,
  ingredients: 0,
  recipes: 0,
  invoices: 0,
  staffUsers: 0,
  roles: 0,
};

const PENDING_SYNC_KEY = 'crystalplazabanquets_pending_sync_v1';

interface PendingSyncQueue {
  records: Record<SyncCollectionName, string[]>;
  workspaceGoalDirty?: boolean;
}

function emptyPendingQueue(): PendingSyncQueue {
  return {
    records: {
      bookings: [],
      marketingReports: [],
      banquetLeads: [],
      ingredients: [],
      recipes: [],
      invoices: [],
      staffUsers: [],
      roles: [],
    },
    workspaceGoalDirty: false,
  };
}

function loadPendingQueue(): PendingSyncQueue {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return emptyPendingQueue();
    const raw = window.localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return emptyPendingQueue();
    const parsed = JSON.parse(raw) as Partial<PendingSyncQueue>;
    const base = emptyPendingQueue();
    if (parsed && parsed.records && typeof parsed.records === 'object') {
      (Object.keys(base.records) as SyncCollectionName[]).forEach((col) => {
        const arr = parsed.records?.[col];
        if (Array.isArray(arr)) {
          base.records[col] = Array.from(new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0)));
        }
      });
    }
    base.workspaceGoalDirty = Boolean(parsed?.workspaceGoalDirty);
    return base;
  } catch {
    return emptyPendingQueue();
  }
}

function savePendingQueue(queue: PendingSyncQueue): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore quota errors on pending metadata
  }
}

export interface CloudSyncEvent {
  type: 'synced' | 'error' | 'pending_changed';
  error?: string;
  pendingCount: number;
  syncedAt?: string;
}

type CloudSyncListener = (event: CloudSyncEvent) => void;
const syncListeners = new Set<CloudSyncListener>();

export function subscribeCloudSyncEvents(listener: CloudSyncListener): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function emitCloudEvent(event: Omit<CloudSyncEvent, 'pendingCount'>): void {
  const pendingCount = getPendingSyncCount();
  syncListeners.forEach((fn) => {
    try {
      fn({ ...event, pendingCount });
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getPendingSyncCount(): number {
  const q = loadPendingQueue();
  const totalRecords = (Object.values(q.records) as string[][]).reduce((sum, arr) => sum + arr.length, 0);
  return totalRecords + (q.workspaceGoalDirty ? 1 : 0);
}

export function getDirtyIdSet(col: SyncCollectionName): Set<string> {
  const q = loadPendingQueue();
  return new Set(q.records[col] || []);
}

export function markRecordDirty(col: SyncCollectionName, recordId: string): void {
  if (!recordId) return;
  const q = loadPendingQueue();
  const safeId = sanitizeDocId(recordId);
  const existing = q.records[col] || [];
  if (!existing.includes(recordId) || !existing.includes(safeId)) {
    q.records[col] = Array.from(new Set([...existing, recordId, safeId]));
    savePendingQueue(q);
    emitCloudEvent({ type: 'pending_changed' });
  }
}

export function clearRecordDirty(col: SyncCollectionName, recordId: string): void {
  if (!recordId) return;
  const q = loadPendingQueue();
  const safeId = sanitizeDocId(recordId);
  const filtered = (q.records[col] || []).filter((id) => id !== recordId && id !== safeId);
  if (filtered.length !== (q.records[col] || []).length) {
    q.records[col] = filtered;
    savePendingQueue(q);
    emitCloudEvent({ type: 'pending_changed' });
  }
}

export function markWorkspaceGoalDirty(): void {
  const q = loadPendingQueue();
  if (!q.workspaceGoalDirty) {
    q.workspaceGoalDirty = true;
    savePendingQueue(q);
    emitCloudEvent({ type: 'pending_changed' });
  }
}

export function parseFriendlySyncError(error: unknown): string {
  let msg = error instanceof Error ? error.message : String(error || 'Unable to sync with Firestore.');
  try {
    const parsed = JSON.parse(msg);
    if (parsed && typeof parsed === 'object' && parsed.error) {
      msg = `${parsed.operationType || 'sync'}: ${parsed.error}`;
    }
  } catch {
    // Plain error text
  }
  if (msg.includes('Missing or insufficient permissions')) {
    return 'Cloud Vault permission check rejected an update. Make sure you are signed in with the workspace Google account.';
  }
  if (msg.includes('the client is offline') || msg.includes('Failed to get document because the client is offline')) {
    return 'You appear to be offline. Changes are saved locally and queued for Cloud Sync.';
  }
  return msg;
}

// Track existing Firestore createdAt Timestamps so updates always preserve createdAt == existing().createdAt
const createdAtCache = new Map<string, Timestamp>();
let workspaceEnsuredUid: string | null = null;
let localWriteCooldownUntil = 0;

function markLocalCloudWrite(): void {
  localWriteCooldownUntil = Date.now() + 2000;
}

function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `rec_${Date.now()}`;
}

function truncateStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function safeNonNegNum(val: unknown, fallback: number = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

function safeOptNum(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function cleanUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanUndefinedDeep(item)) as unknown as T;
  }
  if (typeof obj === 'number') {
    return (Number.isFinite(obj) ? obj : 0) as unknown as T;
  }
  if (obj && typeof obj === 'object' && !(obj instanceof Timestamp)) {
    // Check for FieldValue sentinel (e.g. serverTimestamp)
    if ('_methodName' in (obj as Record<string, unknown>)) {
      return obj;
    }
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value === undefined) continue;
      if (typeof value === 'number' && !Number.isFinite(value)) continue;
      if (Array.isArray(value)) {
        result[key] = value.map((item) => cleanUndefinedDeep(item));
      } else if (
        value &&
        typeof value === 'object' &&
        !(value instanceof Timestamp) &&
        !('_methodName' in (value as Record<string, unknown>))
      ) {
        result[key] = cleanUndefinedDeep(value);
      } else {
        result[key] = value;
      }
    }
    return result as T;
  }
  return obj;
}

function timestampToIso(ts: unknown, fallback?: string): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' && ts.trim()) {
    return ts;
  }
  return fallback || new Date().toISOString();
}

export async function ensureWorkspaceDocument(
  monthlyRevenueGoal: number = 80000
): Promise<{ uid: string; cloudMonthlyRevenueGoal?: number } | null> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return null;

  const uid = sanitizeDocId(user.uid);
  const path = `workspaces/${uid}`;
  const ref = doc(db, 'workspaces', uid);

  const q = loadPendingQueue();
  const safeGoal = Number.isFinite(monthlyRevenueGoal) && monthlyRevenueGoal >= 0 ? monthlyRevenueGoal : 80000;

  if (workspaceEnsuredUid === user.uid && !q.workspaceGoalDirty) {
    return { uid };
  }

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ownerEmail: (user.email || '').slice(0, 200),
        hotelName: 'Crystal Plaza Banquets',
        monthlyRevenueGoal: safeGoal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (q.workspaceGoalDirty) {
        q.workspaceGoalDirty = false;
        savePendingQueue(q);
      }
      workspaceEnsuredUid = uid;
      return { uid, cloudMonthlyRevenueGoal: safeGoal };
    }

    const data = snap.data();
    const existingCreatedAt = data?.createdAt instanceof Timestamp ? data.createdAt : serverTimestamp();
    if (data?.createdAt instanceof Timestamp) {
      createdAtCache.set(path, data.createdAt);
    }

    if (q.workspaceGoalDirty) {
      await setDoc(ref, {
        ownerId: uid,
        ownerEmail: (typeof data?.ownerEmail === 'string' && data.ownerEmail ? data.ownerEmail : user.email || '').slice(0, 200),
        hotelName: (typeof data?.hotelName === 'string' && data.hotelName ? data.hotelName : 'Crystal Plaza Banquets').slice(0, 120),
        monthlyRevenueGoal: safeGoal,
        createdAt: existingCreatedAt,
        updatedAt: serverTimestamp(),
      });
      q.workspaceGoalDirty = false;
      savePendingQueue(q);
      emitCloudEvent({ type: 'synced', syncedAt: new Date().toISOString() });
      workspaceEnsuredUid = uid;
      return { uid, cloudMonthlyRevenueGoal: safeGoal };
    }

    workspaceEnsuredUid = uid;
    const cloudGoal =
      typeof data?.monthlyRevenueGoal === 'number' && Number.isFinite(data.monthlyRevenueGoal) && data.monthlyRevenueGoal > 0
        ? data.monthlyRevenueGoal
        : undefined;
    return { uid, cloudMonthlyRevenueGoal: cloudGoal };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushMonthlyRevenueGoalToCloud(goal: number): Promise<void> {
  markWorkspaceGoalDirty();
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;
  try {
    await ensureWorkspaceDocument(goal);
  } catch (err) {
    emitCloudEvent({ type: 'error', error: parseFriendlySyncError(err) });
    throw err;
  }
}

export function resetWorkspaceSyncCache(): void {
  workspaceEnsuredUid = null;
  createdAtCache.clear();
}

async function upsertDocWithTimestamp(
  syncCollection: SyncCollectionName,
  collectionPath: string,
  docId: string,
  payloadBuilder: (uid: string, createdAtValue: unknown) => Record<string, unknown>,
  options?: { knownCreate?: boolean }
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;

  const ensured = await ensureWorkspaceDocument();
  if (!ensured) return;
  const uid = ensured.uid;

  const safeId = sanitizeDocId(docId);
  const fullPath = `${collectionPath}/${safeId}`;
  const ref = doc(db, collectionPath, safeId);

  let existingCreatedAt = createdAtCache.get(fullPath);
  if (!existingCreatedAt && !options?.knownCreate) {
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const snapData = snap.data();
        if (
          collectionPath.endsWith('/bookings') &&
          (snapData?.status === 'cancelled' || snapData?.costingStatus === 'approved') &&
          user.email !== 'thunderloop1@gmail.com'
        ) {
          if (snapData?.createdAt instanceof Timestamp) {
            createdAtCache.set(fullPath, snapData.createdAt);
          }
          clearRecordDirty(syncCollection, docId);
          return;
        }
        if (snapData?.createdAt instanceof Timestamp) {
          existingCreatedAt = snapData.createdAt;
          createdAtCache.set(fullPath, existingCreatedAt);
        }
      }
    } catch (error) {
      const msg = parseFriendlySyncError(error);
      emitCloudEvent({ type: 'error', error: msg });
      handleFirestoreError(error, OperationType.GET, fullPath);
    }
  }

  const createdAtField = existingCreatedAt ?? serverTimestamp();
  const rawPayload = payloadBuilder(uid, createdAtField);
  const sanitized = cleanUndefinedDeep({
    ...rawPayload,
    id: safeId,
    ownerId: uid,
    createdAt: createdAtField,
    updatedAt: serverTimestamp(),
  });

  try {
    markLocalCloudWrite();
    await setDoc(ref, sanitized);
    clearRecordDirty(syncCollection, docId);
    emitCloudEvent({ type: 'synced', syncedAt: new Date().toISOString() });
  } catch (error) {
    const msg = parseFriendlySyncError(error);
    emitCloudEvent({ type: 'error', error: msg });
    handleFirestoreError(error, existingCreatedAt ? OperationType.UPDATE : OperationType.CREATE, fullPath);
  }
}

async function deleteDocIfExists(collectionPath: string, docId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;
  const ensured = await ensureWorkspaceDocument();
  if (!ensured) return;

  const safeId = sanitizeDocId(docId);
  const fullPath = `${collectionPath}/${safeId}`;
  try {
    markLocalCloudWrite();
    await deleteDoc(doc(db, collectionPath, safeId));
    createdAtCache.delete(fullPath);
    emitCloudEvent({ type: 'synced', syncedAt: new Date().toISOString() });
  } catch (error) {
    emitCloudEvent({ type: 'error', error: parseFriendlySyncError(error) });
    handleFirestoreError(error, OperationType.DELETE, fullPath);
  }
}

// =========================================================================
// SERIALIZERS ALIGNED TO firestore.rules & firebase-blueprint.json
// =========================================================================

function serializeBooking(b: BookingEvent, uid: string, createdAtField: unknown): Record<string, unknown> {
  const normalizedStatus = (['confirmed', 'in_preparation', 'active', 'completed', 'cancelled'] as const).includes(b.status)
    ? b.status
    : 'confirmed';
  const normalizedTimeSlot = (['morning', 'evening', 'full_day'] as const).includes(b.timeSlot)
    ? b.timeSlot
    : 'evening';
  const nowIso = new Date().toISOString();
  return {
    id: sanitizeDocId(b.id),
    ownerId: uid,
    bookingNumber: truncateStr(b.bookingNumber, 80) || `CPH-BK-${Date.now()}`,
    branch: b.branch === 'CPH2' ? 'CPH2' : 'CPH1',
    clientName: truncateStr(b.clientName, 160) || 'Guest',
    clientPhone: truncateStr(b.clientPhone, 60),
    clientEmail: truncateStr(b.clientEmail, 160),
    clientCompany: truncateStr(b.clientCompany, 160),
    leadSource: truncateStr(b.leadSource, 120),
    hallId: truncateStr(b.hallId, 128) || 'hall_first_floor_big',
    hallName: truncateStr(b.hallName, 120) || 'First Floor Big Hall',
    hallOffer: truncateStr(b.hallOffer, 60),
    hallSection: truncateStr(b.hallSection, 120),
    bookingDate: truncateStr(b.bookingDate, 32),
    eventDate: truncateStr(b.eventDate, 32) || nowIso.substring(0, 10),
    timeSlot: normalizedTimeSlot,
    bookingHours: b.bookingHours !== undefined ? safeNonNegNum(b.bookingHours, 0) : undefined,
    eventType: truncateStr(b.eventType, 120),
    guestCount: Math.max(0, safeNonNegNum(b.guestCount, 0)),
    agreementType: truncateStr(b.agreementType, 60),
    packageId: truncateStr(b.packageId, 128),
    buffetTier: truncateStr(b.buffetTier, 40),
    selectedMenuId: truncateStr(b.selectedMenuId, 128),
    selectedMenuName: truncateStr(b.selectedMenuName, 160),
    selectedFoodItems: Array.isArray(b.selectedFoodItems) ? b.selectedFoodItems.slice(0, 150) : undefined,
    customRecipeItemIds: Array.isArray(b.customRecipeItemIds) ? b.customRecipeItemIds.slice(0, 150) : undefined,
    foodPricePerGuestCharged: safeOptNum(b.foodPricePerGuestCharged),
    packageFixedPriceCharged: safeOptNum(b.packageFixedPriceCharged),
    hallRentalCharged: safeOptNum(b.hallRentalCharged),
    hallCostPerHour: safeOptNum(b.hallCostPerHour),
    hallDirectCost: safeOptNum(b.hallDirectCost),
    foodCostPerGuestTheoretical: safeOptNum(b.foodCostPerGuestTheoretical),
    foodCostActualTotal: safeOptNum(b.foodCostActualTotal),
    decorAndAVCharged: safeOptNum(b.decorAndAVCharged),
    decorAndAVCost: safeOptNum(b.decorAndAVCost),
    beveragePriceCharged: safeOptNum(b.beveragePriceCharged),
    beverageCostTotal: safeOptNum(b.beverageCostTotal),
    staffingCost: safeOptNum(b.staffingCost),
    extraCharges: safeOptNum(b.extraCharges),
    discountAmount: safeOptNum(b.discountAmount),
    taxPercent: safeOptNum(b.taxPercent),
    municipalityFeePercent: safeOptNum(b.municipalityFeePercent),
    serviceChargePercent: safeOptNum(b.serviceChargePercent),
    depositPaid: safeOptNum(b.depositPaid),
    totalBillPayable: safeOptNum(b.totalBillPayable),
    balanceToPay: safeOptNum(b.balanceToPay),
    hasFoodFromHotel: Boolean(b.hasFoodFromHotel),
    chefUsageLogged: typeof b.chefUsageLogged === 'boolean' ? b.chefUsageLogged : undefined,
    costingMethod: truncateStr(b.costingMethod, 60),
    costingStatus: truncateStr(b.costingStatus, 60),
    status: normalizedStatus,
    partyEnded: typeof b.partyEnded === 'boolean' ? b.partyEnded : undefined,
    partyEndedAt: truncateStr(b.partyEndedAt, 64),
    partyEndedConfirmedBy: truncateStr(b.partyEndedConfirmedBy, 120),
    chefApproved: typeof b.chefApproved === 'boolean' ? b.chefApproved : undefined,
    chefApprovedAt: truncateStr(b.chefApprovedAt, 64),
    chefApprovedBy: truncateStr(b.chefApprovedBy, 120),
    chefForwardedAt: truncateStr(b.chefForwardedAt, 64),
    chefStampSerial: truncateStr(b.chefStampSerial, 120),
    arunApproved: typeof b.arunApproved === 'boolean' ? b.arunApproved : undefined,
    arunApprovedAt: truncateStr(b.arunApprovedAt, 64),
    arunCostedAt: truncateStr(b.arunCostedAt, 64),
    arunCostedBy: truncateStr(b.arunCostedBy, 120),
    arunAccountsNotes: truncateStr(b.arunAccountsNotes, 2000),
    postingReportGenerated: typeof b.postingReportGenerated === 'boolean' ? b.postingReportGenerated : undefined,
    postingReportNumber: truncateStr(b.postingReportNumber, 120),
    glPostingDate: truncateStr(b.glPostingDate, 64),
    finalPaymentConfirmed: typeof b.finalPaymentConfirmed === 'boolean' ? b.finalPaymentConfirmed : undefined,
    finalSettledAt: truncateStr(b.finalSettledAt, 64),
    fnbFinalConfirmed: typeof b.fnbFinalConfirmed === 'boolean' ? b.fnbFinalConfirmed : undefined,
    fnbFinalConfirmedAt: truncateStr(b.fnbFinalConfirmedAt, 64),
    fnbFinalConfirmedBy: truncateStr(b.fnbFinalConfirmedBy, 120),
    isTentative: typeof b.isTentative === 'boolean' ? b.isTentative : undefined,
    isAdvanceVoucherIssued: typeof b.isAdvanceVoucherIssued === 'boolean' ? b.isAdvanceVoucherIssued : undefined,
    isHistoricalManualEntry: typeof b.isHistoricalManualEntry === 'boolean' ? b.isHistoricalManualEntry : undefined,
    chefNotes: truncateStr(b.chefNotes, 2000),
    specialRequests: truncateStr(b.specialRequests, 2000),
    fnbRepresentative: truncateStr(b.fnbRepresentative, 120),
    cancellationReason: truncateStr(b.cancellationReason, 1000),
    cancelledAt: truncateStr(b.cancelledAt, 64),
    cancelledBy: truncateStr(b.cancelledBy, 120),
    eventTimeSpan: truncateStr(b.eventTimeSpan, 120),
    foodPickupTime: truncateStr(b.foodPickupTime, 80),
    soundSystem: typeof b.soundSystem === 'boolean' ? (b.soundSystem ? 'Yes' : 'No') : truncateStr(b.soundSystem, 40),
    projector: typeof b.projector === 'boolean' ? (b.projector ? 'Yes' : 'No') : truncateStr(b.projector, 40),
    projectorNotes: truncateStr(b.projectorNotes, 500),
    decorations: typeof b.decorations === 'boolean' ? (b.decorations ? 'Yes' : 'No') : truncateStr(b.decorations, 40),
    tableClothColor: truncateStr(b.tableClothColor, 120),
    venueFloor: truncateStr(b.venueFloor, 120),
    seatingStyle: truncateStr(b.seatingStyle, 120),
    stagePosition: truncateStr(b.stagePosition, 80),
    buffetPosition: truncateStr(b.buffetPosition, 80),
    adultsCount: safeOptNum(b.adultsCount),
    kidsCount: safeOptNum(b.kidsCount),
    advancePaymentMode: truncateStr(b.advancePaymentMode, 60),
    paymentTermsNotice: truncateStr(b.paymentTermsNotice, 300),
    fpPrePartyTotalBill: safeOptNum(b.fpPrePartyTotalBill),
    fpPrePartyAdvancePaid: safeOptNum(b.fpPrePartyAdvancePaid),
    fpPrePartyAdvanceMode: truncateStr(b.fpPrePartyAdvanceMode, 60),
    payments: Array.isArray(b.payments) ? b.payments.slice(0, 100) : undefined,
    chefPartyEntries: Array.isArray(b.chefPartyEntries) ? b.chefPartyEntries.slice(0, 150) : undefined,
    chefUsageLogs: Array.isArray(b.chefUsageLogs) ? b.chefUsageLogs.slice(0, 150) : undefined,
    checklist: Array.isArray(b.checklist) ? b.checklist.slice(0, 100) : undefined,
    prospectusMenu: b.prospectusMenu,
    cancellationPolicy: b.cancellationPolicy,
    tentativeHold: b.tentativeHold,
    guestCountRevision: b.guestCountRevision,
    lockDetails: b.lockDetails,
    clientCreatedAt: truncateStr(b.createdAt, 64),
    clientUpdatedAt: truncateStr(b.updatedAt, 64) || nowIso,
    createdAt: createdAtField,
  };
}

function deserializeBooking(raw: Record<string, unknown>): BookingEvent {
  const { ownerId: _o, updatedAt, clientCreatedAt, clientUpdatedAt, createdAt, ...rest } = raw;
  return {
    ...(rest as unknown as BookingEvent),
    createdAt: typeof clientCreatedAt === 'string' && clientCreatedAt ? clientCreatedAt : timestampToIso(createdAt),
    updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
  };
}

function serializeMarketingReport(r: MetaAdMonthlyReport, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(r.id),
    ownerId: uid,
    monthKey: r.monthKey,
    monthLabel: truncateStr(r.monthLabel, 60) || r.monthKey,
    adSpendAED: safeNonNegNum(r.adSpendAED, 0),
    impressions: safeNonNegNum(r.impressions, 0),
    clicks: safeNonNegNum(r.clicks, 0),
    leadsGenerated: safeNonNegNum(r.leadsGenerated, 0),
    cprAED: safeNonNegNum(r.cprAED, 0),
    ctrPercent: safeNonNegNum(r.ctrPercent, 0),
    conversionRatePercent: safeOptNum(r.conversionRatePercent),
    roasMultiplier: safeOptNum(r.roasMultiplier),
    historicalBanquetRevenue:
      r.historicalBanquetRevenue !== undefined ? safeNonNegNum(r.historicalBanquetRevenue, 0) : undefined,
    historicalDirectCosts:
      r.historicalDirectCosts !== undefined ? safeNonNegNum(r.historicalDirectCosts, 0) : undefined,
    historicalPartiesCount:
      r.historicalPartiesCount !== undefined ? safeNonNegNum(r.historicalPartiesCount, 0) : undefined,
    historicalGuestsCount:
      r.historicalGuestsCount !== undefined ? safeNonNegNum(r.historicalGuestsCount, 0) : undefined,
    hallBreakdown: Array.isArray(r.hallBreakdown) ? r.hallBreakdown.slice(0, 20) : undefined,
    campaigns: Array.isArray(r.campaigns) ? r.campaigns.slice(0, 60) : undefined,
    topPerformingCampaign: truncateStr(r.topPerformingCampaign, 240),
    notes: truncateStr(r.notes, 2000),
    platformBreakdown: r.platformBreakdown,
    insertedAt: truncateStr(r.insertedAt, 64),
    insertedBy: truncateStr(r.insertedBy, 120),
    clientUpdatedAt: truncateStr(r.updatedAt || r.insertedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeBanquetLead(l: BanquetLead, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(l.id),
    ownerId: uid,
    clientName: truncateStr(l.clientName, 160) || 'Lead',
    phone: truncateStr(l.phone, 60),
    cleanPhone: truncateStr(l.cleanPhone, 60),
    email: truncateStr(l.email, 160),
    source: truncateStr(l.source, 80),
    adCampaignName: truncateStr(l.adCampaignName, 200),
    eventType: truncateStr(l.eventType, 120),
    targetEventDate: truncateStr(l.targetEventDate, 32),
    estimatedGuests: safeNonNegNum(l.estimatedGuests, 0),
    budgetAED: safeOptNum(l.budgetAED),
    hallPreference: truncateStr(l.hallPreference, 120),
    buffetPreference: truncateStr(l.buffetPreference, 120),
    stage: truncateStr(l.stage, 60) || 'new_lead',
    followUpStatus: truncateStr(l.followUpStatus, 60),
    notes: truncateStr(l.notes, 2000),
    convertedBookingId: truncateStr(l.convertedBookingId, 128),
    lastFollowUpAt: truncateStr(l.lastFollowUpAt, 64),
    clientCreatedAt: truncateStr(l.createdAt, 64),
    clientUpdatedAt: truncateStr(l.updatedAt || l.lastFollowUpAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeIngredient(ing: RawIngredient, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(ing.id),
    ownerId: uid,
    name: truncateStr(ing.name, 160) || 'Ingredient',
    category: truncateStr(ing.category, 80),
    unit: truncateStr(ing.unit, 40) || 'kg',
    costPerUnit: safeNonNegNum(ing.costPerUnit, 0),
    stockQuantity: safeNonNegNum(ing.stockQuantity, 0),
    reorderLevel: safeNonNegNum(ing.reorderLevel, 0),
    supplier: truncateStr(ing.supplier, 160),
    wastageFactorPercent: safeNonNegNum(ing.wastageFactorPercent, 0),
    packagingUnit: truncateStr(ing.packagingUnit, 60),
    subUnitName: truncateStr(ing.subUnitName, 80),
    subUnitsPerPackage: safeOptNum(ing.subUnitsPerPackage),
    stockSubUnits: safeOptNum(ing.stockSubUnits),
    packageCostAED: safeOptNum(ing.packageCostAED),
    subUnitCostAED: safeOptNum(ing.subUnitCostAED),
    reorderSubUnits: safeOptNum(ing.reorderSubUnits),
    storageLocation: truncateStr(ing.storageLocation, 120),
    lastPurchaseDate: truncateStr(ing.lastPurchaseDate, 32),
    batchNumber: truncateStr(ing.batchNumber, 80),
    clientUpdatedAt: truncateStr(ing.updatedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeRecipe(rec: RecipeMenuItem, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(rec.id),
    ownerId: uid,
    name: truncateStr(rec.name, 160) || 'Recipe',
    category: truncateStr(rec.category, 80),
    portionYield: safeNonNegNum(rec.portionYield, 1),
    ingredients: Array.isArray(rec.ingredients) ? rec.ingredients.slice(0, 100) : [],
    prepLaborCostPerPortion: safeNonNegNum(rec.prepLaborCostPerPortion, 0),
    utilityOverheadPerPortion: safeNonNegNum(rec.utilityOverheadPerPortion, 0),
    totalCostPerPortion: safeNonNegNum(rec.totalCostPerPortion, 0),
    suggestedSellingPrice: safeNonNegNum(rec.suggestedSellingPrice, 0),
    targetFoodCostPercent: safeNonNegNum(rec.targetFoodCostPercent, 0),
    description: truncateStr(rec.description, 1000),
    dietary: Array.isArray(rec.dietary) ? rec.dietary.slice(0, 20) : [],
    clientUpdatedAt: truncateStr(rec.updatedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeInvoice(inv: Invoice, uid: string, createdAtField: unknown): Record<string, unknown> {
  const validStatus = (['Draft', 'Issued', 'Paid', 'Partially Paid', 'Overdue'] as const).includes(inv.status)
    ? inv.status
    : 'Issued';
  return {
    id: sanitizeDocId(inv.id),
    ownerId: uid,
    invoiceNumber: truncateStr(inv.invoiceNumber, 80) || `INV-${Date.now()}`,
    bookingId: truncateStr(inv.bookingId, 128),
    issueDate: truncateStr(inv.issueDate, 32),
    dueDate: truncateStr(inv.dueDate, 32),
    status: validStatus,
    branch: inv.branch === 'CPH2' ? 'CPH2' : 'CPH1',
    clientName: truncateStr(inv.clientName, 160) || 'Client',
    clientPhone: truncateStr(inv.clientPhone, 60),
    clientEmail: truncateStr(inv.clientEmail, 160),
    clientAddress: truncateStr(inv.clientAddress, 300),
    hallName: truncateStr(inv.hallName, 120),
    eventDate: truncateStr(inv.eventDate, 32),
    guestCount: safeNonNegNum(inv.guestCount, 0),
    buffetTier: truncateStr(inv.buffetTier, 80),
    hallRental: safeNonNegNum(inv.hallRental, 0),
    foodAndBeverageTotal: safeNonNegNum(inv.foodAndBeverageTotal, 0),
    decorAndAVTotal: safeNonNegNum(inv.decorAndAVTotal, 0),
    staffAndServiceTotal: safeNonNegNum(inv.staffAndServiceTotal, 0),
    subtotal: safeNonNegNum(inv.subtotal, 0),
    discount: safeNonNegNum(inv.discount, 0),
    serviceCharge: safeNonNegNum(inv.serviceCharge, 0),
    municipalityFee: safeOptNum(inv.municipalityFee),
    taxAmount: safeNonNegNum(inv.taxAmount, 0),
    grandTotal: safeNonNegNum(inv.grandTotal, 0),
    depositPaid: safeNonNegNum(inv.depositPaid, 0),
    balanceDue: safeNonNegNum(inv.balanceDue, 0),
    internalTotalCost: safeNonNegNum(inv.internalTotalCost, 0),
    internalGrossProfit: Number.isFinite(Number(inv.internalGrossProfit)) ? Number(inv.internalGrossProfit) : 0,
    internalProfitMarginPercent: Number.isFinite(Number(inv.internalProfitMarginPercent)) ? Number(inv.internalProfitMarginPercent) : 0,
    internalFoodCostPercent: Number.isFinite(Number(inv.internalFoodCostPercent)) ? Number(inv.internalFoodCostPercent) : 0,
    clientUpdatedAt: truncateStr(inv.updatedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeStaffUser(u: UserProfile, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(u.id),
    ownerId: uid,
    name: truncateStr(u.name, 120) || 'Staff User',
    username: truncateStr(u.username, 80) || 'staff',
    passwordHash: truncateStr(u.passwordHash, 300),
    hasPassword: Boolean(u.hasPassword || u.passwordHash),
    role: truncateStr(u.role, 60) || 'fnb_supervisor',
    customRoleId: truncateStr(u.customRoleId, 128),
    customRoleName: truncateStr(u.customRoleName, 120),
    title: truncateStr(u.title, 120),
    email: truncateStr(u.email, 160),
    avatar: truncateStr(u.avatar, 300),
    isActive: u.isActive !== false,
    permissions: u.permissions || {},
    clientCreatedAt: truncateStr(u.createdAt, 64),
    clientUpdatedAt: truncateStr(u.updatedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

function serializeRoleDef(r: RoleDefinition, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(r.id),
    ownerId: uid,
    name: truncateStr(r.name, 120) || 'Role',
    baseRole: truncateStr(r.baseRole, 60) || 'fnb_supervisor',
    description: truncateStr(r.description, 500),
    isSystem: Boolean(r.isSystem),
    createdBy: truncateStr(r.createdBy, 120),
    permissions: r.permissions || {},
    clientCreatedAt: truncateStr(r.createdAt, 64),
    clientUpdatedAt: truncateStr(r.updatedAt, 64) || new Date().toISOString(),
    createdAt: createdAtField,
  };
}

// =========================================================================
// INDIVIDUAL PUSH / DELETE HELPERS (always mark dirty locally, clear on cloud success)
// =========================================================================

export async function pushBookingToCloud(booking: BookingEvent, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('bookings', booking.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'bookings',
    `workspaces/${uid}/bookings`,
    booking.id,
    (ownerId, cAt) => serializeBooking(booking, ownerId, cAt),
    options
  );
}

export async function deleteBookingFromCloud(bookingId: string): Promise<void> {
  clearRecordDirty('bookings', bookingId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/bookings`, bookingId);
}

export async function pushMarketingReportToCloud(report: MetaAdMonthlyReport, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('marketingReports', report.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'marketingReports',
    `workspaces/${uid}/marketingReports`,
    report.id,
    (ownerId, cAt) => serializeMarketingReport(report, ownerId, cAt),
    options
  );
}

export async function deleteMarketingReportFromCloud(reportId: string): Promise<void> {
  clearRecordDirty('marketingReports', reportId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/marketingReports`, reportId);
}

export async function pushLeadToCloud(lead: BanquetLead, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('banquetLeads', lead.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'banquetLeads',
    `workspaces/${uid}/banquetLeads`,
    lead.id,
    (ownerId, cAt) => serializeBanquetLead(lead, ownerId, cAt),
    options
  );
}

export async function deleteLeadFromCloud(leadId: string): Promise<void> {
  clearRecordDirty('banquetLeads', leadId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/banquetLeads`, leadId);
}

export async function pushIngredientToCloud(ingredient: RawIngredient, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('ingredients', ingredient.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'ingredients',
    `workspaces/${uid}/ingredients`,
    ingredient.id,
    (ownerId, cAt) => serializeIngredient(ingredient, ownerId, cAt),
    options
  );
}

export async function deleteIngredientFromCloud(ingredientId: string): Promise<void> {
  clearRecordDirty('ingredients', ingredientId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/ingredients`, ingredientId);
}

export async function pushRecipeToCloud(recipe: RecipeMenuItem, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('recipes', recipe.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'recipes',
    `workspaces/${uid}/recipes`,
    recipe.id,
    (ownerId, cAt) => serializeRecipe(recipe, ownerId, cAt),
    options
  );
}

export async function deleteRecipeFromCloud(recipeId: string): Promise<void> {
  clearRecordDirty('recipes', recipeId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/recipes`, recipeId);
}

export async function pushInvoiceToCloud(invoice: Invoice, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('invoices', invoice.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'invoices',
    `workspaces/${uid}/invoices`,
    invoice.id,
    (ownerId, cAt) => serializeInvoice(invoice, ownerId, cAt),
    options
  );
}

export async function deleteInvoiceFromCloud(invoiceId: string): Promise<void> {
  clearRecordDirty('invoices', invoiceId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/invoices`, invoiceId);
}

export async function pushStaffUserToCloud(staffUser: UserProfile, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('staffUsers', staffUser.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'staffUsers',
    `workspaces/${uid}/staffUsers`,
    staffUser.id,
    (ownerId, cAt) => serializeStaffUser(staffUser, ownerId, cAt),
    options
  );
}

export async function deleteStaffUserFromCloud(staffId: string): Promise<void> {
  clearRecordDirty('staffUsers', staffId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/staffUsers`, staffId);
}

export async function pushRoleToCloud(roleDef: RoleDefinition, options?: { knownCreate?: boolean }): Promise<void> {
  markRecordDirty('roles', roleDef.id);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(
    'roles',
    `workspaces/${uid}/roles`,
    roleDef.id,
    (ownerId, cAt) => serializeRoleDef(roleDef, ownerId, cAt),
    options
  );
}

export async function deleteRoleFromCloud(roleId: string): Promise<void> {
  clearRecordDirty('roles', roleId);
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/roles`, roleId);
}

export async function pushTombstoneToCloud(tombstone: DeletedTombstone): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const ensured = await ensureWorkspaceDocument();
  if (!ensured) return;
  const uid = ensured.uid;

  const safeId = sanitizeDocId(tombstone.id);
  const path = `workspaces/${uid}/deletedRecords/${safeId}`;
  const ref = doc(db, `workspaces/${uid}/deletedRecords`, safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: safeId,
        ownerId: uid,
        collectionName: tombstone.collectionName,
        recordId: sanitizeDocId(tombstone.recordId),
        deletedBy: truncateStr(tombstone.deletedBy, 120) || 'Staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeTombstoneFromCloud(tombstoneId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/deletedRecords`, tombstoneId);
}

// =========================================================================
// BOUNDED FULL WORKSPACE SYNC (PULL CLOUD + NEWEST/DIRTY WINS BIDIRECTIONAL MERGE)
// =========================================================================

async function listSubcollection<T>(
  uid: string,
  subcollection: string,
  mapper: (raw: Record<string, unknown>) => T
): Promise<T[]> {
  const path = `workspaces/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      if (data.createdAt instanceof Timestamp) {
        createdAtCache.set(`${path}/${d.id}`, data.createdAt);
      }
      return mapper({ ...data, id: data.id || d.id });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface LocalWorkspaceSnapshot {
  bookings: BookingEvent[];
  marketingReports: MetaAdMonthlyReport[];
  banquetLeads: BanquetLead[];
  ingredients: RawIngredient[];
  recipes: RecipeMenuItem[];
  invoices: Invoice[];
  staffUsers: UserProfile[];
  roles: RoleDefinition[];
  tombstones: DeletedTombstone[];
  monthlyRevenueGoal: number;
}

export interface MergedWorkspaceResult {
  bookings: BookingEvent[];
  marketingReports: MetaAdMonthlyReport[];
  banquetLeads: BanquetLead[];
  ingredients: RawIngredient[];
  recipes: RecipeMenuItem[];
  invoices: Invoice[];
  staffUsers: UserProfile[];
  roles: RoleDefinition[];
  tombstones: DeletedTombstone[];
  monthlyRevenueGoal?: number;
  counts: Record<SyncCollectionName, number>;
}

function mergeTombstones(localList: DeletedTombstone[], cloudList: DeletedTombstone[]): DeletedTombstone[] {
  const map = new Map<string, DeletedTombstone>();
  for (const item of [...localList, ...cloudList]) {
    map.set(`${item.collectionName}__${item.recordId}`, item);
  }
  return Array.from(map.values());
}

function extractRecordTimestampMs(item: unknown): number {
  if (!item || typeof item !== 'object') return 0;
  const rec = item as Record<string, unknown>;
  const candidates = [
    rec.updatedAt,
    rec.clientUpdatedAt,
    rec.insertedAt,
    rec.lastFollowUpAt,
    rec.arunCostedAt,
    rec.chefApprovedAt,
    rec.partyEndedAt,
    rec.finalSettledAt,
    rec.cancelledAt,
    rec.createdAt,
  ];
  let best = 0;
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) {
      const parsed = Date.parse(val);
      if (Number.isFinite(parsed) && parsed > best) {
        best = parsed;
      }
    }
  }
  return best;
}

function mergeById<T extends { id: string }>(
  collectionName: SyncCollectionName,
  localList: T[],
  cloudList: T[],
  tombstoneSet: Set<string>,
  keyFn?: (item: T) => string
): { merged: T[]; toPush: T[]; newCreateIds: Set<string> } {
  const dirtyIds = getDirtyIdSet(collectionName);
  const cloudMap = new Map<string, T>();
  const cloudSecondaryMap = new Map<string, T>();
  const isCompleteCloudSnapshot = cloudList.length < 500;

  for (const c of cloudList) {
    if (tombstoneSet.has(c.id)) continue;
    cloudMap.set(c.id, c);
    if (keyFn) {
      const k = keyFn(c);
      if (k) cloudSecondaryMap.set(k, c);
    }
  }

  const mergedMap = new Map<string, T>();
  const toPush: T[] = [];
  const newCreateIds = new Set<string>();

  // Start with all non-tombstoned cloud items
  for (const c of cloudMap.values()) {
    mergedMap.set(c.id, c);
  }

  // Merge local items:
  // 1) If absent from cloud -> preserve & push
  // 2) If present in cloud, NEVER blindly overwrite newer/edited local changes:
  //    Local wins if record is in pending dirty queue OR has a newer timestamp than cloud!
  for (const l of localList) {
    if (tombstoneSet.has(l.id)) continue;
    const byId = cloudMap.get(l.id);
    const bySecondary = !byId && keyFn ? cloudSecondaryMap.get(keyFn(l)) : undefined;
    const cloudMatch = byId || bySecondary;

    if (!cloudMatch) {
      mergedMap.set(l.id, l);
      toPush.push(l);
      if (isCompleteCloudSnapshot) {
        newCreateIds.add(l.id);
      }
      continue;
    }

    const isDirty = dirtyIds.has(l.id) || dirtyIds.has(sanitizeDocId(l.id)) || dirtyIds.has(cloudMatch.id);
    const localTs = extractRecordTimestampMs(l);
    const cloudTs = extractRecordTimestampMs(cloudMatch);
    const localIsNewer = localTs > cloudTs + 500;

    if (isDirty || localIsNewer) {
      const targetId = bySecondary ? bySecondary.id : l.id;
      const winningRecord = targetId !== l.id ? ({ ...l, id: targetId } as T) : l;
      mergedMap.set(targetId, winningRecord);
      toPush.push(winningRecord);
    }
  }

  return { merged: Array.from(mergedMap.values()), toPush, newCreateIds };
}

export async function syncWorkspaceWithCloud(
  local: LocalWorkspaceSnapshot
): Promise<MergedWorkspaceResult | null> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return null;

  const ensured = await ensureWorkspaceDocument(local.monthlyRevenueGoal);
  if (!ensured) return null;
  const uid = ensured.uid;

  // 1. Pull deleted tombstones first so deleted records are never resurrected
  const cloudTombstones = await listSubcollection<DeletedTombstone>(uid, 'deletedRecords', (raw) => ({
    id: String(raw.id),
    collectionName: String(raw.collectionName) as SyncCollectionName,
    recordId: String(raw.recordId),
    deletedBy: typeof raw.deletedBy === 'string' ? raw.deletedBy : undefined,
    deletedAt: timestampToIso(raw.createdAt),
  }));

  const allTombstones = mergeTombstones(local.tombstones, cloudTombstones);
  const cloudTombKeys = new Set(cloudTombstones.map((t) => `${t.collectionName}__${t.recordId}`));
  for (const t of local.tombstones) {
    const k = `${t.collectionName}__${t.recordId}`;
    if (!cloudTombKeys.has(k)) {
      await pushTombstoneToCloud({ ...t, id: sanitizeDocId(k) });
    }
  }

  const tombFor = (col: SyncCollectionName) =>
    new Set(allTombstones.filter((t) => t.collectionName === col).map((t) => t.recordId));

  // 2. Pull bounded collections from Firestore
  const [
    cloudBookings,
    cloudReports,
    cloudLeads,
    cloudIngredients,
    cloudRecipes,
    cloudInvoices,
    cloudUsers,
    cloudRoles,
  ] = await Promise.all([
    listSubcollection<BookingEvent>(uid, 'bookings', deserializeBooking),
    listSubcollection<MetaAdMonthlyReport>(uid, 'marketingReports', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt, clientUpdatedAt, ...rest } = raw;
      return {
        ...(rest as unknown as MetaAdMonthlyReport),
        updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
      };
    }),
    listSubcollection<BanquetLead>(uid, 'banquetLeads', (raw) => {
      const { ownerId: _o, updatedAt, clientCreatedAt, clientUpdatedAt, createdAt, ...rest } = raw;
      return {
        ...(rest as unknown as BanquetLead),
        createdAt: typeof clientCreatedAt === 'string' && clientCreatedAt ? clientCreatedAt : timestampToIso(createdAt),
        updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
      };
    }),
    listSubcollection<RawIngredient>(uid, 'ingredients', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt, clientUpdatedAt, ...rest } = raw;
      return {
        ...(rest as unknown as RawIngredient),
        updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
      };
    }),
    listSubcollection<RecipeMenuItem>(uid, 'recipes', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt, clientUpdatedAt, ...rest } = raw;
      return {
        ...(rest as unknown as RecipeMenuItem),
        updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
      };
    }),
    listSubcollection<Invoice>(uid, 'invoices', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt, clientUpdatedAt, ...rest } = raw;
      return {
        ...(rest as unknown as Invoice),
        updatedAt: typeof clientUpdatedAt === 'string' && clientUpdatedAt ? clientUpdatedAt : timestampToIso(updatedAt, ''),
      };
    }),
    listSubcollection<UserProfile>(uid, 'staffUsers', (raw) => {
      const { ownerId: _o, updatedAt: _u, clientCreatedAt, clientUpdatedAt, createdAt, ...rest } = raw;
      return {
        ...(rest as unknown as UserProfile),
        createdAt: typeof clientCreatedAt === 'string' ? clientCreatedAt : timestampToIso(createdAt),
        updatedAt: typeof clientUpdatedAt === 'string' ? clientUpdatedAt : undefined,
      };
    }),
    listSubcollection<RoleDefinition>(uid, 'roles', (raw) => {
      const { ownerId: _o, updatedAt: _u, clientCreatedAt, clientUpdatedAt, createdAt, ...rest } = raw;
      return {
        ...(rest as unknown as RoleDefinition),
        createdAt: typeof clientCreatedAt === 'string' ? clientCreatedAt : timestampToIso(createdAt),
        updatedAt: typeof clientUpdatedAt === 'string' ? clientUpdatedAt : undefined,
      };
    }),
  ]);

  // 3. Bidirectional timestamp + dirty-aware merge respecting deletion tombstones
  const bookingsRes = mergeById('bookings', local.bookings, cloudBookings, tombFor('bookings'));
  const reportsRes = mergeById(
    'marketingReports',
    local.marketingReports,
    cloudReports,
    tombFor('marketingReports'),
    (r) => r.monthKey
  );
  const leadsRes = mergeById('banquetLeads', local.banquetLeads, cloudLeads, tombFor('banquetLeads'));
  const ingredientsRes = mergeById('ingredients', local.ingredients, cloudIngredients, tombFor('ingredients'));
  const recipesRes = mergeById('recipes', local.recipes, cloudRecipes, tombFor('recipes'));
  const invoicesRes = mergeById('invoices', local.invoices, cloudInvoices, tombFor('invoices'));
  const usersRes = mergeById('staffUsers', local.staffUsers, cloudUsers, tombFor('staffUsers'));
  const rolesRes = mergeById('roles', local.roles, cloudRoles, tombFor('roles'));

  // 4. Push local-only and newer/dirty local records up to cloud vault
  await Promise.all([
    ...bookingsRes.toPush.map((b) => pushBookingToCloud(b, { knownCreate: bookingsRes.newCreateIds.has(b.id) })),
    ...reportsRes.toPush.map((r) => pushMarketingReportToCloud(r, { knownCreate: reportsRes.newCreateIds.has(r.id) })),
    ...leadsRes.toPush.map((l) => pushLeadToCloud(l, { knownCreate: leadsRes.newCreateIds.has(l.id) })),
    ...ingredientsRes.toPush.map((i) => pushIngredientToCloud(i, { knownCreate: ingredientsRes.newCreateIds.has(i.id) })),
    ...recipesRes.toPush.map((r) => pushRecipeToCloud(r, { knownCreate: recipesRes.newCreateIds.has(r.id) })),
    ...invoicesRes.toPush.map((inv) => pushInvoiceToCloud(inv, { knownCreate: invoicesRes.newCreateIds.has(inv.id) })),
    ...usersRes.toPush.map((u) => pushStaffUserToCloud(u, { knownCreate: usersRes.newCreateIds.has(u.id) })),
    ...rolesRes.toPush.map((role) => pushRoleToCloud(role, { knownCreate: rolesRes.newCreateIds.has(role.id) })),
  ]);

  // 5. Ensure deleted records are removed from Firestore if any existed
  for (const t of allTombstones) {
    const colPathMap: Record<SyncCollectionName, string> = {
      bookings: `workspaces/${uid}/bookings`,
      marketingReports: `workspaces/${uid}/marketingReports`,
      banquetLeads: `workspaces/${uid}/banquetLeads`,
      ingredients: `workspaces/${uid}/ingredients`,
      recipes: `workspaces/${uid}/recipes`,
      invoices: `workspaces/${uid}/invoices`,
      staffUsers: `workspaces/${uid}/staffUsers`,
      roles: `workspaces/${uid}/roles`,
    };
    const existsInCloud =
      (t.collectionName === 'bookings' && cloudBookings.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'marketingReports' && cloudReports.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'banquetLeads' && cloudLeads.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'ingredients' && cloudIngredients.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'recipes' && cloudRecipes.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'invoices' && cloudInvoices.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'staffUsers' && cloudUsers.some((x) => x.id === t.recordId)) ||
      (t.collectionName === 'roles' && cloudRoles.some((x) => x.id === t.recordId));
    if (existsInCloud) {
      await deleteDocIfExists(colPathMap[t.collectionName], t.recordId);
    }
  }

  return {
    bookings: bookingsRes.merged,
    marketingReports: reportsRes.merged.sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || '')),
    banquetLeads: leadsRes.merged,
    ingredients: ingredientsRes.merged,
    recipes: recipesRes.merged,
    invoices: invoicesRes.merged,
    staffUsers: usersRes.merged,
    roles: rolesRes.merged,
    tombstones: allTombstones,
    monthlyRevenueGoal: ensured.cloudMonthlyRevenueGoal,
    counts: {
      ...DEFAULT_COUNTS,
      bookings: bookingsRes.merged.length,
      marketingReports: reportsRes.merged.length,
      banquetLeads: leadsRes.merged.length,
      ingredients: ingredientsRes.merged.length,
      recipes: recipesRes.merged.length,
      invoices: invoicesRes.merged.length,
      staffUsers: usersRes.merged.length,
      roles: rolesRes.merged.length,
    },
  };
}

const LIVE_SYNC_SUBCOLLECTIONS = [
  'bookings',
  'marketingReports',
  'banquetLeads',
  'ingredients',
  'recipes',
  'invoices',
  'staffUsers',
  'roles',
  'deletedRecords',
] as const;

export function subscribeWorkspaceCloudChanges(
  uid: string,
  onRemoteChange: () => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  let disposed = false;
  let debounceTimer: number | null = null;

  const scheduleRemoteSync = () => {
    if (disposed) return;
    if (Date.now() < localWriteCooldownUntil) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      if (!disposed) {
        onRemoteChange();
      }
    }, 1000);
  };

  const unsubscribers: Array<() => void> = [];

  // 1. Root workspace metadata listener (monthlyRevenueGoal, etc.)
  let rootInitialized = false;
  const rootRef = doc(db, 'workspaces', safeUid);
  unsubscribers.push(
    onSnapshot(
      rootRef,
      (snap) => {
        if (!rootInitialized) {
          rootInitialized = true;
          return;
        }
        if (snap.metadata?.hasPendingWrites) return;
        scheduleRemoteSync();
      },
      (error) => {
        emitCloudEvent({ type: 'error', error: parseFriendlySyncError(error) });
      }
    )
  );

  // 2. Bounded subcollection listeners (skip initial snapshot + local pending writes)
  for (const sub of LIVE_SYNC_SUBCOLLECTIONS) {
    let colInitialized = false;
    const colQuery = query(
      collection(db, `workspaces/${safeUid}/${sub}`),
      where('ownerId', '==', safeUid),
      limit(500)
    );
    unsubscribers.push(
      onSnapshot(
        colQuery,
        (snap) => {
          if (!colInitialized) {
            colInitialized = true;
            return;
          }
          if (snap.metadata?.hasPendingWrites) return;
          scheduleRemoteSync();
        },
        (error) => {
          emitCloudEvent({ type: 'error', error: parseFriendlySyncError(error) });
        }
      )
    );
  }

  return () => {
    disposed = true;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // Ignore unsubscribe cleanup issues
      }
    });
  };
}
