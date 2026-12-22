import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { 
  BookingEvent, 
  UserProfile, 
  PaymentRecord, 
  CancellationPolicyDetails, 
  TentativeHoldDetails, 
  AuditLog, 
  NotificationItem, 
  ChefPartyIngredientEntry 
} from './src/types';
import { INITIAL_USERS, INITIAL_BOOKINGS, INITIAL_AUDIT_LOGS } from './src/data/initialData';

import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const app = express();
// Port 3000 is required by the AI Studio preview environment
const PORT = 3000;

app.use(express.json({ limit: '25mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// In-memory server-authoritative state
let serverBookings: BookingEvent[] = [...INITIAL_BOOKINGS];
let serverUsers: UserProfile[] = [...INITIAL_USERS];
let serverAuditLogs: AuditLog[] = [...INITIAL_AUDIT_LOGS];
let serverNotifications: NotificationItem[] = [
  {
    id: 'notif_welcome_1',
    timestamp: '2026-10-14T09:00:00Z',
    title: 'System Initialized',
    message: 'Crystal Plaza Banquets hotel banquet software initialized with strict role permissions & automated costing workflow.',
    type: 'new_booking',
    targetRoles: 'all',
    isRead: false,
  }
];

// Helper to log server audit entries
function addServerAuditLog(action: string, details: string, category: AuditLog['category'], user?: { id?: string; name?: string }) {
  const newLog: AuditLog = {
    id: `aud_srv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    userId: user?.id || 'sys',
    userName: user?.name || 'System / Server',
    action,
    details,
    category,
  };
  serverAuditLogs = [newLog, ...serverAuditLogs].slice(0, 200);
  return newLog;
}

// Helper to dispatch server notifications
function dispatchServerNotification(
  title: string, 
  message: string, 
  type: NotificationItem['type'], 
  targetRoles: NotificationItem['targetRoles'] = 'all', 
  bookingId?: string
) {
  const notif: NotificationItem = {
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    title,
    message,
    type,
    targetRoles,
    bookingId,
    isRead: false,
  };
  serverNotifications = [notif, ...serverNotifications].slice(0, 100);
  return notif;
}

// Check and expire tentative holds if expiry elapsed and no advance paid
function checkAndExpireHolds() {
  const now = new Date();
  serverBookings = serverBookings.map(b => {
    if (b.status !== 'cancelled' && b.isTentative && b.tentativeHold?.holdExpiresAt) {
      const expiresAt = new Date(b.tentativeHold.holdExpiresAt);
      const paymentsSum = (b.payments || []).reduce((sum, p) => sum + p.amount, 0);
      if (now > expiresAt && paymentsSum <= 0 && (!b.depositPaid || b.depositPaid <= 0)) {
        // Expired hold: release date
        dispatchServerNotification(
          'Tentative Hold Expired',
          `Tentative hold on ${b.eventDate} for ${b.clientName} expired (no advance received). Date is reopened.`,
          'hold_expiring',
          'all',
          b.id
        );
        addServerAuditLog(
          'Tentative Hold Expired',
          `Hold on ${b.eventDate} expired for ${b.clientName} without advance payment. Date released.`,
          'Booking',
          { id: 'sys', name: 'Auto System' }
        );
        return {
          ...b,
          status: 'cancelled',
          cancellationReason: 'Tentative Hold Expired without Advance Payment',
          cancelledAt: now.toISOString(),
          cancelledBy: 'System Auto-Release',
          isTentative: false,
        };
      }
    }
    return b;
  });
}

// Role extraction middleware
interface AuthenticatedRequest extends Request {
  userRole?: string;
  userName?: string;
  userId?: string;
}

const extractUserRole = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const role = (req.headers['x-user-role'] as string) || (req.query.role as string) || 'fnb_supervisor';
  const name = (req.headers['x-user-name'] as string) || (req.query.user_name as string) || 'Supervisor';
  const id = (req.headers['x-user-id'] as string) || (req.query.user_id as string) || 'user_fnb';
  req.userRole = role;
  req.userName = decodeURIComponent(name);
  req.userId = id;
  next();
};

// ============================================================================
// SERVER-SIDE PERMISSION ENFORCEMENT & BUSINESS RULES
// ============================================================================

// 1. GET /api/bookings - Filtered strictly server-side by caller role
app.get('/api/bookings', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  checkAndExpireHolds();
  const role = req.userRole;

  // Clone bookings to avoid mutating master in memory
  const processed = serverBookings.map(b => {
    const copy = { ...b };
    
    // Calculate total payments & balance
    const paymentsTotal = (copy.payments || []).reduce((sum, p) => sum + p.amount, 0);
    const deposit = paymentsTotal > 0 ? paymentsTotal : (copy.depositPaid || 0);
    const guests = copy.guestCount || 30;
    const foodCharged = copy.hasFoodFromHotel ? (copy.foodPricePerGuestCharged || 60) * guests : 0;
    const hallRental = copy.hallRentalCharged || 0;
    const decorAv = copy.decorAndAVCharged || 0;
    const subtotal = foodCharged + hallRental + decorAv - (copy.discountAmount || 0);
    const vat = subtotal * 0.05;
    const service = subtotal * 0.05;
    const grandTotal = subtotal + vat + service;

    copy.totalBillPayable = parseFloat(grandTotal.toFixed(2));
    copy.depositPaid = parseFloat(deposit.toFixed(2));
    copy.balanceToPay = Math.max(0, parseFloat((copy.totalBillPayable - copy.depositPaid).toFixed(2)));

    // ROLE ENFORCEMENT ON DATA REDACTION:
    // Role: Supervisor (Francis / Vendor) -> CANNOT see costing and internal financials
    if (role === 'fnb_supervisor' || role === 'banquet_manager') {
      delete (copy as any).foodCostPerGuestTheoretical;
      delete (copy as any).foodCostActualTotal;
      delete (copy as any).chefPartyEntries;
      delete (copy as any).chefUsageLogs;
      delete (copy as any).hallDirectCost;
      delete (copy as any).decorAndAVCost;
      delete (copy as any).staffingCost;
      delete (copy as any).beverageCostTotal;
    }

    // Role: Chef (Chef Karim) -> CANNOT see revenue, income, net profit, non-costing financial data
    if (role === 'executive_chef') {
      delete (copy as any).foodPricePerGuestCharged;
      delete (copy as any).packageFixedPriceCharged;
      delete (copy as any).hallRentalCharged;
      delete (copy as any).decorAndAVCharged;
      delete (copy as any).beveragePriceCharged;
      delete (copy as any).extraCharges;
      delete (copy as any).discountAmount;
      delete (copy as any).depositPaid;
      delete (copy as any).totalBillPayable;
      delete (copy as any).balanceToPay;
      delete (copy as any).payments;
    }

    return copy;
  });

  res.json({ bookings: processed, count: processed.length });
});

// 2. POST /api/bookings - Role: Supervisor only. Rule: One party per date.
app.post('/api/bookings', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  // Server-side permission check:
  // GM cannot create, edit, delete (Read-Only)
  if (role === 'general_manager') {
    return res.status(403).json({ 
      error: 'Permission Denied: General Manager has view-only access and cannot create bookings.' 
    });
  }

  // Chef cannot book banquets
  if (role === 'executive_chef') {
    return res.status(403).json({ 
      error: 'Permission Denied: Executive Chef cannot create banquet bookings.' 
    });
  }

  const { eventDate, hallId, clientName, guestCount, isTentative, holdDurationHours } = req.body;

  if (!eventDate || !clientName) {
    return res.status(400).json({ error: 'Missing mandatory eventDate or clientName.' });
  }

  // RULE 1: ONE PARTY PER DATE. IF A DATE IS BOOKED, REJECT NEW BOOKINGS WITH A CLEAR MESSAGE!
  const isMultiHall = req.query.multihall === 'true';
  const conflict = serverBookings.find(b => {
    if (b.status === 'cancelled') return false; // Cancelled bookings free the date
    if (b.eventDate !== eventDate) return false;
    if (isMultiHall && hallId && b.hallId !== hallId) return false;
    return true;
  });

  if (conflict) {
    return res.status(400).json({
      error: `Date ${eventDate} is already booked for "${conflict.clientName}" (${conflict.bookingNumber}). Only one party per date is permitted. Please select another date.`,
      conflictBooking: {
        id: conflict.id,
        bookingNumber: conflict.bookingNumber,
        clientName: conflict.clientName,
        eventDate: conflict.eventDate,
        hallName: conflict.hallName,
      }
    });
  }

  const bookingId = `bk_srv_${Date.now()}`;
  const bookingNumber = `BKT-CPH-${new Date().getFullYear()}-${String(serverBookings.length + 1).padStart(3, '0')}`;

  const newBooking: BookingEvent = {
    ...req.body,
    id: req.body.id || bookingId,
    bookingNumber: req.body.bookingNumber || bookingNumber,
    status: isTentative ? 'confirmed' : 'confirmed',
    isTentative: Boolean(isTentative),
    tentativeHold: isTentative ? {
      isHold: true,
      holdDurationHours: holdDurationHours || 48,
      holdExpiresAt: new Date(Date.now() + (holdDurationHours || 48) * 3600 * 1000).toISOString(),
      holdPlacedAt: new Date().toISOString(),
      holdPlacedBy: req.userName || 'Francis D\'Souza',
      notes: `Hold for ${clientName} awaiting advance deposit`,
    } : undefined,
    payments: req.body.payments || [],
    createdAt: new Date().toISOString(),
  };

  serverBookings = [newBooking, ...serverBookings];

  // Audit log
  addServerAuditLog(
    'Created Banquet Booking',
    `Supervisor ${req.userName} booked ${newBooking.hallName} for ${newBooking.clientName} on ${newBooking.eventDate} (${newBooking.guestCount} guests).`,
    'Booking',
    { id: req.userId, name: req.userName }
  );

  // Workflow & Notifications:
  // "Supervisor books a banquet. The booking shows instantly on the Chef and Accounts dashboards and in the Scheduled Banquets tab for every role. Every role receives a notification for each new booking."
  dispatchServerNotification(
    'New Banquet Scheduled',
    `Supervisor booked ${newBooking.clientName} on ${newBooking.eventDate} (${newBooking.guestCount} guests, ${newBooking.hallName}).`,
    'new_booking',
    'all',
    newBooking.id
  );

  res.status(201).json({ 
    success: true, 
    booking: newBooking, 
    message: `Banquet successfully booked on ${eventDate} for ${clientName}.` 
  });
});

// 3. PATCH /api/bookings/:id/cancel - Rule: Mandatory cancellation reason prompt. Free the date.
app.patch('/api/bookings/:id/cancel', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  if (role === 'general_manager') {
    return res.status(403).json({ 
      error: 'Permission Denied: General Manager has view-only access and cannot cancel bookings.' 
    });
  }

  const { id } = req.params;
  const { reason, advanceAction, refundAmount, notes } = req.body;

  // RULE 2: Cancel button on every booking opens a mandatory reason prompt. Save the reason and free the date.
  if (!reason || !reason.trim()) {
    return res.status(400).json({ 
      error: 'Validation Error: A mandatory cancellation reason must be provided.' 
    });
  }

  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) {
    return res.status(404).json({ error: 'Booking not found.' });
  }

  const booking = serverBookings[bookingIndex];

  const policyDetails: CancellationPolicyDetails = {
    reason: reason.trim(),
    advanceAction: advanceAction || 'forfeited',
    refundAmount: Number(refundAmount) || 0,
    cancelledAt: new Date().toISOString(),
    cancelledBy: req.userName || 'Francis D\'Souza',
    notes: notes?.trim() || undefined,
  };

  const updatedBooking: BookingEvent = {
    ...booking,
    status: 'cancelled',
    cancellationReason: reason.trim(),
    cancellationPolicy: policyDetails,
    cancelledAt: new Date().toISOString(),
    cancelledBy: req.userName || 'Francis D\'Souza',
    isTentative: false,
  };

  serverBookings[bookingIndex] = updatedBooking;

  // Audit log
  addServerAuditLog(
    'Cancelled Banquet Booking',
    `Booking ${booking.bookingNumber} (${booking.clientName}, Date: ${booking.eventDate}) was cancelled by ${req.userName}. Reason: "${reason}". Policy: ${policyDetails.advanceAction} (Refund: ${policyDetails.refundAmount} AED). Date is now freed.`,
    'Booking',
    { id: req.userId, name: req.userName }
  );

  // Instant notification to all roles: date freed!
  dispatchServerNotification(
    'Banquet Cancelled & Date Freed',
    `Banquet on ${booking.eventDate} for ${booking.clientName} (${booking.bookingNumber}) cancelled by ${req.userName}. Reason: ${reason}. Date is now available for new bookings.`,
    'cancellation',
    'all',
    booking.id
  );

  res.json({ 
    success: true, 
    booking: updatedBooking, 
    message: `Booking cancelled successfully. Date ${booking.eventDate} is now freed.` 
  });
});

// 4. PATCH /api/bookings/:id/chef-finish - Workflow: Chef enters quantities & presses Finish. Locked & forwarded to Accounts.
app.patch('/api/bookings/:id/chef-finish', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  // RULE: Only Executive Chef can enter ingredients and quantities!
  if (role !== 'executive_chef') {
    return res.status(403).json({ 
      error: 'Permission Denied: Only Executive Chef Karim Zayani has the privilege to enter ingredients and kitchen quantities.' 
    });
  }

  const { id } = req.params;
  const { entries, chefNotes, costingMethod } = req.body;

  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) {
    return res.status(404).json({ error: 'Booking not found.' });
  }

  const booking = serverBookings[bookingIndex];

  if (!booking.hasFoodFromHotel) {
    return res.status(400).json({
      error: 'Hall-Only bookings without hotel food do not require kitchen costing and are handled solely by the F&B Supervisor.'
    });
  }

  // Check if locked
  if (booking.lockDetails?.isLocked && !booking.lockDetails?.unlockApprovedAt) {
    return res.status(403).json({ 
      error: `Booking is locked (${booking.lockDetails.lockStage}). Any further modifications require General Manager unlock approval.` 
    });
  }

  if (!entries || !Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'Chef must enter at least one ingredient line item before finishing.' });
  }

  const updatedBooking: BookingEvent = {
    ...booking,
    chefPartyEntries: entries,
    chefNotes: chefNotes || booking.chefNotes,
    costingMethod: costingMethod || booking.costingMethod || 'party_batch',
    costingStatus: 'forwarded_to_accounts',
    chefForwardedAt: new Date().toISOString(),
    chefApproved: true,
    chefApprovedAt: new Date().toISOString(),
    chefApprovedBy: req.userName || 'Chef Karim Zayani',
    chefStampSerial: booking.chefStampSerial || `CPH-CHEF-STAMP-${booking.bookingNumber.replace(/[^0-9]/g, '')}`,
    lockDetails: {
      isLocked: true,
      lockedAt: new Date().toISOString(),
      lockedBy: req.userName || 'Chef Karim Zayani',
      lockStage: 'chef_finished',
    }
  };

  serverBookings[bookingIndex] = updatedBooking;

  addServerAuditLog(
    'Chef Finished Ingredient Quantities',
    `Executive Chef ${req.userName} logged ${entries.length} ingredient items and pressed Finish. Forwarded immediately to Accounts (Arun Kumar).`,
    'Costing',
    { id: req.userId, name: req.userName }
  );

  // Workflow & Notifications:
  // "Chef enters quantities and presses Finish. The record is forwarded to Accounts immediately."
  dispatchServerNotification(
    'Chef Quantities Ready for Costing',
    `Chef Karim finished kitchen quantities for ${booking.clientName} (${booking.bookingNumber}). Record is locked & forwarded to Accounts for purchasing price entry.`,
    'chef_finished',
    ['accounts_executive', 'general_manager'],
    booking.id
  );

  res.json({ 
    success: true, 
    booking: updatedBooking, 
    message: 'Kitchen quantities submitted and locked. Record forwarded to Accounts Executive.' 
  });
});

// 5. PATCH /api/bookings/:id/accounts-costing - Workflow: Accounts enters purchase prices. Must block if any missing!
app.patch('/api/bookings/:id/accounts-costing', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  if (role !== 'accounts_executive' && role !== 'admin') {
    return res.status(403).json({ 
      error: 'Permission Denied: Only Accounts Executive (Arun Kumar) can enter purchase prices and finalize costing.' 
    });
  }

  const { id } = req.params;
  const { entries, arunNotes } = req.body;

  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) {
    return res.status(404).json({ error: 'Booking not found.' });
  }

  const booking = serverBookings[bookingIndex];

  if (!booking.hasFoodFromHotel) {
    return res.status(400).json({
      error: 'Hall-Only bookings without hotel food do not require Accounts food costing and are handled solely by the F&B Supervisor.'
    });
  }

  if (!entries || !Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'No costing entries provided.' });
  }

  // RULE: "Accounts enters the purchase price for every line item. If any are missing, block costing and highlight the incomplete fields."
  const missingItems = entries.filter((e: ChefPartyIngredientEntry) => 
    e.purchasingPriceAED === undefined || 
    e.purchasingPriceAED === null || 
    Number(e.purchasingPriceAED) <= 0 ||
    isNaN(Number(e.purchasingPriceAED))
  );

  if (missingItems.length > 0) {
    const missingNames = missingItems.map(m => `"${m.ingredient || 'Item'}"`).join(', ');
    return res.status(400).json({
      error: `Costing Blocked: Missing purchase price for ${missingItems.length} item(s): [${missingNames}]. Accounts must enter purchase prices for all line items before finalizing.`,
      missingItemIds: missingItems.map(m => m.id),
      missingCount: missingItems.length,
    });
  }

  // Calculate total actual food cost
  const rawTotal = entries.reduce((s, e) => s + (Number(e.calculatedCostAED) || 0), 0);
  const guests = booking.guestCount || 30;
  const laborAndUtility = booking.hasFoodFromHotel ? guests * 4.20 : 0;
  const finalActualCost = parseFloat((rawTotal + laborAndUtility).toFixed(2));

  // RULE: Accounts CANNOT alter ingredients or quantities entered by the Chef. Accounts only provides purchasing rates!
  const sanitizedEntries: ChefPartyIngredientEntry[] = (booking.chefPartyEntries && booking.chefPartyEntries.length > 0)
    ? booking.chefPartyEntries.map(chefItem => {
        const matchingAccountsEntry = entries.find((e: ChefPartyIngredientEntry) => e.id === chefItem.id) || chefItem;
        return {
          ...chefItem, // Preserves chef's original ingredient, amountUsed, foodItemName, notes
          purchasingPriceAED: Number(matchingAccountsEntry.purchasingPriceAED) || 0,
          purchasingUnit: matchingAccountsEntry.purchasingUnit || chefItem.purchasingUnit,
          calculatedCostAED: Number(matchingAccountsEntry.calculatedCostAED) || 0,
          priceSource: matchingAccountsEntry.priceSource || 'manual_entry',
        };
      })
    : entries;

  const updatedBooking: BookingEvent = {
    ...booking,
    chefPartyEntries: sanitizedEntries,
    foodCostActualTotal: finalActualCost,
    chefUsageLogged: true,
    costingStatus: 'costed_by_arun',
    arunCostedAt: new Date().toISOString(),
    arunCostedBy: req.userName || 'Arun Kumar',
    arunApproved: true,
    arunApprovedAt: new Date().toISOString(),
    arunAccountsNotes: arunNotes || booking.arunAccountsNotes,
    postingReportGenerated: true,
    postingReportNumber: booking.postingReportNumber || `CPH-GL-POST-${booking.bookingNumber.replace(/[^0-9]/g, '')}`,
    glPostingDate: new Date().toISOString(),
    lockDetails: {
      isLocked: true,
      lockedAt: new Date().toISOString(),
      lockedBy: req.userName || 'Arun Kumar',
      lockStage: 'accounts_costed',
    }
  };

  serverBookings[bookingIndex] = updatedBooking;

  addServerAuditLog(
    'Accounts Finalized Costing',
    `Accounts Executive ${req.userName} entered all purchase prices and approved GL costing of ${finalActualCost.toFixed(2)} AED for ${booking.bookingNumber}. Record is finalized and locked.`,
    'Costing',
    { id: req.userId, name: req.userName }
  );

  dispatchServerNotification(
    'Costing Finalized & GL Posted',
    `Accounts (Arun Kumar) finalized purchasing costing for ${booking.clientName} (${booking.bookingNumber}). Total actual food cost: ${finalActualCost.toFixed(2)} AED. Final 2-page BEO & Costing document is ready.`,
    'accounts_costed',
    'all',
    booking.id
  );

  res.json({
    success: true,
    booking: updatedBooking,
    message: 'All purchase prices validated. Costing finalized and locked.'
  });
});

// 6. POST /api/bookings/:id/payments - Payment Tracking
app.post('/api/bookings/:id/payments', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  if (role === 'general_manager') {
    return res.status(403).json({ 
      error: 'Permission Denied: General Manager cannot record financial transactions directly.' 
    });
  }

  const { id } = req.params;
  const { amount, paymentType, paymentMode, notes } = req.body;

  if (!amount || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Valid payment amount required.' });
  }

  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) {
    return res.status(404).json({ error: 'Booking not found.' });
  }

  const booking = serverBookings[bookingIndex];
  const receiptNumber = `CPH-RCP-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

  const newPayment: PaymentRecord = {
    id: `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    bookingId: id,
    date: new Date().toISOString().substring(0, 10),
    amount: parseFloat(Number(amount).toFixed(2)),
    paymentType: paymentType || (booking.payments?.length ? 'balance' : 'advance'),
    paymentMode: paymentMode || 'Cash',
    receiptNumber,
    receivedBy: req.userName || 'Francis D\'Souza',
    notes: notes || undefined,
    createdAt: new Date().toISOString(),
  };

  const updatedPayments = [...(booking.payments || []), newPayment];
  const totalDepositPaid = updatedPayments.reduce((sum, p) => sum + p.amount, 0);

  const isSettled = newPayment.paymentType === 'balance' || totalDepositPaid >= (booking.totalBillPayable || 0);
  const updatedBooking: BookingEvent = {
    ...booking,
    payments: updatedPayments,
    depositPaid: parseFloat(totalDepositPaid.toFixed(2)),
    balanceToPay: Math.max(0, parseFloat(((booking.totalBillPayable || 0) - totalDepositPaid).toFixed(2))),
    finalPaymentConfirmed: isSettled ? true : booking.finalPaymentConfirmed,
    isTentative: false, // If tentative, recording payment confirms booking!
  };

  serverBookings[bookingIndex] = updatedBooking;

  addServerAuditLog(
    'Payment Recorded',
    `Recorded payment of ${newPayment.amount} AED (${newPayment.paymentType.toUpperCase()} via ${newPayment.paymentMode}) by ${req.userName}. Receipt: #${receiptNumber}. Total paid: ${totalDepositPaid.toFixed(2)} AED.`,
    'Invoice',
    { id: req.userId, name: req.userName }
  );

  dispatchServerNotification(
    'Payment Received',
    `${newPayment.amount} AED payment recorded for ${booking.clientName} (${booking.bookingNumber}) via ${newPayment.paymentMode}. Receipt #${receiptNumber}.`,
    'payment_received',
    'all',
    booking.id
  );

  res.json({
    success: true,
    payment: newPayment,
    booking: updatedBooking,
    message: `Payment of ${newPayment.amount} AED recorded with receipt #${receiptNumber}.`
  });
});

// 6.5 PATCH /api/bookings/:id/confirm-party-ended - Rule: Francis confirms party ended, prompt mandatory balance settlement!
app.patch('/api/bookings/:id/confirm-party-ended', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;
  if (role !== 'fnb_supervisor' && role !== 'banquet_manager' && role !== 'admin') {
    return res.status(403).json({
      error: 'Permission Denied: Only F&B Supervisor or Banquet Manager can confirm party conclusion.'
    });
  }

  const { id } = req.params;
  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) return res.status(404).json({ error: 'Booking not found.' });

  const booking = serverBookings[bookingIndex];
  const hasHotelFood = Boolean(booking.hasFoodFromHotel);

  booking.partyEnded = true;
  booking.partyEndedAt = new Date().toISOString();
  booking.partyEndedConfirmedBy = req.userName || 'F&B Supervisor';
  booking.status = 'completed';
  booking.costingStatus = hasHotelFood ? 'party_ended_pending_chef' : 'not_started';

  serverBookings[bookingIndex] = booking;

  addServerAuditLog(
    'Party Ended Confirmed by Supervisor',
    hasHotelFood
      ? `${req.userName || 'F&B Supervisor'} confirmed party ended for ${booking.clientName} (${booking.bookingNumber}). Forwarded to Executive Chef costing queue.`
      : `${req.userName || 'F&B Supervisor'} confirmed Hall-Only party ended for ${booking.clientName} (${booking.bookingNumber}). Handled solely by F&B Supervisor (no food costing required).`,
    'Booking',
    { id: req.userId, name: req.userName }
  );

  // Notify Chef Karim only when the banquet includes hotel food
  if (hasHotelFood) {
    dispatchServerNotification(
      'Party Concluded - Chef Kitchen Stamping Required',
      `Party for ${booking.clientName} (${booking.bookingNumber}) concluded on ${booking.eventDate}. Chef Karim must log kitchen quantities.`,
      'chef_action_required',
      ['executive_chef', 'general_manager'],
      booking.id
    );
  }

  // Mandatory Supervisor Balance Settlement Notification
  const paymentsTotal = (booking.payments || []).reduce((sum, p) => sum + p.amount, 0);
  const deposit = paymentsTotal > 0 ? paymentsTotal : (booking.depositPaid || 0);
  const balance = Math.max(0, (booking.totalBillPayable || 0) - deposit);

  if (balance > 0 || !booking.finalPaymentConfirmed) {
    dispatchServerNotification(
      `⚠️ Mandatory: Settle Balance for ${booking.clientName}`,
      `Party for ${booking.clientName} (${booking.bookingNumber}) on ${booking.eventDate} has ended. Outstanding balance of AED ${balance.toFixed(2)} must be collected and settled immediately by F&B Supervisor. This is mandatory.`,
      'mandatory_settle_balance' as any,
      ['fnb_supervisor', 'banquet_manager', 'general_manager'],
      booking.id
    );
  }

  res.json({
    success: true,
    booking,
    message: hasHotelFood
      ? 'Party conclusion confirmed and balance settlement notification dispatched.'
      : 'Hall-Only party conclusion confirmed and handled by F&B Supervisor (no food costing required).'
  });
});

// 7. Unlock Request & GM Approval (Booking Lock After Finish)
app.post('/api/bookings/:id/request-unlock', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;

  if (!reason || !reason.trim()) {
    return res.status(400).json({ error: 'A justification reason for unlocking this record is required.' });
  }

  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) return res.status(404).json({ error: 'Booking not found.' });

  const booking = serverBookings[bookingIndex];
  const lockDetails = {
    ...(booking.lockDetails || { isLocked: true }),
    unlockRequested: true,
    unlockRequestReason: reason.trim(),
    unlockRequestedBy: req.userName,
    unlockRequestedAt: new Date().toISOString(),
  };

  booking.lockDetails = lockDetails;
  serverBookings[bookingIndex] = booking;

  addServerAuditLog(
    'Unlock Requested',
    `${req.userName} requested unlock for ${booking.bookingNumber}. Reason: "${reason.trim()}"`,
    'Booking',
    { id: req.userId, name: req.userName }
  );

  dispatchServerNotification(
    'Record Unlock Requested',
    `Unlock requested for ${booking.clientName} (${booking.bookingNumber}) by ${req.userName}. Reason: "${reason.trim()}". Requires GM approval.`,
    'unlock_requested',
    ['general_manager'],
    booking.id
  );

  res.json({ success: true, message: 'Unlock request submitted for General Manager approval.' });
});

