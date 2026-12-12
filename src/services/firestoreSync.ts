import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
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

// Track existing Firestore createdAt Timestamps so updates always preserve createdAt == existing().createdAt
const createdAtCache = new Map<string, Timestamp>();
let workspaceEnsuredUid: string | null = null;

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

function cleanUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanUndefinedDeep(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object' && !(obj instanceof Timestamp)) {
    // Check for FieldValue sentinel (e.g. serverTimestamp)
    if ('_methodName' in (obj as Record<string, unknown>)) {
      return obj;
    }
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value === undefined) continue;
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

export async function ensureWorkspaceDocument(monthlyRevenueGoal: number = 80000): Promise<string | null> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return null;
  if (workspaceEnsuredUid === user.uid) return user.uid;

  const uid = sanitizeDocId(user.uid);
  const path = `workspaces/${uid}`;
  const ref = doc(db, 'workspaces', uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ownerEmail: (user.email || '').slice(0, 200),
        hotelName: 'Crystal Plaza Banquets',
        monthlyRevenueGoal: Number.isFinite(monthlyRevenueGoal) && monthlyRevenueGoal >= 0 ? monthlyRevenueGoal : 80000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      if (data?.createdAt instanceof Timestamp) {
        createdAtCache.set(path, data.createdAt);
      }
    }
    workspaceEnsuredUid = uid;
    return uid;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function resetWorkspaceSyncCache(): void {
  workspaceEnsuredUid = null;
  createdAtCache.clear();
}

async function upsertDocWithTimestamp(
  collectionPath: string,
  docId: string,
  payloadBuilder: (uid: string, createdAtValue: unknown) => Record<string, unknown>
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;

  const uid = await ensureWorkspaceDocument();
  if (!uid) return;

  const safeId = sanitizeDocId(docId);
  const fullPath = `${collectionPath}/${safeId}`;
  const ref = doc(db, collectionPath, safeId);

  let existingCreatedAt = createdAtCache.get(fullPath);
  if (!existingCreatedAt) {
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const snapData = snap.data();
        // Do not attempt blocked update on locked terminal bookings unless admin
        if (
          collectionPath.endsWith('/bookings') &&
          (snapData?.status === 'cancelled' || snapData?.costingStatus === 'approved') &&
          user.email !== 'thunderloop1@gmail.com'
        ) {
          if (snapData?.createdAt instanceof Timestamp) {
            createdAtCache.set(fullPath, snapData.createdAt);
          }
          return;
        }
        if (snapData?.createdAt instanceof Timestamp) {
          existingCreatedAt = snapData.createdAt;
          createdAtCache.set(fullPath, existingCreatedAt);
        }
      }
    } catch (error) {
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
    await setDoc(ref, sanitized);
  } catch (error) {
    handleFirestoreError(error, existingCreatedAt ? OperationType.UPDATE : OperationType.CREATE, fullPath);
  }
}

