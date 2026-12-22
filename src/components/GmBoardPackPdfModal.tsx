import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Download,
  Printer,
  Building2,
  CheckCircle2,
  AlertCircle,
  Calendar,
} from 'lucide-react';
import { BookingEvent, BanquetHall, MetaAdMonthlyReport, UserProfile } from '../types';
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
import { AppStorage } from '../services/storage';
import { downloadElementAsPdf, getLastGeneratedPdf } from '../utils/pdfDownloader';

interface GmBoardPackPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookings: BookingEvent[];
  halls: BanquetHall[];
  marketingReports: MetaAdMonthlyReport[];
  currentUser: UserProfile;
}

export const GmBoardPackPdfModal: React.FC<GmBoardPackPdfModalProps> = ({
  isOpen,
  onClose,
  bookings,
  halls,
  marketingReports,
  currentUser,
}) => {
  const { todayStr, currentMonthStr, todayDisplayStr } = getLiveTodayInfo();
  const packRef = useRef<HTMLDivElement>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthStr]);
    bookings.forEach((b) => {
      if (b.eventDate && b.eventDate.length >= 7) set.add(b.eventDate.slice(0, 7));
    });
    marketingReports.forEach((r) => {
      if (r.monthKey && r.monthKey.length >= 7) set.add(r.monthKey.slice(0, 7));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bookings, marketingReports, currentMonthStr]);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<{
    ok: boolean;
    text: string;
    pdfUrl?: string;
    filename?: string;
  } | null>(null);

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    if (!y || !m) return selectedMonth;
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [selectedMonth]);

  const boardData = useMemo(() => {
    const monthlyGoal = AppStorage.getMonthlyRevenueGoal();
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const monthBookings = activeBookings.filter((b) => (b.eventDate || '').startsWith(selectedMonth));
    const rep = marketingReports.find((r) => r.monthKey === selectedMonth);

    let revenue = 0;
    let directCosts = 0;
    let totalGuests = 0;
    let cateredCount = 0;
    let cateredRev = 0;
    let cateredProfit = 0;
    let hallOnlyCount = 0;
    let hallOnlyRev = 0;
    let hallOnlyProfit = 0;

    monthBookings.forEach((b) => {
      const fin = calculateEventFinancials(b);
      revenue += fin.subtotalRevenue;
      directCosts += fin.totalDirectCosts;
      totalGuests += b.guestCount || 0;
      if (b.hasFoodFromHotel) {
        cateredCount += 1;
        cateredRev += fin.subtotalRevenue;
        cateredProfit += fin.netGrossProfit;
      } else {
        hallOnlyCount += 1;
        hallOnlyRev += fin.subtotalRevenue;
        hallOnlyProfit += fin.netGrossProfit;
      }
    });

    const effectiveRevenue =
      monthBookings.length > 0 ? revenue : rep?.historicalBanquetRevenue || 0;
    const netProfit = monthBookings.length > 0 ? revenue - directCosts : 0;
    const marginPct = effectiveRevenue > 0 && monthBookings.length > 0 ? (netProfit / effectiveRevenue) * 100 : 0;
    const goalAchievedPct = monthlyGoal > 0 ? (effectiveRevenue / monthlyGoal) * 100 : 0;

    // Marketing metrics
    const adSpend = rep?.adSpendAED || 0;
    const leads = rep?.leadsGenerated || 0;
    const cpl = rep?.cprAED && rep.cprAED > 0 ? rep.cprAED : leads > 0 ? adSpend / leads : 0;
    const roas = adSpend > 0 ? effectiveRevenue / adSpend : 0;
    const conversionPct = leads > 0 ? (monthBookings.length / leads) * 100 : 0;

    // Hall Utilization in selected month
    const [sy, sm] = selectedMonth.split('-').map(Number);
    const daysInMonth = sy && sm ? new Date(sy, sm, 0).getDate() : 30;
    const availableSlotsPerHall = daysInMonth * 2;
    const hallList =
      halls.length > 0
        ? halls
        : [
            { id: 'hall_first_floor_big', name: 'First Floor Big Hall' } as BanquetHall,
            { id: 'hall_suite_room', name: 'Suite room Hall' } as BanquetHall,
          ];

    const hallRows = hallList.map((hall) => {
      const hb = monthBookings.filter(
        (b) => b.hallId === hall.id || b.hallName.toLowerCase() === hall.name.toLowerCase()
      );
      let hrs = 0;
      let rev = 0;
      let profit = 0;
      let slots = 0;
      let morningCount = 0;
      let eveningCount = 0;
      let fullDayCount = 0;

      hb.forEach((b) => {
        const fin = calculateEventFinancials(b);
        const h = b.bookingHours && b.bookingHours > 0 ? b.bookingHours : getDefaultHallHoursForTimeSlot(b.timeSlot);
        hrs += h;
        rev += fin.subtotalRevenue;
        profit += fin.netGrossProfit;
        if (b.timeSlot === 'full_day') {
          slots += 2;
          fullDayCount += 1;
        } else if (b.timeSlot === 'morning') {
          slots += 1;
          morningCount += 1;
        } else {
          slots += 1;
          eveningCount += 1;
        }
      });

      return {
        hallName: hall.name,
        events: hb.length,
        hours: hrs,
        occupancyPct: Math.min(100, (slots / availableSlotsPerHall) * 100),
        revenue: rev,
        profit,
        profitPerHr: hrs > 0 ? profit / hrs : 0,
        slotMix: `${morningCount}M / ${eveningCount}E / ${fullDayCount}FD`,
      };
    });

    // Global Receivables & Overdue Aging (Live across active bookings)
    let totalCollected = 0;
    let dueTodayAmt = 0;
    let overdue1to7Amt = 0;
    let overdue8PlusAmt = 0;
    let upcomingDueAmt = 0;
    const overdueList: {
      bookingNumber: string;
      clientName: string;
      hallName: string;
      eventDate: string;
      daysOverdue: number;
      balanceDue: number;
    }[] = [];

    activeBookings.forEach((b) => {
      const pay = getBookingPaymentSummary(b);
      totalCollected += pay.totalPaid;
      if (pay.balanceToPay > 0.01) {
        const daysUntil = getDaysUntilEvent(b.eventDate, todayStr);
        const hasEnded = isPartyConfirmedEnded(b, todayStr);
        const daysOverdue = Number.isFinite(daysUntil) && daysUntil < 0 ? Math.abs(daysUntil) : 0;

        if (b.eventDate === todayStr || (hasEnded && daysOverdue === 0)) {
          dueTodayAmt += pay.balanceToPay;
          overdueList.push({
            bookingNumber: b.bookingNumber,
            clientName: b.clientName,
            hallName: b.hallName,
            eventDate: b.eventDate,
            daysOverdue: 0,
            balanceDue: pay.balanceToPay,
          });
        } else if ((b.eventDate && b.eventDate < todayStr) || hasEnded) {
          if (daysOverdue >= 8) overdue8PlusAmt += pay.balanceToPay;
          else overdue1to7Amt += pay.balanceToPay;
          overdueList.push({
            bookingNumber: b.bookingNumber,
            clientName: b.clientName,
            hallName: b.hallName,
            eventDate: b.eventDate,
            daysOverdue,
            balanceDue: pay.balanceToPay,
          });
        } else {
          upcomingDueAmt += pay.balanceToPay;
        }
      }
    });

    overdueList.sort((a, b) => b.daysOverdue - a.daysOverdue || b.balanceDue - a.balanceDue);

    // Operational Workflow Pending Counts
    let supPending = 0;
    let chefPending = 0;
    let accountsPending = 0;

    activeBookings.forEach((b) => {
      const ended = isPartyConfirmedEnded(b, todayStr);
      const arrived = Boolean(b.eventDate && b.eventDate <= todayStr);
      const pay = getBookingPaymentSummary(b);
      const daysLeft = getDaysUntilEvent(b.eventDate, todayStr);
      if (
        b.isTentative ||
        (!ended && arrived) ||
        (!pay.isBalanceSettled && (ended || arrived)) ||
        (!ended && Number.isFinite(daysLeft) && daysLeft >= 0 && daysLeft <= 5 && !b.fnbFinalConfirmed)
      ) {
        supPending += 1;
      }
      if (
        b.hasFoodFromHotel &&
        ended &&
        !b.chefApproved &&
        b.costingStatus !== 'forwarded_to_accounts' &&
        b.costingStatus !== 'costed_by_arun' &&
        b.costingStatus !== 'approved'
      ) {
        chefPending += 1;
      }
      if (
        (!b.hasFoodFromHotel &&
          ended &&
          !b.arunCostedAt &&
          b.costingStatus !== 'costed_by_arun' &&
          b.costingStatus !== 'approved' &&
          !b.postingReportGenerated) ||
        (b.hasFoodFromHotel &&
          (b.costingStatus === 'forwarded_to_accounts' || Boolean(b.chefApproved)) &&
          !b.arunCostedAt &&
          b.costingStatus !== 'costed_by_arun' &&
          b.costingStatus !== 'approved' &&
          !b.postingReportGenerated)
      ) {
        accountsPending += 1;
      }
    });

    const isMetaMissing = !(
      rep &&
      ((rep.adSpendAED ?? 0) > 0 || (rep.leadsGenerated ?? 0) > 0 || (rep.campaigns?.length ?? 0) > 0)
    );

    return {
      monthlyGoal,
      eventCount: monthBookings.length,
      totalGuests,
      effectiveRevenue,
      directCosts,
      netProfit,
      marginPct,
      goalAchievedPct,
      avgRevPerParty: monthBookings.length > 0 ? effectiveRevenue / monthBookings.length : 0,
      avgSpendPerGuest: totalGuests > 0 ? effectiveRevenue / totalGuests : 0,
      cateredCount,
      cateredRev,
      cateredProfit,
      hallOnlyCount,
      hallOnlyRev,
      hallOnlyProfit,
      adSpend,
      leads,
      cpl,
      roas,
      conversionPct,
      hallRows,
      totalCollected,
      dueTodayAmt,
      overdue1to7Amt,
      overdue8PlusAmt,
      upcomingDueAmt,
      totalOutstanding: dueTodayAmt + overdue1to7Amt + overdue8PlusAmt + upcomingDueAmt,
      overdueList: overdueList.slice(0, 6),
      supPending,
      chefPending,
      accountsPending,
      isMetaMissing,
    };
  }, [bookings, halls, marketingReports, selectedMonth, todayStr]);

  if (!isOpen) return null;

  const handleDownloadPdf = async () => {
    if (!packRef.current || isDownloading) return;
    setIsDownloading(true);
    setStatusNotice(null);
    const filename = `Crystal-Plaza-Board-Pack-${selectedMonth}.pdf`;
    try {
      const ok = await downloadElementAsPdf(packRef.current, filename, {
        filename,
        orientation: 'portrait',
        format: 'a4',
        margin: [6, 6, 6, 6],
      });
      const artifact = getLastGeneratedPdf();
      setStatusNotice(
        ok
          ? {
              ok: true,
              text: `Downloaded A4 Portrait Board Pack: ${filename}`,
              pdfUrl: artifact?.url,
              filename: artifact?.filename || filename,
            }
          : { ok: false, text: 'Automatic download failed — please use Print -> Save as PDF.' }
      );
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-[#F4F7F5] rounded-3xl w-full max-w-4xl max-h-[94dvh] flex flex-col shadow-2xl border border-[#C2D8CE] overflow-hidden print:max-h-none print:rounded-none print:border-0 print:shadow-none">
        {/* Modal Control Toolbar */}
        <div className="bg-white border-b border-[#E2ECE7] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#236B50] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#192A24]">
                GM Executive Board Pack (A4 Portrait)
              </h2>
              <p className="text-[11px] text-[#5A6F66]">
                1-Click ownership summary across Revenue, Halls, Receivables &amp; Staff Bottlenecks
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center space-x-1.5 bg-[#F4F7F5] border border-[#D5E5DE] rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#236B50]" />
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Select Board Pack Month"
                className="bg-transparent text-xs font-bold text-[#192A24] focus:outline-none cursor-pointer"
              >
                {availableMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    {mk}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloading}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white font-bold text-xs shadow-sm transition-colors flex items-center space-x-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloading ? 'Generating A4 PDF...' : 'Download Board Pack PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 min-h-[40px] rounded-xl bg-[#EBF3EF] hover:bg-[#D5ECE0] text-[#1C5740] font-bold text-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
              aria-label="Close Executive Board Pack"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusNotice && (
          <div
            className={`mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 print:hidden ${
              statusNotice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center space-x-2">
              {statusNotice.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              <span>{statusNotice.text}</span>
            </div>
            {statusNotice.pdfUrl && (
              <a
                href={statusNotice.pdfUrl}
                download={statusNotice.filename || `Crystal-Plaza-Board-Pack-${selectedMonth}.pdf`}
                className="px-2.5 py-1 rounded-lg bg-[#236B50] text-white text-[11px] font-bold hover:bg-[#1C5740] transition-colors shrink-0"
              >
                Save PDF File
              </a>
            )}
          </div>
        )}

        {/* Scrollable A4 Portrait Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-6 print:overflow-visible print:p-0">
          <div ref={packRef} className="space-y-6 max-w-[794px] mx-auto">
            {/* ===============================================================
                PAGE 1: EXECUTIVE FINANCIAL, REVENUE GOAL & MARKETING SUMMARY
               =============================================================== */}
            <section className="a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-md p-6 sm:p-8 space-y-5 print:rounded-none print:border-0 print:shadow-none">
              <div className="flex items-start justify-between border-b-2 border-[#236B50] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50] uppercase tracking-wider">
                    Crystal Plaza Banquets · Sharjah, UAE
                  </div>
                  <h1 className="text-xl sm:text-2xl font-black text-[#192A24] mt-0.5">
                    Monthly Executive Board Pack
                  </h1>
                  <div className="text-xs text-[#5A6F66] mt-0.5">
                    Reporting Period: <strong className="text-[#192A24]">{monthLabel}</strong> · Prepared for{' '}
                    <strong className="text-[#192A24]">{currentUser.name}</strong>
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div className="font-extrabold text-[#236B50]">Page 1 of 2</div>
                  <div className="text-[11px] text-[#5A6F66]">Issued {todayDisplayStr}</div>
                </div>
              </div>

              {/* Revenue vs Monthly Goal */}
              <div className="rounded-xl border border-[#D5E5DE] bg-[#FAFDFB] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-[#192A24]">
                    Banquet Revenue vs. Custom Monthly Goal
                  </span>
                  <span className="font-mono font-black text-[#236B50] tabular-nums">
                    {formatCurrency(boardData.effectiveRevenue)} / {formatCurrency(boardData.monthlyGoal)} (
                    {boardData.goalAchievedPct.toFixed(1)}%)
                  </span>
                </div>
                <div className="w-full h-3.5 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full bg-[#236B50]"
                    style={{ width: `${Math.min(100, boardData.goalAchievedPct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-[#5A6F66] tabular-nums">
                  <span>
                    Events Held/Booked: <strong className="text-[#192A24]">{boardData.eventCount}</strong> · Total
                    Guests: <strong className="text-[#192A24]">{boardData.totalGuests.toLocaleString()}</strong>
                  </span>
                  <span>
                    {boardData.effectiveRevenue >= boardData.monthlyGoal
                      ? `Surplus: +${formatCurrency(boardData.effectiveRevenue - boardData.monthlyGoal)}`
                      : `Remaining to Goal: ${formatCurrency(boardData.monthlyGoal - boardData.effectiveRevenue)}`}
                  </span>
                </div>
              </div>

              {/* Core Financial Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="rounded-xl border border-[#E2ECE7] p-3">
                  <span className="text-[11px] text-[#5A6F66] block">Banquet Revenue</span>
                  <span className="text-base font-black text-[#192A24] font-mono">
                    {formatCurrency(boardData.effectiveRevenue)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#E2ECE7] p-3">
                  <span className="text-[11px] text-[#5A6F66] block">Total Direct Costs</span>
                  <span className="text-base font-black text-[#192A24] font-mono">
                    {formatCurrency(boardData.directCosts)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#E2ECE7] p-3">
                  <span className="text-[11px] text-[#5A6F66] block">Net Gross Profit</span>
                  <span className="text-base font-black text-[#236B50] font-mono">
                    {formatCurrency(boardData.netProfit)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#E2ECE7] p-3">
                  <span className="text-[11px] text-[#5A6F66] block">Gross Margin %</span>
                  <span className="text-base font-black text-[#236B50] font-mono">
                    {formatPercent(boardData.marginPct)}
                  </span>
                </div>
              </div>

              {/* Revenue Mix: Catered vs Hall-Only */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                  Revenue Mix — Catered vs. Hall-Only Events
                </h3>
                <table className="w-full text-left text-xs border border-[#E2ECE7] rounded-xl overflow-hidden">
                  <thead className="bg-[#F4F8F6] text-[#5A6F66] text-[10px] uppercase font-extrabold border-b border-[#E2ECE7]">
                    <tr>
                      <th className="py-2.5 px-3">Booking Type</th>
                      <th className="py-2.5 px-3 text-center">Events</th>
                      <th className="py-2.5 px-3 text-right">Subtotal Revenue</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">Avg / Event</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-[#192A24]">Catered Banquets (With Food)</td>
                      <td className="py-2.5 px-3 text-center font-mono">{boardData.cateredCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        {formatCurrency(boardData.cateredRev)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#236B50]">
                        {formatCurrency(boardData.cateredProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {boardData.cateredCount > 0
                          ? formatCurrency(boardData.cateredRev / boardData.cateredCount)
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-[#192A24]">Hall-Only Bookings (No Food)</td>
                      <td className="py-2.5 px-3 text-center font-mono">{boardData.hallOnlyCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        {formatCurrency(boardData.hallOnlyRev)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#236B50]">
                        {formatCurrency(boardData.hallOnlyProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {boardData.hallOnlyCount > 0
                          ? formatCurrency(boardData.hallOnlyRev / boardData.hallOnlyCount)
                          : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Marketing & Acquisition Attribution */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                  Marketing Funnel &amp; Meta Ads Attribution ({monthLabel})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl border border-[#E2ECE7] p-3 bg-[#FAFDFB]">
                    <span className="text-[11px] text-[#5A6F66] block">Meta Ad Spend</span>
                    <span className="font-mono font-black text-[#192A24]">{formatCurrency(boardData.adSpend)}</span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3 bg-[#FAFDFB]">
                    <span className="text-[11px] text-[#5A6F66] block">Meta Leads</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {boardData.leads.toLocaleString()} ({boardData.conversionPct.toFixed(1)}% conv)
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3 bg-[#FAFDFB]">
                    <span className="text-[11px] text-[#5A6F66] block">Cost Per Lead (CPL)</span>
                    <span className="font-mono font-black text-[#192A24]">{formatCurrency(boardData.cpl)}</span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3 bg-[#FAFDFB]">
                    <span className="text-[11px] text-[#5A6F66] block">Banquet ROAS</span>
                    <span className="font-mono font-black text-[#236B50]">
                      {boardData.roas > 0 ? `${boardData.roas.toFixed(2)}x` : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
                <span>Crystal Plaza Banquets · Confidential Executive Board Pack</span>
                <span>Avg Revenue / Party: {formatCurrency(boardData.avgRevPerParty)}</span>
              </div>
            </section>

            {/* ===============================================================
                PAGE 2: HALL UTILIZATION, RECEIVABLES AGING & ROLE BOTTLENECKS
               =============================================================== */}
            <section className="a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-md p-6 sm:p-8 space-y-5 print:rounded-none print:border-0 print:shadow-none">
              <div className="flex items-start justify-between border-b-2 border-[#236B50] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50] uppercase tracking-wider">
                    Crystal Plaza Banquets · Operations &amp; Cash Oversight
                  </div>
                  <h2 className="text-xl font-black text-[#192A24] mt-0.5">
                    Hall Yield, Receivables Aging &amp; Pending Workflow
                  </h2>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div className="font-extrabold text-[#236B50]">Page 2 of 2</div>
                  <div className="text-[11px] text-[#5A6F66]">{monthLabel}</div>
                </div>
              </div>

              {/* Hall Utilization Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                  Hall Utilization &amp; Slot Yield ({monthLabel})
                </h3>
                <table className="w-full text-left text-xs border border-[#E2ECE7] rounded-xl overflow-hidden">
                  <thead className="bg-[#F4F8F6] text-[#5A6F66] text-[10px] uppercase font-extrabold border-b border-[#E2ECE7]">
                    <tr>
                      <th className="py-2.5 px-3">Banquet Hall</th>
                      <th className="py-2.5 px-3 text-center">Events (Slot Mix)</th>
                      <th className="py-2.5 px-3 text-right">Hours</th>
                      <th className="py-2.5 px-3 text-right">Occupancy %</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">Profit / Hr</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
                    {boardData.hallRows.map((hr) => (
                      <tr key={hr.hallName}>
                        <td className="py-2.5 px-3 font-extrabold text-[#192A24]">{hr.hallName}</td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {hr.events} ({hr.slotMix})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{hr.hours}h</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#236B50]">
                          {hr.occupancyPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {formatCurrency(hr.revenue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#236B50]">
                          {hr.hours > 0 ? formatCurrency(hr.profitPerHr) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Receivables & Overdue Aging Summary */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                  Live Receivables &amp; Overdue Aging Snapshot (As of {todayDisplayStr})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3">
                    <span className="text-[11px] text-rose-700 font-bold block">8+ Days Overdue</span>
                    <span className="font-mono font-black text-rose-800">
                      {formatCurrency(boardData.overdue8PlusAmt)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                    <span className="text-[11px] text-amber-800 font-bold block">1–7 Days Overdue</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {formatCurrency(boardData.overdue1to7Amt)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">Due Today</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {formatCurrency(boardData.dueTodayAmt)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">Upcoming Pre-Event</span>
                    <span className="font-mono font-black text-[#236B50]">
                      {formatCurrency(boardData.upcomingDueAmt)}
                    </span>
                  </div>
                </div>

                {boardData.overdueList.length > 0 && (
                  <table className="w-full text-left text-xs border border-[#E2ECE7] rounded-xl overflow-hidden mt-2">
                    <thead className="bg-[#F4F8F6] text-[#5A6F66] text-[10px] uppercase font-extrabold border-b border-[#E2ECE7]">
                      <tr>
                        <th className="py-2 px-3">Booking #</th>
                        <th className="py-2 px-3">Client</th>
                        <th className="py-2 px-3">Hall</th>
                        <th className="py-2 px-3">Event Date</th>
                        <th className="py-2 px-3 text-right">Overdue</th>
                        <th className="py-2 px-3 text-right">Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
                      {boardData.overdueList.map((item) => (
                        <tr key={item.bookingNumber}>
                          <td className="py-2 px-3 font-mono font-bold text-[#192A24]">{item.bookingNumber}</td>
                          <td className="py-2 px-3 font-semibold text-[#192A24]">{item.clientName}</td>
                          <td className="py-2 px-3 text-[#5A6F66]">{item.hallName}</td>
                          <td className="py-2 px-3 font-mono">{item.eventDate}</td>
                          <td className="py-2 px-3 text-right font-bold text-rose-700">
                            {item.daysOverdue === 0 ? 'Due Today' : `${item.daysOverdue}d`}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-black text-rose-700">
                            {formatCurrency(item.balanceDue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Staff Workflow Bottlenecks */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                  Staff Accountability &amp; Pending Bottlenecks
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">F&amp;B Supervisor Pending</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {boardData.supPending} bookings
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">Executive Chef Pending</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {boardData.chefPending} kitchens
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">Accounts Costing Pending</span>
                    <span className="font-mono font-black text-[#192A24]">
                      {boardData.accountsPending} GL queues
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#E2ECE7] p-3">
                    <span className="text-[11px] text-[#5A6F66] block">Marketing Meta Report</span>
                    <span
                      className={`font-extrabold ${
                        boardData.isMetaMissing ? 'text-rose-700' : 'text-[#236B50]'
                      }`}
                    >
                      {boardData.isMetaMissing ? 'Pending Upload' : 'Submitted'}
                    </span>
                  </div>
                </div>
              </div>

              {/* GM Sign-off Footer */}
              <div className="pt-4 border-t border-[#E2ECE7] flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-xs">
                <div>
                  <div className="font-extrabold text-[#192A24]">Reviewed &amp; Certified By:</div>
                  <div className="text-[#5A6F66] mt-0.5">
                    {currentUser.name} · {currentUser.title}
                  </div>
                </div>
                <div className="text-right text-[11px] text-[#5A6F66] tabular-nums">
                  Total Collected Cash: <strong className="text-[#236B50]">{formatCurrency(boardData.totalCollected)}</strong> · Total Open Receivables:{' '}
                  <strong className="text-rose-700">{formatCurrency(boardData.totalOutstanding)}</strong>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