app.post('/api/bookings/:id/approve-unlock', extractUserRole, (req: AuthenticatedRequest, res: Response) => {
  const role = req.userRole;

  if (role !== 'general_manager') {
    return res.status(403).json({ 
      error: 'Permission Denied: Only General Manager (Eleanor Vance) can approve record unlocks.' 
    });
  }

  const { id } = req.params;
  const bookingIndex = serverBookings.findIndex(b => b.id === id);
  if (bookingIndex === -1) return res.status(404).json({ error: 'Booking not found.' });

  const booking = serverBookings[bookingIndex];
  booking.lockDetails = {
    isLocked: false,
    unlockApprovedBy: req.userName || 'Eleanor Vance (GM)',
    unlockApprovedAt: new Date().toISOString(),
  };

  serverBookings[bookingIndex] = booking;

  addServerAuditLog(
    'Unlock Approved by GM',
    `General Manager ${req.userName} approved unlock request for ${booking.bookingNumber}. Record is temporarily open for revision.`,
    'Booking',
    { id: req.userId, name: req.userName }
  );

  dispatchServerNotification(
    'Record Unlock Approved',
    `General Manager approved unlock for ${booking.clientName} (${booking.bookingNumber}). Editing unlocked.`,
    'new_booking',
    'all',
    booking.id
  );

  res.json({ success: true, message: 'Record unlocked successfully by General Manager.' });
});