async function deleteDocIfExists(collectionPath: string, docId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;
  const uid = await ensureWorkspaceDocument();
  if (!uid) return;

  const safeId = sanitizeDocId(docId);
  const fullPath = `${collectionPath}/${safeId}`;
  try {
    await deleteDoc(doc(db, collectionPath, safeId));
    createdAtCache.delete(fullPath);
  } catch (error) {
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
    hallId: truncateStr(b.hallId, 128) || 'hall_cph1_first_floor',
    hallName: truncateStr(b.hallName, 120) || 'First Floor Big Hall',
    hallOffer: truncateStr(b.hallOffer, 60),
    hallSection: truncateStr(b.hallSection, 120),
    bookingDate: truncateStr(b.bookingDate, 32),
    eventDate: truncateStr(b.eventDate, 32) || new Date().toISOString().substring(0, 10),
    timeSlot: normalizedTimeSlot,
    bookingHours: typeof b.bookingHours === 'number' && b.bookingHours >= 0 ? b.bookingHours : undefined,
    eventType: truncateStr(b.eventType, 120),
    guestCount: Math.max(0, Number(b.guestCount) || 0),
    agreementType: truncateStr(b.agreementType, 60),
    packageId: truncateStr(b.packageId, 128),
    buffetTier: truncateStr(b.buffetTier, 40),
    selectedMenuId: truncateStr(b.selectedMenuId, 128),
    selectedMenuName: truncateStr(b.selectedMenuName, 160),
    selectedFoodItems: Array.isArray(b.selectedFoodItems) ? b.selectedFoodItems.slice(0, 150) : undefined,
    customRecipeItemIds: Array.isArray(b.customRecipeItemIds) ? b.customRecipeItemIds.slice(0, 150) : undefined,
    foodPricePerGuestCharged: b.foodPricePerGuestCharged,
    packageFixedPriceCharged: b.packageFixedPriceCharged,
    hallRentalCharged: b.hallRentalCharged,
    hallCostPerHour: b.hallCostPerHour,
    hallDirectCost: b.hallDirectCost,
    foodCostPerGuestTheoretical: b.foodCostPerGuestTheoretical,
    foodCostActualTotal: b.foodCostActualTotal,
    decorAndAVCharged: b.decorAndAVCharged,
    decorAndAVCost: b.decorAndAVCost,
    beveragePriceCharged: b.beveragePriceCharged,
    beverageCostTotal: b.beverageCostTotal,
    staffingCost: b.staffingCost,
    extraCharges: b.extraCharges,
    discountAmount: b.discountAmount,
    taxPercent: b.taxPercent,
    municipalityFeePercent: b.municipalityFeePercent,
    serviceChargePercent: b.serviceChargePercent,
    depositPaid: b.depositPaid,
    totalBillPayable: b.totalBillPayable,
    balanceToPay: b.balanceToPay,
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
    adultsCount: b.adultsCount,
    kidsCount: b.kidsCount,
    advancePaymentMode: truncateStr(b.advancePaymentMode, 60),
    paymentTermsNotice: truncateStr(b.paymentTermsNotice, 300),
    fpPrePartyTotalBill: b.fpPrePartyTotalBill,
    fpPrePartyAdvancePaid: b.fpPrePartyAdvancePaid,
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
    createdAt: createdAtField,
  };
}

function deserializeBooking(raw: Record<string, unknown>): BookingEvent {
  const { ownerId: _o, updatedAt: _u, clientCreatedAt, createdAt, ...rest } = raw;
  return {
    ...(rest as unknown as BookingEvent),
    createdAt: typeof clientCreatedAt === 'string' && clientCreatedAt ? clientCreatedAt : timestampToIso(createdAt),
  };
}

