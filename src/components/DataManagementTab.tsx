import React, { useMemo, useRef, useState } from 'react';
import {
  Database,
  Cloud,
  CloudOff,
  RefreshCw,
  Trash2,
  Plus,
  CheckCircle2,
  AlertCircle,
  Search,
  Calendar,
  TrendingUp,
  FileSpreadsheet,
  Users,
  Receipt,
  UtensilsCrossed,
  ShieldAlert,
  Download,
  Upload,
  RotateCcw,
  History,
  LogOut,
  LogIn,
  Building2,
  GitMerge,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import {
  BanquetHall,
  BanquetLead,
  BookingEvent,
  HotelBranch,
  Invoice,
  MetaAdMonthlyReport,
  RawIngredient,
  RecipeMenuItem,
  TimeSlot,
  UserProfile,
} from '../types';
import { AppStorage } from '../services/storage';
import { CloudSyncStatus, DeletedTombstone, SyncCollectionName } from '../services/firestoreSync';
import {
  formatFirebaseAuthError,
  getCurrentHostname,
  getFirebaseAuthSettingsUrl,
  isUnauthorizedDomainError,
  signInWithGoogleVault,
  signOutGoogleVault,
} from '../firebase';
import {
  calculateEventFinancials,
  formatCurrency,
  getBookingPaymentSummary,
  HALL_FIXED_COST_PER_HOUR,
} from '../utils/costCalculations';

interface DataManagementTabProps {
  currentUser: UserProfile;
  halls: BanquetHall[];
  bookings: BookingEvent[];
  marketingReports: MetaAdMonthlyReport[];
  banquetLeads: BanquetLead[];
  ingredients: RawIngredient[];
  recipes: RecipeMenuItem[];
  invoices: Invoice[];
  cloudStatus: CloudSyncStatus;
  onManualCloudSync: () => Promise<void>;
  onRefreshState: () => void;
  initialSection?: 'register' | 'bookings' | 'meta_reports' | 'other' | 'tombstones';
}

const MONTH_OPTIONS = [
  { num: '01', label: 'January' },
  { num: '02', label: 'February' },
  { num: '03', label: 'March' },
  { num: '04', label: 'April' },
  { num: '05', label: 'May' },
  { num: '06', label: 'June' },
  { num: '07', label: 'July' },
  { num: '08', label: 'August' },
  { num: '09', label: 'September' },
  { num: '10', label: 'October' },
  { num: '11', label: 'November' },
  { num: '12', label: 'December' },
];

const EVENT_TYPE_PRESETS = [
  'Wedding Reception',
  'Birthday Celebration',
  'Engagement Party',
  'Corporate Conference / Gala',
  'Anniversary Dinner',
  'Family Get-Together',
  'Graduation Party',
  'Other (Custom)',
];

export const DataManagementTab: React.FC<DataManagementTabProps> = ({
  currentUser,
  halls,
  bookings,
  marketingReports,
  banquetLeads,
  ingredients,
  recipes,
  invoices,
  cloudStatus,
  onManualCloudSync,
  onRefreshState,
  initialSection = 'register',
}) => {
  const [activeSection, setActiveSection] = useState<
    'register' | 'bookings' | 'meta_reports' | 'other' | 'tombstones'
  >(initialSection);
  const [entryMode, setEntryMode] = useState<'single_party' | 'monthly_summary'>('single_party');
  const [searchTerm, setSearchTerm] = useState('');
  const [bookingFilter, setBookingFilter] = useState<'all' | 'historical' | 'live'>('all');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mergeFileInputRef = useRef<HTMLInputElement | null>(null);

  // =========================================================================
  // FORM A: INDIVIDUAL PRE-SOFTWARE BANQUET SALE
  // =========================================================================
  const [partyDate, setPartyDate] = useState('2026-11-15');
  const [partyBranch, setPartyBranch] = useState<HotelBranch>('CPH1');
  const [partyHallId, setPartyHallId] = useState<string>(halls[0]?.id || 'hall_first_floor_big');
  const [partySlot, setPartySlot] = useState<TimeSlot>('evening');
  const [partyClientName, setPartyClientName] = useState('');
  const [partyClientPhone, setPartyClientPhone] = useState('');
  const [partyEventTypeSelect, setPartyEventTypeSelect] = useState('Wedding Reception');
  const [partyEventTypeCustom, setPartyEventTypeCustom] = useState('');
  const [partyHasFood, setPartyHasFood] = useState(true);
  const [partyGuests, setPartyGuests] = useState('80');
  const [partyGrossSelling, setPartyGrossSelling] = useState('');
  const [partyDirectCost, setPartyDirectCost] = useState('');
  const [partyPaidAmount, setPartyPaidAmount] = useState('');
  const [partyPaymentMode, setPartyPaymentMode] = useState<'Cash' | 'Card' | 'Bank Transfer' | 'Cheque'>('Cash');
  const [partyRefNumber, setPartyRefNumber] = useState('');
  const [partyNotes, setPartyNotes] = useState('');

  // =========================================================================
  // FORM B: PRE-SOFTWARE MONTHLY BANQUET & META SUMMARY
  // =========================================================================
  const [summaryYear, setSummaryYear] = useState('2026');
  const [summaryMonth, setSummaryMonth] = useState('11');
  const [sumGrossSales, setSumGrossSales] = useState('');
  const [sumDirectCost, setSumDirectCost] = useState('');
  const [sumPartiesCount, setSumPartiesCount] = useState('');
  const [sumGuestsCount, setSumGuestsCount] = useState('');
  const [sumAdSpend, setSumAdSpend] = useState('');
  const [sumFbSpend, setSumFbSpend] = useState('');
  const [sumIgSpend, setSumIgSpend] = useState('');
  const [sumWaSpend, setSumWaSpend] = useState('');
  const [sumLeads, setSumLeads] = useState('');
  const [sumImpressions, setSumImpressions] = useState('');
  const [sumClicks, setSumClicks] = useState('');
  const [sumCampaign, setSumCampaign] = useState('');
  const [sumNotes, setSumNotes] = useState('');

  const tombstones = AppStorage.getDeletedTombstones();

  const notify = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    window.setTimeout(() => {
      setStatusBanner((prev) => (prev?.text === text ? null : prev));
    }, 7000);
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogleVault();
      notify('success', 'Connected to Google Cloud Vault. Your registered data now persists across all updates and domains.');
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      notify('error', msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutGoogleVault();
      notify('success', 'Disconnected from Google Cloud Vault. Local records remain preserved on this device.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign out cleanly.';
      notify('error', msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegisterPastParty = (e: React.FormEvent) => {
    e.preventDefault();
    const client = partyClientName.trim();
    const gross = parseFloat(partyGrossSelling) || 0;
    const directCost = parseFloat(partyDirectCost) || 0;
    const guests = Math.max(0, parseInt(partyGuests, 10) || 0);
    const paid = partyPaidAmount.trim() !== '' ? Math.max(0, parseFloat(partyPaidAmount) || 0) : gross;

    if (!client) {
      notify('error', 'Please enter the client or host name for this banquet record.');
      return;
    }
    if (gross <= 0) {
      notify('error', 'Please enter a valid Gross Selling Amount (AED) greater than 0.');
      return;
    }

    const selectedHall = halls.find((h) => h.id === partyHallId) || halls[0];
    const eventType =
      partyEventTypeSelect === 'Other (Custom)'
        ? partyEventTypeCustom.trim() || 'Private Banquet Event'
        : partyEventTypeSelect;

    const nowIso = new Date().toISOString();
    const cleanRef = partyRefNumber.trim() || `CPH-HIST-${partyDate.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
    const newId = `hist_bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const perGuestPrice = partyHasFood && guests > 0 ? parseFloat((gross / guests).toFixed(4)) : 0;
    const bookingHours = partySlot === 'full_day' ? 10 : 6;
    const defaultHallCost = partyHasFood ? 0 : directCost;
    const actualFoodCost = partyHasFood ? directCost : 0;

    const newBooking: BookingEvent = {
      id: newId,
      bookingNumber: cleanRef,
      branch: partyBranch,
      clientName: client,
      clientPhone: partyClientPhone.trim() || 'N/A',
      hallId: selectedHall?.id || 'hall_first_floor_big',
      hallName: selectedHall?.name || 'First Floor Big Hall',
      hallSection: 'Full Banquet Hall',
      hallOffer: partyHasFood ? 'free_with_food' : 'hall_only_full',
      bookingDate: partyDate,
      eventDate: partyDate,
      timeSlot: partySlot,
      bookingHours,
      eventType,
      guestCount: guests,
      status: 'completed',
      hasFoodFromHotel: partyHasFood,
      customRecipeItemIds: [],
      agreementType: partyHasFood ? 'fixed_package' : 'hall_only',
      foodPricePerGuestCharged: perGuestPrice,
      packageFixedPriceCharged: partyHasFood ? gross : 0,
      discountAmount: 0,
      hallRentalCharged: partyHasFood ? 0 : gross,
      hallCostPerHour: partyHasFood ? 0 : HALL_FIXED_COST_PER_HOUR,
      hallDirectCost: defaultHallCost,
      foodCostPerGuestTheoretical: guests > 0 ? parseFloat((actualFoodCost / guests).toFixed(2)) : 0,
      foodCostActualTotal: actualFoodCost,
      beveragePriceCharged: 0,
      beverageCostTotal: 0,
      decorAndAVCharged: 0,
      decorAndAVCost: 0,
      staffingCost: 0,
      extraCharges: 0,
      taxPercent: 0,
      municipalityFeePercent: 0,
      serviceChargePercent: 0,
      depositPaid: paid,
      totalBillPayable: gross,
      balanceToPay: Math.max(0, parseFloat((gross - paid).toFixed(2))),
      finalPaymentConfirmed: paid >= gross - 0.01,
      finalSettledAt: paid >= gross - 0.01 ? nowIso : undefined,
      chefUsageLogged: partyHasFood,
      costingMethod: 'party_batch',
      costingStatus: 'costed_by_arun',
      partyEnded: true,
      partyEndedAt: `${partyDate}T23:00:00.000Z`,
      partyEndedConfirmedBy: currentUser.name,
      chefApproved: partyHasFood,
      arunApproved: true,
      arunCostedAt: nowIso,
      arunCostedBy: currentUser.name,
      arunAccountsNotes: partyNotes.trim() || 'Pre-software manual historical banquet sale entry.',
      specialRequests: partyNotes.trim() || undefined,
      fnbRepresentative: currentUser.name,
      leadSource: 'Pre-Software Historical Register',
      advancePaymentMode: partyPaymentMode,
      isHistoricalManualEntry: true,
      payments:
        paid > 0
          ? [
              {
                id: `pay_hist_${Date.now()}`,
                bookingId: newId,
                date: partyDate,
                amount: paid,
                paymentType: paid >= gross - 0.01 ? 'balance' : 'advance',
                paymentMode: partyPaymentMode,
                receiptNumber: cleanRef,
                receivedBy: currentUser.name,
                notes: 'Manual pre-software historical payment recorded',
                createdAt: nowIso,
              },
            ]
          : [],
      createdAt: nowIso,
    };

    AppStorage.saveBookingRecord(newBooking);
    AppStorage.addAuditLog(
      'Registered Historical Banquet Sale',
      `Registered past banquet "${client}" (${cleanRef}) on ${partyDate}: Gross Sales AED ${gross.toFixed(2)}, Direct Cost AED ${directCost.toFixed(2)}, ${guests} guests.`,
      'Booking',
      currentUser
    );
    onRefreshState();

    setPartyClientName('');
    setPartyClientPhone('');
    setPartyGrossSelling('');
    setPartyDirectCost('');
    setPartyPaidAmount('');
    setPartyRefNumber('');
    setPartyNotes('');
    notify(
      'success',
      `Saved past banquet sale for "${client}" (${partyDate}) — AED ${gross.toLocaleString('en-US', { minimumFractionDigits: 2 })}. Automatically included in Reports & Ledgers.`
    );
  };

  const handleRegisterMonthlySummary = (e: React.FormEvent) => {
    e.preventDefault();
    const yr = summaryYear.trim();
    if (!/^\d{4}$/.test(yr)) {
      notify('error', 'Please enter a valid 4-digit year (e.g. 2025 or 2026).');
      return;
    }

    const monthKey = `${yr}-${summaryMonth}`;
    const monthMeta = MONTH_OPTIONS.find((m) => m.num === summaryMonth);
    const monthLabel = `${monthMeta?.label || summaryMonth} ${yr}`;

    const grossSales = Math.max(0, parseFloat(sumGrossSales) || 0);
    const directCosts = Math.max(0, parseFloat(sumDirectCost) || 0);
    const partiesCount = Math.max(0, parseInt(sumPartiesCount, 10) || 0);
    const guestsCount = Math.max(0, parseInt(sumGuestsCount, 10) || 0);
    const adSpend = Math.max(0, parseFloat(sumAdSpend) || 0);
    const fbSpend = Math.max(0, parseFloat(sumFbSpend) || 0);
    const igSpend = Math.max(0, parseFloat(sumIgSpend) || 0);
    const waSpend = Math.max(0, parseFloat(sumWaSpend) || 0);
    const leads = Math.max(0, parseInt(sumLeads, 10) || 0);
    const impressions = Math.max(0, parseInt(sumImpressions, 10) || 0);
    const clicks = Math.max(0, parseInt(sumClicks, 10) || 0);

    if (grossSales === 0 && adSpend === 0 && leads === 0) {
      notify('error', 'Enter at least Gross Banquet Sales (AED), Meta Ad Spend (AED), or Leads Generated.');
      return;
    }

    const existing = marketingReports.find((r) => r.monthKey === monthKey);
    const cprAED = leads > 0 ? parseFloat((adSpend / leads).toFixed(2)) : 0;
    const ctrPercent = impressions > 0 ? parseFloat(((clicks / impressions) * 100).toFixed(2)) : 0;
    const roasMultiplier = adSpend > 0 ? parseFloat((grossSales / adSpend).toFixed(2)) : 0;

    const report: MetaAdMonthlyReport = {
      id: existing?.id || `meta_rep_${yr}_${summaryMonth}`,
      monthKey,
      monthLabel,
      adSpendAED: adSpend,
      impressions,
      clicks,
      leadsGenerated: leads,
      cprAED,
      ctrPercent,
      roasMultiplier,
      topPerformingCampaign: sumCampaign.trim() || existing?.topPerformingCampaign,
      notes: sumNotes.trim() || existing?.notes || 'Registered manually via Historical Data Management',
      platformBreakdown:
        fbSpend > 0 || igSpend > 0 || waSpend > 0
          ? {
              facebookSpendAED: fbSpend,
              instagramSpendAED: igSpend,
              whatsappSpendAED: waSpend,
            }
          : existing?.platformBreakdown,
      historicalBanquetRevenue: grossSales > 0 ? grossSales : existing?.historicalBanquetRevenue,
      historicalDirectCosts: directCosts > 0 ? directCosts : existing?.historicalDirectCosts,
      historicalPartiesCount: partiesCount > 0 ? partiesCount : existing?.historicalPartiesCount,
      historicalGuestsCount: guestsCount > 0 ? guestsCount : existing?.historicalGuestsCount,
      insertedAt: new Date().toISOString(),
      insertedBy: currentUser.name,
    };

    AppStorage.saveMarketingReport(report);
    AppStorage.addAuditLog(
      'Registered Monthly Banquet & Meta Data',
      `Saved ${monthLabel}: Banquet Sales AED ${grossSales.toFixed(2)}, Direct Cost AED ${directCosts.toFixed(2)}, Meta Spend AED ${adSpend.toFixed(2)}, ${leads} Leads.`,
      'Costing',
      currentUser
    );
    onRefreshState();

    setSumGrossSales('');
    setSumDirectCost('');
    setSumPartiesCount('');
    setSumGuestsCount('');
    setSumAdSpend('');
    setSumFbSpend('');
    setSumIgSpend('');
    setSumWaSpend('');
    setSumLeads('');
    setSumImpressions('');
    setSumClicks('');
    setSumCampaign('');
    setSumNotes('');
    notify('success', `Saved monthly banquet & Meta summary for ${monthLabel}. View it anytime in Reports & Historical Ledger.`);
  };

  const handleLoadExistingMonthIntoForm = (yearStr: string, monthNum: string) => {
    const key = `${yearStr}-${monthNum}`;
    const found = marketingReports.find((r) => r.monthKey === key);
    if (!found) {
      notify('error', `No saved monthly summary exists yet for ${key}. Fill in values below to create it.`);
      return;
    }
    setSumGrossSales(found.historicalBanquetRevenue ? String(found.historicalBanquetRevenue) : '');
    setSumDirectCost(found.historicalDirectCosts ? String(found.historicalDirectCosts) : '');
    setSumPartiesCount(found.historicalPartiesCount ? String(found.historicalPartiesCount) : '');
    setSumGuestsCount(found.historicalGuestsCount ? String(found.historicalGuestsCount) : '');
    setSumAdSpend(found.adSpendAED ? String(found.adSpendAED) : '');
    setSumFbSpend(found.platformBreakdown?.facebookSpendAED ? String(found.platformBreakdown.facebookSpendAED) : '');
    setSumIgSpend(found.platformBreakdown?.instagramSpendAED ? String(found.platformBreakdown.instagramSpendAED) : '');
    setSumWaSpend(found.platformBreakdown?.whatsappSpendAED ? String(found.platformBreakdown.whatsappSpendAED) : '');
    setSumLeads(found.leadsGenerated ? String(found.leadsGenerated) : '');
    setSumImpressions(found.impressions ? String(found.impressions) : '');
    setSumClicks(found.clicks ? String(found.clicks) : '');
    setSumCampaign(found.topPerformingCampaign || '');
    setSumNotes(found.notes || '');
    notify('success', `Loaded existing ${found.monthLabel} figures into the editor.`);
  };

  // =========================================================================
  // MANUAL DELETE HANDLERS (WITH PERMANENT TOMBSTONES)
  // =========================================================================
  const executeManualDelete = (
    collection: SyncCollectionName,
    id: string,
    label: string
  ) => {
    if (collection === 'bookings') {
      AppStorage.deleteBookingRecord(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted Booking', `Deleted booking "${label}" (${id}) via Data Management.`, 'Booking', currentUser);
    } else if (collection === 'marketingReports') {
      AppStorage.deleteMarketingReportRecord(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted Monthly Report', `Deleted monthly ledger "${label}" (${id}) via Data Management.`, 'Costing', currentUser);
    } else if (collection === 'banquetLeads') {
      AppStorage.deleteBanquetLead(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted CRM Lead', `Deleted lead "${label}" (${id}) via Data Management.`, 'Booking', currentUser);
    } else if (collection === 'invoices') {
      AppStorage.deleteInvoiceRecord(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted Invoice', `Deleted invoice "${label}" (${id}) via Data Management.`, 'Invoice', currentUser);
    } else if (collection === 'ingredients') {
      AppStorage.deleteIngredientRecord(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted Ingredient', `Deleted ingredient "${label}" (${id}) via Data Management.`, 'Inventory', currentUser);
    } else if (collection === 'recipes') {
      AppStorage.deleteRecipeRecord(id, currentUser);
      AppStorage.addAuditLog('Manually Deleted Recipe', `Deleted recipe "${label}" (${id}) via Data Management.`, 'Costing', currentUser);
    }
    setConfirmDeleteKey(null);
    onRefreshState();
    notify('success', `"${label}" was permanently deleted by you and marked so website updates will never bring it back.`);
  };

  const handleClearTombstone = (t: DeletedTombstone) => {
    AppStorage.removeDeletionTombstone(t.collectionName, t.recordId);
    onRefreshState();
    notify('success', `Removed deletion block for ${t.collectionName} (${t.recordId}).`);
  };

  const handleExportSnapshot = () => {
    const { blob, filename } = AppStorage.exportEncryptedFile();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', `Downloaded encrypted backup snapshot (${filename}).`);
  };

  const handleImportSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = AppStorage.restoreFromEncryptedJson(text);
      if (res.success) {
        onRefreshState();
        await onManualCloudSync();
        notify('success', res.message);
      } else {
        notify('error', res.message);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to read backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMergeSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = AppStorage.mergeFromEncryptedJson(text);
      if (res.success) {
        onRefreshState();
        await onManualCloudSync();
        notify('success', res.message);
      } else {
        notify('error', res.message);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to merge snapshot file.');
    } finally {
      e.target.value = '';
    }
  };

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...bookings]
      .filter((b) => {
        if (bookingFilter === 'historical' && !b.isHistoricalManualEntry) return false;
        if (bookingFilter === 'live' && b.isHistoricalManualEntry) return false;
        if (!q) return true;
        return (
          b.clientName.toLowerCase().includes(q) ||
          b.bookingNumber.toLowerCase().includes(q) ||
          b.eventDate.toLowerCase().includes(q) ||
          b.hallName.toLowerCase().includes(q) ||
          (b.eventType || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.eventDate || '').localeCompare(a.eventDate || ''));
  }, [bookings, searchTerm, bookingFilter]);

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...marketingReports]
      .filter((r) => {
        if (!q) return true;
        return (
          r.monthLabel.toLowerCase().includes(q) ||
          r.monthKey.toLowerCase().includes(q) ||
          (r.topPerformingCampaign || '').toLowerCase().includes(q) ||
          (r.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || ''));
  }, [marketingReports, searchTerm]);

  const historicalCount = bookings.filter((b) => b.isHistoricalManualEntry).length;

  // Live preview calculations for Monthly Form
  const previewSales = parseFloat(sumGrossSales) || 0;
  const previewCost = parseFloat(sumDirectCost) || 0;
  const previewAd = parseFloat(sumAdSpend) || 0;
  const previewLeads = parseInt(sumLeads, 10) || 0;
  const previewGrossProfit = previewSales - previewCost;
  const previewGrossMargin = previewSales > 0 ? (previewGrossProfit / previewSales) * 100 : 0;
  const previewRoas = previewAd > 0 ? previewSales / previewAd : 0;
  const previewCpr = previewLeads > 0 ? previewAd / previewLeads : 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* ===================================================================
          TOP HERO: CLOUD PERSISTENCE & CONTINUOUS-UPDATE PROTECTION
         =================================================================== */}
      <div className="bg-gradient-to-br from-[#174836] via-[#236B50] to-[#1A523D] rounded-3xl p-5 sm:p-7 text-white shadow-lg border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wide text-emerald-100">
              <Database className="w-3.5 h-3.5 text-amber-300" />
              <span>PERMANENT DATA VAULT &amp; PRE-SOFTWARE REGISTER</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              Data Management &amp; Historical Banquet Register
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              Every record stays safely preserved across website updates until you explicitly delete it here. Register past banquet selling data and Meta Ads reports from before the software, inspect live records, or back up your workspace.
            </p>
          </div>

          {/* Cloud Vault Control Card */}
          <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 min-w-[290px] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {cloudStatus.connected ? (
                  <Cloud className="w-5 h-5 text-emerald-300 shrink-0" />
                ) : (
                  <CloudOff className="w-5 h-5 text-amber-300 shrink-0" />
                )}
                <div>
                  <div className="text-xs font-extrabold text-white">
                    {cloudStatus.connected ? 'Live 2-Way Cloud Sync Active' : 'Local Storage Active (Connect Cloud)'}
                  </div>
                  <div className="text-[11px] text-emerald-100/80 truncate max-w-[200px]">
                    {cloudStatus.connected
                      ? cloudStatus.email || 'Authenticated Google Account'
                      : 'Connect Google to keep data synced across AI Studio & deployed site'}
                  </div>
                </div>
              </div>
              {cloudStatus.syncing && (
                <RefreshCw className="w-4 h-4 text-amber-300 animate-spin shrink-0" />
              )}
            </div>

            {cloudStatus.lastError && (
              <div className="p-2 rounded-xl bg-rose-950/60 border border-rose-400/40 text-[11px] text-rose-100">
                {cloudStatus.lastError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {cloudStatus.connected ? (
                <>
                  <button
                    type="button"
                    disabled={cloudStatus.syncing || authBusy}
                    onClick={() => void onManualCloudSync()}
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-white text-[#1A4D3A] hover:bg-emerald-50 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${cloudStatus.syncing ? 'animate-spin' : ''}`} />
                    <span>{cloudStatus.syncing ? 'Syncing...' : 'Sync Cloud Now'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleSignOut()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title="Disconnect Google Cloud Vault"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-amber-300 hover:bg-amber-200 text-[#133829] text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{authBusy ? 'Connecting...' : 'Connect Google Cloud Vault'}</span>
                </button>
              )}
            </div>

            {!cloudStatus.connected && (
              <div className="pt-2 border-t border-white/15 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportSnapshot}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Snapshot</span>
                </button>
                <button
                  type="button"
                  onClick={() => mergeFileInputRef.current?.click()}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>Merge Snapshot</span>
                </button>
              </div>
            )}

            {cloudStatus.lastSyncedAt && (
              <div className="flex items-center justify-between text-[10px] text-emerald-100/80 tabular-nums">
                <span>
                  {cloudStatus.pendingCount > 0 ? `${cloudStatus.pendingCount} pending sync` : 'Up to date'}
                </span>
                <span>Last sync: {new Date(cloudStatus.lastSyncedAt).toLocaleString()}</span>
              </div>
            )}
            {!cloudStatus.connected && cloudStatus.pendingCount > 0 && (
              <div className="text-[10px] text-amber-200 font-bold">
                {cloudStatus.pendingCount} local change(s) queued — connect Cloud Vault or export snapshot to transfer domains.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent hidden file inputs so Export/Merge work from both hero card and Backup section */}
      <input
        ref={mergeFileInputRef}
        type="file"
        accept=".json,.enc.json"
        onChange={handleMergeSnapshot}
        className="hidden"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.enc.json"
        onChange={handleImportSnapshot}
        className="hidden"
      />

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            {statusBanner.type === 'error' && isUnauthorizedDomainError(statusBanner.text) && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(getCurrentHostname());
                    setCopiedHost(true);
                    window.setTimeout(() => setCopiedHost(false), 2500);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-900 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-100/50"
                >
                  {copiedHost ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedHost ? 'Copied!' : `Copy "${getCurrentHostname()}"`}</span>
                </button>
                <a
                  href={getFirebaseAuthSettingsUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-rose-900 text-white text-[11px] font-bold inline-flex items-center gap-1 hover:bg-rose-800"
                >
                  <span>Open Firebase Auth Settings</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] underline opacity-75 hover:opacity-100 cursor-pointer shrink-0 self-end sm:self-center"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Record Counts Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">Total Bookings</div>
          <div className="text-xl font-black text-[#192A24] tabular-nums mt-0.5">{bookings.length}</div>
          <div className="text-[10px] text-emerald-700 font-semibold">{historicalCount} pre-software manual</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">Monthly Reports</div>
          <div className="text-xl font-black text-[#192A24] tabular-nums mt-0.5">{marketingReports.length}</div>
          <div className="text-[10px] text-[#5A6F66]">Meta + Historical Months</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">CRM Inquiries</div>
          <div className="text-xl font-black text-[#192A24] tabular-nums mt-0.5">{banquetLeads.length}</div>
          <div className="text-[10px] text-[#5A6F66]">Pipeline Leads</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">Invoices</div>
          <div className="text-xl font-black text-[#192A24] tabular-nums mt-0.5">{invoices.length}</div>
          <div className="text-[10px] text-[#5A6F66]">Client Billing Docs</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">Kitchen Catalog</div>
          <div className="text-xl font-black text-[#192A24] tabular-nums mt-0.5">
            {recipes.length} / {ingredients.length}
          </div>
          <div className="text-[10px] text-[#5A6F66]">Recipes / Ingredients</div>
        </div>
        <div className="bg-white rounded-2xl p-3.5 border border-[#E2ECE7] shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#5A6F66]">Manual Deletions</div>
          <div className="text-xl font-black text-amber-800 tabular-nums mt-0.5">{tombstones.length}</div>
          <div className="text-[10px] text-[#5A6F66]">Blocked from re-seeding</div>
        </div>
      </div>

      {/* Section Navigation Bar */}
      <div className="bg-white rounded-2xl p-2 border border-[#E2ECE7] shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'register', label: 'Register Past Banquet & Meta Data', icon: Plus },
            { id: 'bookings', label: `Banquet Sales & Bookings (${bookings.length})`, icon: Calendar },
            { id: 'meta_reports', label: `Monthly Meta & Ledgers (${marketingReports.length})`, icon: FileSpreadsheet },
            { id: 'other', label: 'Leads, Invoices & Kitchen', icon: Users },
            { id: 'tombstones', label: `Deleted Lock & Backups (${tombstones.length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveSection(tab.id as typeof activeSection);
                  setConfirmDeleteKey(null);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#236B50] text-white shadow-xs'
                    : 'text-[#3D5A4E] hover:bg-[#F2F7F5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {(activeSection === 'bookings' || activeSection === 'meta_reports' || activeSection === 'other') && (
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#5A6F66] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search client, month, ref..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] text-xs focus:outline-none focus:ring-2 focus:ring-[#236B50]"
            />
          </div>
        )}
      </div>

      {/* ===================================================================
          SECTION 1: REGISTER PAST BANQUET SELLING & META DATA (PRE-SOFTWARE)
         =================================================================== */}
      {activeSection === 'register' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setEntryMode('single_party')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                entryMode === 'single_party'
                  ? 'bg-white border-[#236B50] ring-2 ring-[#236B50]/20 shadow-sm'
                  : 'bg-white/70 border-[#E2ECE7] hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#236B50] uppercase tracking-wider">Option 1</span>
                <Building2 className="w-4 h-4 text-[#236B50]" />
              </div>
              <div className="text-sm font-extrabold text-[#192A24] mt-1">
                Register Individual Past Banquet Party Sale
              </div>
              <p className="text-[11px] text-[#5A6F66] mt-0.5">
                Log individual parties conducted manually before using this software (client, date, hall, selling AED, food/hall cost, payment collected). Automatically feeds all monthly &amp; yearly reports.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEntryMode('monthly_summary')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                entryMode === 'monthly_summary'
                  ? 'bg-white border-[#236B50] ring-2 ring-[#236B50]/20 shadow-sm'
                  : 'bg-white/70 border-[#E2ECE7] hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#236B50] uppercase tracking-wider">Option 2</span>
                <TrendingUp className="w-4 h-4 text-[#236B50]" />
              </div>
              <div className="text-sm font-extrabold text-[#192A24] mt-1">
                Register Monthly Banquet Totals &amp; Meta Ads Data
              </div>
              <p className="text-[11px] text-[#5A6F66] mt-0.5">
                Log or update an entire month&apos;s pre-software banquet sales, direct kitchen/hall cost, party/guest counts, and Meta Ads spend/leads/clicks/impressions in one step.
              </p>
            </button>
          </div>

          {entryMode === 'single_party' ? (
            <form
              onSubmit={handleRegisterPastParty}
              className="bg-white rounded-3xl p-5 sm:p-7 border border-[#E2ECE7] shadow-sm space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E2ECE7]">
                <div>
                  <h2 className="text-base font-black text-[#192A24]">
                    Register Past Banquet Party Sale (Pre-Software Record)
                  </h2>
                  <p className="text-xs text-[#5A6F66]">
                    Saved as a completed historical party so your Gross Sales, Direct Costs, Margins, and Hall Utilization stay complete from day one.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold self-start">
                  Logged by {currentUser.name}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Event / Party Date *</label>
                  <input
                    type="date"
                    required
                    value={partyDate}
                    onChange={(e) => setPartyDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Branch *</label>
                  <select
                    value={partyBranch}
                    onChange={(e) => setPartyBranch(e.target.value as HotelBranch)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    <option value="CPH1">Crystal Plaza Hotel 1 (CPH1)</option>
                    <option value="CPH2">Crystal Plaza Hotel 2 (CPH2)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Banquet Hall *</label>
                  <select
                    value={partyHallId}
                    onChange={(e) => setPartyHallId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    {halls.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} (Up to {h.capacityMax} Guests · {h.branch})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Time Slot *</label>
                  <select
                    value={partySlot}
                    onChange={(e) => setPartySlot(e.target.value as TimeSlot)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    <option value="evening">Evening Slot</option>
                    <option value="morning">Morning / Afternoon Slot</option>
                    <option value="full_day">Full Day</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Client / Host Name *</label>
                  <input
                    type="text"
                    required
                    value={partyClientName}
                    onChange={(e) => setPartyClientName(e.target.value)}
                    placeholder="e.g. Al Mansoori Wedding"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Client Phone (Optional)</label>
                  <input
                    type="text"
                    value={partyClientPhone}
                    onChange={(e) => setPartyClientPhone(e.target.value)}
                    placeholder="e.g. +971 50 123 4567"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Event Category</label>
                  <select
                    value={partyEventTypeSelect}
                    onChange={(e) => setPartyEventTypeSelect(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    {EVENT_TYPE_PRESETS.map((et) => (
                      <option key={et} value={et}>
                        {et}
                      </option>
                    ))}
                  </select>
                  {partyEventTypeSelect === 'Other (Custom)' && (
                    <input
                      type="text"
                      value={partyEventTypeCustom}
                      onChange={(e) => setPartyEventTypeCustom(e.target.value)}
                      placeholder="Specify custom event type"
                      className="mt-1.5 w-full px-3 py-1.5 rounded-xl border border-[#D5E5DE] bg-white text-xs"
                    />
                  )}
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Booking Type</label>
                  <select
                    value={partyHasFood ? 'with_food' : 'hall_only'}
                    onChange={(e) => setPartyHasFood(e.target.value === 'with_food')}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    <option value="with_food">Hotel Food &amp; Buffet + Free Hall</option>
                    <option value="hall_only">Hall-Only Rental (No Hotel Food)</option>
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#F4F8F6] border border-[#D5E5DE] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="font-extrabold text-[#192A24] block mb-1">
                    Guests Count *{' '}
                    <span className="font-semibold text-[#236B50]">
                      (Up to {halls.find((h) => h.id === partyHallId)?.capacityMax || 150})
                    </span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={partyGuests}
                    onChange={(e) => setPartyGuests(e.target.value)}
                    placeholder="e.g. 80"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-[#192A24] block mb-1">Gross Selling Total (AED) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={partyGrossSelling}
                    onChange={(e) => setPartyGrossSelling(e.target.value)}
                    placeholder="e.g. 12500"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-extrabold text-[#192A24] block mb-1">Direct Food / Hall Cost (AED)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={partyDirectCost}
                    onChange={(e) => setPartyDirectCost(e.target.value)}
                    placeholder="e.g. 3800"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Amount Collected (AED)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={partyPaidAmount}
                    onChange={(e) => setPartyPaidAmount(e.target.value)}
                    placeholder="Defaults to full bill"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Payment Mode</label>
                  <select
                    value={partyPaymentMode}
                    onChange={(e) => setPartyPaymentMode(e.target.value as typeof partyPaymentMode)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Manual Register / Old Receipt #</label>
                  <input
                    type="text"
                    value={partyRefNumber}
                    onChange={(e) => setPartyRefNumber(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-[#192A24] block mb-1">Notes / Menu / Ledger Reference</label>
                  <input
                    type="text"
                    value={partyNotes}
                    onChange={(e) => setPartyNotes(e.target.value)}
                    placeholder="e.g. Recorded from manual register book page 14"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2ECE7]">
                <div className="text-xs text-[#3D5A4E] font-semibold">
                  Estimated Gross Profit:{' '}
                  <strong className="text-[#236B50] font-mono">
                    {formatCurrency((parseFloat(partyGrossSelling) || 0) - (parseFloat(partyDirectCost) || 0))}
                  </strong>
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-2xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Past Banquet Sale</span>
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleRegisterMonthlySummary}
              className="bg-white rounded-3xl p-5 sm:p-7 border border-[#E2ECE7] shadow-sm space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2ECE7]">
                <div>
                  <h2 className="text-base font-black text-[#192A24]">
                    Register Monthly Banquet Totals &amp; Meta Ads Data
                  </h2>
                  <p className="text-xs text-[#5A6F66]">
                    Enter combined historical monthly banquet sales &amp; direct costs alongside Meta Ads spend, leads, impressions, and clicks.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleLoadExistingMonthIntoForm(summaryYear, summaryMonth)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] text-xs font-bold border border-[#C5E5D5] cursor-pointer self-start"
                >
                  Load Existing {MONTH_OPTIONS.find((m) => m.num === summaryMonth)?.label} {summaryYear}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Year *</label>
                  <input
                    type="number"
                    min="2020"
                    max="2035"
                    required
                    value={summaryYear}
                    onChange={(e) => setSummaryYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Month *</label>
                  <select
                    value={summaryMonth}
                    onChange={(e) => setSummaryMonth(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#F8FAF9] font-semibold"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.num} value={m.num}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Banquet Parties Count</label>
                  <input
                    type="number"
                    min="0"
                    value={sumPartiesCount}
                    onChange={(e) => setSumPartiesCount(e.target.value)}
                    placeholder="e.g. 9"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Total Banquet Guests</label>
                  <input
                    type="number"
                    min="0"
                    value={sumGuestsCount}
                    onChange={(e) => setSumGuestsCount(e.target.value)}
                    placeholder="e.g. 820"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono"
                  />
                </div>
              </div>

              {/* Banquet Financials */}
              <div className="p-4 rounded-2xl bg-[#F4F8F6] border border-[#D5E5DE] space-y-3">
                <div className="text-xs font-extrabold text-[#236B50]">
                  1. Historical Banquet Selling Totals (Pre-Software Months)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Gross Banquet Sales (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumGrossSales}
                      onChange={(e) => setSumGrossSales(e.target.value)}
                      placeholder="e.g. 68500"
                      className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Direct Kitchen &amp; Hall Cost (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumDirectCost}
                      onChange={(e) => setSumDirectCost(e.target.value)}
                      placeholder="e.g. 21400"
                      className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Meta Ads Figures */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-extrabold text-[#192A24]">
                  2. Meta Ads Performance (Facebook / Instagram / WhatsApp)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Total Meta Ad Spend (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumAdSpend}
                      onChange={(e) => setSumAdSpend(e.target.value)}
                      placeholder="e.g. 4200"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Inquiries / Leads</label>
                    <input
                      type="number"
                      min="0"
                      value={sumLeads}
                      onChange={(e) => setSumLeads(e.target.value)}
                      placeholder="e.g. 115"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Impressions</label>
                    <input
                      type="number"
                      min="0"
                      value={sumImpressions}
                      onChange={(e) => setSumImpressions(e.target.value)}
                      placeholder="e.g. 165000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#192A24] block mb-1">Link Clicks</label>
                    <input
                      type="number"
                      min="0"
                      value={sumClicks}
                      onChange={(e) => setSumClicks(e.target.value)}
                      placeholder="e.g. 4900"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-[#5A6F66] block mb-1">Facebook Spend (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumFbSpend}
                      onChange={(e) => setSumFbSpend(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[#5A6F66] block mb-1">Instagram Spend (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumIgSpend}
                      onChange={(e) => setSumIgSpend(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[#5A6F66] block mb-1">WhatsApp Ads Spend (AED)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={sumWaSpend}
                      onChange={(e) => setSumWaSpend(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Top Performing Meta Campaign</label>
                  <input
                    type="text"
                    value={sumCampaign}
                    onChange={(e) => setSumCampaign(e.target.value)}
                    placeholder="e.g. Sharjah Wedding Buffet — Free Hall Offer"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#192A24] block mb-1">Notes / Historical Reference</label>
                  <input
                    type="text"
                    value={sumNotes}
                    onChange={(e) => setSumNotes(e.target.value)}
                    placeholder="e.g. Verified from pre-software ledger & Meta Business Suite"
                    className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2ECE7]">
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#3D5A4E]">
                  <span>
                    Gross Margin: <strong className="text-[#236B50] font-mono">{formatCurrency(previewGrossProfit)} ({previewGrossMargin.toFixed(1)}%)</strong>
                  </span>
                  <span>
                    ROAS: <strong className="text-amber-800 font-mono">{previewRoas.toFixed(2)}x</strong>
                  </span>
                  <span>
                    CPR: <strong className="font-mono">{formatCurrency(previewCpr)}</strong>
                  </span>
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-2xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Monthly Banquet &amp; Meta Summary</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ===================================================================
          SECTION 2: REGISTERED BOOKINGS & PAST BANQUET SALES
         =================================================================== */}
      {activeSection === 'bookings' && (
        <div className="bg-white rounded-3xl border border-[#E2ECE7] shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E2ECE7] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#192A24]">
                Registered Banquet Bookings &amp; Pre-Software Sales
              </h2>
              <p className="text-xs text-[#5A6F66]">
                All records stay permanently stored across updates until manually deleted below.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-[#F4F8F6] p-1 rounded-xl border border-[#D5E5DE] text-xs font-bold">
              {[
                { id: 'all', label: `All (${bookings.length})` },
                { id: 'historical', label: `Pre-Software (${historicalCount})` },
                { id: 'live', label: `Live Software (${bookings.length - historicalCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBookingFilter(f.id as typeof bookingFilter)}
                  className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                    bookingFilter === f.id ? 'bg-white text-[#236B50] shadow-2xs' : 'text-[#5A6F66]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF9] text-[#5A6F66] font-bold uppercase text-[10px] border-b border-[#E2ECE7]">
                <tr>
                  <th className="py-3 px-4">Ref / Client</th>
                  <th className="py-3 px-3">Date &amp; Hall</th>
                  <th className="py-3 px-3">Origin</th>
                  <th className="py-3 px-3 text-right">Guests</th>
                  <th className="py-3 px-3 text-right">Gross Sales</th>
                  <th className="py-3 px-3 text-right">Direct Cost</th>
                  <th className="py-3 px-3 text-right">Collected</th>
                  <th className="py-3 px-4 text-center">Manual Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2ECE7]">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-[#5A6F66]">
                      No banquet booking records match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => {
                    const fin = calculateEventFinancials(b);
                    const pay = getBookingPaymentSummary(b);
                    const rowKey = `booking_${b.id}`;
                    const isConfirming = confirmDeleteKey === rowKey;
                    return (
                      <tr key={b.id} className="hover:bg-[#F8FAF9]">
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-[#192A24]">{b.clientName}</div>
                          <div className="text-[11px] font-mono text-[#5A6F66]">
                            {b.bookingNumber} · {b.eventType || 'Banquet Event'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#192A24]">{b.eventDate}</div>
                          <div className="text-[11px] text-[#5A6F66]">{b.hallName} ({b.branch})</div>
                        </td>
                        <td className="py-3 px-3">
                          {b.isHistoricalManualEntry ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              Pre-Software Manual
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-[#236B50]">
                              Live Booking ({b.status})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">{b.guestCount}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#192A24]">
                          {formatCurrency(fin.subtotalRevenue)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-amber-800">
                          {formatCurrency(fin.totalDirectCosts)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-700">
                          {formatCurrency(pay.totalPaid)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => executeManualDelete('bookings', b.id, `${b.clientName} (${b.eventDate})`)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-extrabold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(rowKey)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================
          SECTION 3: MONTHLY META & HISTORICAL BANQUET SUMMARIES
         =================================================================== */}
      {activeSection === 'meta_reports' && (
        <div className="bg-white rounded-3xl border border-[#E2ECE7] shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E2ECE7] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#192A24]">
                Monthly Meta Ads &amp; Historical Sales Ledgers
              </h2>
              <p className="text-xs text-[#5A6F66]">
                Registered monthly summaries persist indefinitely across website deployments until manually deleted.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveSection('register');
                setEntryMode('monthly_summary');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add / Update Month</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF9] text-[#5A6F66] font-bold uppercase text-[10px] border-b border-[#E2ECE7]">
                <tr>
                  <th className="py-3 px-4">Month</th>
                  <th className="py-3 px-3 text-right">Hist. Banquet Sales</th>
                  <th className="py-3 px-3 text-right">Hist. Direct Cost</th>
                  <th className="py-3 px-3 text-right">Parties / Guests</th>
                  <th className="py-3 px-3 text-right">Meta Spend</th>
                  <th className="py-3 px-3 text-right">Leads</th>
                  <th className="py-3 px-3">Top Campaign</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2ECE7]">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-[#5A6F66]">
                      No monthly reports found.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((r) => {
                    const rowKey = `rep_${r.id}`;
                    const isConfirming = confirmDeleteKey === rowKey;
                    return (
                      <tr key={r.id} className="hover:bg-[#F8FAF9]">
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-[#192A24]">{r.monthLabel}</div>
                          <div className="text-[11px] font-mono text-[#5A6F66]">{r.monthKey}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          {formatCurrency(r.historicalBanquetRevenue || 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-amber-800">
                          {formatCurrency(r.historicalDirectCosts || 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {r.historicalPartiesCount || 0} / {r.historicalGuestsCount || 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#236B50]">
                          {formatCurrency(r.adSpendAED || 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">{r.leadsGenerated || 0}</td>
                        <td className="py-3 px-3 max-w-[200px] truncate text-[#5A6F66]">
                          {r.topPerformingCampaign || r.notes || '—'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => executeManualDelete('marketingReports', r.id, r.monthLabel)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-extrabold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const [y, m] = r.monthKey.split('-');
                                  setSummaryYear(y);
                                  setSummaryMonth(m);
                                  setActiveSection('register');
                                  setEntryMode('monthly_summary');
                                  handleLoadExistingMonthIntoForm(y, m);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] text-[11px] font-bold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(rowKey)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-bold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================
          SECTION 4: CRM LEADS, INVOICES & KITCHEN CATALOG MANAGEMENT
         =================================================================== */}
      {activeSection === 'other' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* CRM Leads */}
          <div className="bg-white rounded-3xl border border-[#E2ECE7] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#E2ECE7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#236B50]" />
                <h3 className="text-sm font-extrabold text-[#192A24]">CRM Inquiry Leads ({banquetLeads.length})</h3>
              </div>
            </div>
            <div className="divide-y divide-[#E2ECE7] max-h-80 overflow-y-auto">
              {banquetLeads
                .filter((l) => !searchTerm.trim() || l.clientName.toLowerCase().includes(searchTerm.toLowerCase()))
                .map((lead) => {
                  const k = `lead_${lead.id}`;
                  return (
                    <div key={lead.id} className="p-3.5 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAF9]">
                      <div className="min-w-0">
                        <div className="font-bold text-[#192A24] truncate">{lead.clientName}</div>
                        <div className="text-[11px] text-[#5A6F66] truncate">
                          {lead.phone} · {lead.stage.replace(/_/g, ' ')} · {lead.estimatedGuests} guests
                        </div>
                      </div>
                      {confirmDeleteKey === k ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => executeManualDelete('banquetLeads', lead.id, lead.clientName)}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(k)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Delete lead"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Invoices */}
          <div className="bg-white rounded-3xl border border-[#E2ECE7] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#E2ECE7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#236B50]" />
                <h3 className="text-sm font-extrabold text-[#192A24]">Client Invoices ({invoices.length})</h3>
              </div>
            </div>
            <div className="divide-y divide-[#E2ECE7] max-h-80 overflow-y-auto">
              {invoices
                .filter((i) => !searchTerm.trim() || i.clientName.toLowerCase().includes(searchTerm.toLowerCase()) || i.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()))
                .map((inv) => {
                  const k = `inv_${inv.id}`;
                  return (
                    <div key={inv.id} className="p-3.5 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAF9]">
                      <div className="min-w-0">
                        <div className="font-bold text-[#192A24] truncate">
                          {inv.invoiceNumber} — {inv.clientName}
                        </div>
                        <div className="text-[11px] text-[#5A6F66] font-mono">
                          {formatCurrency(inv.grandTotal)} · {inv.status}
                        </div>
                      </div>
                      {confirmDeleteKey === k ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => executeManualDelete('invoices', inv.id, inv.invoiceNumber)}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(k)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Delete invoice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Kitchen Recipes & Ingredients */}
          <div className="lg:col-span-2 bg-white rounded-3xl border border-[#E2ECE7] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#E2ECE7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-[#236B50]" />
                <h3 className="text-sm font-extrabold text-[#192A24]">
                  Kitchen Recipes ({recipes.length}) &amp; Ingredients ({ingredients.length})
                </h3>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E2ECE7]">
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E2ECE7]">
                {recipes
                  .filter((r) => !searchTerm.trim() || r.name.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((rec) => {
                    const k = `rec_${rec.id}`;
                    return (
                      <div key={rec.id} className="p-3 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAF9]">
                        <div className="min-w-0">
                          <div className="font-bold text-[#192A24] truncate">{rec.name}</div>
                          <div className="text-[11px] text-[#5A6F66]">{rec.category} · {formatCurrency(rec.totalCostPerPortion)}/portion</div>
                        </div>
                        {confirmDeleteKey === k ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => executeManualDelete('recipes', rec.id, rec.name)}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(k)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[#E2ECE7]">
                {ingredients
                  .filter((i) => !searchTerm.trim() || i.name.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((ing) => {
                    const k = `ing_${ing.id}`;
                    return (
                      <div key={ing.id} className="p-3 flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAF9]">
                        <div className="min-w-0">
                          <div className="font-bold text-[#192A24] truncate">{ing.name}</div>
                          <div className="text-[11px] text-[#5A6F66]">
                            {ing.stockQuantity} {ing.unit} · {formatCurrency(ing.costPerUnit)}/{ing.unit}
                          </div>
                        </div>
                        {confirmDeleteKey === k ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => executeManualDelete('ingredients', ing.id, ing.name)}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(k)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          SECTION 5: PORTABLE BACKUP SNAPSHOTS & DELETION TOMBSTONES
         =================================================================== */}
      {activeSection === 'tombstones' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Backup Export / Merge / Restore */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-[#E2ECE7] shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#192A24]">
                Portable Full Workspace Backup, Merge &amp; Restore
              </h3>
              <p className="text-xs text-[#5A6F66] mt-0.5">
                Transfer records between AI Studio Preview and deployed domains (like Vercel) without losing existing entries. Use <strong>Merge Snapshot</strong> to safely combine newer records from both sites.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExportSnapshot}
                className="px-4 py-2.5 rounded-2xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download Full Backup</span>
              </button>

              <button
                type="button"
                onClick={() => mergeFileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <GitMerge className="w-4 h-4" />
                <span>Merge Backup File (Keep Both)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-2xl bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] border border-[#C5E5D5] text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Restore (Replace All)</span>
              </button>
            </div>
          </div>

          {/* Deletion Tombstones */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-[#E2ECE7] shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <h3 className="text-sm font-extrabold text-[#192A24]">
                Deletion Lock Registry ({tombstones.length})
              </h3>
            </div>
            <p className="text-xs text-[#5A6F66]">
              Records deleted manually are recorded here so software updates or cloud merges never re-create them.
            </p>
            <div className="max-h-60 overflow-y-auto divide-y divide-[#E2ECE7] border border-[#E2ECE7] rounded-2xl">
              {tombstones.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5A6F66]">
                  No records have been manually deleted yet.
                </div>
              ) : (
                tombstones.map((t) => (
                  <div key={t.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#192A24] truncate">
                        {t.collectionName} · <span className="font-mono">{t.recordId}</span>
                      </div>
                      <div className="text-[10px] text-[#5A6F66]">
                        Deleted by {t.deletedBy || 'Staff'} on {new Date(t.deletedAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleClearTombstone(t)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Allow Re-Add</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
