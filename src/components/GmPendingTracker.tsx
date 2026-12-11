import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  ChefHat,
  Calculator,
  Megaphone,
  UserCheck,
  FileText,
  Calendar,
  Building2,
  Users,
  ArrowRight,
  Ban,
  Check,
  CircleDashed,
} from 'lucide-react';
import {
  BookingEvent,
  Invoice,
  MetaAdMonthlyReport,
  BanquetLead,
} from '../types';
import {
  getLiveTodayInfo,
  getDaysUntilEvent,
  getBookingPaymentSummary,
  calculateEventFinancials,
  isPartyConfirmedEnded,
  formatCurrency,
  getDefaultHallHoursForTimeSlot,
} from '../utils/costCalculations';
import { AppStorage } from '../services/storage';

interface GmPendingTrackerProps {
  bookings: BookingEvent[];
  invoices: Invoice[];
  marketingReports: MetaAdMonthlyReport[];
  onOpenA4Sheet: (booking: BookingEvent, page?: 1 | 2 | 3) => void;
  onNavigate: (tab: string) => void;
}

type StepState = 'done' | 'pending' | 'waiting' | 'na' | 'cancelled';

interface RoleStepInfo {
  key: 'booked' | 'finished' | 'payment' | 'chef' | 'accounts';
  label: string;
  owner: string;
  state: StepState;
  detail: string;
}

interface BookingProcedureRow {
  booking: BookingEvent;
  steps: RoleStepInfo[];
  pendingRoles: ('supervisor' | 'chef' | 'accounts')[];
  bottleneckText: string;
  bottleneckOwner: 'Supervisor' | 'Chef' | 'Accounts' | 'Scheduled' | 'Completed' | 'Cancelled';
  isFullyComplete: boolean;
  totalBill: number;
  totalPaid: number;
  balanceToPay: number;
  hours: number;
  completedStepCount: number;
  totalStepCount: number;
}

type FilterView = 'pending' | 'all' | 'completed' | 'upcoming' | 'hall_only' | 'cancelled';
type RoleFilter = 'all' | 'supervisor' | 'chef' | 'accounts';