function serializeMarketingReport(r: MetaAdMonthlyReport, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(r.id),
    ownerId: uid,
    monthKey: r.monthKey,
    monthLabel: truncateStr(r.monthLabel, 60) || r.monthKey,
    adSpendAED: Math.max(0, Number(r.adSpendAED) || 0),
    impressions: Math.max(0, Number(r.impressions) || 0),
    clicks: Math.max(0, Number(r.clicks) || 0),
    leadsGenerated: Math.max(0, Number(r.leadsGenerated) || 0),
    cprAED: Number(r.cprAED) || 0,
    ctrPercent: Number(r.ctrPercent) || 0,
    conversionRatePercent: r.conversionRatePercent,
    roasMultiplier: r.roasMultiplier,
    historicalBanquetRevenue:
      r.historicalBanquetRevenue !== undefined ? Math.max(0, Number(r.historicalBanquetRevenue) || 0) : undefined,
    historicalDirectCosts:
      r.historicalDirectCosts !== undefined ? Math.max(0, Number(r.historicalDirectCosts) || 0) : undefined,
    historicalPartiesCount:
      r.historicalPartiesCount !== undefined ? Math.max(0, Number(r.historicalPartiesCount) || 0) : undefined,
    historicalGuestsCount:
      r.historicalGuestsCount !== undefined ? Math.max(0, Number(r.historicalGuestsCount) || 0) : undefined,
    hallBreakdown: Array.isArray(r.hallBreakdown) ? r.hallBreakdown.slice(0, 20) : undefined,
    campaigns: Array.isArray(r.campaigns) ? r.campaigns.slice(0, 60) : undefined,
    topPerformingCampaign: truncateStr(r.topPerformingCampaign, 240),
    notes: truncateStr(r.notes, 2000),
    platformBreakdown: r.platformBreakdown,
    insertedAt: truncateStr(r.insertedAt, 64),
    insertedBy: truncateStr(r.insertedBy, 120),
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
    estimatedGuests: Number(l.estimatedGuests) || 0,
    budgetAED: l.budgetAED,
    hallPreference: truncateStr(l.hallPreference, 120),
    buffetPreference: truncateStr(l.buffetPreference, 120),
    stage: truncateStr(l.stage, 60) || 'new_lead',
    followUpStatus: truncateStr(l.followUpStatus, 60),
    notes: truncateStr(l.notes, 2000),
    convertedBookingId: truncateStr(l.convertedBookingId, 128),
    lastFollowUpAt: truncateStr(l.lastFollowUpAt, 64),
    clientCreatedAt: truncateStr(l.createdAt, 64),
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
    costPerUnit: Math.max(0, Number(ing.costPerUnit) || 0),
    stockQuantity: Number(ing.stockQuantity) || 0,
    reorderLevel: Number(ing.reorderLevel) || 0,
    supplier: truncateStr(ing.supplier, 160),
    wastageFactorPercent: Number(ing.wastageFactorPercent) || 0,
    packagingUnit: truncateStr(ing.packagingUnit, 60),
    subUnitName: truncateStr(ing.subUnitName, 80),
    subUnitsPerPackage: ing.subUnitsPerPackage,
    stockSubUnits: ing.stockSubUnits,
    packageCostAED: ing.packageCostAED,
    subUnitCostAED: ing.subUnitCostAED,
    reorderSubUnits: ing.reorderSubUnits,
    storageLocation: truncateStr(ing.storageLocation, 120),
    lastPurchaseDate: truncateStr(ing.lastPurchaseDate, 32),
    batchNumber: truncateStr(ing.batchNumber, 80),
    createdAt: createdAtField,
  };
}

function serializeRecipe(rec: RecipeMenuItem, uid: string, createdAtField: unknown): Record<string, unknown> {
  return {
    id: sanitizeDocId(rec.id),
    ownerId: uid,
    name: truncateStr(rec.name, 160) || 'Recipe',
    category: truncateStr(rec.category, 80),
    portionYield: Math.max(0, Number(rec.portionYield) || 1),
    ingredients: Array.isArray(rec.ingredients) ? rec.ingredients.slice(0, 100) : [],
    prepLaborCostPerPortion: Number(rec.prepLaborCostPerPortion) || 0,
    utilityOverheadPerPortion: Number(rec.utilityOverheadPerPortion) || 0,
    totalCostPerPortion: Number(rec.totalCostPerPortion) || 0,
    suggestedSellingPrice: Number(rec.suggestedSellingPrice) || 0,
    targetFoodCostPercent: Number(rec.targetFoodCostPercent) || 0,
    description: truncateStr(rec.description, 1000),
    dietary: Array.isArray(rec.dietary) ? rec.dietary.slice(0, 20) : [],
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
    guestCount: Number(inv.guestCount) || 0,
    buffetTier: truncateStr(inv.buffetTier, 80),
    hallRental: Number(inv.hallRental) || 0,
    foodAndBeverageTotal: Number(inv.foodAndBeverageTotal) || 0,
    decorAndAVTotal: Number(inv.decorAndAVTotal) || 0,
    staffAndServiceTotal: Number(inv.staffAndServiceTotal) || 0,
    subtotal: Number(inv.subtotal) || 0,
    discount: Number(inv.discount) || 0,
    serviceCharge: Number(inv.serviceCharge) || 0,
    municipalityFee: inv.municipalityFee,
    taxAmount: Number(inv.taxAmount) || 0,
    grandTotal: Math.max(0, Number(inv.grandTotal) || 0),
    depositPaid: Number(inv.depositPaid) || 0,
    balanceDue: Number(inv.balanceDue) || 0,
    internalTotalCost: Number(inv.internalTotalCost) || 0,
    internalGrossProfit: Number(inv.internalGrossProfit) || 0,
    internalProfitMarginPercent: Number(inv.internalProfitMarginPercent) || 0,
    internalFoodCostPercent: Number(inv.internalFoodCostPercent) || 0,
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
    clientUpdatedAt: truncateStr(u.updatedAt, 64),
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
    clientUpdatedAt: truncateStr(r.updatedAt, 64),
    createdAt: createdAtField,
  };
}