// 8. Notifications & Audit Logs endpoints
app.get('/api/notifications', (req: Request, res: Response) => {
  res.json({ notifications: serverNotifications });
});

app.post('/api/notifications/read-all', (req: Request, res: Response) => {
  serverNotifications = serverNotifications.map(n => ({ ...n, isRead: true }));
  res.json({ success: true });
});

app.get('/api/audit-logs', (req: Request, res: Response) => {
  res.json({ logs: serverAuditLogs });
});

app.get('/api/users', (req: Request, res: Response) => {
  res.json({
    users: serverUsers.map(({ passwordHash: _ph, ...safeUser }) => safeUser),
  });
});

// ============================================================================
// 9. META ADS REPORT OCR EXTRACTION (GEMINI 4 HYDROGEN MULTIMODAL)
// ============================================================================
app.post('/api/marketing/ocr-meta-ads', async (req: Request, res: Response) => {
  try {
    const { fileBase64, mimeType, rawText, defaultMonthKey, fileName } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      rawText?: string;
      defaultMonthKey?: string;
      fileName?: string;
    };

    if (!fileBase64 && (!rawText || !rawText.trim())) {
      return res.status(400).json({
        error: 'Please upload a Meta Ads report file (image, PDF, CSV, Excel) or paste report text.',
      });
    }

    const ai = getGeminiClient();

    const supportedBinaryTypes = [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
      'application/pdf',
    ];

    const parts: any[] = [];

    if (fileBase64 && mimeType) {
      const normalizedMime = mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeType.toLowerCase();
      if (!supportedBinaryTypes.includes(normalizedMime)) {
        return res.status(400).json({
          error: `Unsupported binary file type "${mimeType}". Please upload PNG, JPG, WEBP, PDF, CSV, or XLSX.`,
        });
      }
      const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      parts.push({
        inlineData: {
          mimeType: normalizedMime,
          data: cleanBase64,
        },
      });
    }

    const monthHintText = defaultMonthKey && /^\d{4}-\d{2}$/.test(defaultMonthKey)
      ? `The user indicated a default target month of ${defaultMonthKey} if the report does not display an explicit month/year header.`
      : 'Detect the month and year for each row from the report dates/labels.';

    const textPrompt = [
      `Extract structured Meta Ads & Banquet Sales monthly figures from the attached ${fileName || 'Meta Ads report'}.`,
      monthHintText,
      rawText && rawText.trim() ? `\nReport Text / Spreadsheet Data:\n${rawText.trim().slice(0, 60000)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    parts.push({ text: textPrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        systemInstruction: [
          'You are a strict financial OCR and Meta Ads Manager data extraction assistant for Crystal Plaza Hotel Al Qasimia (CPH1).',
          'Rules for safe financial data entry:',
          '1. NEVER invent, estimate, or hallucinate numbers. Only output numbers explicitly visible in the report.',
          '2. If a value is shown as "-", "—", "N/A", or empty, output 0.',
          '3. Normalize monthKey strictly as "YYYY-MM" (e.g. "September 2026" -> "2026-09", "Aug 2026" -> "2026-08"). If date range "2026-09-01 to 2026-09-30" is shown, map it to "2026-09". If multiple campaigns exist inside the same single month without a monthly total row, aggregate their spend/leads/impressions/clicks for that month and note the top performing campaign.',
          '4. Map columns accurately: Amount Spent / Meta Ad Spend / Cost -> adSpendAED; Results / Leads / Inquiries / On-Facebook Leads / Messaging conversations started -> leadsGenerated; Cost per Result / Cost per Lead / Cost per Inquiry -> reportedCprAED; Link Clicks / Clicks -> clicks; Impressions -> impressions; Banquet Sales / Revenue / Conversion Value -> banquetSalesAED.',
          '5. Preserve exact decimals on currency amounts (do not round away .29 or .80). Remove thousands commas cleanly.',
          '6. Detect currency (AED, USD, EUR, etc.). If non-AED currency is detected, add a warning in `warnings` and set row confidence to "needs_review".',
          '7. For each row, set `confidence` to "high" if crisp and unambiguous, "medium" if summed from sub-rows or partially unclear, or "needs_review" if monthKey is missing/uncertain or numbers look ambiguous.',
          '8. Include a concise `rawSnippet` quoting the exact text/numbers read for that row so a human reviewer can verify it.',
        ].join('\n'),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reportTitle: {
              type: Type.STRING,
              description: 'Title, hotel/account name, or header found on the report.',
            },
            currencyDetected: {
              type: Type.STRING,
              description: 'Currency detected such as AED, USD, or Unknown.',
            },
            sourceSummary: {
              type: Type.STRING,
              description: 'One-sentence summary of what was extracted from the report.',
            },
            warnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Any ambiguity, non-AED currency, missing dates, or verification warnings.',
            },
            rows: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  monthKey: {
                    type: Type.STRING,
                    description: 'Normalized YYYY-MM string (e.g. 2026-09). Empty string if undetectable.',
                  },
                  monthLabel: {
                    type: Type.STRING,
                    description: 'Human-readable Month Year (e.g. September 2026).',
                  },
                  adSpendAED: {
                    type: Type.NUMBER,
                    description: 'Total Meta Ad Spend extracted.',
                  },
                  facebookSpendAED: {
                    type: Type.NUMBER,
                    description: 'Facebook platform spend if shown separately, else 0.',
                  },
                  instagramSpendAED: {
                    type: Type.NUMBER,
                    description: 'Instagram platform spend if shown separately, else 0.',
                  },
                  whatsappSpendAED: {
                    type: Type.NUMBER,
                    description: 'WhatsApp platform spend if shown separately, else 0.',
                  },
                  leadsGenerated: {
                    type: Type.INTEGER,
                    description: 'Total leads / inquiries / results count.',
                  },
                  impressions: {
                    type: Type.INTEGER,
                    description: 'Total impressions if shown, else 0.',
                  },
                  clicks: {
                    type: Type.INTEGER,
                    description: 'Total clicks or link clicks if shown, else 0.',
                  },
                  reportedCprAED: {
                    type: Type.NUMBER,
                    description: 'Reported Cost per Lead / Cost per Result from the report, else 0.',
                  },
                  ctrPercent: {
                    type: Type.NUMBER,
                    description: 'Click-through rate percentage if shown, else 0.',
                  },
                  banquetSalesAED: {
                    type: Type.NUMBER,
                    description: 'Banquet sales / revenue column if present in the report, else 0.',
                  },
                  topPerformingCampaign: {
                    type: Type.STRING,
                    description: 'Campaign name or top campaign detected, else empty string.',
                  },
                  confidence: {
                    type: Type.STRING,
                    description: 'Confidence level: high, medium, or needs_review.',
                  },
                  rawSnippet: {
                    type: Type.STRING,
                    description: 'Exact raw text/values read for human verification.',
                  },
                },
                required: [
                  'monthKey',
                  'monthLabel',
                  'adSpendAED',
                  'leadsGenerated',
                  'impressions',
                  'confidence',
                  'rawSnippet',
                ],
              },
            },
          },
          required: ['currencyDetected', 'sourceSummary', 'warnings', 'rows'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);

    const safeRows = Array.isArray(parsed.rows)
      ? parsed.rows.map((r: any, idx: number) => {
          const adSpend = Number(r.adSpendAED) || 0;
          const leads = Math.max(0, Math.round(Number(r.leadsGenerated) || 0));
          const impressions = Math.max(0, Math.round(Number(r.impressions) || 0));
          const clicks = Math.max(0, Math.round(Number(r.clicks) || 0));
          const reportedCpr = Number(r.reportedCprAED) || 0;
          const calcCpr = leads > 0 ? parseFloat((adSpend / leads).toFixed(2)) : 0;
          const cprMismatch =
            reportedCpr > 0 && calcCpr > 0 && Math.abs(reportedCpr - calcCpr) > 0.15;

          const monthKey = typeof r.monthKey === 'string' && /^\d{4}-\d{2}$/.test(r.monthKey.trim())
            ? r.monthKey.trim()
            : (defaultMonthKey && /^\d{4}-\d{2}$/.test(defaultMonthKey) ? defaultMonthKey : '');

          let monthLabel = typeof r.monthLabel === 'string' ? r.monthLabel.trim() : '';
          if (!monthLabel && monthKey) {
            const [y, m] = monthKey.split('-').map(Number);
            const dt = new Date(y, (m || 1) - 1, 1);
            if (!isNaN(dt.getTime())) {
              monthLabel = dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
            }
          }

          return {
            rowId: `ocr_row_${Date.now()}_${idx}`,
            monthKey,
            monthLabel: monthLabel || monthKey || 'Unknown Month',
            adSpendAED: parseFloat(adSpend.toFixed(2)),
            facebookSpendAED: parseFloat((Number(r.facebookSpendAED) || 0).toFixed(2)),
            instagramSpendAED: parseFloat((Number(r.instagramSpendAED) || 0).toFixed(2)),
            whatsappSpendAED: parseFloat((Number(r.whatsappSpendAED) || 0).toFixed(2)),
            leadsGenerated: leads,
            impressions,
            clicks,
            reportedCprAED: parseFloat(reportedCpr.toFixed(2)),
            calculatedCprAED: calcCpr,
            cprMismatch,
            ctrPercent: parseFloat((Number(r.ctrPercent) || (impressions > 0 && clicks > 0 ? (clicks / impressions) * 100 : 0)).toFixed(2)),
            banquetSalesAED: parseFloat((Number(r.banquetSalesAED) || 0).toFixed(2)),
            topPerformingCampaign: typeof r.topPerformingCampaign === 'string' ? r.topPerformingCampaign.trim() : '',
            confidence: !monthKey || cprMismatch ? 'needs_review' : (r.confidence || 'medium'),
            rawSnippet: typeof r.rawSnippet === 'string' ? r.rawSnippet.trim() : '',
          };
        })
      : [];

    return res.json({
      success: true,
      extraction: {
        reportTitle: parsed.reportTitle || fileName || 'Meta Ads Report',
        currencyDetected: parsed.currencyDetected || 'Unknown',
        sourceSummary: parsed.sourceSummary || `Extracted ${safeRows.length} monthly row(s) from report.`,
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        rows: safeRows,
      },
    });
  } catch (err: any) {
    console.error('OCR Meta Ads Extraction Error:', err);
    const msg = err?.message || 'Failed to extract OCR data from Meta Ads report.';
    const rawStatus = msg.includes('GEMINI_API_KEY') ? 500 : (err?.status || 500);
    const safeStatus =
      rawStatus === 403
        ? 401
        : rawStatus === 502 || rawStatus === 503 || rawStatus === 504
        ? 429
        : rawStatus >= 400 && rawStatus < 600
        ? rawStatus
        : 500;

    let friendlyError = msg;
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
      friendlyError = 'Gemini API key is invalid or unauthorized. Please verify your key in Settings > Secrets.';
    } else if (msg.includes('RESOURCE_EXHAUSTED') || rawStatus === 429 || rawStatus === 503 || msg.includes('UNAVAILABLE')) {
      friendlyError = 'AI OCR service is temporarily busy. Please wait a moment and try again.';
    }

    return res.status(safeStatus).json({
      error: friendlyError,
    });
  }
});

// ============================================================================
// 10. GEMINI 4 HYDROGEN AI BANQUET & FINANCIAL ANALYSIS ENDPOINTS
// ============================================================================
function safeParseGeminiJson(rawText: string | undefined): any {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('AI model returned an empty response. Please try again.');
  }

  // Strip markdown code fences if present (e.g. ```json ... ```)
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const unfenced = (fenceMatch ? fenceMatch[1] : trimmed).trim();

  try {
    return JSON.parse(unfenced);
  } catch {
    // Attempt extracting outermost JSON object
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('AI model returned a malformed JSON payload. Please retry.');
  }
}

function extractFriendlyGeminiError(err: any, fallbackMessage: string): { status: number; message: string } {
  const rawMsg = typeof err?.message === 'string' ? err.message : fallbackMessage;
  let extractedMsg = rawMsg;
  let status = typeof err?.status === 'number' ? err.status : 500;

  // Unwrap SDK JSON error strings like '{"error":{"code":503,"message":"..."}}'
  try {
    const firstBrace = rawMsg.indexOf('{');
    if (firstBrace !== -1) {
      const parsed = JSON.parse(rawMsg.slice(firstBrace));
      if (parsed?.error?.message) {
        extractedMsg = parsed.error.message;
      }
      if (typeof parsed?.error?.code === 'number') {
        status = parsed.error.code;
      }
    }
  } catch {
    // Keep raw message if not JSON-wrapped
  }

  if (extractedMsg.includes('GEMINI_API_KEY')) {
    return { status: 500, message: extractedMsg };
  }
  if (extractedMsg.includes('API_KEY_INVALID') || extractedMsg.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 401,
      message: 'Gemini API key is invalid or unauthorized. Please verify your key in Settings > Secrets.',
    };
  }
  // Never emit HTTP 502/503/504 because the preview proxy intercepts them with HTML warmup pages.
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    extractedMsg.includes('UNAVAILABLE') ||
    extractedMsg.includes('high demand')
  ) {
    return {
      status: 429,
      message: 'The AI service is temporarily experiencing high demand. Please click Retry Analysis in a few seconds.',
    };
  }
  if (status === 429 || extractedMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI request quota reached. Please wait a moment and try again.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: extractedMsg,
  };
}

async function generateStructuredWithResilience(
  ai: GoogleGenAI,
  opts: {
    contents: any;
    systemInstruction: string;
    responseSchema: any;
    thinkingLevel?: ThinkingLevel;
  }
) {
  const attempts: Array<{ model: string; useThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.1-flash-lite', useThinking: false },
  ];

  let lastError: any = null;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const config: Record<string, any> = {
        systemInstruction: opts.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: opts.responseSchema,
      };
      if (attempt.useThinking && opts.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: opts.thinkingLevel };
      }

      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: opts.contents,
        config,
      });

      return safeParseGeminiJson(response.text);
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || '');
      const status = err?.status;
      const isTransient =
        status === 503 ||
        status === 502 ||
        status === 504 ||
        status === 429 ||
        status === 404 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('empty response') ||
        msg.includes('malformed JSON');

      if (!isTransient || i === attempts.length - 1) {
        throw err;
      }

      // Brief backoff before next attempt / fallback model
      await new Promise((resolve) => setTimeout(resolve, 650 * (i + 1)));
    }
  }

  throw lastError || new Error('AI request failed.');
}

app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  try {
    const {
      focusArea = 'executive_overview',
      role = 'general_manager',
      userName = 'Manager',
      permissions = {},
      snapshot,
    } = req.body as {
      focusArea?: string;
      role?: string;
      userName?: string;
      permissions?: {
        canViewProfits?: boolean;
        canViewCosting?: boolean;
        canViewRevenue?: boolean;
      };
      snapshot?: Record<string, any>;
    };

    if (!snapshot || typeof snapshot !== 'object') {
      return res.status(400).json({
        error: 'Missing operational data snapshot for AI analysis.',
      });
    }

    const ai = getGeminiClient();

    const canViewProfits = permissions.canViewProfits !== false;
    const canViewCosting = permissions.canViewCosting !== false;
    const canViewRevenue = permissions.canViewRevenue !== false;

    const visibilityRules: string[] = [];
    if (!canViewProfits) {
      visibilityRules.push('STRICTLY DO NOT mention or calculate net profit, gross profit AED, or profit margin percentages.');
    }
    if (!canViewCosting) {
      visibilityRules.push('STRICTLY DO NOT mention or estimate internal food costs, purchasing unit prices, COGS, or ingredient costing.');
    }
    if (!canViewRevenue) {
      visibilityRules.push('STRICTLY DO NOT mention client revenue, billing totals, selling prices, hall rental charges, or deposit/balance AED amounts.');
    }

    const focusGuidance: Record<string, string> = {
      executive_overview:
        'Provide a comprehensive executive synthesis covering banquet volume, hall utilization (First Floor Big Hall vs Suite room Hall), financial/cost efficiency (as permitted), pending workflow bottlenecks, and top strategic priorities.',
      profitability_costing:
        'Focus deeply on menu & hall profitability, theoretical vs actual food cost variances (>10% alerts), recipe/ingredient cost spikes, Chef-to-Accounts FIFO costing queue bottlenecks, and wastage/portion control opportunities.',
      operations_cashflow:
        'Focus on hall occupancy (First Floor Big Hall vs Suite room Hall), guest count efficiency, tentative holds requiring confirmation, and outstanding client balances / post-party cash settlement risks.',
      marketing_roas:
        'Focus on Meta Ads spend, Cost Per Result (CPR), CTR, month-over-month lead generation vs confirmed bookings conversion efficiency, and ROAS across campaigns and channels.',
    };

    const systemInstruction = [
      'You are an expert Hotel Banquet, F&B Costing, and Revenue Intelligence Analyst for Crystal Plaza Hotel (Sharjah, UAE).',
      `You are preparing a live intelligence briefing for ${userName} (Role: ${role}).`,
      focusGuidance[focusArea] || focusGuidance.executive_overview,
      'Strict Analytical Rules:',
      '1. Ground every insight, metric, and recommendation strictly in the JSON snapshot provided. NEVER invent events, numbers, dates, or clients.',
      '2. Cite exact booking numbers, client names, hall names ("First Floor Big Hall" or "Suite room Hall"), menu names, or YYYY-MM months when identifying trends or risks.',
      '3. If a metric is 0 or sparse for a period, state that honestly rather than guessing.',
      '4. Keep text crisp, executive, and actionable without generic filler.',
      ...visibilityRules,
    ].join('\n');

    const analysis = await generateStructuredWithResilience(ai, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyze this live Crystal Plaza Hotel operational snapshot (Focus: ${focusArea}):\n\n${JSON.stringify(snapshot)}`,
            },
          ],
        },
      ],
      systemInstruction,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: {
            type: Type.STRING,
            description: 'Single crisp executive headline summarizing the primary finding.',
          },
          executiveSummary: {
            type: Type.STRING,
            description: '2-3 sentence executive summary citing concrete figures from the snapshot.',
          },
          healthStatus: {
            type: Type.STRING,
            description: 'Overall operational/financial health: strong, attention_needed, or critical.',
          },
          keyFindings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                metric: {
                  type: Type.STRING,
                  description: 'Concise quantified value such as "54.2% Net Margin" or "1,420 AED Variance".',
                },
                sentiment: {
                  type: Type.STRING,
                  description: 'positive, warning, or risk',
                },
                detail: {
                  type: Type.STRING,
                  description: 'Specific data-backed explanation referencing real bookings, menus, or months.',
                },
              },
              required: ['title', 'metric', 'sentiment', 'detail'],
            },
          },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                priority: {
                  type: Type.STRING,
                  description: 'high, medium, or low',
                },
                department: {
                  type: Type.STRING,
                  description: 'Responsible role/team e.g. Executive Chef, Accounts, F&B Supervisor, Marketing, General Management.',
                },
                action: { type: Type.STRING },
                expectedImpact: { type: Type.STRING },
              },
              required: ['priority', 'department', 'action', 'expectedImpact'],
            },
          },
          riskAlerts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: {
                  type: Type.STRING,
                  description: 'high or medium',
                },
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['severity', 'title', 'detail'],
            },
          },
          suggestedQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 concise follow-up questions the user can ask about this dataset.',
          },
        },
        required: [
          'headline',
          'executiveSummary',
          'healthStatus',
          'keyFindings',
          'recommendations',
          'riskAlerts',
          'suggestedQuestions',
        ],
      },
    });

    return res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      focusArea,
      analysis,
    });
  } catch (err: any) {
    console.error('AI Analysis Error:', err);
    const { status, message } = extractFriendlyGeminiError(err, 'Failed to generate AI analysis.');
    return res.status(status).json({ error: message });
  }
});

