import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Coins,
  CreditCard,
  ArrowUpRight,
} from 'lucide-react';
import { BookingEvent, MetaAdMonthlyReport, UserProfile } from '../types';
import {
  calculateEventFinancials,
  formatCurrency,
  getBookingPaymentSummary,
  getLiveTodayInfo,
  isPartyConfirmedEnded,
} from '../utils/costCalculations';

interface ExecutiveSummaryWidgetProps {
  bookings: BookingEvent[];
  marketingReports?: MetaAdMonthlyReport[];
  currentUser: UserProfile;
  onNavigate?: (tab: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function isSuiteRoomHall(b: BookingEvent): boolean {
  const id = (b.hallId || '').toLowerCase();
  const label = `${b.hallName || ''} ${b.venueFloor || ''}`.toLowerCase();
  return id === 'hall_suite_room' || label.includes('suite');
}

function formatMonthMeta(monthKey: string, currentMonthStr: string) {
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10) || 2026;
  const idx = Math.max(0, Math.min(11, (parseInt(mStr, 10) || 1) - 1));
  const label = `${MONTH_NAMES[idx]} ${year}`;
  const shortLabel = `${MONTH_SHORT[idx]} ${year}`;
  return {
    monthKey,
    label,
    shortLabel,
    optionLabel: monthKey === currentMonthStr ? `${label} (Current Month)` : label,
  };
}

export const ExecutiveSummaryWidget: React.FC<ExecutiveSummaryWidgetProps> = ({
  bookings,
  marketingReports = [],
  currentUser,
  onNavigate,
}) => {
  const { currentMonthStr, todayStr } = getLiveTodayInfo();
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthStr);

  const monthOptions = useMemo(() => {
    const keys = new Set<string>();
    const [curY, curM] = currentMonthStr.split('-').map(Number);

    // Populate calendar months from Current Month back through Jan 2025
    let y = curY;
    let m = curM;
    while (y > 2025 || (y === 2025 && m >= 1)) {
      keys.add(`${y}-${String(m).padStart(2, '0')}`);
      m -= 1;
      if (m === 0) {
        m = 12;
        y -= 1;
      }
    }

    // Include any extra recorded months from bookings or marketing reports
    bookings.forEach((b) => {
      if (b.eventDate && /^\d{4}-\d{2}/.test(b.eventDate)) {
        keys.add(b.eventDate.slice(0, 7));
      }
    });
    marketingReports.forEach((r) => {
      if (r.monthKey && /^\d{4}-\d{2}$/.test(r.monthKey)) {
        keys.add(r.monthKey);
      }
    });

    return Array.from(keys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => formatMonthMeta(key, currentMonthStr));
  }, [bookings, marketingReports, currentMonthStr]);

  const activeMonthMeta = useMemo(
    () => formatMonthMeta(selectedMonthKey, currentMonthStr),
    [selectedMonthKey, currentMonthStr]
  );

  const isViewingCurrentMonth = selectedMonthKey === currentMonthStr;