// =========================================================================
// INDIVIDUAL PUSH / DELETE HELPERS (called safely on user saves/deletes)
// =========================================================================

export async function pushBookingToCloud(booking: BookingEvent): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/bookings`, booking.id, (ownerId, cAt) =>
    serializeBooking(booking, ownerId, cAt)
  );
}

export async function deleteBookingFromCloud(bookingId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/bookings`, bookingId);
}

export async function pushMarketingReportToCloud(report: MetaAdMonthlyReport): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/marketingReports`, report.id, (ownerId, cAt) =>
    serializeMarketingReport(report, ownerId, cAt)
  );
}

export async function deleteMarketingReportFromCloud(reportId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/marketingReports`, reportId);
}

export async function pushLeadToCloud(lead: BanquetLead): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/banquetLeads`, lead.id, (ownerId, cAt) =>
    serializeBanquetLead(lead, ownerId, cAt)
  );
}

export async function deleteLeadFromCloud(leadId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/banquetLeads`, leadId);
}

export async function pushIngredientToCloud(ingredient: RawIngredient): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/ingredients`, ingredient.id, (ownerId, cAt) =>
    serializeIngredient(ingredient, ownerId, cAt)
  );
}

export async function deleteIngredientFromCloud(ingredientId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/ingredients`, ingredientId);
}

export async function pushRecipeToCloud(recipe: RecipeMenuItem): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/recipes`, recipe.id, (ownerId, cAt) =>
    serializeRecipe(recipe, ownerId, cAt)
  );
}

export async function deleteRecipeFromCloud(recipeId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/recipes`, recipeId);
}

export async function pushInvoiceToCloud(invoice: Invoice): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/invoices`, invoice.id, (ownerId, cAt) =>
    serializeInvoice(invoice, ownerId, cAt)
  );
}

export async function deleteInvoiceFromCloud(invoiceId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/invoices`, invoiceId);
}

export async function pushStaffUserToCloud(staffUser: UserProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/staffUsers`, staffUser.id, (ownerId, cAt) =>
    serializeStaffUser(staffUser, ownerId, cAt)
  );
}

export async function deleteStaffUserFromCloud(staffId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/staffUsers`, staffId);
}

export async function pushRoleToCloud(roleDef: RoleDefinition): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await upsertDocWithTimestamp(`workspaces/${uid}/roles`, roleDef.id, (ownerId, cAt) =>
    serializeRoleDef(roleDef, ownerId, cAt)
  );
}

export async function deleteRoleFromCloud(roleId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  await deleteDocIfExists(`workspaces/${uid}/roles`, roleId);
}

export async function pushTombstoneToCloud(tombstone: DeletedTombstone): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid || !user.emailVerified) return;
  const uid = await ensureWorkspaceDocument();
  if (!uid) return;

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
// BOUNDED FULL WORKSPACE SYNC (PULL CLOUD + PUSH LOCAL DIFF)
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
  counts: Record<SyncCollectionName, number>;
}

function mergeTombstones(localList: DeletedTombstone[], cloudList: DeletedTombstone[]): DeletedTombstone[] {
  const map = new Map<string, DeletedTombstone>();
  for (const item of [...localList, ...cloudList]) {
    map.set(`${item.collectionName}__${item.recordId}`, item);
  }
  return Array.from(map.values());
}

