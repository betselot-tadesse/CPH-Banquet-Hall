import React, { useMemo } from 'react';
import {
  Building2,
  Calendar,
  Coins,
  CreditCard,
  ArrowUpRight,
} from 'lucide-react';
import { BookingEvent, MetaAdMonthlyReport, UserProfile } from '../types';
import {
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

function isSuiteRoomHall(b: BookingEvent): boolean {
  const id = (b.hallId || '').toLowerCase();
  const label = `${b.hallName || ''} ${b.venueFloor || ''}`.toLowerCase();
  return id === 'hall_suite_room' || label.includes('suite');
}

export const ExecutiveSummaryWidget: React.FC<ExecutiveSummaryWidgetProps> = ({
  bookings,
  marketingReports = [],
  currentUser,
  onNavigate,
}) => {
  const { currentMonthStr, currentMonthLabel, currentMonthShort } = getLiveTodayInfo();

  const summary = useMemo(() => {
    const nonCancelled = bookings.filter((b) => b.status !== 'cancelled');

    // 1. Total Monthly Revenue across the 2 hotel halls (current month, non-cancelled)
    const monthBookings = nonCancelled.filter((b) =>
      (b.eventDate || '').startsWith(currentMonthStr)
    );

    let bigHallMonthlyRev = 0;
    let suiteMonthlyRev = 0;
    monthBookings.forEach((b) => {
      const bill = getBookingPaymentSummary(b).totalBill;
      if (isSuiteRoomHall(b)) {
        suiteMonthlyRev += bill;
      } else {
        bigHallMonthlyRev += bill;
      }
    });

    const liveMonthlyRev = bigHallMonthlyRev + suiteMonthlyRev;
    const monthReport = marketingReports.find((r) => r.monthKey === currentMonthStr);
    const totalMonthlyRevenue =
      monthBookings.length > 0
        ? liveMonthlyRev
        : monthReport?.historicalBanquetRevenue || liveMonthlyRev;

    // 2. Active Bookings across the 2 hotel halls (scheduled, confirmed, active — not ended by F&B or cancelled)
    const activeBookings = nonCancelled.filter(
      (b) => !isPartyConfirmedEnded(b)
    );
    const bigHallActiveCount = activeBookings.filter((b) => !isSuiteRoomHall(b)).length;
    const suiteActiveCount = activeBookings.filter((b) => isSuiteRoomHall(b)).length;
    const activeGuestCount = activeBookings.reduce(
      (sum, b) => sum + (b.guestCount || 0),
      0
    );

    // 3. Total Outstanding Receivables across the 2 hotel halls (unsettled non-cancelled bookings)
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
      totalMonthlyRevenue,
      monthBookingsCount: monthBookings.length,
      bigHallMonthlyRev,
      suiteMonthlyRev,
      activeBookingsCount: activeBookings.length,
      bigHallActiveCount,
      suiteActiveCount,
      activeGuestCount,
      totalOutstandingReceivables,
      bigHallReceivables,
      suiteReceivables,
      receivableCount,
    };
  }, [bookings, currentMonthStr, marketingReports]);

  const canOpenBookings = currentUser.role !== 'general_manager' && Boolean(onNavigate);

  return (
    <section
      aria-label="Banquet Executive Summary"
      className="bg-white border border-[#D5E5DE] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EBF2EE]">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#E8F5EE] border border-[#C5E5D5] text-[#236B50] flex items-center justify-center shrink-0">
            <Building2 className="w-4.5 h-4.5" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#236B50]">
              Crystal Plaza Hotel &bull; Floor 1 Big Hall &amp; Suite Room Hall
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#192A24] leading-tight">
              Banquet Summary &mdash; {currentMonthLabel}
            </h2>
          </div>
        </div>

        <div className="flex items-center space-x-3 self-start sm:self-auto">
          <span className="text-xs font-semibold text-[#5A6F66]">
            Consolidated across Floor 1 Big Hall &amp; Suite Room Hall
          </span>
          {canOpenBookings && (
            <button
              type="button"
              onClick={() => onNavigate?.('bookings')}
              className="px-3 py-1.5 rounded-xl bg-[#F2F7F5] hover:bg-[#E5EFEA] text-[#236B50] text-xs font-bold transition-colors flex items-center space-x-1 cursor-pointer"
            >
              <span>Manage Bookings</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Total Monthly Revenue */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                Total Monthly Revenue ({currentMonthShort})
              </span>
              <div className="text-2xl sm:text-3xl font-black text-[#192A24] font-['Plus_Jakarta_Sans'] mt-2 tabular-nums">
                {formatCurrency(summary.totalMonthlyRevenue)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#E8F5EE] text-[#236B50] flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold">
              {summary.monthBookingsCount} {summary.monthBookingsCount === 1 ? 'event' : 'events'} in {currentMonthShort}
            </span>
            <span className="font-mono font-bold text-[#236B50]">
              Floor 1 Big: {summary.bigHallMonthlyRev.toLocaleString('en-AE', { maximumFractionDigits: 0 })} &bull; Suite: {summary.suiteMonthlyRev.toLocaleString('en-AE', { maximumFractionDigits: 0 })} AED
            </span>
          </div>
        </div>

        {/* Card 2: Active Bookings */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                Active Bookings
              </span>
              <div className="text-2xl sm:text-3xl font-black text-[#192A24] font-['Plus_Jakarta_Sans'] mt-2 flex items-baseline space-x-2 tabular-nums">
                <span>{summary.activeBookingsCount}</span>
                <span className="text-sm font-bold text-[#5A6F66]">
                  {summary.activeBookingsCount === 1 ? 'Active Event' : 'Active Events'}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold">
              {summary.activeGuestCount.toLocaleString()} Total Guests
            </span>
            <span className="font-bold text-blue-800">
              Floor 1 Big: {summary.bigHallActiveCount} &bull; Suite Room: {summary.suiteActiveCount}
            </span>
          </div>
        </div>

        {/* Card 3: Total Outstanding Receivables */}
        <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-[#236B50]/40 transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66] block">
                Total Outstanding Receivables
              </span>
              <div
                className={`text-2xl sm:text-3xl font-black font-['Plus_Jakarta_Sans'] mt-2 tabular-nums ${
                  summary.totalOutstandingReceivables > 0 ? 'text-amber-800' : 'text-[#236B50]'
                }`}
              >
                {formatCurrency(summary.totalOutstandingReceivables)}
              </div>
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                summary.totalOutstandingReceivables > 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-[#E8F5EE] text-[#236B50]'
              }`}
            >
              <CreditCard className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6F66]">
            <span className="font-semibold">
              {summary.receivableCount === 0
                ? 'All balances settled'
                : `${summary.receivableCount} ${summary.receivableCount === 1 ? 'booking' : 'bookings'} balance due`}
            </span>
            <span className="font-mono font-bold text-[#192A24]">
              Floor 1 Big: {summary.bigHallReceivables.toLocaleString('en-AE', { maximumFractionDigits: 0 })} &bull; Suite: {summary.suiteReceivables.toLocaleString('en-AE', { maximumFractionDigits: 0 })} AED
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