export const GmPendingTracker: React.FC<GmPendingTrackerProps> = ({
  bookings,
  invoices,
  marketingReports,
  onOpenA4Sheet,
  onNavigate,
}) => {
  const {
    todayStr,
    currentMonthLabel,
    previousMonthStr,
    previousMonthLabel,
    todayDisplayStr,
  } = getLiveTodayInfo();
  const [filterView, setFilterView] = useState<FilterView>('pending');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const banquetLeads: BanquetLead[] = useMemo(() => {
    try {
      return AppStorage.getBanquetLeads();
    } catch {
      return [];
    }
  }, []);

  // Build exact procedure tracking for every single booking
  const procedureRows: BookingProcedureRow[] = useMemo(() => {
    return bookings
      .map((b) => {
        const pay = getBookingPaymentSummary(b);
        const fin = calculateEventFinancials(b);
        const hours =
          b.bookingHours && b.bookingHours > 0
            ? b.bookingHours
            : getDefaultHallHoursForTimeSlot(b.timeSlot);
        const isCancelled = b.status === 'cancelled';
        const hasEnded = isPartyConfirmedEnded(b, todayStr);
        const eventDateArrived = Boolean(b.eventDate && b.eventDate <= todayStr);
        const daysLeft = getDaysUntilEvent(b.eventDate, todayStr);
        const isWithin5Days = Number.isFinite(daysLeft) && daysLeft >= 0 && daysLeft <= 5;
        const hasFood = Boolean(b.hasFoodFromHotel);

        const chefDone =
          !hasFood ||
          b.costingStatus === 'forwarded_to_accounts' ||
          b.costingStatus === 'costed_by_arun' ||
          b.costingStatus === 'approved' ||
          Boolean(b.chefApproved);

        const accountsDone =
          b.costingStatus === 'costed_by_arun' ||
          b.costingStatus === 'approved' ||
          Boolean(b.arunCostedAt) ||
          Boolean(b.postingReportGenerated);

        const pendingRoles: ('supervisor' | 'chef' | 'accounts')[] = [];

        // Step 1: Booking & Pre-Event Prep (F&B Supervisor)
        let step1State: StepState = 'done';
        let step1Detail = b.fnbFinalConfirmed ? 'Final readiness confirmed' : 'Booked & scheduled';
        if (isCancelled) {
          step1State = 'cancelled';
          step1Detail = b.cancellationReason ? `Cancelled: ${b.cancellationReason}` : 'Cancelled';
        } else if (b.isTentative) {
          step1State = 'pending';
          step1Detail = 'Tentative hold · Needs advance confirmation';
          pendingRoles.push('supervisor');
        } else if (!hasEnded && isWithin5Days && !b.fnbFinalConfirmed) {
          step1State = 'pending';
          step1Detail = `Event in ${daysLeft === 0 ? 'today' : `${daysLeft}d`} · Needs F&B final check`;
          pendingRoles.push('supervisor');
        }

        // Step 2: Party Finished Confirmation (F&B Supervisor)
        let step2State: StepState = 'waiting';
        let step2Detail = `Scheduled for ${b.eventDate}`;
        if (isCancelled) {
          step2State = 'cancelled';
          step2Detail = 'Cancelled';
        } else if (hasEnded) {
          step2State = 'done';
          step2Detail = b.partyEndedConfirmedBy
            ? `Confirmed by ${b.partyEndedConfirmedBy}`
            : 'Party concluded';
        } else if (eventDateArrived) {
          step2State = 'pending';
          step2Detail = 'Event date passed · Must mark Party Finished';
          if (!pendingRoles.includes('supervisor')) pendingRoles.push('supervisor');
        } else {
          step2State = 'waiting';
          step2Detail = Number.isFinite(daysLeft)
            ? daysLeft === 1
              ? 'Tomorrow (1 day left)'
              : `Upcoming in ${daysLeft} days`
            : 'Upcoming date';
        }

        // Step 3: Guest Payment / Balance Settled (F&B Supervisor)
        let step3State: StepState = 'waiting';
        let step3Detail = 'Settled';
        if (isCancelled) {
          step3State = 'cancelled';
          step3Detail = 'Cancelled';
        } else if (pay.isBalanceSettled) {
          step3State = 'done';
          step3Detail = `Paid ${formatCurrency(pay.totalPaid)}`;
        } else if (hasEnded || eventDateArrived) {
          step3State = 'pending';
          step3Detail = `Balance due: ${formatCurrency(pay.balanceToPay)}`;
          if (!pendingRoles.includes('supervisor')) pendingRoles.push('supervisor');
        } else {
          step3State = 'waiting';
          step3Detail =
            pay.totalPaid > 0
              ? `Advance ${formatCurrency(pay.totalPaid)} · Bal ${formatCurrency(pay.balanceToPay)}`
              : `Due ${formatCurrency(pay.balanceToPay)}`;
        }

        // Step 4: Kitchen Items Used (Executive Chef)
        let step4State: StepState = 'waiting';
        let step4Detail = 'Waiting for party finish';
        if (isCancelled) {
          step4State = 'cancelled';
          step4Detail = 'Cancelled';
        } else if (!hasFood) {
          step4State = 'na';
          step4Detail = 'Hall Only · Skips Chef';
        } else if (chefDone) {
          step4State = 'done';
          const count = b.chefPartyEntries?.length || 0;
          step4Detail = count > 0 ? `${count} items logged & forwarded` : 'Chef stamped';
        } else if (hasEnded) {
          step4State = 'pending';
          step4Detail = 'Chef must enter items used';
          pendingRoles.push('chef');
        } else {
          step4State = 'waiting';
          step4Detail = 'After party finishes';
        }

        // Step 5: Purchase Costing & GL Posting (Accounts Executive)
        let step5State: StepState = 'waiting';
        let step5Detail = hasFood ? 'Waiting for Chef items' : 'After hall completion (skips Chef)';
        if (isCancelled) {
          step5State = 'cancelled';
          step5Detail = 'Cancelled';
        } else if (accountsDone) {
          step5State = 'done';
          step5Detail = !hasFood
            ? `Hall fixed ${formatCurrency(fin.hallCost)} (${hours}h × 50) + Extras`
            : `Costed ${formatCurrency(fin.foodCost)} + Hall ${formatCurrency(fin.hallCost)}`;
        } else if (!hasFood && hasEnded) {
          step5State = 'pending';
          step5Detail = 'Hall completed · Accounts must put fixed & additional costing';
          pendingRoles.push('accounts');
        } else if (hasFood && chefDone && hasEnded) {
          step5State = 'pending';
          step5Detail = 'Chef finished · Accounts must enter FIFO costing';
          pendingRoles.push('accounts');
        } else if (hasFood && hasEnded) {
          step5State = 'waiting';
          step5Detail = 'Waiting for Chef quantities';
        }

        const steps: RoleStepInfo[] = [
          { key: 'booked', label: 'Booked & Setup', owner: 'Supervisor', state: step1State, detail: step1Detail },
          { key: 'finished', label: 'Party Finished', owner: 'Supervisor', state: step2State, detail: step2Detail },
          { key: 'payment', label: 'Balance Settled', owner: 'Supervisor', state: step3State, detail: step3Detail },
          { key: 'chef', label: 'Items Used', owner: 'Chef', state: step4State, detail: step4Detail },
          { key: 'accounts', label: 'Costing & GL', owner: 'Accounts', state: step5State, detail: step5Detail },
        ];

        const isFullyComplete =
          !isCancelled &&
          hasEnded &&
          pay.isBalanceSettled &&
          chefDone &&
          accountsDone;

        let bottleneckOwner: BookingProcedureRow['bottleneckOwner'] = 'Completed';
        let bottleneckText = 'All steps completed and locked';

        if (isCancelled) {
          bottleneckOwner = 'Cancelled';
          bottleneckText = b.cancellationReason || 'Booking cancelled';
        } else if (pendingRoles.includes('supervisor') && !hasEnded && eventDateArrived) {
          bottleneckOwner = 'Supervisor';
          bottleneckText = 'Supervisor must confirm party finished';
        } else if (pendingRoles.includes('chef')) {
          bottleneckOwner = 'Chef';
          bottleneckText = 'Chef must enter kitchen items used';
        } else if (pendingRoles.includes('accounts')) {
          bottleneckOwner = 'Accounts';
          bottleneckText = !hasFood
            ? 'Accounts must enter hall fixed & additional costing'
            : 'Accounts must enter FIFO purchase costing & GL';
        } else if (pendingRoles.includes('supervisor')) {
          bottleneckOwner = 'Supervisor';
          if (b.isTentative) {
            bottleneckText = 'Supervisor must collect advance to confirm hold';
          } else if (!pay.isBalanceSettled && (hasEnded || eventDateArrived)) {
            bottleneckText = `Supervisor must collect balance (${formatCurrency(pay.balanceToPay)})`;
          } else {
            bottleneckText = 'Supervisor must confirm 5-day event readiness';
          }
        } else if (!hasEnded) {
          bottleneckOwner = 'Scheduled';
          bottleneckText = `Scheduled for ${b.eventDate} · On track`;
        }

        const applicableSteps = steps.filter((s) => s.state !== 'na' && s.state !== 'cancelled');
        const completedStepCount = applicableSteps.filter((s) => s.state === 'done').length;

        return {
          booking: b,
          steps,
          pendingRoles,
          bottleneckText,
          bottleneckOwner,
          isFullyComplete,
          totalBill: pay.totalBill,
          totalPaid: pay.totalPaid,
          balanceToPay: pay.balanceToPay,
          hours,
          completedStepCount,
          totalStepCount: applicableSteps.length || 5,
        };
      })
      .sort((a, b) => {
        // Prioritize bookings with active pending work first, then upcoming, then completed, then cancelled
        const score = (r: BookingProcedureRow) => {
          if (r.pendingRoles.length > 0) return 0;
          if (r.booking.status !== 'cancelled' && !r.isFullyComplete) return 1;
          if (r.isFullyComplete) return 2;
          return 3;
        };
        const sa = score(a);
        const sb = score(b);
        if (sa !== sb) return sa - sb;
        return (b.booking.eventDate || '').localeCompare(a.booking.eventDate || '');
      });
  }, [bookings, todayStr]);

  // Marketing Meta Report Tracking: monthly Meta Ads report is generated after a month closes
  // (e.g. during December, November's report is the active due report)
  const marketingStatus = useMemo(() => {
    const activeMonthsSet = new Set<string>([previousMonthStr]);
    bookings.forEach((b) => {
      if (b.status !== 'cancelled' && b.eventDate && b.eventDate.length >= 7) {
        const mk = b.eventDate.substring(0, 7);
        if (mk <= previousMonthStr) activeMonthsSet.add(mk);
      }
    });

    const reportByMonth = new Map<string, MetaAdMonthlyReport>(
      marketingReports.map((r) => [r.monthKey, r])
    );

    const monthAuditList = Array.from(activeMonthsSet)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 6)
      .map((mk) => {
        const rep = reportByMonth.get(mk);
        const [y, m] = mk.split('-');
        const label =
          rep?.monthLabel ||
          new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
          });
        const bookingCount = bookings.filter(
          (b) => b.status !== 'cancelled' && (b.eventDate || '').startsWith(mk)
        ).length;
        const isGenerated = Boolean(
          rep && ((rep.adSpendAED ?? 0) > 0 || (rep.leadsGenerated ?? 0) > 0 || (rep.campaigns?.length ?? 0) > 0)
        );
        return {
          monthKey: mk,
          label,
          bookingCount,
          isGenerated,
          spend: rep?.adSpendAED ?? 0,
          leads: rep?.leadsGenerated ?? 0,
        };
      });

    const missingMonths = monthAuditList.filter((m) => !m.isGenerated);
    const dueMonthAudit = monthAuditList.find((m) => m.monthKey === previousMonthStr);
    const openLeads = banquetLeads.filter(
      (l) => l.stage !== 'converted_won' && l.stage !== 'lost'
    );
    const urgentLeads = openLeads.filter(
      (l) => l.followUpStatus === 'requires_urgent_call' || l.followUpStatus === 'pending'
    );

    return {
      monthAuditList,
      missingMonths,
      isDueMonthGenerated: Boolean(dueMonthAudit?.isGenerated),
      openLeadsCount: openLeads.length,
      urgentLeadsCount: urgentLeads.length,
    };
  }, [bookings, marketingReports, previousMonthStr, banquetLeads]);

  // Role & Overview KPI Counters
  const counts = useMemo(() => {
    const nonCancelled = procedureRows.filter((r) => r.booking.status !== 'cancelled');
    const pendingRows = procedureRows.filter((r) => r.pendingRoles.length > 0);
    const supervisorPending = procedureRows.filter((r) => r.pendingRoles.includes('supervisor'));
    const chefPending = procedureRows.filter((r) => r.pendingRoles.includes('chef'));
    const accountsPending = procedureRows.filter((r) => r.pendingRoles.includes('accounts'));
    const completedRows = procedureRows.filter((r) => r.isFullyComplete);
    const upcomingRows = procedureRows.filter(
      (r) =>
        r.booking.status !== 'cancelled' &&
        !isPartyConfirmedEnded(r.booking, todayStr) &&
        r.booking.eventDate > todayStr
    );
    const hallOnlyRows = procedureRows.filter(
      (r) => r.booking.status !== 'cancelled' && !r.booking.hasFoodFromHotel
    );
    const cancelledRows = procedureRows.filter((r) => r.booking.status === 'cancelled');

    const totalOutstandingBalance = nonCancelled.reduce((s, r) => s + r.balanceToPay, 0);
    const missingFormalInvoices = nonCancelled.filter(
      (r) => r.booking.hasFoodFromHotel && !invoices.some((i) => i.bookingId === r.booking.id)
    ).length;

    return {
      totalBookings: bookings.length,
      activeTotal: nonCancelled.length,
      pendingCount: pendingRows.length,
      supervisorPendingCount: supervisorPending.length,
      chefPendingCount: chefPending.length,
      accountsPendingCount: accountsPending.length,
      marketingPendingCount: marketingStatus.missingMonths.length,
      completedCount: completedRows.length,
      upcomingCount: upcomingRows.length,
      hallOnlyCount: hallOnlyRows.length,
      cancelledCount: cancelledRows.length,
      totalOutstandingBalance,
      missingFormalInvoices,
    };
  }, [procedureRows, bookings.length, todayStr, invoices, marketingStatus.missingMonths.length]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return procedureRows.filter((r) => {
      if (filterView === 'pending' && r.pendingRoles.length === 0) return false;
      if (filterView === 'completed' && !r.isFullyComplete) return false;
      if (
        filterView === 'upcoming' &&
        (r.booking.status === 'cancelled' ||
          isPartyConfirmedEnded(r.booking, todayStr) ||
          r.booking.eventDate <= todayStr)
      ) {
        return false;
      }
      if (filterView === 'hall_only' && (r.booking.status === 'cancelled' || r.booking.hasFoodFromHotel)) {
        return false;
      }
      if (filterView === 'cancelled' && r.booking.status !== 'cancelled') return false;

      if (roleFilter !== 'all' && !r.pendingRoles.includes(roleFilter)) return false;

      if (q) {
        const hay = `${r.booking.clientName} ${r.booking.bookingNumber} ${r.booking.hallName} ${r.booking.eventDate} ${r.booking.eventType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [procedureRows, filterView, roleFilter, searchQuery, todayStr]);

  const getStepBadgeStyle = (state: StepState) => {
    switch (state) {
      case 'done':
        return 'bg-emerald-50 border-emerald-200 text-[#1D5C45]';
      case 'pending':
        return 'bg-amber-50 border-amber-300 text-amber-950';
      case 'waiting':
        return 'bg-slate-50 border-slate-200 text-slate-600';
      case 'na':
        return 'bg-slate-50 border-slate-200 text-slate-500';
      case 'cancelled':
        return 'bg-rose-50 border-rose-200 text-rose-800';
    }
  };

  const getStepIcon = (state: StepState) => {
    switch (state) {
      case 'done':
        return <Check className="w-3.5 h-3.5 text-[#236B50] shrink-0" />;
      case 'pending':
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
      case 'waiting':
        return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
      case 'na':
        return <CircleDashed className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
      case 'cancelled':
        return <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border border-[#D5E5DE] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#236B50] flex items-center gap-2">
            <span>General Manager Operations &amp; Pending Tracker</span>
            <span aria-hidden="true">·</span>
            <span>Read-Only Supervision</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#192A24] tracking-tight">
            Booking Procedure &amp; Department Accountability
          </h1>
          <p className="text-xs sm:text-sm text-[#4B6359]">
            Track every banquet booking phase from F&amp;B Supervisor booking &amp; completion, to Chef kitchen usage, to Accounts costing, plus Marketing Meta report status as of {todayDisplayStr}.
          </p>
        </div>

        {/* High-Level Booking Totals Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
          <div className="bg-[#F4F8F6] border border-[#D5E5DE] rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#5A6F66]">Total Bookings</div>
            <div className="text-lg font-extrabold text-[#192A24] font-mono tabular-nums mt-0.5">
              {counts.totalBookings}
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-amber-900">Action Pending</div>
            <div className="text-lg font-extrabold text-amber-950 font-mono tabular-nums mt-0.5">
              {counts.pendingCount}
            </div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#1D5C45]">Fully Done</div>
            <div className="text-lg font-extrabold text-[#1D5C45] font-mono tabular-nums mt-0.5">
              {counts.completedCount}
            </div>
          </div>
          <div className="bg-[#F4F8F6] border border-[#D5E5DE] rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#5A6F66]">Balance Due</div>
            <div className="text-sm sm:text-base font-extrabold text-[#192A24] font-mono tabular-nums mt-0.5 whitespace-nowrap">
              {formatCurrency(counts.totalOutstandingBalance)}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Department Role Accountability Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. F&B Supervisor */}
        <button
          type="button"
          onClick={() => {
            setFilterView('pending');
            setRoleFilter(roleFilter === 'supervisor' ? 'all' : 'supervisor');
          }}
          className={`text-left rounded-3xl p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
            roleFilter === 'supervisor'
              ? 'bg-[#EBF5F0] border-[#236B50] ring-1 ring-[#236B50]'
              : 'bg-white border-[#D5E5DE] hover:border-[#236B50]/50'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-800 shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[#192A24]">F&amp;B Supervisor</div>
                <div className="text-xs text-[#5A6F66]">Bookings, Party Finish &amp; Balance</div>
              </div>
            </div>
            <span
              className={`text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg border shrink-0 ${
                counts.supervisorPendingCount > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-emerald-50 text-[#236B50] border-emerald-200'
              }`}
            >
              {counts.supervisorPendingCount} pending
            </span>
          </div>
          <p className="text-xs text-[#3D5A4E] leading-relaxed">
            {counts.supervisorPendingCount > 0
              ? `${counts.supervisorPendingCount} booking(s) need party finish confirmation, readiness check, or unpaid balance collection.`
              : `All ${counts.activeTotal} active bookings are scheduled or confirmed finished cleanly.`}
          </p>
          <div className="text-[11px] font-bold text-[#236B50] flex items-center justify-between pt-2 border-t border-[#E2ECE7]">
            <span>{counts.upcomingCount} upcoming · {counts.hallOnlyCount} hall-only</span>
            <span className="whitespace-nowrap">{roleFilter === 'supervisor' ? 'Clear filter' : 'Filter tasks'}</span>
          </div>
        </button>

        {/* 2. Executive Chef */}
        <button
          type="button"
          onClick={() => {
            setFilterView('pending');
            setRoleFilter(roleFilter === 'chef' ? 'all' : 'chef');
          }}
          className={`text-left rounded-3xl p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
            roleFilter === 'chef'
              ? 'bg-[#EBF5F0] border-[#236B50] ring-1 ring-[#236B50]'
              : 'bg-white border-[#D5E5DE] hover:border-[#236B50]/50'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
                <ChefHat className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[#192A24]">Executive Chef</div>
                <div className="text-xs text-[#5A6F66]">Kitchen Items &amp; Quantities Used</div>
              </div>
            </div>
            <span
              className={`text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg border shrink-0 ${
                counts.chefPendingCount > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-emerald-50 text-[#236B50] border-emerald-200'
              }`}
            >
              {counts.chefPendingCount} pending
            </span>
          </div>
          <p className="text-xs text-[#3D5A4E] leading-relaxed">
            {counts.chefPendingCount > 0
              ? `Chef needs to enter kitchen ingredients used for ${counts.chefPendingCount} finished hotel-food banquet(s).`
              : 'All finished hotel-food bookings have Chef kitchen items logged and stamped.'}
          </p>
          <div className="text-[11px] font-bold text-[#236B50] flex items-center justify-between pt-2 border-t border-[#E2ECE7]">
            <span>Hall-only parties excluded</span>
            <span className="whitespace-nowrap">{roleFilter === 'chef' ? 'Clear filter' : 'Filter tasks'}</span>
          </div>
        </button>

        {/* 3. Accounts Executive */}
        <button
          type="button"
          onClick={() => {
            setFilterView('pending');
            setRoleFilter(roleFilter === 'accounts' ? 'all' : 'accounts');
          }}
          className={`text-left rounded-3xl p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
            roleFilter === 'accounts'
              ? 'bg-[#EBF5F0] border-[#236B50] ring-1 ring-[#236B50]'
              : 'bg-white border-[#D5E5DE] hover:border-[#236B50]/50'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-800 shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[#192A24]">Accounts</div>
                <div className="text-xs text-[#5A6F66]">Purchase Costing &amp; GL Posting</div>
              </div>
            </div>
            <span
              className={`text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg border shrink-0 ${
                counts.accountsPendingCount > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-emerald-50 text-[#236B50] border-emerald-200'
              }`}
            >
              {counts.accountsPendingCount} pending
            </span>
          </div>
          <p className="text-xs text-[#3D5A4E] leading-relaxed">
            {counts.accountsPendingCount > 0
              ? `Accounts needs to enter purchase prices & post GL costing for ${counts.accountsPendingCount} Chef-submitted banquet(s).`
              : 'All Chef-submitted banquets have purchase costing and GL reports completed.'}
          </p>
          <div className="text-[11px] font-bold text-[#236B50] flex items-center justify-between pt-2 border-t border-[#E2ECE7]">
            <span>{counts.missingFormalInvoices > 0 ? `${counts.missingFormalInvoices} without invoice` : 'Invoices synced'}</span>
            <span className="whitespace-nowrap">{roleFilter === 'accounts' ? 'Clear filter' : 'Filter tasks'}</span>
          </div>
        </button>

        {/* 4. Marketing Executive (Meta Reports & Pipeline) */}
        <div className="bg-white rounded-3xl p-5 border border-[#D5E5DE] flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800 shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[#192A24]">Marketing</div>
                <div className="text-xs text-[#5A6F66]">Meta Ads Monthly Reports</div>
              </div>
            </div>
            <span
              className={`text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg border shrink-0 ${
                counts.marketingPendingCount > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-emerald-50 text-[#236B50] border-emerald-200'
              }`}
            >
              {counts.marketingPendingCount > 0 ? `${counts.marketingPendingCount} missing` : 'Generated'}
            </span>
          </div>
          <p className="text-xs text-[#3D5A4E] leading-relaxed">
            {marketingStatus.isDueMonthGenerated && marketingStatus.missingMonths.length === 0
              ? `${previousMonthLabel} Meta report is generated. ${marketingStatus.openLeadsCount} open CRM leads in pipeline.`
              : !marketingStatus.isDueMonthGenerated
              ? `Marketing needs to generate the ${previousMonthLabel} Meta Ads report (${marketingStatus.missingMonths.length} month(s) missing).`
              : `${previousMonthLabel} Meta report is generated; ${marketingStatus.missingMonths.length} earlier active month(s) missing.`}
          </p>
          <div className="text-[11px] font-bold text-[#236B50] flex items-center justify-between pt-2 border-t border-[#E2ECE7]">
            <span>{marketingStatus.openLeadsCount} open leads</span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="hover:underline cursor-pointer whitespace-nowrap"
            >
              Open Reports →
            </button>
          </div>
        </div>
      </section>

      {/* Marketing Monthly Meta Report Status Strip */}
      <section className="bg-white rounded-3xl p-5 border border-[#D5E5DE] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#192A24]">
              Marketing Meta Ads Report Status (Completed &amp; Due Months)
            </h2>
            <p className="text-xs text-[#5A6F66]">
              Shows whether Betselot (Marketing) has generated the monthly Meta Ads spend &amp; leads report after each month closes (currently in {currentMonthLabel}, {previousMonthLabel} is due).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-[#F4F8F6] hover:bg-[#E7F0EC] border border-[#D5E5DE] text-xs font-bold text-[#236B50] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            View Marketing &amp; YoY Reports
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {marketingStatus.monthAuditList.map((m) => (
            <div
              key={m.monthKey}
              className={`rounded-2xl p-3 border text-xs space-y-1.5 ${
                m.isGenerated
                  ? 'bg-[#F6FAF8] border-[#D5E5DE]'
                  : 'bg-amber-50 border-amber-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-extrabold text-[#192A24] truncate">{m.label}</span>
                {m.isGenerated ? (
                  <CheckCircle2 className="w-4 h-4 text-[#236B50] shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
              </div>
              <div className="text-[11px] font-semibold">
                {m.isGenerated ? (
                  <span className="text-[#236B50]">Meta Report Generated</span>
                ) : (
                  <span className="text-amber-900">Pending Meta Report</span>
                )}
              </div>
              <div className="text-[11px] text-[#5A6F66] font-mono tabular-nums">
                {m.isGenerated
                  ? `${m.leads} leads · ${formatCurrency(m.spend)}`
                  : `${m.bookingCount} booking(s) · Needs upload`}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Every Booking Procedure Tracker */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border border-[#D5E5DE] space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[#E2ECE7]">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#192A24]">
              Every Booking Procedure Tracker ({filteredRows.length} of {counts.totalBookings})
            </h2>
            <p className="text-xs text-[#5A6F66]">
              Step-by-step live status for each banquet: Booking &amp; Prep → Party Finished → Balance Settled → Chef Items Used → Accounts Costing.
            </p>
          </div>

          {/* Search Input */}
          <div className="relative w-full xl:w-72">
            <Search className="w-4 h-4 text-[#5A6F66] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guest, booking #, hall..."
              className="w-full pl-9 pr-3 py-2.5 text-xs bg-[#F4F8F6] border border-[#D5E5DE] rounded-xl text-[#192A24] placeholder:text-[#6E8279] focus:outline-none focus:border-[#236B50]"
            />
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F4F8F6] rounded-xl border border-[#D5E5DE] overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'pending', label: `Pending Action (${counts.pendingCount})` },
                { id: 'all', label: `All Bookings (${counts.totalBookings})` },
                { id: 'upcoming', label: `Upcoming (${counts.upcomingCount})` },
                { id: 'completed', label: `Completed (${counts.completedCount})` },
                { id: 'hall_only', label: `Hall Only (${counts.hallOnlyCount})` },
                { id: 'cancelled', label: `Cancelled (${counts.cancelledCount})` },
              ] as { id: FilterView; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterView(tab.id)}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterView === tab.id
                    ? 'bg-[#236B50] text-white'
                    : 'text-[#486356] hover:text-[#192A24]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F4F8F6] rounded-xl border border-[#D5E5DE] overflow-x-auto no-scrollbar self-start lg:self-auto">
            {(
              [
                { id: 'all', label: 'All Roles' },
                { id: 'supervisor', label: `Supervisor (${counts.supervisorPendingCount})` },
                { id: 'chef', label: `Chef (${counts.chefPendingCount})` },
                { id: 'accounts', label: `Accounts (${counts.accountsPendingCount})` },
              ] as { id: RoleFilter; label: string }[]
            ).map((rf) => (
              <button
                key={rf.id}
                type="button"
                onClick={() => setRoleFilter(rf.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  roleFilter === rf.id
                    ? 'bg-[#192A24] text-white'
                    : 'text-[#486356] hover:text-[#192A24]'
                }`}
              >
                {rf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Booking Cards List */}
        {filteredRows.length === 0 ? (
          <div className="rounded-2xl border border-[#D5E5DE] bg-[#F8FAF9] p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[#236B50] mx-auto" />
            <div className="text-sm font-extrabold text-[#192A24]">
              No bookings match this filter
            </div>
            <p className="text-xs text-[#5A6F66]">
              Try switching to &quot;All Bookings&quot; or clearing your role/search filter to view every event.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterView('all');
                setRoleFilter('all');
                setSearchQuery('');
              }}
              className="mt-2 px-4 py-2 rounded-xl bg-[#236B50] text-white text-xs font-bold cursor-pointer hover:bg-[#1C5740] transition-colors"
            >
              Show All {counts.totalBookings} Bookings
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRows.map((row) => {
              const b = row.booking;
              return (
                <article
                  key={b.id}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
                    row.pendingRoles.length > 0
                      ? 'border-amber-300 bg-amber-50/25'
                      : row.isFullyComplete
                      ? 'border-[#C8DFD4] bg-[#F9FCFA]'
                      : 'border-[#D5E5DE] bg-white'
                  }`}
                >
                  {/* Top Summary Row */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6F66]">
                        <span className="font-mono font-bold text-[#192A24]">{b.bookingNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-[#236B50]" />
                          {b.eventDate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-[#236B50]" />
                          {b.hallName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Users className="w-3.5 h-3.5 text-[#236B50]" />
                          {b.guestCount} guests · {row.hours}h
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#192A24]">
                          {b.hasFoodFromHotel ? 'Hotel Food & Hall' : 'Hall Only'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h3 className="text-base font-extrabold text-[#192A24]">
                          {b.clientName}
                        </h3>
                        {b.eventType && (
                          <span className="text-xs text-[#5A6F66]">{b.eventType}</span>
                        )}
                      </div>
                    </div>

                    {/* Bottleneck Notice + Financials + Read-Only View */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <div className="text-xs font-extrabold text-[#192A24]">
                          Bill: {formatCurrency(row.totalBill)}
                        </div>
                        <div className="text-[11px] text-[#5A6F66]">
                          Paid: {formatCurrency(row.totalPaid)}
                          {row.balanceToPay > 0.01 && b.status !== 'cancelled' && (
                            <span className="text-amber-800 font-bold">
                              {' '}
                              · Due: {formatCurrency(row.balanceToPay)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                          row.bottleneckOwner === 'Completed'
                            ? 'bg-emerald-50 border-emerald-200 text-[#1D5C45]'
                            : row.bottleneckOwner === 'Cancelled'
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : row.bottleneckOwner === 'Scheduled'
                            ? 'bg-[#F4F8F6] border-[#D5E5DE] text-[#3D5A4E]'
                            : 'bg-amber-100 border-amber-300 text-amber-950'
                        }`}
                      >
                        {row.bottleneckOwner === 'Completed' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : row.bottleneckOwner === 'Cancelled' ? (
                          <Ban className="w-4 h-4 shrink-0" />
                        ) : row.bottleneckOwner === 'Scheduled' ? (
                          <Clock className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>{row.bottleneckText}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenA4Sheet(b)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F0F7F4] border border-[#C2D8CE] text-[#236B50] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Inspect Sheet</span>
                      </button>
                    </div>
                  </div>

                  {/* 5-Step Procedure Progress Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    {row.steps.map((step, idx) => (
                      <div
                        key={step.key}
                        className={`rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-1 ${getStepBadgeStyle(
                          step.state
                        )}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold truncate">
                            {idx + 1}. {step.label}
                          </span>
                          {getStepIcon(step.state)}
                        </div>
                        <div className="text-[11px] font-medium opacity-90 leading-snug">
                          {step.detail}
                        </div>
                        <div className="text-[10px] font-bold uppercase tracking-wide opacity-75 flex items-center justify-between pt-0.5">
                          <span>{step.owner}</span>
                          <span>
                            {step.state === 'done'
                              ? 'Done'
                              : step.state === 'pending'
                              ? 'Pending'
                              : step.state === 'waiting'
                              ? 'Waiting'
                              : step.state === 'na'
                              ? 'N/A'
                              : 'Cancelled'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
