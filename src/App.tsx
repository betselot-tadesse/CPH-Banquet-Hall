import React, { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { 
  UserProfile, 
  BanquetHall, 
  RawIngredient, 
  RecipeMenuItem, 
  BanquetPackage, 
  BookingEvent, 
  Invoice, 
  BackupRecord, 
  AuditLog, 
  ChefUsageItem,
  ChefPartyIngredientEntry,
  CostingMethod,
  CostingWorkflowStatus,
  HotelBranch,
  MetaAdMonthlyReport,
  NotificationItem,
  EventChecklistItem,
  HallOnlyCostingPayload,
  BanquetLead
} from './types';
import { AppStorage } from './services/storage';
import {
  auth,
  formatFirebaseAuthError,
  getCurrentHostname,
  getFirebaseAuthSettingsUrl,
  isUnauthorizedDomainError,
  signInWithGoogleVault,
  signOutGoogleVault,
} from './firebase';
import {
  CloudSyncStatus,
  getPendingSyncCount,
  parseFriendlySyncError,
  resetWorkspaceSyncCache,
  subscribeCloudSyncEvents,
  subscribeWorkspaceCloudChanges,
  syncWorkspaceWithCloud,
} from './services/firestoreSync';
import {
  getBookingPaymentSummary,
  getFunctionProspectusFinancials,
  getLiveTodayInfo,
  calculateHallFixedCost,
  HALL_FIXED_COST_PER_HOUR,
} from './utils/costCalculations';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { BookingsManager } from './components/BookingsManager';
import { FoodCostingCalculator } from './components/FoodCostingCalculator';
import { InvoiceGenerator } from './components/InvoiceGenerator';
import { ReportsAnalytics } from './components/ReportsAnalytics';
import { BackupSecurity } from './components/BackupSecurity';
import { ChefUsageModal } from './components/ChefUsageModal';
import { BanquetPartyA4Sheet } from './components/BanquetPartyA4Sheet';
import { MarketingManager } from './components/MarketingManager';
import { QuickCashSettlementModal } from './components/QuickCashSettlementModal';
import { SystemPresentationPdfModal } from './components/SystemPresentationPdfModal';
import { GmPendingTracker } from './components/GmPendingTracker';
import { GmOversightHub } from './components/GmOversightHub';
import { GmBoardPackPdfModal } from './components/GmBoardPackPdfModal';
import { RoomServiceCostingManager } from './components/RoomServiceCostingManager';
import { RoleAccountManager } from './components/RoleAccountManager';
import { DataManagementTab } from './components/DataManagementTab';
import { StaffLoginGate } from './components/StaffLoginGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { 
  Building2, 
  Calendar, 
  Plus, 
  Menu as MenuIcon, 
  ShieldCheck, 
  UtensilsCrossed,
  Bell,
  CheckCheck,
  Lock,
  Ban,
  Clock,
  CreditCard,
  Banknote,
  FileText,
  Cloud,
  CloudOff,
  RefreshCw,
  Download,
  GitMerge,
  LogIn,
  LogOut,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  X 
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    AppStorage.clearLegacyActiveUserSession();
    return AppStorage.getAuthenticatedUser();
  });
  const [allUsers, setAllUsers] = useState<UserProfile[]>(AppStorage.getUsers());
  const [halls, setHalls] = useState<BanquetHall[]>(AppStorage.getHalls());
  const [ingredients, setIngredients] = useState<RawIngredient[]>(AppStorage.getIngredients());
  const [recipes, setRecipes] = useState<RecipeMenuItem[]>(AppStorage.getRecipes());
  const [packages, setPackages] = useState<BanquetPackage[]>(AppStorage.getPackages());
  const [bookings, setBookings] = useState<BookingEvent[]>(AppStorage.getBookings());
  const [invoices, setInvoices] = useState<Invoice[]>(AppStorage.getInvoices());
  const [backups, setBackups] = useState<BackupRecord[]>(AppStorage.getBackups());
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(AppStorage.getAuditLogs());
  const [marketingReports, setMarketingReports] = useState<MetaAdMonthlyReport[]>(AppStorage.getMarketingReports());
  const [banquetLeads, setBanquetLeads] = useState<BanquetLead[]>(AppStorage.getBanquetLeads());
  const [notifications, setNotifications] = useState<NotificationItem[]>(AppStorage.getNotifications());
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [dataManagementSection, setDataManagementSection] = useState<
    'register' | 'bookings' | 'meta_reports' | 'other' | 'tombstones'
  >('register');
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>({
    connected: false,
    uid: null,
    email: null,
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    pendingCount: getPendingSyncCount(),
    cloudCounts: {
      bookings: 0,
      marketingReports: 0,
      banquetLeads: 0,
      ingredients: 0,
      recipes: 0,
      invoices: 0,
      staffUsers: 0,
      roles: 0,
    },
  });
  const [cloudPopoverOpen, setCloudPopoverOpen] = useState<boolean>(false);
  const [cloudAuthBusy, setCloudAuthBusy] = useState<boolean>(false);
  const [cloudFeedback, setCloudFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<boolean>(false);
  const headerMergeInputRef = useRef<HTMLInputElement | null>(null);
  const syncInFlightRef = useRef<boolean>(false);
  const syncQueuedRef = useRef<boolean>(false);
  const lastSyncCompletedAtRef = useRef<number>(0);

  // Global branch filter
  const [selectedBranch, setSelectedBranch] = useState<HotelBranch | 'All'>('CPH1');

  // Mobile drawer state
  const [mobileOpen, setMobileOpen] = useState(false);

  // Global modals and routing targets
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [createBookingTrigger, setCreateBookingTrigger] = useState(false);
  const [editBookingTrigger, setEditBookingTrigger] = useState<BookingEvent | null>(null);
  const [chefUsageModalBooking, setChefUsageModalBooking] = useState<BookingEvent | null>(null);

  const handleOpenNewBookingModal = () => {
    setCreateBookingTrigger(true);
    setActiveTab('bookings');
    setBookingModalOpen(true);
  };
  const [a4ModalBooking, setA4ModalBooking] = useState<BookingEvent | null>(null);
  const [a4InitialPage, setA4InitialPage] = useState<1 | 2 | 3 | undefined>(undefined);
  const [invoiceTargetBookingId, setInvoiceTargetBookingId] = useState<string | undefined>(undefined);
  const [costingSubTabTarget, setCostingSubTabTarget] = useState<'costing_required' | 'hall_only_costing' | undefined>(undefined);
  const [gmOversightSubTab, setGmOversightSubTab] = useState<'receivables' | 'utilization'>('receivables');
  const [quickCashSettleBooking, setQuickCashSettleBooking] = useState<BookingEvent | null>(null);
  const [presentationModalOpen, setPresentationModalOpen] = useState<boolean>(false);
  const [boardPackModalOpen, setBoardPackModalOpen] = useState<boolean>(false);

  const openA4Modal = (b: BookingEvent, page?: 1 | 2 | 3) => {
    setA4InitialPage(page);
    setA4ModalBooking(b);
  };

  const refreshAllState = useCallback(() => {
    const latestUsers = AppStorage.getUsers();
    setAllUsers(latestUsers);
    setCurrentUser((prev) => {
      if (!prev) return null;
      const matched = latestUsers.find((u) => u.id === prev.id);
      if (!matched || matched.isActive === false) {
        AppStorage.clearActiveUser();
        return null;
      }
      AppStorage.setActiveUser(matched);
      return matched;
    });
    setHalls(AppStorage.getHalls());
    setIngredients(AppStorage.getIngredients());
    setRecipes(AppStorage.getRecipes());
    setPackages(AppStorage.getPackages());
    setBookings(AppStorage.getBookings());
    setInvoices(AppStorage.getInvoices());
    setBackups(AppStorage.getBackups());
    setAuditLogs(AppStorage.getAuditLogs());
    setMarketingReports(AppStorage.getMarketingReports());
    setBanquetLeads(AppStorage.getBanquetLeads());
    setNotifications(AppStorage.getNotifications());
  }, []);

  const runCloudSync = useCallback(async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !firebaseUser.uid || !firebaseUser.emailVerified) {
      setCloudStatus((prev) => ({
        ...prev,
        connected: false,
        uid: null,
        email: null,
        syncing: false,
        pendingCount: getPendingSyncCount(),
      }));
      return;
    }

    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return;
    }

    syncInFlightRef.current = true;
    setCloudStatus((prev) => ({
      ...prev,
      connected: true,
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      syncing: true,
      lastError: null,
      pendingCount: getPendingSyncCount(),
    }));

    try {
      const merged = await syncWorkspaceWithCloud({
        bookings: AppStorage.getBookings(),
        marketingReports: AppStorage.getMarketingReports(),
        banquetLeads: AppStorage.getBanquetLeads(),
        ingredients: AppStorage.getIngredients(),
        recipes: AppStorage.getRecipes(),
        invoices: AppStorage.getInvoices(),
        staffUsers: AppStorage.getUsers(),
        roles: AppStorage.getRoles(),
        tombstones: AppStorage.getDeletedTombstones(),
        monthlyRevenueGoal: AppStorage.getMonthlyRevenueGoal(),
      });

      if (merged) {
        AppStorage.setDeletedTombstones(merged.tombstones);
        AppStorage.setBookings(merged.bookings);
        AppStorage.setMarketingReports(merged.marketingReports);
        AppStorage.saveBanquetLeads(merged.banquetLeads);
        AppStorage.setIngredients(merged.ingredients);
        AppStorage.setRecipes(merged.recipes);
        AppStorage.setInvoices(merged.invoices);
        AppStorage.setUsers(merged.staffUsers);
        AppStorage.setRoles(merged.roles);
        if (typeof merged.monthlyRevenueGoal === 'number' && merged.monthlyRevenueGoal > 0) {
          AppStorage.setMonthlyRevenueGoal(merged.monthlyRevenueGoal, true);
        }
        refreshAllState();

        setCloudStatus({
          connected: true,
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          syncing: false,
          lastSyncedAt: new Date().toISOString(),
          lastError: null,
          pendingCount: getPendingSyncCount(),
          cloudCounts: merged.counts,
        });
      }
    } catch (error) {
      const friendly = parseFriendlySyncError(error);
      setCloudStatus((prev) => ({
        ...prev,
        connected: true,
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        syncing: false,
        lastError: friendly,
        pendingCount: getPendingSyncCount(),
      }));
    } finally {
      lastSyncCompletedAtRef.current = Date.now();
      syncInFlightRef.current = false;
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        void runCloudSync();
      }
    }
  }, [refreshAllState]);

  useEffect(() => {
    let unsubscribeLiveCloud: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      if (unsubscribeLiveCloud) {
        unsubscribeLiveCloud();
        unsubscribeLiveCloud = null;
      }

      if (fbUser && fbUser.emailVerified) {
        void runCloudSync();
        unsubscribeLiveCloud = subscribeWorkspaceCloudChanges(fbUser.uid, () => {
          void runCloudSync();
        });
      } else {
        resetWorkspaceSyncCache();
        setCloudStatus((prev) => ({
          ...prev,
          connected: false,
          uid: null,
          email: null,
          syncing: false,
          pendingCount: getPendingSyncCount(),
        }));
      }
    });

    const triggerFocusSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) return;
      if (Date.now() - lastSyncCompletedAtRef.current < 5000) return;
      void runCloudSync();
    };

    window.addEventListener('focus', triggerFocusSync);
    document.addEventListener('visibilitychange', triggerFocusSync);

    const unsubscribeEvents = subscribeCloudSyncEvents((evt) => {
      setCloudStatus((prev) => ({
        ...prev,
        pendingCount: evt.pendingCount,
        lastError: evt.type === 'error' ? evt.error || prev.lastError : evt.type === 'synced' ? null : prev.lastError,
        lastSyncedAt: evt.type === 'synced' && evt.syncedAt ? evt.syncedAt : prev.lastSyncedAt,
      }));
    });

    return () => {
      if (unsubscribeLiveCloud) unsubscribeLiveCloud();
      window.removeEventListener('focus', triggerFocusSync);
      document.removeEventListener('visibilitychange', triggerFocusSync);
      unsubscribeAuth();
      unsubscribeEvents();
    };
  }, [runCloudSync]);

  const handleHeaderCloudSignIn = async () => {
    setCloudAuthBusy(true);
    setCloudFeedback(null);
    try {
      await signInWithGoogleVault();
      setCloudFeedback({
        type: 'success',
        text: 'Connected to Google Cloud Vault. Syncing all records across deployments...',
      });
    } catch (err) {
      setCloudFeedback({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleHeaderCloudSignOut = async () => {
    setCloudAuthBusy(true);
    setCloudFeedback(null);
    try {
      await signOutGoogleVault();
      setCloudFeedback({
        type: 'success',
        text: 'Disconnected Cloud Vault. Local records stay saved on this device.',
      });
    } catch (err) {
      setCloudFeedback({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleHeaderExportSnapshot = () => {
    const { blob, filename } = AppStorage.exportEncryptedFile();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setCloudFeedback({
      type: 'success',
      text: `Exported ${filename}. Upload & merge it on your deployed site to transfer all records.`,
    });
  };

  const handleHeaderMergeSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = AppStorage.mergeFromEncryptedJson(text);
      if (res.success) {
        refreshAllState();
        await runCloudSync();
        setCloudFeedback({ type: 'success', text: res.message });
      } else {
        setCloudFeedback({ type: 'error', text: res.message });
      }
    } catch (err) {
      setCloudFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to merge snapshot file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleMarkAllRead = () => {
    AppStorage.markNotificationsAsRead();
    setNotifications(AppStorage.getNotifications());
  };

  const { todayStr, todayDisplayStr } = getLiveTodayInfo();

  const relevantNotifications = notifications.filter(n => {
    if (!currentUser) return false;
    if (n.bookingId && ['chef_action_required', 'chef_finished'].includes(n.type || '')) {
      const linkedBooking = bookings.find(b => b.id === n.bookingId);
      if (linkedBooking && !linkedBooking.hasFoodFromHotel) {
        return false;
      }
    }
    if (currentUser.role === 'general_manager') {
      // GM gets high-level exceptions only (no routine booking/settlement spam)
      return Array.isArray(n.targetRoles) && n.targetRoles.includes('general_manager') &&
        !['new_booking', 'party_ended_confirm_prompt', 'mandatory_settle_balance'].includes(n.type || '');
    }
    return n.targetRoles === 'all' || (Array.isArray(n.targetRoles) && n.targetRoles.includes(currentUser.role));
  });
  const unreadCount = relevantNotifications.filter(n => !n.isRead).length;

  const handleSwitchUser = (user: UserProfile) => {
    if (user.isActive === false) return;
    setCurrentUser(user);
    AppStorage.setActiveUser(user);

    // Enforce clean role workspace boundaries matching Navbar
    if (user.role === 'general_manager') {
      const gmAllowed = user.permissions?.canManageUsers
        ? ['dashboard', 'gm_pending', 'gm_oversight', 'reports', 'data_management', 'roles_accounts', 'backups']
        : ['dashboard', 'gm_pending', 'gm_oversight', 'reports', 'data_management', 'backups'];
      if (!gmAllowed.includes(activeTab)) {
        setActiveTab('dashboard');
      }
    } else if (user.role === 'executive_chef') {
      if (!['dashboard', 'costing_required', 'bookings', 'costing', 'backups'].includes(activeTab)) {
        setActiveTab('dashboard');
      }
    } else if (user.role === 'accounts_executive') {
      if (!['dashboard', 'costing_required', 'bookings', 'invoices', 'reports', 'data_management', 'backups'].includes(activeTab)) {
        setActiveTab('dashboard');
      }
    } else if (user.role === 'fnb_supervisor' || user.role === 'banquet_manager') {
      const allowed = user.role === 'fnb_supervisor'
        ? ['dashboard', 'banquet_calendar', 'bookings', 'invoices', 'marketing_kpi', 'data_management']
        : ['dashboard', 'banquet_calendar', 'bookings', 'invoices', 'marketing_kpi', 'guest_retargeting', 'data_management'];
      if (!allowed.includes(activeTab)) {
        setActiveTab('dashboard');
      }
    } else if (user.role === 'marketing_executive') {
      const mktAllowed = user.permissions?.canManageUsers
        ? ['dashboard', 'marketing', 'marketing_kpi', 'guest_retargeting', 'room_service', 'bookings', 'reports', 'data_management', 'roles_accounts', 'backups']
        : ['dashboard', 'marketing', 'marketing_kpi', 'guest_retargeting', 'room_service', 'bookings', 'reports', 'data_management', 'backups'];
      if (!mktAllowed.includes(activeTab)) {
        setActiveTab('dashboard');
      }
    }

    AppStorage.addAuditLog(
      'Staff Signed In',
      `Authenticated session for ${user.name} (${(user.customRoleName || user.role).toUpperCase()})`,
      'Security',
      user
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleSignOut = () => {
    if (currentUser) {
      AppStorage.addAuditLog(
        'Staff Signed Out',
        `Signed out session for ${currentUser.name} (${currentUser.username})`,
        'Security',
        currentUser
      );
      setAuditLogs(AppStorage.getAuditLogs());
    }
    AppStorage.clearActiveUser();
    setCurrentUser(null);
    setMobileOpen(false);
    setNotificationsOpen(false);
    setCloudPopoverOpen(false);
    setActiveTab('dashboard');
  };

  const handleSaveBooking = (newBooking: BookingEvent) => {
    if (!currentUser) return;
    const nextList = AppStorage.saveBookingRecord(newBooking);
    setBookings(nextList);
    AppStorage.addAuditLog(
      'Created Banquet Booking',
      `Booked ${newBooking.hallName} (${newBooking.branch}) for ${newBooking.clientName} (${newBooking.guestCount} guests, Event Date: ${newBooking.eventDate})`,
      'Booking',
      currentUser
    );
    AppStorage.addNotification({
      title: 'New Banquet Scheduled',
      message: `Supervisor booked ${newBooking.clientName} on ${newBooking.eventDate} (${newBooking.guestCount} guests, ${newBooking.hallName}). Instantly available on Chef and Accounts dashboards.`,
      type: 'new_booking',
      targetRoles: 'all',
      bookingId: newBooking.id,
    });
    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleUpdateBooking = (updatedBooking: BookingEvent) => {
    if (!currentUser) return;
    const existingTarget = bookings.find(b => b.id === updatedBooking.id);
    if (
      existingTarget &&
      updatedBooking.status === 'cancelled' &&
      (existingTarget.status === 'completed' || Boolean(existingTarget.partyEnded))
    ) {
      return;
    }
    const newlyEnded = Boolean(updatedBooking.partyEnded && (!existingTarget || !existingTarget.partyEnded));
    const normalizedBooking: BookingEvent =
      newlyEnded &&
      !updatedBooking.hasFoodFromHotel &&
      updatedBooking.status !== 'cancelled' &&
      !updatedBooking.arunCostedAt &&
      updatedBooking.costingStatus !== 'costed_by_arun' &&
      updatedBooking.costingStatus !== 'approved'
        ? { ...updatedBooking, costingStatus: 'hall_only_pending_accounts' }
        : newlyEnded &&
          updatedBooking.hasFoodFromHotel &&
          updatedBooking.status !== 'cancelled' &&
          !updatedBooking.chefApproved &&
          updatedBooking.costingStatus !== 'forwarded_to_accounts' &&
          updatedBooking.costingStatus !== 'costed_by_arun' &&
          updatedBooking.costingStatus !== 'approved'
        ? { ...updatedBooking, costingStatus: 'party_ended_pending_chef' }
        : updatedBooking;

    const nextList = AppStorage.saveBookingRecord({
      ...normalizedBooking,
      updatedAt: new Date().toISOString(),
    });
    setBookings(nextList);
    if (normalizedBooking.status === 'cancelled' && normalizedBooking.cancellationReason) {
      AppStorage.addNotification({
        title: 'Banquet Cancelled & Date Freed',
        message: `Banquet on ${normalizedBooking.eventDate} for ${normalizedBooking.clientName} cancelled by ${currentUser.name}. Reason: "${normalizedBooking.cancellationReason}". Date is now available.`,
        type: 'cancellation',
        targetRoles: 'all',
        bookingId: normalizedBooking.id,
      });
    } else if (newlyEnded && normalizedBooking.status !== 'cancelled') {
      if (normalizedBooking.hasFoodFromHotel) {
        AppStorage.addNotification({
          title: 'Party Concluded - Chef Kitchen Stamping Required',
          message: `Party for ${normalizedBooking.clientName} (${normalizedBooking.bookingNumber}) on ${normalizedBooking.eventDate} concluded. Executive Chef must log kitchen quantities first before Accounts FIFO costing.`,
          type: 'chef_action_required',
          targetRoles: ['executive_chef', 'general_manager'],
          bookingId: normalizedBooking.id,
          actionRequired: 'cost_party_chef',
        });
      } else {
        AppStorage.addNotification({
          title: `Hall-Only Costing Required: ${normalizedBooking.clientName}`,
          message: `Hall-Only booking ${normalizedBooking.bookingNumber} (${normalizedBooking.clientName}) completed. Routed directly to Accounts for Hall Fixed Costing (50 AED/hr) and any additional costing.`,
          type: 'hall_only_accounts_costing',
          targetRoles: ['accounts_executive', 'general_manager'],
          bookingId: normalizedBooking.id,
          actionRequired: 'cost_hall_only_accounts',
        });
      }
    }
    AppStorage.addAuditLog(
      'Updated Banquet Booking',
      `Updated ${normalizedBooking.bookingNumber} for ${normalizedBooking.clientName} (Party date: ${normalizedBooking.eventDate})`,
      'Booking',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleDeleteBooking = (bookingId: string) => {
    if (!currentUser) return;
    const target = bookings.find(b => b.id === bookingId);
    const updated = AppStorage.deleteBookingRecord(bookingId, currentUser);
    setBookings(updated);
    AppStorage.addAuditLog(
      'Deleted Banquet Booking',
      `Deleted ${target?.bookingNumber || bookingId} for ${target?.clientName}`,
      'Booking',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleToggleChecklistItem = (
    bookingId: string,
    item: EventChecklistItem,
    nextCompleted: boolean,
    mergedChecklist: EventChecklistItem[]
  ) => {
    if (!currentUser) return;
    const target = AppStorage.getBookings().find(b => b.id === bookingId);
    if (target) {
      const nextList = AppStorage.saveBookingRecord({
        ...target,
        checklist: mergedChecklist,
        updatedAt: new Date().toISOString(),
      });
      setBookings(nextList);
    }
    AppStorage.addAuditLog(
      nextCompleted ? 'Daily Checklist Item Completed' : 'Daily Checklist Item Reopened',
      `${currentUser.name} ${nextCompleted ? 'checked off' : 'unchecked'} "${item.task}" (${item.category}) for ${target?.clientName || bookingId} (${target?.bookingNumber || 'N/A'}, ${target?.hallName || 'Hall'}, Event Date: ${target?.eventDate || 'Today'}).`,
      'Booking',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleAddChecklistItem = (
    bookingId: string,
    newItem: EventChecklistItem,
    mergedChecklist: EventChecklistItem[]
  ) => {
    if (!currentUser) return;
    const target = AppStorage.getBookings().find(b => b.id === bookingId);
    if (target) {
      const nextList = AppStorage.saveBookingRecord({
        ...target,
        checklist: mergedChecklist,
        updatedAt: new Date().toISOString(),
      });
      setBookings(nextList);
    }
    AppStorage.addAuditLog(
      'Daily Checklist Task Added',
      `${currentUser.name} added custom daily checklist task "${newItem.task}" for ${target?.clientName || bookingId} (${target?.bookingNumber || 'N/A'}).`,
      'Booking',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleConfirmFnbFinalReadiness = (bookingId: string) => {
    if (!currentUser) return;
    const target = AppStorage.getBookings().find(b => b.id === bookingId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const nextList = AppStorage.saveBookingRecord({
      ...target,
      fnbFinalConfirmed: true,
      fnbFinalConfirmedAt: nowIso,
      fnbFinalConfirmedBy: currentUser.name,
      isTentative: false,
      status: target.status === 'cancelled' ? target.status : 'confirmed',
      updatedAt: nowIso,
    });
    setBookings(nextList);
    AppStorage.addAuditLog(
      'F&B Final Event Confirmation Completed',
      `${currentUser.name} gave final F&B confirmation for ${target.clientName} (${target.bookingNumber}, Event Date: ${target.eventDate}, ${target.hallName}).`,
      'Booking',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleConfirmPartyEnded = (bookingId: string) => {
    if (!currentUser) return;
    const target = AppStorage.getBookings().find(b => b.id === bookingId);
    if (!target) return;
    const { todayStr: liveToday } = getLiveTodayInfo();
    if (target.eventDate && target.eventDate > liveToday) return;

    const hasHotelFood = Boolean(target.hasFoodFromHotel);
    const nowIso = new Date().toISOString();
    const fp = getFunctionProspectusFinancials(target);
    const nextList = AppStorage.saveBookingRecord({
      ...target,
      fpPrePartyTotalBill: target.fpPrePartyTotalBill ?? fp.fpTotalBill,
      fpPrePartyAdvancePaid: target.fpPrePartyAdvancePaid ?? fp.fpAdvancePaid,
      fpPrePartyAdvanceMode: target.fpPrePartyAdvanceMode ?? (fp.fpAdvanceMode || undefined),
      partyEnded: true,
      partyEndedAt: nowIso,
      partyEndedConfirmedBy: currentUser.name,
      status: 'completed',
      costingStatus: hasHotelFood ? 'party_ended_pending_chef' : 'hall_only_pending_accounts',
      updatedAt: nowIso,
    });
    setBookings(nextList);

    AppStorage.addAuditLog(
      'Party Ended Confirmed by Supervisor',
      hasHotelFood
        ? `${currentUser.name} confirmed party ended for ${target.clientName} (${target.bookingNumber}, ${target.eventDate}). Forwarded directly to Executive Chef's Costing Queue.`
        : `${currentUser.name} confirmed Hall-Only party ended for ${target.clientName} (${target.bookingNumber}, ${target.eventDate}). Skipped Chef and routed directly to Accounts for Hall Fixed & Additional Costing.`,
      'Booking',
      currentUser
    );

    if (hasHotelFood) {
      AppStorage.addNotification({
        title: 'Party Concluded - Chef Kitchen Stamping Required',
        message: `Party for ${target.clientName} (${target.bookingNumber}) on ${target.eventDate} concluded. Executive Chef must log kitchen quantities and forward to Accounts FIFO queue.`,
        type: 'chef_action_required',
        targetRoles: ['executive_chef', 'general_manager'],
        bookingId: target.id,
        actionRequired: 'cost_party_chef',
      });
    } else {
      AppStorage.addNotification({
        title: `Hall-Only Costing Required: ${target.clientName}`,
        message: `Hall-Only booking ${target.bookingNumber} (${target.clientName}) on ${target.eventDate} completed. Routed directly to Accounts for Hall Fixed Costing (50 AED/hr) and additional costing (if any).`,
        type: 'hall_only_accounts_costing',
        targetRoles: ['accounts_executive', 'general_manager'],
        bookingId: target.id,
        actionRequired: 'cost_hall_only_accounts',
      });
    }

    // Mandatory balance settlement notification for F&B Supervisor when unpaid balance exists
    const paySummary = getBookingPaymentSummary(target);
    const balance = paySummary.balanceToPay;

    if (balance > 0.01 || !paySummary.isBalanceSettled) {
      AppStorage.addNotification({
        title: `⚠️ Mandatory: Settle Balance for ${target.clientName}`,
        message: `Party for ${target.clientName} (${target.bookingNumber}) has ended. Outstanding balance of AED ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} must be collected and settled immediately by Francis. This is mandatory.`,
        type: 'mandatory_settle_balance',
        targetRoles: ['fnb_supervisor', 'banquet_manager', 'general_manager'],
        bookingId: target.id,
        actionRequired: 'settle_balance',
      });
    }

    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleCashBalanceSettled = (_updatedBooking: BookingEvent) => {
    setBookings(AppStorage.getBookings());
    setNotifications(AppStorage.getNotifications());
    setAuditLogs(AppStorage.getAuditLogs());
    setQuickCashSettleBooking(null);
  };

  const handleSaveRecipe = (newRecipe: RecipeMenuItem) => {
    if (!currentUser || currentUser.role !== 'executive_chef') {
      alert('Permission Denied: Only Executive Chef Karim Zayani has the privilege to create or edit recipes and ingredients.');
      return;
    }
    AppStorage.saveRecipeRecord(newRecipe);
    setRecipes(AppStorage.getRecipes());
    AppStorage.addAuditLog(
      'Created Signature Dish Recipe',
      `Added ${newRecipe.name} with standard cost ${newRecipe.totalCostPerPortion} AED/portion (${newRecipe.targetFoodCostPercent}% food cost)`,
      'Costing',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleUpdateIngredient = (updatedIngredient: RawIngredient) => {
    if (!currentUser || currentUser.role !== 'executive_chef') {
      alert('Permission Denied: Only Executive Chef Karim Zayani has the privilege to adjust ingredient inventory.');
      return;
    }
    AppStorage.saveIngredientRecord(updatedIngredient);
    setIngredients(AppStorage.getIngredients());
    AppStorage.addAuditLog(
      'Inventory Stock Adjusted',
      `Adjusted ${updatedIngredient.name} stock level to ${updatedIngredient.stockQuantity} ${updatedIngredient.unit}`,
      'Inventory',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleAddIngredient = (newIngredient: RawIngredient) => {
    if (!currentUser || currentUser.role !== 'executive_chef') {
      alert('Permission Denied: Only Executive Chef Karim Zayani has the privilege to enter raw ingredients.');
      return;
    }
    AppStorage.saveIngredientRecord(newIngredient);
    setIngredients(AppStorage.getIngredients());
    AppStorage.addAuditLog(
      'New Raw Ingredient Added',
      `Added ${newIngredient.name} (${newIngredient.category}) at ${newIngredient.costPerUnit} AED/${newIngredient.unit}`,
      'Inventory',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleSaveChefUsage = (bookingId: string, logs: ChefUsageItem[], actualCost: number, notes: string) => {
    if (!currentUser || currentUser.role !== 'executive_chef') {
      alert('Permission Denied: Only Executive Chef Karim Zayani can enter ingredient usage.');
      return;
    }
    const targetCheck = AppStorage.getBookings().find(b => b.id === bookingId);
    if (!targetCheck) return;
    if (!targetCheck.hasFoodFromHotel) {
      alert('Hall-Only bookings without hotel food do not require kitchen costing and are handled solely by the F&B Supervisor.');
      return;
    }

    const nextBookings = AppStorage.saveBookingRecord({
      ...targetCheck,
      chefUsageLogged: true,
      chefUsageLogs: logs,
      foodCostActualTotal: actualCost,
      chefNotes: notes,
      updatedAt: new Date().toISOString(),
    });
    setBookings(nextBookings);

    // Deduct actual ingredient quantities from raw inventory and sync each updated item
    const currentIngs = AppStorage.getIngredients();
    const ingMap = new Map(currentIngs.map(i => [i.id, i]));
    logs.forEach(log => {
      const inv = ingMap.get(log.ingredientId);
      if (inv) {
        AppStorage.saveIngredientRecord({
          ...inv,
          stockQuantity: Math.max(0, parseFloat((inv.stockQuantity - log.actualUsedQuantity).toFixed(2))),
        });
      }
    });
    setIngredients(AppStorage.getIngredients());

    AppStorage.addAuditLog(
      'Chef Actual Food Usage Logged',
      `Logged kitchen usage for ${targetCheck.bookingNumber || bookingId}. Cooked food cost: ${actualCost.toFixed(2)} AED. Inventory updated.`,
      'Costing',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleSavePartyCosting = (
    bookingId: string,
    entries: ChefPartyIngredientEntry[],
    method: CostingMethod,
    status: CostingWorkflowStatus,
    actualCost: number,
    chefNotes: string,
    arunNotes: string
  ) => {
    if (!currentUser) return;
    // RULE: Only Executive Chef can enter ingredients or forward party kitchen quantities
    if (status === 'forwarded_to_accounts' && currentUser.role !== 'executive_chef') {
      alert('Permission Denied: Only Executive Chef Karim Zayani has the privilege to enter ingredients and quantities.');
      return;
    }

    const currentBooking = bookings.find(b => b.id === bookingId);
    if (currentBooking && !currentBooking.hasFoodFromHotel) {
      alert('Hall-Only bookings without hotel food do not require food costing and are handled solely by the F&B Supervisor.');
      return;
    }

    // If Accounts is saving costing, strictly preserve the Chef's entered ingredients and quantities!
    let finalEntries = entries;
    if (currentUser.role === 'accounts_executive' && currentBooking?.chefPartyEntries && currentBooking.chefPartyEntries.length > 0) {
      finalEntries = currentBooking.chefPartyEntries.map(ce => {
        const matching = entries.find(e => e.id === ce.id) || ce;
        return {
          ...ce, // Chef's ingredient and amountUsed are immutable by Accounts
          purchasingPriceAED: matching.purchasingPriceAED,
          purchasingUnit: matching.purchasingUnit,
          calculatedCostAED: matching.calculatedCostAED,
          priceSource: matching.priceSource,
        };
      });
    }

    const nowIso = new Date().toISOString();
    const updatedBookingRecord: BookingEvent | null = currentBooking
      ? {
          ...currentBooking,
          costingMethod: method,
          costingStatus: status,
          chefPartyEntries: finalEntries,
          chefUsageLogged: status === 'costed_by_arun' || status === 'approved',
          foodCostActualTotal: actualCost,
          chefNotes: chefNotes,
          arunAccountsNotes: arunNotes,
          chefForwardedAt:
            status === 'forwarded_to_accounts' || status === 'costed_by_arun'
              ? currentBooking.chefForwardedAt || nowIso
              : currentBooking.chefForwardedAt,
          chefApproved:
            status === 'forwarded_to_accounts' || status === 'costed_by_arun' ? true : currentBooking.chefApproved,
          chefApprovedAt:
            status === 'forwarded_to_accounts' || status === 'costed_by_arun'
              ? currentBooking.chefApprovedAt || nowIso
              : currentBooking.chefApprovedAt,
          chefApprovedBy:
            status === 'forwarded_to_accounts' || status === 'costed_by_arun'
              ? currentBooking.chefApprovedBy || currentUser.name
              : currentBooking.chefApprovedBy,
          chefStampSerial:
            status === 'forwarded_to_accounts' || status === 'costed_by_arun'
              ? currentBooking.chefStampSerial ||
                `CPH-CHEF-STAMP-${currentBooking.bookingNumber.replace(/[^0-9]/g, '') || Date.now()}`
              : currentBooking.chefStampSerial,
          arunCostedAt:
            status === 'costed_by_arun' || status === 'approved' ? nowIso : currentBooking.arunCostedAt,
          arunCostedBy:
            status === 'costed_by_arun' || status === 'approved' ? currentUser.name : currentBooking.arunCostedBy,
          arunApprovedAt:
            status === 'costed_by_arun' || status === 'approved' ? nowIso : currentBooking.arunApprovedAt,
          postingReportGenerated:
            status === 'costed_by_arun' || status === 'approved' ? true : currentBooking.postingReportGenerated,
          postingReportNumber:
            status === 'costed_by_arun' || status === 'approved'
              ? currentBooking.postingReportNumber ||
                `CPH-GL-POST-${currentBooking.bookingNumber.replace(/[^0-9]/g, '') || Date.now()}`
              : currentBooking.postingReportNumber,
          glPostingDate:
            status === 'costed_by_arun' || status === 'approved'
              ? currentBooking.glPostingDate || nowIso
              : currentBooking.glPostingDate,
          updatedAt: nowIso,
        }
      : null;

    const updatedBookings = updatedBookingRecord
      ? AppStorage.saveBookingRecord(updatedBookingRecord)
      : AppStorage.getBookings();
    setBookings(updatedBookings);

    // Sync invoice if exists
    const targetBooking = updatedBookings.find(b => b.id === bookingId);
    if (targetBooking && invoices.some(i => i.bookingId === bookingId)) {
      invoices
        .filter(inv => inv.bookingId === bookingId)
        .forEach(inv => {
          const hallCost = calculateHallFixedCost(
            targetBooking.bookingHours,
            targetBooking.hallDirectCost,
            targetBooking.hallCostPerHour || HALL_FIXED_COST_PER_HOUR
          );
          const totalCost = actualCost + hallCost + targetBooking.decorAndAVCost + targetBooking.staffingCost;
          const grossProfit = inv.grandTotal - totalCost;
          const margin = inv.grandTotal > 0 ? (grossProfit / inv.grandTotal) * 100 : 0;
          AppStorage.saveInvoiceRecord({
            ...inv,
            internalTotalCost: totalCost,
            internalGrossProfit: grossProfit,
            internalProfitMarginPercent: margin,
            internalFoodCostPercent: inv.grandTotal > 0 ? (actualCost / inv.grandTotal) * 100 : 0,
            updatedAt: nowIso,
          });
        });
      setInvoices(AppStorage.getInvoices());
    }

    const actionTitle = status === 'forwarded_to_accounts'
      ? 'Chef Forwarded Party Costing to Accounts'
      : 'Arun Kumar Approved Banquet Costing';
    const actionDesc = status === 'forwarded_to_accounts'
      ? `Chef Karim logged ${entries.length} items (${method === 'party_batch' ? 'General Party Batch' : 'Dish by Dish'}) and forwarded to Arun in Accounts.`
      : `Arun Kumar approved ${entries.length} items with direct purchasing food cost ${actualCost.toFixed(2)} AED for ${targetBooking?.bookingNumber || bookingId}.`;

    AppStorage.addAuditLog(actionTitle, actionDesc, 'Costing', currentUser);
    
    if (status === 'forwarded_to_accounts') {
      AppStorage.addNotification({
        title: 'Chef Quantities Forwarded to Accounts',
        message: `Executive Chef Karim finished ingredient entry for ${targetBooking?.clientName || 'Banquet'} (${targetBooking?.bookingNumber || bookingId}). Forwarded to Accounts for purchasing price costing.`,
        type: 'chef_finished',
        targetRoles: 'all',
        bookingId,
      });
    } else if (status === 'costed_by_arun') {
      AppStorage.addNotification({
        title: 'Accounts Costing Approved & Locked',
        message: `Accounts Executive Arun Kumar finalized purchase costing (${actualCost.toFixed(2)} AED) for ${targetBooking?.clientName || 'Banquet'} (${targetBooking?.bookingNumber || bookingId}). Record locked.`,
        type: 'accounts_costed',
        targetRoles: 'all',
        bookingId,
      });
    }

    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleSaveHallOnlyCosting = (bookingId: string, payload: HallOnlyCostingPayload) => {
    if (!currentUser || (currentUser.role !== 'accounts_executive' && currentUser.role !== 'general_manager')) {
      alert('Permission Denied: Only Accounts Executive can finalize Hall-Only fixed and additional costing.');
      return;
    }

    const nowIso = new Date().toISOString();
    const existingTarget = AppStorage.getBookings().find(b => b.id === bookingId);
    if (!existingTarget) return;

    const reportNum =
      existingTarget.postingReportNumber ||
      `CPH-GL-POST-${existingTarget.bookingNumber.replace(/[^0-9]/g, '') || Date.now()}`;

    const updatedBookings = AppStorage.saveBookingRecord({
      ...existingTarget,
      bookingHours: payload.bookingHours,
      hallCostPerHour: payload.hallCostPerHour,
      hallDirectCost: payload.hallDirectCost,
      beverageCostTotal: payload.beverageCostTotal,
      decorAndAVCost: payload.decorAndAVCost,
      staffingCost: payload.staffingCost,
      foodCostActualTotal: 0,
      chefUsageLogged: false,
      costingStatus: 'costed_by_arun',
      arunAccountsNotes: payload.arunNotes,
      arunCostedAt: nowIso,
      arunCostedBy: currentUser.name,
      arunApproved: true,
      arunApprovedAt: nowIso,
      postingReportGenerated: true,
      postingReportNumber: reportNum,
      glPostingDate: existingTarget.glPostingDate || nowIso,
      updatedAt: nowIso,
      lockDetails: {
        isLocked: true,
        lockedAt: nowIso,
        lockedBy: currentUser.name,
        lockStage: 'accounts_costed',
      },
    });
    setBookings(updatedBookings);

    const targetBooking = updatedBookings.find(b => b.id === bookingId);
    if (targetBooking && chefUsageModalBooking?.id === bookingId) {
      setChefUsageModalBooking(targetBooking);
    }

    if (targetBooking && invoices.some(i => i.bookingId === bookingId)) {
      const totalDirect =
        payload.hallDirectCost +
        payload.beverageCostTotal +
        payload.decorAndAVCost +
        payload.staffingCost;
      invoices
        .filter(inv => inv.bookingId === bookingId)
        .forEach(inv => {
          const grossProfit = inv.grandTotal - totalDirect;
          const margin = inv.grandTotal > 0 ? (grossProfit / inv.grandTotal) * 100 : 0;
          AppStorage.saveInvoiceRecord({
            ...inv,
            internalTotalCost: totalDirect,
            internalGrossProfit: grossProfit,
            internalProfitMarginPercent: margin,
            internalFoodCostPercent: 0,
            updatedAt: nowIso,
          });
        });
      setInvoices(AppStorage.getInvoices());
    }

    const totalHallAndExtras =
      payload.hallDirectCost +
      payload.beverageCostTotal +
      payload.decorAndAVCost +
      payload.staffingCost;

    AppStorage.addAuditLog(
      'Accounts Finalized Hall-Only Fixed & Additional Costing',
      `${currentUser.name} posted Hall-Only GL costing (${payload.bookingHours}h × ${payload.hallCostPerHour} AED/hr = ${payload.hallDirectCost.toFixed(2)} AED + Additional ${(payload.beverageCostTotal + payload.decorAndAVCost + payload.staffingCost).toFixed(2)} AED = Total ${totalHallAndExtras.toFixed(2)} AED) for ${targetBooking?.bookingNumber || bookingId}.`,
      'Costing',
      currentUser
    );

    AppStorage.addNotification({
      title: 'Hall-Only Costing Posted & Locked',
      message: `${currentUser.name} finalized Hall Fixed & Additional Costing (${totalHallAndExtras.toFixed(2)} AED) for ${targetBooking?.clientName || 'Hall-Only Event'} (${targetBooking?.bookingNumber || bookingId}).`,
      type: 'accounts_costed',
      targetRoles: 'all',
      bookingId,
    });

    setAuditLogs(AppStorage.getAuditLogs());
    setNotifications(AppStorage.getNotifications());
  };

  const handleSaveInvoice = (invoice: Invoice) => {
    if (!currentUser) return;
    AppStorage.saveInvoiceRecord(invoice);
    setInvoices(AppStorage.getInvoices());

    AppStorage.addAuditLog(
      'Banquet Invoice Issued',
      `Invoice ${invoice.invoiceNumber} for ${invoice.clientName} (${invoice.grandTotal.toFixed(2)} AED) with ${invoice.internalProfitMarginPercent.toFixed(1)}% margin`,
      'Invoice',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleUpdatePaymentStatus = (invoiceId: string, status: Invoice['status'], depositPaid: number) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const inv = AppStorage.getInvoices().find(i => i.id === invoiceId);
    if (inv) {
      const balanceDue = Math.max(0, inv.grandTotal - depositPaid);
      AppStorage.saveInvoiceRecord({
        ...inv,
        status,
        depositPaid,
        balanceDue,
        updatedAt: nowIso,
      });
      setInvoices(AppStorage.getInvoices());

      const linkedBooking = AppStorage.getBookings().find(b => b.id === inv.bookingId);
      if (linkedBooking) {
        const totalBill = linkedBooking.totalBillPayable ?? getBookingPaymentSummary(linkedBooking).totalBill;
        const remaining = Math.max(0, parseFloat((totalBill - depositPaid).toFixed(2)));
        const nextBookings = AppStorage.saveBookingRecord({
          ...linkedBooking,
          depositPaid,
          balanceToPay: remaining,
          finalPaymentConfirmed: totalBill > 0 ? remaining <= 0.01 : Boolean(linkedBooking.finalPaymentConfirmed),
          updatedAt: nowIso,
        });
        setBookings(nextBookings);
      }
    }

    AppStorage.addAuditLog(
      'Client Payment Recorded',
      `Invoice ${inv?.invoiceNumber} payment received. Total deposit paid: ${depositPaid.toFixed(2)} AED`,
      'Invoice',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleNavigateToInvoice = (bookingId: string) => {
    setInvoiceTargetBookingId(bookingId);
    setActiveTab('invoices');
  };

  const handleSaveMarketingReport = (report: MetaAdMonthlyReport) => {
    if (!currentUser) return;
    AppStorage.saveMarketingReport(report);
    const updated = AppStorage.getMarketingReports();
    setMarketingReports(updated);
    AppStorage.addAuditLog(
      'Saved Meta Ads Monthly Report',
      `Saved Meta Ads metrics for ${report.monthLabel}: Spend AED ${report.adSpendAED.toLocaleString()}, Leads: ${report.leadsGenerated}, CPR: AED ${report.cprAED}`,
      'Costing',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleSaveMarketingReportsBatch = (reportsToSave: MetaAdMonthlyReport[], metaSummary: string) => {
    if (!currentUser) return;
    reportsToSave.forEach(rep => {
      AppStorage.saveMarketingReport(rep);
    });
    const updated = AppStorage.getMarketingReports();
    setMarketingReports(updated);
    AppStorage.addAuditLog(
      'OCR Meta Ads Report Imported',
      metaSummary,
      'Costing',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  const handleRestoreMarketingReports = (snapshot: MetaAdMonthlyReport[]) => {
    if (!currentUser) return;
    AppStorage.setMarketingReports(snapshot);
    setMarketingReports(AppStorage.getMarketingReports());
    AppStorage.addAuditLog(
      'Reverted OCR Meta Ads Import',
      `Restored previous Meta Ads dataset (${snapshot.length} monthly records).`,
      'Costing',
      currentUser
    );
    setAuditLogs(AppStorage.getAuditLogs());
  };

  // Branch filter helper
  const branchBookings = selectedBranch === 'All' 
    ? bookings 
    : bookings.filter(b => b.branch === selectedBranch);

  if (!currentUser) {
    return (
      <ErrorBoundary>
        <StaffLoginGate
          onAuthenticated={handleSwitchUser}
          cloudStatus={cloudStatus}
          cloudFeedback={cloudFeedback}
          cloudAuthBusy={cloudAuthBusy}
          onConnectCloudVault={handleHeaderCloudSignIn}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
    <div className="min-h-screen bg-[#CFE5DC] text-[#192A24] font-['Plus_Jakarta_Sans'] p-0 sm:p-4 md:p-6 lg:p-7 flex items-stretch justify-center antialiased">
      {/* Outer Curved Container Inspired by the Uploaded Dashboard UI */}
      <div className="w-full max-w-[1680px] bg-white rounded-none sm:rounded-[36px] shadow-[0_25px_60px_-15px_rgba(20,50,38,0.18)] border-0 sm:border border-[#C2D8CE] flex flex-col lg:flex-row overflow-x-hidden lg:overflow-hidden min-h-screen sm:min-h-[92vh]">
        
        {/* Deep Pine Green Sidebar on the Left + Mobile Thumb-Zone Bottom Bar */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          currentUser={currentUser}
          allUsers={allUsers}
          onSwitchUser={handleSwitchUser}
          onSignOut={handleSignOut}
          lastBackupTime={backups[0]?.timestamp}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          bookings={bookings}
          marketingReports={marketingReports}
          onOpenBookingModal={handleOpenNewBookingModal}
        />

        {/* Main Application Canvas on the Right */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#F4F7F5] overflow-y-auto overflow-x-hidden">
          
          {/* Top Bar: Compact single-line controls across mobile, tablet, and desktop */}
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#E2ECE7] px-3 sm:px-5 lg:px-7 py-2 lg:py-3 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              {/* Mobile & Tablet hamburger menu toggle */}
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#EBF3EF] text-[#236B50] hover:bg-[#DEEBE5] transition-colors shrink-0 cursor-pointer"
                aria-label="Open navigation menu"
              >
                <MenuIcon className="w-5 h-5" />
              </button>

              {/* Hotel Venue Badge */}
              <div className="flex items-center gap-1.5 sm:gap-2 bg-[#EBF3EF] px-2.5 sm:px-3 py-1.5 rounded-xl sm:rounded-2xl border border-[#D5E5DE] min-w-0 shrink-0">
                <Building2 className="w-4 h-4 text-[#236B50] shrink-0" />
                <span className="text-[11px] sm:text-xs font-extrabold text-[#192A24] whitespace-nowrap">
                  Crystal Plaza <span className="hidden sm:inline">Hotel</span>
                </span>
                <span className="hidden lg:inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#236B50] text-white whitespace-nowrap shrink-0">
                  Sharjah, UAE
                </span>
              </div>

              {/* Active Role Indicator Badge (strictly single-line across tablet & desktop) */}
              <div className={`hidden sm:flex items-center px-3 py-1.5 rounded-2xl border text-xs font-bold whitespace-nowrap shrink-0 ${
                currentUser.role === 'general_manager'
                  ? 'bg-emerald-50 text-[#236B50] border-emerald-200'
                  : currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager'
                  ? 'bg-blue-50 text-blue-900 border-blue-200'
                  : currentUser.role === 'executive_chef'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-purple-50 text-purple-900 border-purple-200'
              }`}>
                <span className="xl:hidden">
                  {currentUser.customRoleName
                    ? currentUser.customRoleName
                    : (
                      <>
                        {currentUser.role === 'general_manager' && 'GM · Read Only'}
                        {(currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager') && 'Supervisor · Ops'}
                        {currentUser.role === 'executive_chef' && 'Chef · Kitchen'}
                        {currentUser.role === 'accounts_executive' && 'Accounts · Finance'}
                        {currentUser.role === 'marketing_executive' && 'Marketing · Growth'}
                      </>
                    )}
                </span>
                <span className="hidden xl:inline">
                  {currentUser.name} · {currentUser.customRoleName || (
                    currentUser.role === 'general_manager'
                      ? 'General Manager (Read Only)'
                      : currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager'
                      ? 'Supervisor · Bookings & Ops'
                      : currentUser.role === 'executive_chef'
                      ? 'Chef · Kitchen & Costing'
                      : currentUser.role === 'accounts_executive'
                      ? 'Accounts · Prices & Financials'
                      : 'Marketing · Leads & ROAS'
                  )}
                </span>
              </div>
            </div>

            {/* Quick Actions & Status */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EBF3EF] border border-[#D5E5DE] text-[11px] font-semibold text-[#3D5A4E] whitespace-nowrap shrink-0 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-[#236B50] shrink-0" />
                <span>Today: {todayDisplayStr}</span>
              </div>

              <button
                type="button"
                onClick={() => setPresentationModalOpen(true)}
                className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] sm:min-h-0 sm:py-1.5 rounded-xl sm:rounded-full bg-[#EBF3EF] hover:bg-[#DEEBE5] border border-[#D5E5DE] text-[#192A24] font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="View or Download Complete System Features Presentation PDF"
              >
                <FileText className="w-3.5 h-3.5 text-[#236B50] shrink-0" />
                <span className="hidden sm:inline">Presentation PDF</span>
                <span className="sm:hidden text-[11px]">Deck</span>
              </button>

              {/* Header Cloud Vault Sync & Cross-Domain Snapshot Transfer Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCloudPopoverOpen(!cloudPopoverOpen)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] sm:min-h-0 sm:py-1.5 rounded-xl sm:rounded-full border font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    cloudStatus.lastError
                      ? 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800'
                      : cloudStatus.connected && cloudStatus.pendingCount === 0
                      ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                      : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                  }`}
                  title="Cloud Sync & Cross-Domain Data Transfer"
                >
                  {cloudStatus.syncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : cloudStatus.connected ? (
                    <Cloud className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CloudOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {cloudStatus.syncing
                      ? 'Syncing...'
                      : cloudStatus.lastError
                      ? 'Sync Issue'
                      : cloudStatus.connected
                      ? cloudStatus.pendingCount > 0
                        ? `Pending (${cloudStatus.pendingCount})`
                        : 'Cloud Synced'
                      : cloudStatus.pendingCount > 0
                      ? `Local (${cloudStatus.pendingCount})`
                      : 'Local Only'}
                  </span>
                </button>

                {cloudPopoverOpen && (
                  <div className="fixed sm:absolute left-2 right-2 sm:left-auto top-14 sm:top-auto sm:right-0 sm:mt-2 sm:w-96 bg-white rounded-3xl shadow-2xl border border-[#D5E5DE] p-4 z-50 space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2ECE7]">
                      <div className="flex items-center gap-2 min-w-0">
                        {cloudStatus.connected ? (
                          <Cloud className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <CloudOff className="w-4 h-4 text-amber-700 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-black text-[#192A24] truncate">
                            {cloudStatus.connected ? 'Live 2-Way Cloud Sync Active' : 'Local Browser Storage Mode'}
                          </div>
                          <div className="text-[11px] text-[#5A6F66] truncate">
                            {cloudStatus.connected
                              ? cloudStatus.email
                              : `Domain: ${typeof window !== 'undefined' ? window.location.hostname : ''}`}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCloudPopoverOpen(false)}
                        className="text-slate-400 hover:text-slate-600 p-1 rounded-full cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {cloudStatus.connected ? (
                      <p className="text-[11px] text-[#1D5A43] leading-relaxed bg-emerald-50/80 p-2.5 rounded-xl border border-emerald-200">
                        Live 2-way Cloud Sync is active. Any records saved on your deployed Vercel site while connected to this Google account stream here automatically.
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#3D5A4E] leading-relaxed bg-[#F4F8F6] p-2.5 rounded-xl border border-[#D5E5DE]">
                        Browser storage is isolated per website address. Connect the same Google account in Cloud Vault across both sites for live 2-way sync, or use Snapshot Export &amp; Merge below.
                      </p>
                    )}

                    {(cloudStatus.lastError || cloudFeedback) && (() => {
                      const activeMessage = cloudFeedback?.text || cloudStatus.lastError || '';
                      const isSuccess = cloudFeedback?.type === 'success';
                      const showAuthDomainHelp = !isSuccess && isUnauthorizedDomainError(activeMessage);
                      const hostName = getCurrentHostname();
                      return (
                        <div
                          className={`p-2.5 rounded-xl border text-[11px] space-y-2 ${
                            isSuccess
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-rose-50 border-rose-200 text-rose-900'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span className="leading-relaxed">{activeMessage}</span>
                          </div>
                          {showAuthDomainHelp && (
                            <div className="pl-5 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(hostName);
                                    setCopiedDomain(true);
                                    window.setTimeout(() => setCopiedDomain(false), 2500);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-900 font-bold text-[10px] inline-flex items-center gap-1 hover:bg-rose-100/60 cursor-pointer"
                                >
                                  {copiedDomain ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedDomain ? 'Copied!' : `Copy "${hostName}"`}</span>
                                </button>
                                <a
                                  href={getFirebaseAuthSettingsUrl()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded-lg bg-rose-900 text-white font-bold text-[10px] inline-flex items-center gap-1 hover:bg-rose-800"
                                >
                                  <span>Open Firebase Auth</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              <p className="text-[10px] text-rose-800/90 leading-snug">
                                If Console edits are locked (Starter Tier), upgrade the project in Google Cloud Console or use the AI Studio live app URL / Export &amp; Merge Snapshot below.
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex items-center gap-2">
                      {cloudStatus.connected ? (
                        <>
                          <button
                            type="button"
                            disabled={cloudStatus.syncing || cloudAuthBusy}
                            onClick={() => void runCloudSync()}
                            className="flex-1 py-2 px-3 rounded-xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${cloudStatus.syncing ? 'animate-spin' : ''}`} />
                            <span>{cloudStatus.syncing ? 'Syncing...' : 'Sync Cloud Now'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={cloudAuthBusy}
                            onClick={() => void handleHeaderCloudSignOut()}
                            className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Disconnect</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={cloudAuthBusy}
                          onClick={() => void handleHeaderCloudSignIn()}
                          className="w-full py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#133829] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>{cloudAuthBusy ? 'Connecting...' : 'Connect Google Cloud Vault'}</span>
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#E2ECE7] space-y-2">
                      <div className="text-[10px] font-black uppercase tracking-wider text-[#5A6F66]">
                        Transfer Data (AI Studio ↔ Vercel)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleHeaderExportSnapshot}
                          className="py-2 px-2.5 rounded-xl bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#192A24] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-[#236B50]" />
                          <span>Export Snapshot</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => headerMergeInputRef.current?.click()}
                          className="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          <span>Merge Snapshot</span>
                        </button>
                      </div>
                      <input
                        ref={headerMergeInputRef}
                        type="file"
                        accept=".json,.enc.json"
                        onChange={handleHeaderMergeSnapshot}
                        className="hidden"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-[#5A6F66]">
                      <span>
                        {cloudStatus.pendingCount > 0 ? `${cloudStatus.pendingCount} pending push` : 'All changes saved'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDataManagementSection('tombstones');
                          setActiveTab('data_management');
                          setCloudPopoverOpen(false);
                        }}
                        className="font-bold text-[#236B50] hover:underline cursor-pointer"
                      >
                        Open Data Vault →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Real-time Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(!notificationsOpen)}
                  className="relative min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl sm:rounded-full bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] transition-colors cursor-pointer flex items-center justify-center"
                  title="Workflow Notifications"
                  aria-label="Workflow Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center animate-pulse shadow-xs">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {/* Notifications Dropdown Popover */}
                {notificationsOpen && (
                  <div className="fixed sm:absolute left-2 right-2 sm:left-auto top-14 sm:top-auto sm:right-0 sm:mt-2 sm:w-96 bg-white rounded-3xl shadow-2xl border border-[#D5E5DE] p-4 z-50 space-y-3 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between pb-2 border-b border-[#E2ECE7]">
                      <div className="flex items-center space-x-2">
                        <Bell className="w-4 h-4 text-[#236B50]" />
                        <h4 className="text-xs font-black uppercase text-[#192A24]">Role Workflow Alerts</h4>
                        {unreadCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            {unreadCount} unread
                          </span>
                        )}
                      </div>
                      <div className="flex items-center space-x-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            className="text-[11px] font-bold text-[#236B50] hover:underline cursor-pointer"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotificationsOpen(false)}
                          className="text-slate-400 hover:text-slate-600 p-1 rounded-full cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-2 divide-y divide-[#F2F7F5]">
                      {relevantNotifications.length === 0 ? (
                        <div className="text-center py-6 text-xs text-[#5A6F66]">
                          No recent workflow notifications.
                        </div>
                      ) : (
                        relevantNotifications.map((notif) => {
                          const targetBooking = notif.bookingId ? bookings.find(b => b.id === notif.bookingId) : null;
                          return (
                            <div 
                              key={notif.id} 
                              className={`pt-2.5 first:pt-0 space-y-1 p-2 rounded-2xl transition-colors ${
                                !notif.isRead ? 'bg-[#EBF5F0]/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-extrabold text-[#192A24] leading-tight">
                                  {notif.title}
                                </span>
                                <span className="text-[10px] text-[#5A6F66] shrink-0 font-medium">
                                  {(notif.timestamp || '').substring(11, 16)}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                                {notif.message}
                              </p>
                              {targetBooking && (
                                <div className="pt-1 flex items-center justify-between">
                                  <span className="text-[10px] font-mono font-semibold text-[#5A6F66]">
                                    {targetBooking.bookingNumber} • {targetBooking.eventDate}
                                  </span>
                                  <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                                    {/* Action button for Francis: Party Ended Confirmation Prompt (only when event date has arrived) */}
                                    {(currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager') &&
                                     !targetBooking.partyEnded &&
                                     targetBooking.status !== 'cancelled' &&
                                     (!targetBooking.eventDate || targetBooking.eventDate <= todayStr) &&
                                     (notif.actionRequired === 'confirm_party_ended' || notif.type === 'party_ended_confirm_prompt' || targetBooking.eventDate <= todayStr) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleConfirmPartyEnded(targetBooking.id);
                                          setNotificationsOpen(false);
                                        }}
                                        className="text-[10px] font-black text-white bg-amber-600 hover:bg-amber-700 px-2.5 py-0.5 rounded-md cursor-pointer transition-colors shadow-xs flex items-center space-x-1"
                                      >
                                        <span>✓ Confirm Party Ended</span>
                                      </button>
                                    )}

                                    {/* Action button for Chef: Kitchen quantities entry */}
                                    {currentUser.role === 'executive_chef' &&
                                     targetBooking.hasFoodFromHotel &&
                                     (notif.actionRequired === 'cost_party_chef' || notif.type === 'chef_action_required' || (targetBooking.partyEnded && !targetBooking.chefApproved)) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setChefUsageModalBooking(targetBooking);
                                          setNotificationsOpen(false);
                                        }}
                                        className="text-[10px] font-black text-amber-950 bg-amber-400 hover:bg-amber-500 px-2.5 py-0.5 rounded-md cursor-pointer transition-colors shadow-xs"
                                      >
                                        🍳 Enter Kitchen Usage
                                      </button>
                                    )}

                                    {/* Action button for Accounts: FIFO Chef-finished food costing OR Hall-Only fixed & additional costing */}
                                    {currentUser.role === 'accounts_executive' && 
                                     targetBooking.hasFoodFromHotel &&
                                     (targetBooking.costingStatus === 'forwarded_to_accounts' || (Boolean(targetBooking.chefApproved) && !targetBooking.arunCostedAt && targetBooking.costingStatus !== 'costed_by_arun' && targetBooking.costingStatus !== 'approved')) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setChefUsageModalBooking(targetBooking);
                                          setNotificationsOpen(false);
                                        }}
                                        className="text-[10px] font-extrabold text-purple-800 bg-purple-100 hover:bg-purple-200 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                                      >
                                        Cost Party Now (FIFO)
                                      </button>
                                    )}

                                    {currentUser.role === 'accounts_executive' &&
                                     !targetBooking.hasFoodFromHotel &&
                                     targetBooking.partyEnded &&
                                     !targetBooking.arunCostedAt &&
                                     targetBooking.costingStatus !== 'costed_by_arun' &&
                                     targetBooking.costingStatus !== 'approved' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setChefUsageModalBooking(targetBooking);
                                          setNotificationsOpen(false);
                                        }}
                                        className="text-[10px] font-extrabold text-teal-900 bg-teal-100 hover:bg-teal-200 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                                      >
                                        Cost Hall-Only Now
                                      </button>
                                    )}

                                    {/* Action button for Francis: Mandatory Balance Settlement (Direct Cash reception, no invoice needed) */}
                                    {(currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager') &&
                                     (notif.actionRequired === 'settle_balance' || notif.type === 'mandatory_settle_balance') && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setQuickCashSettleBooking(targetBooking);
                                          setNotificationsOpen(false);
                                        }}
                                        className="text-[10px] font-black text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-0.5 rounded-md cursor-pointer transition-colors shadow-xs flex items-center space-x-1"
                                      >
                                        <Banknote className="w-3 h-3 stroke-[2.2]" />
                                        <span>Settle by Cash (Must)</span>
                                      </button>
                                    )}

                                    {currentUser.role !== 'general_manager' && (() => {
                                      const isSettled = getBookingPaymentSummary(targetBooking).isBalanceSettled;
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            openA4Modal(targetBooking, isSettled ? undefined : 3);
                                            setNotificationsOpen(false);
                                          }}
                                          className="text-[10px] font-bold text-[#236B50] hover:underline cursor-pointer flex items-center space-x-1"
                                        >
                                          <span>{isSettled ? 'Open BEO' : 'Open FP Sheet'}</span>
                                        </button>
                                      );
                                    })()}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {(currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager') && (
                <button
                  type="button"
                  onClick={handleOpenNewBookingModal}
                  className="hidden sm:flex items-center space-x-1.5 px-4 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] active:scale-98 text-white font-bold text-xs shadow-md shadow-[#236B50]/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
                  <span>New Booking</span>
                </button>
              )}
            </div>
          </header>

          {/* Main Tab Content (bottom clearance on mobile for thumb-zone bar) */}
          <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8">
            {activeTab === 'dashboard' && (
              <Dashboard
                bookings={bookings}
                invoices={invoices}
                ingredients={ingredients}
                recipes={recipes}
                halls={halls}
                currentUser={currentUser}
                marketingReports={marketingReports}
                onNavigate={(tab, meta) => {
                  if (meta?.bookingId) {
                    if (tab === 'a4_sheet') {
                      const b = bookings.find(item => item.id === meta.bookingId);
                      if (b) openA4Modal(b);
                      return;
                    }
                    setInvoiceTargetBookingId(meta.bookingId);
                  }
                  if (meta?.subTab === 'hall_only_costing' || meta?.subTab === 'costing_required') {
                    setCostingSubTabTarget(meta.subTab);
                  } else if (tab !== 'costing' && tab !== 'costing_required') {
                    setCostingSubTabTarget(undefined);
                  }
                  if (meta?.subTab === 'receivables' || meta?.subTab === 'utilization') {
                    setGmOversightSubTab(meta.subTab);
                  }
                  setActiveTab(tab);
                }}
                onOpenBookingModal={handleOpenNewBookingModal}
                onOpenChefUsageModal={(b) => setChefUsageModalBooking(b)}
                onConfirmPartyEnded={handleConfirmPartyEnded}
                onConfirmFnbFinalReadiness={handleConfirmFnbFinalReadiness}
                onSettleCashBalance={(b) => setQuickCashSettleBooking(b)}
                onToggleChecklistItem={handleToggleChecklistItem}
                onAddChecklistItem={handleAddChecklistItem}
                onOpenBoardPack={() => setBoardPackModalOpen(true)}
              />
            )}

            {activeTab === 'gm_pending' && currentUser.role === 'general_manager' && (
              <GmPendingTracker
                bookings={bookings}
                invoices={invoices}
                marketingReports={marketingReports}
                onOpenA4Sheet={(b, page) => openA4Modal(b, page)}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'gm_oversight' && currentUser.role === 'general_manager' && (
              <GmOversightHub
                bookings={bookings}
                halls={halls}
                initialSubTab={gmOversightSubTab}
                onOpenA4Sheet={(b, page) => openA4Modal(b, page)}
                onOpenBoardPack={() => setBoardPackModalOpen(true)}
              />
            )}

            {(activeTab === 'bookings' || activeTab === 'banquet_calendar') && (
              <BookingsManager
                bookings={bookings}
                halls={halls}
                packages={packages}
                recipes={recipes}
                currentUser={currentUser}
                initialSubTab={activeTab === 'banquet_calendar' ? 'availability' : undefined}
                onSaveBooking={handleSaveBooking}
                onUpdateBooking={handleUpdateBooking}
                onDeleteBooking={handleDeleteBooking}
                onOpenChefUsageModal={(b) => setChefUsageModalBooking(b)}
                onNavigateToInvoice={handleNavigateToInvoice}
                onOpenA4Sheet={(b, page) => openA4Modal(b, page)}
                bookingModalOpen={bookingModalOpen}
                setBookingModalOpen={setBookingModalOpen}
                createBookingTrigger={createBookingTrigger}
                onConsumeCreateTrigger={() => setCreateBookingTrigger(false)}
                editBookingTrigger={editBookingTrigger}
                onConsumeEditTrigger={() => setEditBookingTrigger(null)}
              />
            )}

            {activeTab === 'marketing' && (
              <MarketingManager
                key="marketing_kpi_roas"
                marketingReports={marketingReports}
                bookings={bookings}
                banquetLeads={banquetLeads}
                currentUser={currentUser}
                onSaveReport={handleSaveMarketingReport}
                onSaveReportsBatch={handleSaveMarketingReportsBatch}
                onRestoreReports={handleRestoreMarketingReports}
                onBookingCreated={() => {
                  setBookings(AppStorage.getBookings());
                  setBanquetLeads(AppStorage.getBanquetLeads());
                  setNotifications(AppStorage.getNotifications());
                  setAuditLogs(AppStorage.getAuditLogs());
                }}
                defaultSubTab="kpi_roas"
              />
            )}

            {activeTab === 'marketing_kpi' && (
              <MarketingManager
                key="marketing_lead_pipeline"
                marketingReports={marketingReports}
                bookings={bookings}
                banquetLeads={banquetLeads}
                currentUser={currentUser}
                onSaveReport={handleSaveMarketingReport}
                onSaveReportsBatch={handleSaveMarketingReportsBatch}
                onRestoreReports={handleRestoreMarketingReports}
                onBookingCreated={() => {
                  setBookings(AppStorage.getBookings());
                  setBanquetLeads(AppStorage.getBanquetLeads());
                  setNotifications(AppStorage.getNotifications());
                  setAuditLogs(AppStorage.getAuditLogs());
                }}
                defaultSubTab="lead_pipeline"
              />
            )}

            {activeTab === 'guest_retargeting' && (
              <MarketingManager
                key="marketing_guest_retargeting"
                marketingReports={marketingReports}
                bookings={bookings}
                banquetLeads={banquetLeads}
                currentUser={currentUser}
                onSaveReport={handleSaveMarketingReport}
                onSaveReportsBatch={handleSaveMarketingReportsBatch}
                onRestoreReports={handleRestoreMarketingReports}
                onBookingCreated={() => {
                  setBookings(AppStorage.getBookings());
                  setBanquetLeads(AppStorage.getBanquetLeads());
                  setNotifications(AppStorage.getNotifications());
                  setAuditLogs(AppStorage.getAuditLogs());
                }}
                defaultSubTab="guest_retargeting"
              />
            )}

            {(activeTab === 'costing' || activeTab === 'costing_required') && (
              <FoodCostingCalculator
                recipes={recipes}
                ingredients={ingredients}
                bookings={bookings}
                currentUser={currentUser}
                allUsers={allUsers}
                initialSubTab={
                  costingSubTabTarget ||
                  (activeTab === 'costing_required' ? 'costing_required' : undefined)
                }
                onSaveRecipe={handleSaveRecipe}
                onSaveChefUsage={handleSaveChefUsage}
                onSavePartyCosting={handleSavePartyCosting}
                onSaveHallOnlyCosting={handleSaveHallOnlyCosting}
                onOpenA4Sheet={(b, page) => openA4Modal(b, page)}
              />
            )}

            {activeTab === 'room_service' && currentUser.role === 'marketing_executive' && (
              <RoomServiceCostingManager
                ingredients={ingredients}
                currentUser={currentUser}
              />
            )}


            {activeTab === 'invoices' && (
              <InvoiceGenerator
                invoices={invoices}
                bookings={bookings}
                packages={packages}
                recipes={recipes}
                currentUser={currentUser}
                initialSelectedBookingId={invoiceTargetBookingId}
                onSaveInvoice={handleSaveInvoice}
                onUpdatePaymentStatus={handleUpdatePaymentStatus}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsAnalytics
                bookings={bookings}
                invoices={invoices}
                halls={halls}
                currentUser={currentUser}
                marketingReports={marketingReports}
                onSaveMarketingReport={handleSaveMarketingReport}
                onSaveMarketingReportsBatch={handleSaveMarketingReportsBatch}
                onRestoreMarketingReports={handleRestoreMarketingReports}
                onOpenBoardPack={() => setBoardPackModalOpen(true)}
                onNavigateToDataManagement={(section = 'register') => {
                  setDataManagementSection(section);
                  setActiveTab('data_management');
                }}
              />
            )}

            {activeTab === 'data_management' && (
              <DataManagementTab
                key={dataManagementSection}
                currentUser={currentUser}
                halls={halls}
                bookings={bookings}
                marketingReports={marketingReports}
                banquetLeads={banquetLeads}
                ingredients={ingredients}
                recipes={recipes}
                invoices={invoices}
                cloudStatus={cloudStatus}
                onManualCloudSync={runCloudSync}
                onRefreshState={refreshAllState}
                initialSection={dataManagementSection}
              />
            )}

            {activeTab === 'roles_accounts' && (
              <RoleAccountManager
                allUsers={allUsers}
                currentUser={currentUser}
                onRefreshState={refreshAllState}
              />
            )}

            {activeTab === 'backups' && (
              <BackupSecurity
                backups={backups}
                auditLogs={auditLogs}
                allUsers={allUsers}
                currentUser={currentUser}
                bookings={bookings}
                onRefreshState={refreshAllState}
                onOpenPresentationPdf={() => setPresentationModalOpen(true)}
              />
            )}
          </main>
        </div>
      </div>

      {/* Official 2-Page A4 BEO Sheet Modal */}
      {a4ModalBooking && (
        <BanquetPartyA4Sheet
          booking={a4ModalBooking}
          packages={packages}
          recipes={recipes}
          ingredients={ingredients}
          currentUser={currentUser}
          initialPage={a4InitialPage}
          onClose={() => {
            setA4ModalBooking(null);
            setA4InitialPage(undefined);
          }}
          onOpenChefUsageModal={(b) => setChefUsageModalBooking(b)}
          onUpdateBooking={(b) => {
            handleUpdateBooking(b);
            setA4ModalBooking(b);
          }}
          onEditBooking={(b) => {
            setA4ModalBooking(null);
            setA4InitialPage(undefined);
            setEditBookingTrigger(b);
            setActiveTab('bookings');
          }}
        />
      )}

      {/* Standalone Chef & Accounts Costing Modal */}
      {chefUsageModalBooking && (
        <ChefUsageModal
          booking={chefUsageModalBooking}
          recipes={recipes}
          ingredients={ingredients}
          currentUser={currentUser}
          allUsers={allUsers}
          onClose={() => setChefUsageModalBooking(null)}
          onSave={handleSaveChefUsage}
          onSaveCosting={handleSavePartyCosting}
          onSaveHallOnlyCosting={handleSaveHallOnlyCosting}
          onOpenA4Sheet={(b) => openA4Modal(b)}
        />
      )}

      {/* Quick Cash Balance Settlement Modal for Francis */}
      {quickCashSettleBooking && (
        <QuickCashSettlementModal
          isOpen={!!quickCashSettleBooking}
          booking={quickCashSettleBooking}
          currentUser={currentUser}
          onClose={() => setQuickCashSettleBooking(null)}
          onSettled={handleCashBalanceSettled}
        />
      )}

      {/* System Features & Workflows Presentation PDF Modal */}
      <SystemPresentationPdfModal
        isOpen={presentationModalOpen}
        onClose={() => setPresentationModalOpen(false)}
        currentUser={currentUser}
        bookings={bookings}
      />

      {/* GM Executive Monthly Board Pack PDF Modal */}
      <GmBoardPackPdfModal
        isOpen={boardPackModalOpen}
        onClose={() => setBoardPackModalOpen(false)}
        bookings={bookings}
        halls={halls}
        marketingReports={marketingReports}
        currentUser={currentUser}
      />
    </div>
    </ErrorBoundary>
  );
}