app.post('/api/ai/ask', async (req: Request, res: Response) => {
  try {
    const {
      question,
      role = 'general_manager',
      userName = 'Manager',
      permissions = {},
      snapshot,
      history = [],
    } = req.body as {
      question?: string;
      role?: string;
      userName?: string;
      permissions?: {
        canViewProfits?: boolean;
        canViewCosting?: boolean;
        canViewRevenue?: boolean;
      };
      snapshot?: Record<string, any>;
      history?: Array<{ question: string; answer: string }>;
    };

    if (!question || !question.trim()) {
      return res.status(400).json({ error: 'Please enter a question for the AI analyst.' });
    }
    if (!snapshot || typeof snapshot !== 'object') {
      return res.status(400).json({ error: 'Missing operational snapshot for Q&A.' });
    }

    const ai = getGeminiClient();

    const canViewProfits = permissions.canViewProfits !== false;
    const canViewCosting = permissions.canViewCosting !== false;
    const canViewRevenue = permissions.canViewRevenue !== false;

    const visibilityRules: string[] = [];
    if (!canViewProfits) {
      visibilityRules.push('User does NOT have permission to view net profit or profit margins. Politely explain role scope if asked about profits.');
    }
    if (!canViewCosting) {
      visibilityRules.push('User does NOT have permission to view internal food cost, COGS, or purchasing prices. Politely explain role scope if asked.');
    }
    if (!canViewRevenue) {
      visibilityRules.push('User does NOT have permission to view client billing revenue, selling prices, or receivables. Politely explain role scope if asked.');
    }

    const recentHistoryText = Array.isArray(history) && history.length > 0
      ? `\nRecent Q&A context:\n${history
          .slice(-4)
          .map((h, i) => `Q${i + 1}: ${h.question}\nA${i + 1}: ${h.answer}`)
          .join('\n\n')}`
      : '';

    const systemInstruction = [
      'You are the Crystal Plaza Hotel AI Banquet & Costing Analyst.',
      `Caller: ${userName} (${role}).`,
      'Answer the user question directly and concisely using ONLY facts and numbers in the live hotel snapshot JSON.',
      'Include exact figures (AED amounts, percentages, counts, dates, booking IDs, hall names) whenever available.',
      'Format the answer as clear plain text paragraphs or numbered lines without markdown asterisks.',
      ...visibilityRules,
    ].join('\n');

    const parsed = await generateStructuredWithResilience(ai, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Live Hotel Snapshot:\n${JSON.stringify(snapshot)}${recentHistoryText}\n\nUser Question: ${question.trim()}`,
            },
          ],
        },
      ],
      systemInstruction,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Direct, data-backed plain text answer to the question.',
          },
          supportingMetrics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['label', 'value'],
            },
            description: 'Up to 4 key numbers from the snapshot supporting the answer.',
          },
          followUpPrompts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-3 helpful follow-up questions.',
          },
        },
        required: ['answer', 'supportingMetrics', 'followUpPrompts'],
      },
    });

    return res.json({
      success: true,
      answeredAt: new Date().toISOString(),
      result: parsed,
    });
  } catch (err: any) {
    console.error('AI Ask Error:', err);
    const { status, message } = extractFriendlyGeminiError(err, 'Failed to answer question.');
    return res.status(status).json({ error: message });
  }
});

// Ensure unmatched /api/* routes always return JSON rather than Vite/SPA HTML
app.use('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ============================================================================
// MOUNT VITE MIDDLEWARE IN DEV OR STATIC FILES IN PROD
// ============================================================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