  const summary = useMemo(() => {
    const nonCancelled = bookings.filter((b) => b.status !== 'cancelled');

    // 1. Selected Month Revenue & Breakdown across the 2 hotel halls
    const monthBookings = nonCancelled.filter((b) =>
      (b.eventDate || '').startsWith(selectedMonthKey)
    );

    let bigHallMonthlyRev = 0;
    let suiteMonthlyRev = 0;
    let monthGuestTotal = 0;
    let monthCateredCount = 0;
    let monthHallOnlyCount = 0;
    let monthReceivables = 0;
    let monthReceivableCount = 0;

    monthBookings.forEach((b) => {
      const fin = calculateEventFinancials(b);
      const pay = getBookingPaymentSummary(b);
      const rev = fin.subtotalRevenue || pay.totalBill;
      if (isSuiteRoomHall(b)) {
        suiteMonthlyRev += rev;
      } else {
        bigHallMonthlyRev += rev;
      }
      monthGuestTotal += b.guestCount || 0;
      if (b.hasFoodFromHotel) monthCateredCount += 1;
      else monthHallOnlyCount += 1;

      if (!pay.isBalanceSettled && pay.balanceToPay > 0.01) {
        monthReceivables += pay.balanceToPay;
        monthReceivableCount += 1;
      }
    });

    const liveMonthlyRev = bigHallMonthlyRev + suiteMonthlyRev;
    const monthReport = marketingReports.find((r) => r.monthKey === selectedMonthKey);
    const hasLiveBookings = monthBookings.length > 0;
    const totalMonthlyRevenue = hasLiveBookings
      ? liveMonthlyRev
      : monthReport?.historicalBanquetRevenue || 0;
    const monthEventsCount = hasLiveBookings
      ? monthBookings.length
      : monthReport?.historicalPartiesCount || 0;
    const effectiveMonthGuests = hasLiveBookings
      ? monthGuestTotal
      : monthReport?.historicalGuestsCount || 0;

    const bigHallMonthCount = monthBookings.filter((b) => !isSuiteRoomHall(b)).length;
    const suiteMonthCount = monthBookings.filter((b) => isSuiteRoomHall(b)).length;

    // 2. Active Bookings across the 2 hotel halls (used when viewing Current Month)
    const activeBookings = nonCancelled.filter(
      (b) => !isPartyConfirmedEnded(b, todayStr)
    );
    const bigHallActiveCount = activeBookings.filter((b) => !isSuiteRoomHall(b)).length;
    const suiteActiveCount = activeBookings.filter((b) => isSuiteRoomHall(b)).length;
    const activeGuestCount = activeBookings.reduce(
      (sum, b) => sum + (b.guestCount || 0),
      0
    );

    // 3. Total Portfolio Outstanding Receivables across the 2 hotel halls
    let bigHallReceivables = 0;
    let suiteReceivables = 0;
    let receivableCount = 0;

    nonCancelled.forEach((b) => {
      const paySummary = getBookingPaymentSummary(b);
      if (!paySummary.isBalanceSettled && paySummary.balanceToPay > 0.01) {
        receivableCount += 1;
        if (isSuiteRoomHall(b)) {
          suiteReceivables += paySummary.balanceToPay;
        } else {
          bigHallReceivables += paySummary.balanceToPay;
        }
      }
    });

    const totalOutstandingReceivables = bigHallReceivables + suiteReceivables;

    return {
      hasLiveBookings,
      totalMonthlyRevenue,
      monthEventsCount,
      effectiveMonthGuests,
      monthCateredCount,
      monthHallOnlyCount,
      bigHallMonthCount,
      suiteMonthCount,
      bigHallMonthlyRev,
      suiteMonthlyRev,
      monthReceivables,
      monthReceivableCount,
      activeBookingsCount: activeBookings.length,
      bigHallActiveCount,
      suiteActiveCount,
      activeGuestCount,
      totalOutstandingReceivables,
      bigHallReceivables,
      suiteReceivables,
      receivableCount,
    };
  }, [bookings, selectedMonthKey, marketingReports, todayStr]);

  const canOpenBookings = currentUser.role !== 'general_manager' && Boolean(onNavigate);