function mergeById<T extends { id: string }>(
  localList: T[],
  cloudList: T[],
  tombstoneSet: Set<string>,
  keyFn?: (item: T) => string
): { merged: T[]; toPush: T[] } {
  const cloudMap = new Map<string, T>();
  const cloudSecondaryMap = new Map<string, T>();
  for (const c of cloudList) {
    if (tombstoneSet.has(c.id)) continue;
    cloudMap.set(c.id, c);
    if (keyFn) cloudSecondaryMap.set(keyFn(c), c);
  }

  const mergedMap = new Map<string, T>();
  const toPush: T[] = [];

  // Keep all non-tombstoned cloud items first
  for (const c of cloudMap.values()) {
    mergedMap.set(c.id, c);
  }

  // Merge local items: if missing from cloud, queue for push; if present locally and newer/unique, preserve
  for (const l of localList) {
    if (tombstoneSet.has(l.id)) continue;
    const secondaryHit = keyFn ? cloudSecondaryMap.get(keyFn(l)) : undefined;
    if (!cloudMap.has(l.id) && !secondaryHit) {
      mergedMap.set(l.id, l);
      toPush.push(l);
    }
  }

  return { merged: Array.from(mergedMap.values()), toPush };
}

export async function syncWorkspaceWithCloud(
  local: LocalWorkspaceSnapshot
): Promise<MergedWorkspaceResult | null> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return null;

  const uid = await ensureWorkspaceDocument(local.monthlyRevenueGoal);
  if (!uid) return null;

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
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = raw;
      return rest as unknown as MetaAdMonthlyReport;
    }),
    listSubcollection<BanquetLead>(uid, 'banquetLeads', (raw) => {
      const { ownerId: _o, updatedAt: _u, clientCreatedAt, createdAt, ...rest } = raw;
      return {
        ...(rest as unknown as BanquetLead),
        createdAt: typeof clientCreatedAt === 'string' && clientCreatedAt ? clientCreatedAt : timestampToIso(createdAt),
      };
    }),
    listSubcollection<RawIngredient>(uid, 'ingredients', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = raw;
      return rest as unknown as RawIngredient;
    }),
    listSubcollection<RecipeMenuItem>(uid, 'recipes', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = raw;
      return rest as unknown as RecipeMenuItem;
    }),
    listSubcollection<Invoice>(uid, 'invoices', (raw) => {
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = raw;
      return rest as unknown as Invoice;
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

  // 3. Merge respecting deletion tombstones
  const bookingsRes = mergeById(local.bookings, cloudBookings, tombFor('bookings'));
  const reportsRes = mergeById(
    local.marketingReports,
    cloudReports,
    tombFor('marketingReports'),
    (r) => r.monthKey
  );
  const leadsRes = mergeById(local.banquetLeads, cloudLeads, tombFor('banquetLeads'));
  const ingredientsRes = mergeById(local.ingredients, cloudIngredients, tombFor('ingredients'));
  const recipesRes = mergeById(local.recipes, cloudRecipes, tombFor('recipes'));
  const invoicesRes = mergeById(local.invoices, cloudInvoices, tombFor('invoices'));
  const usersRes = mergeById(local.staffUsers, cloudUsers, tombFor('staffUsers'));
  const rolesRes = mergeById(local.roles, cloudRoles, tombFor('roles'));

  // 4. Push local-only records to cloud vault
  await Promise.all([
    ...bookingsRes.toPush.map((b) => pushBookingToCloud(b)),
    ...reportsRes.toPush.map((r) => pushMarketingReportToCloud(r)),
    ...leadsRes.toPush.map((l) => pushLeadToCloud(l)),
    ...ingredientsRes.toPush.map((i) => pushIngredientToCloud(i)),
    ...recipesRes.toPush.map((r) => pushRecipeToCloud(r)),
    ...invoicesRes.toPush.map((inv) => pushInvoiceToCloud(inv)),
    ...usersRes.toPush.map((u) => pushStaffUserToCloud(u)),
    ...rolesRes.toPush.map((role) => pushRoleToCloud(role)),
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
