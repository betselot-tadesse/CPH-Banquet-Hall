import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Clock,
  DollarSign,
  FileText,
  Search,
  CheckCircle2,
  TrendingUp,
  Users,
  Calendar,
  ArrowUpRight,
} from 'lucide-react';
import { BookingEvent, BanquetHall } from '../types';
import {
  calculateEventFinancials,
  formatCurrency,
  formatPercent,
  getBookingPaymentSummary,
  getDaysUntilEvent,
  getDefaultHallHoursForTimeSlot,
  getLiveTodayInfo,
  isPartyConfirmedEnded,
} from '../utils/costCalculations';

interface GmOversightHubProps {
  bookings: BookingEvent[];
  halls: BanquetHall[];
  initialSubTab?: 'receivables' | 'utilization';
  onOpenA4Sheet: (booking: BookingEvent, page?: 1 | 2 | 3) => void;
  onOpenBoardPack?: () => void;
}

type AgingBucket = 'all_unpaid' | 'post_event_overdue' | 'critical_8plus' | 'due_today' | 'upcoming_due';
type UtilizationPeriod = 'current_month' | 'year_2026' | 'year_2025' | 'all_time';

interface ReceivableRow {
  booking: BookingEvent;
  totalBill: number;
  totalPaid: number;
  balanceDue: number;
  daysUntil: number;
  daysOverdue: number;
  bucket: 'due_today' | 'overdue_1_7' | 'overdue_8_plus' | 'upcoming';
  hasEnded: boolean;
  isPostEventOverdue: boolean;
}