  return (
    <section
      aria-label="Banquet Executive Summary"
      className="bg-white border border-[#D5E5DE] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#EBF2EE]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#E8F5EE] border border-[#C5E5D5] text-[#236B50] flex items-center justify-center shrink-0">
            <Building2 className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#236B50] truncate">
              Crystal Plaza Hotel &bull; Floor 1 Big Hall &amp; Suite Room Hall
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#192A24] leading-tight">
              Banquet Summary &mdash; {activeMonthMeta.label}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <div className="flex items-center gap-2 bg-[#F4F8F6] px-3 py-1.5 rounded-xl border border-[#D5E5DE]">
            <Calendar className="w-3.5 h-3.5 text-[#236B50] shrink-0" />
            <select
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              aria-label="Choose month for Banquet Summary"
              className="bg-transparent text-xs font-extrabold text-[#192A24] focus:outline-none cursor-pointer pr-1"
            >
              {monthOptions.map((opt) => (
                <option key={opt.monthKey} value={opt.monthKey}>
                  {opt.optionLabel}
                </option>
              ))}
            </select>
          </div>

          {canOpenBookings && (
            <button
              type="button"
              onClick={() => onNavigate?.('bookings')}
              className="px-3.5 py-2 rounded-xl bg-[#F2F7F5] hover:bg-[#E5EFEA] text-[#236B50] text-xs font-bold transition-colors flex items-center space-x-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Manage Bookings</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Total Monthly Revenue */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                {isViewingCurrentMonth ? 'Current' : 'Monthly'} Revenue ({activeMonthMeta.shortLabel})
              </span>
              <div className="text-xl sm:text-2xl font-black text-[#192A24] font-['Plus_Jakarta_Sans'] mt-2 tabular-nums">
                {formatCurrency(summary.totalMonthlyRevenue)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#E8F5EE] text-[#236B50] flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold tabular-nums">
              {summary.monthEventsCount} {summary.monthEventsCount === 1 ? 'event' : 'events'} in {activeMonthMeta.shortLabel}
            </span>
            <span className="font-mono font-bold text-[#236B50] tabular-nums">
              {summary.hasLiveBookings
                ? `Floor 1 Big: ${summary.bigHallMonthlyRev.toLocaleString('en-AE', { maximumFractionDigits: 0 })} · Suite: ${summary.suiteMonthlyRev.toLocaleString('en-AE', { maximumFractionDigits: 0 })} AED`
                : 'Historical monthly ledger total'}
            </span>
          </div>
        </div>

        {/* Card 2: Active Bookings (current month) or Hosted Events (previous months) */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                {isViewingCurrentMonth ? 'Active Bookings (Live Pipeline)' : `Hosted Events (${activeMonthMeta.shortLabel})`}
              </span>
              <div className="text-xl sm:text-2xl font-black text-[#192A24] font-['Plus_Jakarta_Sans'] mt-2 flex items-baseline space-x-2 tabular-nums">
                <span>{isViewingCurrentMonth ? summary.activeBookingsCount : summary.monthEventsCount}</span>
                <span className="text-sm font-bold text-[#5A6F66]">
                  {isViewingCurrentMonth
                    ? summary.activeBookingsCount === 1
                      ? 'Active Event'
                      : 'Active Events'
                    : summary.monthEventsCount === 1
                    ? 'Banquet Event'
                    : 'Banquet Events'}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold tabular-nums">
              {(isViewingCurrentMonth ? summary.activeGuestCount : summary.effectiveMonthGuests).toLocaleString()} Total Guests
            </span>
            <span className="font-bold text-blue-800 tabular-nums">
              {isViewingCurrentMonth
                ? `Floor 1 Big: ${summary.bigHallActiveCount} · Suite Room: ${summary.suiteActiveCount}`
                : summary.hasLiveBookings
                ? `Floor 1 Big: ${summary.bigHallMonthCount} · Suite Room: ${summary.suiteMonthCount}`
                : 'Historical monthly count'}
            </span>
          </div>
        </div>

        {/* Card 3: Total Outstanding Receivables */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                {isViewingCurrentMonth
                  ? 'Total Outstanding Receivables'
                  : `Receivables (${activeMonthMeta.shortLabel} / Portfolio)`}
              </span>
              <div
                className={`text-xl sm:text-2xl font-black font-['Plus_Jakarta_Sans'] mt-2 tabular-nums ${
                  (isViewingCurrentMonth ? summary.totalOutstandingReceivables : summary.monthReceivables) > 0
                    ? 'text-amber-800'
                    : 'text-[#236B50]'
                }`}
              >
                {formatCurrency(
                  isViewingCurrentMonth ? summary.totalOutstandingReceivables : summary.monthReceivables
                )}
              </div>
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                (isViewingCurrentMonth ? summary.totalOutstandingReceivables : summary.monthReceivables) > 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-[#E8F5EE] text-[#236B50]'
              }`}
            >
              <CreditCard className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold tabular-nums">
              {isViewingCurrentMonth
                ? summary.receivableCount === 0
                  ? 'All balances settled'
                  : `${summary.receivableCount} ${summary.receivableCount === 1 ? 'booking' : 'bookings'} balance due`
                : summary.monthReceivableCount === 0
                ? `${activeMonthMeta.shortLabel} balances settled`
                : `${summary.monthReceivableCount} unpaid in ${activeMonthMeta.shortLabel}`}
            </span>
            <span className="font-mono font-bold text-[#192A24] tabular-nums">
              {isViewingCurrentMonth
                ? `Floor 1 Big: ${summary.bigHallReceivables.toLocaleString('en-AE', { maximumFractionDigits: 0 })} · Suite: ${summary.suiteReceivables.toLocaleString('en-AE', { maximumFractionDigits: 0 })} AED`
                : `Total Open Portfolio: ${formatCurrency(summary.totalOutstandingReceivables)}`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