export const GmOversightHub: React.FC<GmOversightHubProps> = ({
  bookings,
  halls,
  initialSubTab = 'receivables',
  onOpenA4Sheet,
  onOpenBoardPack,
}) => {
  const { todayStr, currentMonthStr, currentMonthLabel, daysInCurrentMonth } = getLiveTodayInfo();
  const [subTab, setSubTab] = useState<'receivables' | 'utilization'>(initialSubTab);

  // Receivables filters
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all_unpaid');
  const [hallFilter, setHallFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Utilization period
  const [utilPeriod, setUtilPeriod] = useState<UtilizationPeriod>('current_month');

  // =========================================================================
  // 1. RECEIVABLES & OVERDUE COLLECTIONS AGING
  // =========================================================================
  const receivablesData = useMemo(() => {
    const active = bookings.filter((b) => b.status !== 'cancelled');
    let totalAgreedBilled = 0;
    let totalCashCollected = 0;
    const unpaidRows: ReceivableRow[] = [];

    active.forEach((b) => {
      const pay = getBookingPaymentSummary(b);
      totalAgreedBilled += pay.totalBill;
      totalCashCollected += pay.totalPaid;

      if (pay.balanceToPay > 0.01) {
        const daysUntil = getDaysUntilEvent(b.eventDate, todayStr);
        const hasEnded = isPartyConfirmedEnded(b, todayStr);
        const isToday = b.eventDate === todayStr;
        const isPastDate = Boolean(b.eventDate && b.eventDate < todayStr);
        const daysOverdue = Number.isFinite(daysUntil) && daysUntil < 0 ? Math.abs(daysUntil) : 0;

        let bucket: ReceivableRow['bucket'] = 'upcoming';
        if (isToday || (hasEnded && daysOverdue === 0)) {
          bucket = 'due_today';
        } else if (isPastDate || hasEnded) {
          bucket = daysOverdue >= 8 ? 'overdue_8_plus' : 'overdue_1_7';
        }

        const isPostEventOverdue = bucket !== 'upcoming';

        unpaidRows.push({
          booking: b,
          totalBill: pay.totalBill,
          totalPaid: pay.totalPaid,
          balanceDue: pay.balanceToPay,
          daysUntil,
          daysOverdue,
          bucket,
          hasEnded,
          isPostEventOverdue,
        });
      }
    });

    unpaidRows.sort((a, b) => {
      const rank = (r: ReceivableRow) =>
        r.bucket === 'overdue_8_plus' ? 0 : r.bucket === 'overdue_1_7' ? 1 : r.bucket === 'due_today' ? 2 : 3;
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return b.balanceDue - a.balanceDue;
    });

    const dueTodayRows = unpaidRows.filter((r) => r.bucket === 'due_today');
    const overdue1to7Rows = unpaidRows.filter((r) => r.bucket === 'overdue_1_7');
    const overdue8PlusRows = unpaidRows.filter((r) => r.bucket === 'overdue_8_plus');
    const upcomingDueRows = unpaidRows.filter((r) => r.bucket === 'upcoming');

    const sumBal = (list: ReceivableRow[]) => list.reduce((s, r) => s + r.balanceDue, 0);

    return {
      totalAgreedBilled,
      totalCashCollected,
      collectionRatePct: totalAgreedBilled > 0 ? (totalCashCollected / totalAgreedBilled) * 100 : 100,
      totalOutstanding: sumBal(unpaidRows),
      postEventOverdueAmount: sumBal(dueTodayRows) + sumBal(overdue1to7Rows) + sumBal(overdue8PlusRows),
      postEventOverdueCount: dueTodayRows.length + overdue1to7Rows.length + overdue8PlusRows.length,
      dueTodayAmount: sumBal(dueTodayRows),
      dueTodayCount: dueTodayRows.length,
      overdue1to7Amount: sumBal(overdue1to7Rows),
      overdue1to7Count: overdue1to7Rows.length,
      overdue8PlusAmount: sumBal(overdue8PlusRows),
      overdue8PlusCount: overdue8PlusRows.length,
      upcomingAmount: sumBal(upcomingDueRows),
      upcomingCount: upcomingDueRows.length,
      unpaidRows,
    };
  }, [bookings, todayStr]);

  const filteredReceivableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receivablesData.unpaidRows.filter((r) => {
      if (agingFilter === 'post_event_overdue' && !r.isPostEventOverdue) return false;
      if (agingFilter === 'critical_8plus' && r.bucket !== 'overdue_8_plus') return false;
      if (agingFilter === 'due_today' && r.bucket !== 'due_today') return false;
      if (agingFilter === 'upcoming_due' && r.bucket !== 'upcoming') return false;
      if (hallFilter !== 'all' && r.booking.hallId !== hallFilter && r.booking.hallName !== hallFilter) return false;
      if (q) {
        const matches =
          r.booking.clientName.toLowerCase().includes(q) ||
          r.booking.bookingNumber.toLowerCase().includes(q) ||
          r.booking.hallName.toLowerCase().includes(q) ||
          (r.booking.clientPhone || '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [receivablesData.unpaidRows, agingFilter, hallFilter, searchQuery]);

  // =========================================================================
  // 2. HALL UTILIZATION & SLOT YIELD ANALYTICS
  // =========================================================================
  const utilizationData = useMemo(() => {
    const scopedBookings = bookings.filter((b) => {
      if (b.status === 'cancelled') return false;
      const d = b.eventDate || '';
      if (utilPeriod === 'current_month') return d.startsWith(currentMonthStr);
      if (utilPeriod === 'year_2026') return d.startsWith('2026-');
      if (utilPeriod === 'year_2025') return d.startsWith('2025-');
      return true;
    });

    // Total slot capacity per hall in the chosen window (2 primary slots/day: Morning + Evening)
    const availableDays =
      utilPeriod === 'current_month'
        ? daysInCurrentMonth
        : utilPeriod === 'year_2026' || utilPeriod === 'year_2025'
        ? 365
        : Math.max(
            daysInCurrentMonth,
            new Set(scopedBookings.map((b) => (b.eventDate || '').slice(0, 7)).filter(Boolean)).size * 30
          );
    const totalAvailableSlotsPerHall = Math.max(2, availableDays * 2);

    const hallList =
      halls.length > 0
        ? halls
        : [
            { id: 'hall_first_floor_big', name: 'First Floor Big Hall' } as BanquetHall,
            { id: 'hall_suite_room', name: 'Suite room Hall' } as BanquetHall,
          ];

    const hallMetrics = hallList.map((hall) => {
      const hallBookings = scopedBookings.filter(
        (b) => b.hallId === hall.id || b.hallName.toLowerCase() === hall.name.toLowerCase()
      );
      let hoursBooked = 0;
      let totalRevenue = 0;
      let totalNetProfit = 0;
      let totalGuests = 0;
      let slotsConsumed = 0;
      let cateredCount = 0;
      let hallOnlyCount = 0;

      const slotMap = {
        morning: { label: 'Morning (9 AM – 2 PM · 5h)', count: 0, hours: 0, revenue: 0, profit: 0 },
        evening: { label: 'Evening (6 PM – 12 AM · 6h)', count: 0, hours: 0, revenue: 0, profit: 0 },
        full_day: { label: 'Full Day (9 AM – 12 AM · 15h)', count: 0, hours: 0, revenue: 0, profit: 0 },
      };

      hallBookings.forEach((b) => {
        const fin = calculateEventFinancials(b);
        const hrs = b.bookingHours && b.bookingHours > 0 ? b.bookingHours : getDefaultHallHoursForTimeSlot(b.timeSlot);
        const slot = b.timeSlot === 'morning' || b.timeSlot === 'full_day' ? b.timeSlot : 'evening';

        hoursBooked += hrs;
        totalRevenue += fin.subtotalRevenue;
        totalNetProfit += fin.netGrossProfit;
        totalGuests += b.guestCount || 0;
        slotsConsumed += slot === 'full_day' ? 2 : 1;
        if (b.hasFoodFromHotel) cateredCount += 1;
        else hallOnlyCount += 1;

        slotMap[slot].count += 1;
        slotMap[slot].hours += hrs;
        slotMap[slot].revenue += fin.subtotalRevenue;
        slotMap[slot].profit += fin.netGrossProfit;
      });

      const occupancyPct = Math.min(100, (slotsConsumed / totalAvailableSlotsPerHall) * 100);
      const revPerHour = hoursBooked > 0 ? totalRevenue / hoursBooked : 0;
      const profitPerHour = hoursBooked > 0 ? totalNetProfit / hoursBooked : 0;
      const marginPct = totalRevenue > 0 ? (totalNetProfit / totalRevenue) * 100 : 0;

      return {
        hall,
        eventCount: hallBookings.length,
        cateredCount,
        hallOnlyCount,
        totalGuests,
        avgGuests: hallBookings.length > 0 ? Math.round(totalGuests / hallBookings.length) : 0,
        hoursBooked,
        slotsConsumed,
        totalAvailableSlotsPerHall,
        occupancyPct,
        totalRevenue,
        totalNetProfit,
        marginPct,
        revPerHour,
        profitPerHour,
        slots: slotMap,
      };
    });

    const combinedHours = hallMetrics.reduce((s, h) => s + h.hoursBooked, 0);
    const combinedRevenue = hallMetrics.reduce((s, h) => s + h.totalRevenue, 0);
    const combinedProfit = hallMetrics.reduce((s, h) => s + h.totalNetProfit, 0);
    const combinedEvents = hallMetrics.reduce((s, h) => s + h.eventCount, 0);

    return {
      scopedCount: scopedBookings.length,
      availableDays,
      totalAvailableSlotsPerHall,
      hallMetrics,
      combinedHours,
      combinedRevenue,
      combinedProfit,
      combinedEvents,
      combinedRevPerHour: combinedHours > 0 ? combinedRevenue / combinedHours : 0,
      combinedProfitPerHour: combinedHours > 0 ? combinedProfit / combinedHours : 0,
    };
  }, [bookings, halls, utilPeriod, currentMonthStr, daysInCurrentMonth]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#236B50] via-[#1E5D46] to-[#153F30] text-white rounded-3xl p-5 sm:p-7 shadow-lg shadow-[#236B50]/15 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2 text-emerald-200 text-xs font-bold uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5" />
            <span>Crystal Plaza Banquets · General Manager Oversight</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold font-['Plus_Jakarta_Sans'] tracking-tight">
            {subTab === 'receivables'
              ? 'Receivables & Overdue Collections Aging'
              : 'Hall Utilization & Time-Slot Yield Analytics'}
          </h1>
          <p className="text-xs text-emerald-100/90 max-w-2xl">
            {subTab === 'receivables'
              ? 'Live breakdown of post-event overdue balances, due-today settlements, and pre-event receivables by hall and supervisor.'
              : 'Track hall occupancy, booked hours, catered vs. hall-only mix, and profit-per-hour yield across First Floor Big Hall and Suite Room Hall.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
          {onOpenBoardPack && (
            <button
              type="button"
              onClick={onOpenBoardPack}
              className="px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-amber-950 font-black text-xs shadow-sm transition-colors flex items-center space-x-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>Executive Board Pack PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tab Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-white p-1.5 rounded-2xl border border-[#D5E5DE] shadow-xs inline-flex gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('receivables')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer whitespace-nowrap ${
              subTab === 'receivables'
                ? 'bg-[#236B50] text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>Receivables Aging</span>
            {receivablesData.postEventOverdueCount > 0 && (
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                  subTab === 'receivables'
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-rose-100 text-rose-800 border border-rose-200'
                }`}
              >
                {receivablesData.postEventOverdueCount} overdue
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('utilization')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer whitespace-nowrap ${
              subTab === 'utilization'
                ? 'bg-[#236B50] text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>Hall Utilization &amp; Slot Yield</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          VIEW 1: RECEIVABLES & OVERDUE COLLECTIONS AGING
          ===================================================================== */}
      {subTab === 'receivables' && (
        <div className="space-y-6">
          {/* Aging Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-rose-200 rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-rose-700">
                <span>Post-Event Overdue</span>
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-black text-rose-800 font-mono tabular-nums">
                {formatCurrency(receivablesData.postEventOverdueAmount)}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                {receivablesData.postEventOverdueCount} ended or today&rsquo;s events unpaid
              </div>
            </div>

            <div className="bg-white border border-amber-200 rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-amber-800">
                <span>8+ Days Overdue (Critical)</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-[#192A24] font-mono tabular-nums">
                {formatCurrency(receivablesData.overdue8PlusAmount)}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                {receivablesData.overdue8PlusCount} aged · {receivablesData.overdue1to7Count} within 1–7d ({formatCurrency(receivablesData.overdue1to7Amount)})
              </div>
            </div>

            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#236B50]">
                <span>Total Receivables Open</span>
                <Calendar className="w-4 h-4 text-[#236B50]" />
              </div>
              <div className="text-2xl font-black text-[#192A24] font-mono tabular-nums">
                {formatCurrency(receivablesData.totalOutstanding)}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                Includes {formatCurrency(receivablesData.upcomingAmount)} pre-event ({receivablesData.upcomingCount})
              </div>
            </div>

            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#236B50]">
                <span>Collection Efficiency</span>
                <CheckCircle2 className="w-4 h-4 text-[#236B50]" />
              </div>
              <div className="text-2xl font-black text-[#236B50] font-mono tabular-nums">
                {formatPercent(receivablesData.collectionRatePct)}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                {formatCurrency(receivablesData.totalCashCollected)} collected of {formatCurrency(receivablesData.totalAgreedBilled)}
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white border border-[#E2ECE7] rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all_unpaid' as AgingBucket, label: `All Unpaid (${receivablesData.unpaidRows.length})` },
                  {
                    id: 'post_event_overdue' as AgingBucket,
                    label: `Post-Event Overdue (${receivablesData.postEventOverdueCount})`,
                  },
                  {
                    id: 'critical_8plus' as AgingBucket,
                    label: `8+ Days Overdue (${receivablesData.overdue8PlusCount})`,
                  },
                  { id: 'due_today' as AgingBucket, label: `Due Today (${receivablesData.dueTodayCount})` },
                  { id: 'upcoming_due' as AgingBucket, label: `Upcoming Pre-Event (${receivablesData.upcomingCount})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAgingFilter(opt.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      agingFilter === opt.id
                        ? 'bg-[#236B50] text-white'
                        : 'bg-[#F4F7F5] text-[#3D5A4E] hover:bg-[#E8F5EE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={hallFilter}
                  onChange={(e) => setHallFilter(e.target.value)}
                  aria-label="Filter receivables by banquet hall"
                  className="px-3 py-2 min-h-[40px] rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                >
                  <option value="all">All Banquet Halls</option>
                  {halls.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search client or booking #..."
                    className="w-full sm:w-56 min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-[#D5E5DE] text-xs focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>
              </div>
            </div>

            {filteredReceivableRows.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-dashed border-[#D5E5DE] rounded-2xl bg-[#FAFDFB]">
                <CheckCircle2 className="w-8 h-8 text-[#236B50] mx-auto" />
                <div className="text-sm font-extrabold text-[#192A24]">Zero Unpaid Balances Match This Filter</div>
                <p className="text-xs text-[#5A6F66]">All matching banquet receivables have been collected.</p>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="space-y-3 md:hidden">
                  {filteredReceivableRows.map((row) => (
                    <div
                      key={row.booking.id}
                      className="rounded-2xl border border-[#E2ECE7] p-4 bg-[#FAFDFB] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono font-bold text-[#5A6F66]">
                            {row.booking.bookingNumber} · {row.booking.eventDate}
                          </div>
                          <h3 className="text-sm font-extrabold text-[#192A24]">{row.booking.clientName}</h3>
                          <div className="text-xs text-[#5A6F66]">{row.booking.hallName}</div>
                        </div>
                        <span
                          className={`text-xs font-extrabold whitespace-nowrap ${
                            row.bucket === 'overdue_8_plus'
                              ? 'text-rose-700'
                              : row.bucket === 'overdue_1_7' || row.bucket === 'due_today'
                              ? 'text-amber-700'
                              : 'text-[#236B50]'
                          }`}
                        >
                          {row.bucket === 'overdue_8_plus'
                            ? `${row.daysOverdue}d Overdue`
                            : row.bucket === 'overdue_1_7'
                            ? `${row.daysOverdue}d Overdue`
                            : row.bucket === 'due_today'
                            ? 'Due Today'
                            : Number.isFinite(row.daysUntil)
                            ? `In ${row.daysUntil}d`
                            : 'Scheduled'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2ECE7] text-xs tabular-nums">
                        <div>
                          <span className="text-[11px] text-[#5A6F66] block">Agreed</span>
                          <span className="font-bold text-[#192A24]">{formatCurrency(row.totalBill)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#5A6F66] block">Paid</span>
                          <span className="font-bold text-[#236B50]">{formatCurrency(row.totalPaid)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#5A6F66] block">Balance Due</span>
                          <span className="font-black text-rose-700">{formatCurrency(row.balanceDue)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#E2ECE7]">
                        <span className="text-[11px] text-[#5A6F66]">Owner: F&amp;B Supervisor</span>
                        <button
                          type="button"
                          onClick={() => onOpenA4Sheet(row.booking, 3)}
                          className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#236B50] text-white text-xs font-bold flex items-center space-x-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Inspect FP Sheet</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto border border-[#E2ECE7] rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAF9] text-[#5A6F66] uppercase text-[10px] font-extrabold border-b border-[#E2ECE7]">
                      <tr>
                        <th className="py-3 px-4">Client &amp; Booking</th>
                        <th className="py-3 px-4">Banquet Hall</th>
                        <th className="py-3 px-4">Event Date &amp; Aging</th>
                        <th className="py-3 px-4">Collection Owner</th>
                        <th className="py-3 px-4 text-right">Agreed Bill</th>
                        <th className="py-3 px-4 text-right">Paid</th>
                        <th className="py-3 px-4 text-right">Balance Due</th>
                        <th className="py-3 px-4 text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2ECE7]">
                      {filteredReceivableRows.map((row) => (
                        <tr key={row.booking.id} className="hover:bg-[#FAFDFB] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-[#192A24]">{row.booking.clientName}</div>
                            <div className="text-[11px] font-mono text-[#5A6F66]">
                              {row.booking.bookingNumber}
                              {row.booking.isTentative ? ' · Tentative Hold' : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#3D5A4E] font-semibold">
                            {row.booking.hallName}
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            <div className="font-mono font-bold text-[#192A24]">{row.booking.eventDate}</div>
                            <div
                              className={`text-[11px] font-bold ${
                                row.bucket === 'overdue_8_plus'
                                  ? 'text-rose-700'
                                  : row.bucket === 'overdue_1_7' || row.bucket === 'due_today'
                                  ? 'text-amber-700'
                                  : 'text-[#236B50]'
                              }`}
                            >
                              {row.bucket === 'overdue_8_plus'
                                ? `${row.daysOverdue} days overdue (Critical)`
                                : row.bucket === 'overdue_1_7'
                                ? `${row.daysOverdue} days overdue`
                                : row.bucket === 'due_today'
                                ? 'Due today'
                                : Number.isFinite(row.daysUntil)
                                ? `Upcoming in ${row.daysUntil} days`
                                : 'Scheduled'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#3D5A4E]">
                            <div>F&amp;B Supervisor</div>
                            <div className="text-[11px] text-[#5A6F66]">
                              {row.hasEnded ? 'Party Ended · Cash Due' : 'Pre-event collection'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#192A24]">
                            {formatCurrency(row.totalBill)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#236B50] font-bold">
                            {formatCurrency(row.totalPaid)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-black text-rose-700">
                            {formatCurrency(row.balanceDue)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenA4Sheet(row.booking, 3)}
                              className="px-3 py-1.5 rounded-lg bg-[#E8F5EE] hover:bg-[#D5ECE0] text-[#1C5740] font-bold text-xs inline-flex items-center space-x-1 cursor-pointer whitespace-nowrap"
                            >
                              <span>FP Sheet</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 2: HALL UTILIZATION & SLOT YIELD ANALYTICS
          ===================================================================== */}
      {subTab === 'utilization' && (
        <div className="space-y-6">
          {/* Period Filter Bar */}
          <div className="bg-white border border-[#E2ECE7] rounded-3xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#192A24]">
                Hall Occupancy, Hours Booked &amp; Profit-per-Hour Yield
              </h2>
              <p className="text-xs text-[#5A6F66] tabular-nums">
                Comparing {utilizationData.scopedCount} active events across {utilizationData.availableDays}-day capacity window (2 primary slots/day per hall).
              </p>
            </div>
            <div className="bg-[#EBF3EF] p-1 rounded-2xl border border-[#D5E5DE] flex flex-wrap gap-1 text-xs font-semibold">
              {[
                { id: 'current_month' as UtilizationPeriod, label: currentMonthLabel },
                { id: 'year_2026' as UtilizationPeriod, label: 'FY 2026' },
                { id: 'year_2025' as UtilizationPeriod, label: 'FY 2025' },
                { id: 'all_time' as UtilizationPeriod, label: 'All Recorded' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setUtilPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    utilPeriod === p.id
                      ? 'bg-[#236B50] text-white font-bold shadow-xs'
                      : 'text-[#3D5A4E] hover:text-[#192A24]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Combined Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1">
              <span className="text-xs font-bold text-[#5A6F66]">Total Hall Hours Booked</span>
              <div className="text-2xl font-black text-[#192A24] font-mono tabular-nums">
                {utilizationData.combinedHours} hrs
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                Across {utilizationData.combinedEvents} confirmed events
              </div>
            </div>

            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1">
              <span className="text-xs font-bold text-[#5A6F66]">Blended Revenue / Hour</span>
              <div className="text-2xl font-black text-[#236B50] font-mono tabular-nums">
                {formatCurrency(utilizationData.combinedRevPerHour)}/hr
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                Total Revenue: {formatCurrency(utilizationData.combinedRevenue)}
              </div>
            </div>

            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1">
              <span className="text-xs font-bold text-[#5A6F66]">Blended Net Profit / Hour</span>
              <div className="text-2xl font-black text-[#192A24] font-mono tabular-nums">
                {formatCurrency(utilizationData.combinedProfitPerHour)}/hr
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                Net Profit: {formatCurrency(utilizationData.combinedProfit)}
              </div>
            </div>

            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1">
              <span className="text-xs font-bold text-[#5A6F66]">Facility Fixed Rate</span>
              <div className="text-2xl font-black text-[#192A24] font-mono tabular-nums">
                50.00 AED/hr
              </div>
              <div className="text-xs text-[#5A6F66]">Standard hall overhead baseline</div>
            </div>
          </div>

          {/* Per-Hall Comparison Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {utilizationData.hallMetrics.map((m) => (
              <section
                key={m.hall.id}
                className="bg-white border border-[#D5E5DE] rounded-3xl p-5 sm:p-6 shadow-xs space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E2ECE7]">
                  <div>
                    <div className="text-xs font-bold text-[#236B50]">
                      Crystal Plaza Hotel · Cap {m.hall.capacityMin || 20}–{m.hall.capacityMax || 350} guests
                    </div>
                    <h3 className="text-lg font-black text-[#192A24] mt-0.5">{m.hall.name}</h3>
                    <div className="text-xs text-[#5A6F66] tabular-nums mt-0.5">
                      {m.eventCount} events ({m.cateredCount} Catered · {m.hallOnlyCount} Hall Only) · {m.totalGuests.toLocaleString()} guests
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-xs font-bold text-[#5A6F66]">Slot Occupancy</div>
                    <div className="text-xl font-black text-[#236B50] font-mono">
                      {m.occupancyPct.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[#5A6F66]">
                      {m.slotsConsumed} / {m.totalAvailableSlotsPerHall} slots
                    </div>
                  </div>
                </div>

                {/* Occupancy Progress Bar */}
                <div className="space-y-1.5">
                  <div className="w-full h-3 rounded-full bg-neutral-100 border border-neutral-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#236B50] transition-all duration-500"
                      style={{ width: `${Math.max(2, Math.min(100, m.occupancyPct))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-[#5A6F66] tabular-nums">
                    <span>{m.hoursBooked} total booked hours</span>
                    <span>Avg {m.avgGuests} guests / party</span>
                  </div>
                </div>

                {/* Financial Yield Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs tabular-nums">
                  <div className="p-3 rounded-2xl bg-[#FAFDFB] border border-[#E2ECE7]">
                    <span className="text-[11px] text-[#5A6F66] block">Revenue</span>
                    <span className="font-mono font-extrabold text-[#192A24]">{formatCurrency(m.totalRevenue)}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#FAFDFB] border border-[#E2ECE7]">
                    <span className="text-[11px] text-[#5A6F66] block">Net Profit</span>
                    <span className="font-mono font-extrabold text-[#236B50]">{formatCurrency(m.totalNetProfit)}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#FAFDFB] border border-[#E2ECE7]">
                    <span className="text-[11px] text-[#5A6F66] block">Revenue / Hr</span>
                    <span className="font-mono font-extrabold text-[#192A24]">{formatCurrency(m.revPerHour)}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#FAFDFB] border border-[#E2ECE7]">
                    <span className="text-[11px] text-[#5A6F66] block">Profit / Hr</span>
                    <span className="font-mono font-extrabold text-[#236B50]">
                      {formatCurrency(m.profitPerHour)}
                    </span>
                  </div>
                </div>

                {/* Slot Breakdown Table */}
                <div className="overflow-x-auto border border-[#E2ECE7] rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAF9] text-[#5A6F66] uppercase text-[10px] font-extrabold border-b border-[#E2ECE7]">
                      <tr>
                        <th className="py-2.5 px-3">Time Slot</th>
                        <th className="py-2.5 px-3 text-center">Events</th>
                        <th className="py-2.5 px-3 text-right">Hours</th>
                        <th className="py-2.5 px-3 text-right">Revenue</th>
                        <th className="py-2.5 px-3 text-right">Rev / Hr</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2ECE7]">
                      {(['morning', 'evening', 'full_day'] as const).map((slotKey) => {
                        const s = m.slots[slotKey];
                        const slotRevHr = s.hours > 0 ? s.revenue / s.hours : 0;
                        return (
                          <tr key={slotKey} className="hover:bg-[#FAFDFB]">
                            <td className="py-2.5 px-3 font-bold text-[#192A24]">{s.label}</td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold">
                              {s.count}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5A6F66]">
                              {s.hours}h
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#192A24]">
                              {formatCurrency(s.revenue)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#236B50] font-bold">
                              {s.hours > 0 ? formatCurrency(slotRevHr) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
