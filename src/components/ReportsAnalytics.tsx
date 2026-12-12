import React, { useState, useMemo } from 'react';
import { 
  TrendingUp, 
  Calendar, 
  UtensilsCrossed, 
  Download, 
  CheckCircle2, 
  Building2,
  FileSpreadsheet,
  Building,
  AlertCircle,
  Target,
  Printer,
  Users,
  CreditCard,
  ChevronLeft,
  FileText
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';
import { BookingEvent, UserProfile, BanquetHall, Invoice, MetaAdMonthlyReport } from '../types';
import {
  calculateEventFinancials,
  formatCurrency,
  formatPercent,
  getBookingPaymentSummary,
  getLiveTodayInfo,
  isPartyConfirmedEnded,
} from '../utils/costCalculations';
import { AppStorage } from '../services/storage';
import { BanquetHistoricalLedgerReport } from './BanquetHistoricalLedgerReport';
import { MonthlyDetailedAggregate, MonthlyReportDocModal } from './YearlyMonthlyReportModal';

const REPORT_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const REPORT_MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function isSuiteHallBooking(b: BookingEvent): boolean {
  const id = (b.hallId || '').toLowerCase();
  const label = `${b.hallName || ''} ${b.venueFloor || ''}`.toLowerCase();
  return id === 'hall_suite_room' || label.includes('suite');
}

function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  let y = parseInt(yStr, 10) || 2026;
  let m = (parseInt(mStr, 10) || 1) - 1;
  if (m === 0) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

function getMonthLabelMeta(monthKey: string) {
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10) || 2026;
  const monthNumber = Math.max(1, Math.min(12, parseInt(mStr, 10) || 1));
  const name = REPORT_MONTH_NAMES[monthNumber - 1];
  const short = REPORT_MONTH_SHORT[monthNumber - 1];
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  return {
    monthKey,
    year,
    monthNumber,
    name,
    short,
    label: `${name} ${year}`,
    daysInMonth,
  };
}

interface ReportsAnalyticsProps {
  bookings: BookingEvent[];
  invoices?: Invoice[];
  halls: BanquetHall[];
  currentUser: UserProfile;
  marketingReports?: MetaAdMonthlyReport[];
  onSaveMarketingReport?: (report: MetaAdMonthlyReport) => void;
  onSaveMarketingReportsBatch?: (reports: MetaAdMonthlyReport[], metaSummary: string) => void;
  onRestoreMarketingReports?: (snapshot: MetaAdMonthlyReport[]) => void;
  onOpenBoardPack?: () => void;
  onNavigateToDataManagement?: (section?: 'register' | 'bookings' | 'meta_reports') => void;
}

export const ReportsAnalytics: React.FC<ReportsAnalyticsProps> = ({
  bookings,
  invoices = [],
  halls,
  currentUser,
  marketingReports: propMarketingReports,
  onSaveMarketingReport,
  onSaveMarketingReportsBatch,
  onRestoreMarketingReports,
  onOpenBoardPack,
  onNavigateToDataManagement,
}) => {
  // Main view switcher (defaults to Monthly General Report with Current/Previous Month dropdown)
  const [mainReportView, setMainReportView] = useState<'monthly_general' | 'annual_ledger' | 'trends_invoices' | 'event_ledger'>('monthly_general');
  const [monthlyPdfPreview, setMonthlyPdfPreview] = useState<MonthlyDetailedAggregate | null>(null);
  
  // Local marketing reports fallback when parent prop is omitted
  const [localReports, setLocalReports] = useState<MetaAdMonthlyReport[]>(() => {
    return propMarketingReports && propMarketingReports.length > 0 
      ? propMarketingReports 
      : AppStorage.getMarketingReports();
  });

  const activeReports = propMarketingReports ?? localReports;

  const handleSaveReport = (report: MetaAdMonthlyReport) => {
    if (onSaveMarketingReport) {
      onSaveMarketingReport(report);
    } else {
      AppStorage.saveMarketingReport(report);
    }
    setLocalReports(AppStorage.getMarketingReports());
  };

  const handleSaveReportsBatch = (reportsToSave: MetaAdMonthlyReport[], metaSummary: string) => {
    if (onSaveMarketingReportsBatch) {
      onSaveMarketingReportsBatch(reportsToSave, metaSummary);
    } else {
      reportsToSave.forEach(r => AppStorage.saveMarketingReport(r));
    }
    setLocalReports(AppStorage.getMarketingReports());
  };

  const handleRestoreReports = (snapshot: MetaAdMonthlyReport[]) => {
    if (onRestoreMarketingReports) {
      onRestoreMarketingReports(snapshot);
    } else {
      AppStorage.setMarketingReports(snapshot);
    }
    setLocalReports(AppStorage.getMarketingReports());
  };

  // Monthly Banquet Revenue Goal State (Editable strictly by Marketing Executive & General Manager via Custom Goal)
  const canSetGoal = currentUser.role === 'marketing_executive' || currentUser.role === 'general_manager';
  const [revenueGoal, setRevenueGoal] = useState<number>(() => AppStorage.getMonthlyRevenueGoal());
  const [customGoalInput, setCustomGoalInput] = useState<string>('');
  const [goalSavedMsg, setGoalSavedMsg] = useState<string>('');
  const [goalErrorMsg, setGoalErrorMsg] = useState<string>('');

  const handleUpdateGoal = (newGoal: number) => {
    if (!canSetGoal) return;
    if (!Number.isFinite(newGoal) || newGoal <= 0) {
      setGoalErrorMsg('Enter a valid custom amount greater than 0 AED.');
      setTimeout(() => setGoalErrorMsg(''), 3500);
      return;
    }
    const normalizedGoal = Math.round(newGoal);
    AppStorage.setMonthlyRevenueGoal(normalizedGoal);
    setRevenueGoal(normalizedGoal);
    setGoalErrorMsg('');
    setGoalSavedMsg(`Monthly Revenue Goal updated to AED ${normalizedGoal.toLocaleString()}! Live on Dashboard.`);
    AppStorage.addAuditLog(
      'Updated Monthly Revenue Goal',
      `Set custom monthly banquet revenue goal to AED ${normalizedGoal.toLocaleString()}`,
      'Security',
      currentUser
    );
    setTimeout(() => setGoalSavedMsg(''), 4000);
  };

  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<'2026' | '2025'>('2026');
  // Hall / Venue selector for Crystal Plaza Hotel
  const [selectedHallFilter, setSelectedHallFilter] = useState<string>('all');

  const { todayStr, currentMonthStr, currentMonthLabel, weekStartStr, weekEndStr } = getLiveTodayInfo();
  const [selectedGeneralMonthKey, setSelectedGeneralMonthKey] = useState<string>(currentMonthStr);

  // Chronological descending list of all selectable months (Current Month first, then Previous Months)
  const availableReportMonths = useMemo(() => {
    const keys = new Set<string>();
    const [curY, curM] = currentMonthStr.split('-').map(Number);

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

    bookings.forEach((b) => {
      if (b.eventDate && /^\d{4}-\d{2}/.test(b.eventDate)) {
        keys.add(b.eventDate.slice(0, 7));
      }
    });
    activeReports.forEach((r) => {
      if (r.monthKey && /^\d{4}-\d{2}$/.test(r.monthKey)) {
        keys.add(r.monthKey);
      }
    });

    return Array.from(keys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => {
        const meta = getMonthLabelMeta(key);
        return {
          ...meta,
          isCurrent: key === currentMonthStr,
          optionLabel: key === currentMonthStr ? `${meta.label} (Current Month)` : meta.label,
        };
      });
  }, [bookings, activeReports, currentMonthStr]);

  // Build complete General Report aggregate for any selected monthKey
  const buildMonthlyGeneralReport = (monthKey: string) => {
    const meta = getMonthLabelMeta(monthKey);
    const reportRecord = activeReports.find((r) => r.monthKey === monthKey);
    const monthBookings = bookings
      .filter((b) => b.status !== 'cancelled' && (b.eventDate || '').startsWith(monthKey))
      .sort((a, b) => (a.eventDate || '').localeCompare(b.eventDate || ''));

    const hasLiveBookings = monthBookings.length > 0;

    let liveRevenue = 0;
    let liveFoodCost = 0;
    let liveHallCost = 0;
    let liveStaffingExtraCost = 0;
    let liveTotalDirectCosts = 0;
    let liveGuests = 0;
    let liveCollected = 0;
    let liveBalanceDue = 0;
    let cateredCount = 0;
    let hallOnlyCount = 0;
    let completedCount = 0;
    let upcomingCount = 0;

    const hallBreakdownMap = {
      big: {
        hallName: 'First Floor Big Hall',
        events: 0,
        catered: 0,
        hallOnly: 0,
        guests: 0,
        revenue: 0,
        directCosts: 0,
        netProfit: 0,
        collected: 0,
        balanceDue: 0,
      },
      suite: {
        hallName: 'Suite room Hall',
        events: 0,
        catered: 0,
        hallOnly: 0,
        guests: 0,
        revenue: 0,
        directCosts: 0,
        netProfit: 0,
        collected: 0,
        balanceDue: 0,
      },
    };

    const eventRows = monthBookings.map((b) => {
      const fin = calculateEventFinancials(b);
      const pay = getBookingPaymentSummary(b);
      const isSuite = isSuiteHallBooking(b);
      const ended = isPartyConfirmedEnded(b, todayStr);

      liveRevenue += fin.subtotalRevenue;
      liveFoodCost += fin.foodCost;
      liveHallCost += fin.hallCost;
      liveStaffingExtraCost += fin.staffingCost;
      liveTotalDirectCosts += fin.totalDirectCosts;
      liveGuests += b.guestCount || 0;
      liveCollected += pay.totalPaid;
      liveBalanceDue += pay.balanceToPay;

      if (b.hasFoodFromHotel) cateredCount += 1;
      else hallOnlyCount += 1;

      if (ended) completedCount += 1;
      else upcomingCount += 1;

      const targetHall = isSuite ? hallBreakdownMap.suite : hallBreakdownMap.big;
      targetHall.events += 1;
      if (b.hasFoodFromHotel) targetHall.catered += 1;
      else targetHall.hallOnly += 1;
      targetHall.guests += b.guestCount || 0;
      targetHall.revenue += fin.subtotalRevenue;
      targetHall.directCosts += fin.totalDirectCosts;
      targetHall.netProfit += fin.netGrossProfit;
      targetHall.collected += pay.totalPaid;
      targetHall.balanceDue += pay.balanceToPay;

      return {
        booking: b,
        financials: fin,
        payment: pay,
        isEnded: ended,
      };
    });

    const isHistoricalOnly = !hasLiveBookings && Boolean(reportRecord?.historicalBanquetRevenue !== undefined);
    const grossRevenueAED = hasLiveBookings
      ? liveRevenue
      : reportRecord?.historicalBanquetRevenue ?? 0;
    const totalDirectCostsAED = hasLiveBookings
      ? liveTotalDirectCosts
      : reportRecord?.historicalDirectCosts ?? 0;
    const foodCostAED = hasLiveBookings ? liveFoodCost : 0;
    const hallCostAED = hasLiveBookings ? liveHallCost : Math.max(0, totalDirectCostsAED - foodCostAED);
    const partiesCount = hasLiveBookings
      ? monthBookings.length
      : reportRecord?.historicalPartiesCount ?? 0;
    const totalGuests = hasLiveBookings
      ? liveGuests
      : reportRecord?.historicalGuestsCount ?? 0;

    const grossProfitAED = grossRevenueAED - totalDirectCostsAED;
    const grossMarginPercent = grossRevenueAED > 0 ? (grossProfitAED / grossRevenueAED) * 100 : 0;

    const adSpendAED = reportRecord?.adSpendAED || 0;
    const impressions = reportRecord?.impressions || 0;
    const clicks = reportRecord?.clicks || 0;
    const leadsGenerated = reportRecord?.leadsGenerated || 0;
    const ctrPercent = reportRecord?.ctrPercent || (impressions > 0 ? (clicks / impressions) * 100 : 0);
    const cprAED =
      reportRecord?.cprAED && reportRecord.cprAED > 0
        ? reportRecord.cprAED
        : leadsGenerated > 0
        ? adSpendAED / leadsGenerated
        : 0;
    const cacAED = partiesCount > 0 ? adSpendAED / partiesCount : adSpendAED;
    const roas = adSpendAED > 0 ? parseFloat((grossRevenueAED / adSpendAED).toFixed(2)) : 0;
    const netProfitAfterMarketingAED = grossProfitAED - adSpendAED;
    const netMarginPercent = grossRevenueAED > 0 ? (netProfitAfterMarketingAED / grossRevenueAED) * 100 : 0;

    const aggregateForPdf: MonthlyDetailedAggregate = {
      monthKey,
      monthNumber: meta.monthNumber,
      monthLabel: meta.label,
      monthShort: meta.short,
      year: meta.year,
      partiesCount,
      completedPartiesCount: hasLiveBookings ? completedCount : partiesCount,
      upcomingPartiesCount: hasLiveBookings ? upcomingCount : 0,
      totalGuests,
      grossRevenueAED,
      foodCostAED,
      hallCostAED,
      totalDirectCostsAED,
      grossProfitAED,
      grossMarginPercent,
      adSpendAED,
      impressions,
      clicks,
      ctrPercent,
      leadsGenerated,
      cprAED,
      cacAED,
      roas,
      netProfitAfterMarketingAED,
      netMarginPercent,
      topPerformingCampaign: reportRecord?.topPerformingCampaign,
      notes: reportRecord?.notes,
      monthBookings,
      reportRecord,
    };

    return {
      meta,
      isCurrentMonth: monthKey === currentMonthStr,
      hasLiveBookings,
      isHistoricalOnly,
      hasAnyData: hasLiveBookings || Boolean(reportRecord),
      partiesCount,
      cateredCount,
      hallOnlyCount,
      completedCount,
      upcomingCount,
      totalGuests,
      avgGuestsPerParty: partiesCount > 0 ? Math.round(totalGuests / partiesCount) : 0,
      grossRevenueAED,
      foodCostAED,
      hallCostAED,
      liveStaffingExtraCost,
      totalDirectCostsAED,
      grossProfitAED,
      grossMarginPercent,
      liveCollected,
      liveBalanceDue,
      adSpendAED,
      leadsGenerated,
      cprAED,
      roas,
      netProfitAfterMarketingAED,
      netMarginPercent,
      hallBreakdown: [hallBreakdownMap.big, hallBreakdownMap.suite],
      eventRows,
      reportRecord,
      aggregateForPdf,
    };
  };

  const selectedMonthGeneralReport = useMemo(
    () => buildMonthlyGeneralReport(selectedGeneralMonthKey),
    [selectedGeneralMonthKey, bookings, activeReports, todayStr, currentMonthStr]
  );

  const priorMonthKey = getPreviousMonthKey(selectedGeneralMonthKey);
  const priorMonthGeneralReport = useMemo(
    () => buildMonthlyGeneralReport(priorMonthKey),
    [priorMonthKey, bookings, activeReports, todayStr, currentMonthStr]
  );

  const momRevenueDelta = selectedMonthGeneralReport.grossRevenueAED - priorMonthGeneralReport.grossRevenueAED;
  const momRevenueDeltaPct =
    priorMonthGeneralReport.grossRevenueAED > 0
      ? (momRevenueDelta / priorMonthGeneralReport.grossRevenueAED) * 100
      : null;

  const selectedMonthGoalProgress =
    revenueGoal > 0 ? Math.min(999, Math.round((selectedMonthGeneralReport.grossRevenueAED / revenueGoal) * 100)) : 0;

  const handleExportSelectedMonthCSV = () => {
    const rep = selectedMonthGeneralReport;
    const headers = [
      'Booking #',
      'Client',
      'Banquet Hall',
      'Event Date',
      'Service Type',
      'Guests',
      'Revenue (AED)',
      'Food Cost (AED)',
      'Hall & Overhead (AED)',
      'Total Direct Cost (AED)',
      'Net Gross Profit (AED)',
      'Collected (AED)',
      'Balance Due (AED)',
    ];

    const rows = rep.hasLiveBookings
      ? rep.eventRows.map(({ booking, financials, payment }) => [
          booking.bookingNumber,
          booking.clientName,
          booking.hallName,
          booking.eventDate,
          booking.hasFoodFromHotel ? 'Hotel Catered' : 'Hall-Only',
          booking.guestCount.toString(),
          financials.subtotalRevenue.toFixed(2),
          financials.foodCost.toFixed(2),
          (financials.hallCost + financials.staffingCost).toFixed(2),
          financials.totalDirectCosts.toFixed(2),
          financials.netGrossProfit.toFixed(2),
          payment.totalPaid.toFixed(2),
          payment.balanceToPay.toFixed(2),
        ])
      : [
          [
            `HIST-${rep.meta.monthKey}`,
            `${rep.meta.label} Historical Summary`,
            'Crystal Plaza Hotel',
            rep.meta.monthKey,
            'Monthly Historical Aggregate',
            rep.totalGuests.toString(),
            rep.grossRevenueAED.toFixed(2),
            rep.foodCostAED.toFixed(2),
            rep.hallCostAED.toFixed(2),
            rep.totalDirectCostsAED.toFixed(2),
            rep.grossProfitAED.toFixed(2),
            rep.grossRevenueAED.toFixed(2),
            '0.00',
          ],
        ];

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `CPH_General_Report_${rep.meta.monthKey}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // =========================================================================
  // RECHARTS LINE CHART: FINANCIAL PERFORMANCE (Monthly Net Profit Margin Trends)
  // Based strictly on finalized invoices (Paid, Partially Paid, Issued)
  // =========================================================================
  const finalizedInvoices = useMemo(() => {
    return invoices.filter(inv => 
      inv.status === 'Paid' || inv.status === 'Partially Paid' || inv.status === 'Issued'
    );
  }, [invoices]);

  const monthlyFinancialData = useMemo(() => {
    const map = new Map<string, {
      monthKey: string;
      monthLabel: string;
      revenue: number;
      costs: number;
      netProfit: number;
      invoiceCount: number;
      paidCount: number;
      guestCount: number;
    }>();

    const formatMonthLabel = (key: string) => {
      const [y, m] = key.split('-');
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const idx = parseInt(m, 10) - 1;
      return `${monthNames[idx] || m} ${y}`;
    };

    finalizedInvoices.forEach(inv => {
      const monthKey = inv.eventDate?.substring(0, 7) || inv.issueDate?.substring(0, 7) || currentMonthStr;
      if (!map.has(monthKey)) {
        map.set(monthKey, {
          monthKey,
          monthLabel: formatMonthLabel(monthKey),
          revenue: 0,
          costs: 0,
          netProfit: 0,
          invoiceCount: 0,
          paidCount: 0,
          guestCount: 0,
        });
      }
      const curr = map.get(monthKey)!;
      const invRevenue = inv.subtotal || inv.grandTotal || 0;
      const invCost = inv.internalTotalCost || 0;
      const invProfit = inv.internalGrossProfit !== undefined ? inv.internalGrossProfit : (invRevenue - invCost);

      curr.revenue += invRevenue;
      curr.costs += invCost;
      curr.netProfit += invProfit;
      curr.invoiceCount += 1;
      if (inv.status === 'Paid') curr.paidCount += 1;
      curr.guestCount += inv.guestCount || 0;
    });

    return Array.from(map.values())
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map(item => {
        const margin = item.revenue > 0 ? (item.netProfit / item.revenue) * 100 : 0;
        return {
          ...item,
          marginPercent: parseFloat(margin.toFixed(1)),
          revenueFormatted: formatCurrency(item.revenue),
          netProfitFormatted: formatCurrency(item.netProfit),
          costsFormatted: formatCurrency(item.costs),
        };
      });
  }, [finalizedInvoices]);

  const overallFinalizedRevenue = monthlyFinancialData.reduce((sum, m) => sum + m.revenue, 0);
  const overallFinalizedProfit = monthlyFinancialData.reduce((sum, m) => sum + m.netProfit, 0);
  const overallFinalizedMarginPercent = overallFinalizedRevenue > 0 
    ? parseFloat(((overallFinalizedProfit / overallFinalizedRevenue) * 100).toFixed(1)) 
    : 0;
  const bestMarginMonth = [...monthlyFinancialData].sort((a, b) => b.marginPercent - a.marginPercent)[0];

  // Custom Tooltip for the Financial Performance Recharts line chart
  const CustomFinancialPerformanceTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      const isTargetMet = data.marginPercent >= 45.0;
      return (
        <div className="bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-xl border border-[#D5E5DE] text-xs space-y-2 min-w-[240px]">
          <div className="font-extrabold text-[#192A24] text-sm border-b border-[#E2ECE7] pb-1.5 flex justify-between items-center">
            <span>{data.monthLabel}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F5EE] text-[#236B50]">
              {data.invoiceCount} {data.invoiceCount === 1 ? 'Invoice' : 'Invoices'}
            </span>
          </div>

          <div className="space-y-1.5 pt-0.5">
            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66]">Net Profit Margin:</span>
              <span className={`font-extrabold text-sm px-2 py-0.5 rounded-lg ${
                isTargetMet ? 'bg-[#E8F5EE] text-[#236B50]' : 'bg-amber-50 text-amber-700'
              }`}>
                {data.marginPercent}%
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66]">Invoiced Revenue:</span>
              <strong className="text-[#192A24] font-mono">{formatCurrency(data.revenue)}</strong>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66]">Direct COGS / Costs:</span>
              <span className="text-[#5A6F66] font-mono">{formatCurrency(data.costs)}</span>
            </div>

            <div className="flex justify-between items-center pt-1 border-t border-[#E2ECE7]">
              <span className="text-[#192A24] font-semibold">Net Realized Profit:</span>
              <strong className="text-[#236B50] font-mono">+{formatCurrency(data.netProfit)}</strong>
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#E2ECE7] text-[10px] text-[#5A6F66] flex items-center justify-between">
            <span>Target Benchmark: 45.0%</span>
            <span className={isTargetMet ? 'text-[#236B50] font-bold' : 'text-amber-600 font-bold'}>
              {isTargetMet ? '✓ Target Exceeded' : '⚠ Below 45% Target'}
            </span>
          </div>
        </div>
      );
    }
    return null;
  };

  // =========================================================================
  // RECHARTS LINE CHART: DAILY BANQUET REVENUE TRENDS (Synced to Selected Month)
  // =========================================================================
  const activeTrendMonthMeta = selectedMonthGeneralReport.meta;
  const chartDaysInMonth = activeTrendMonthMeta.daysInMonth;
  
  // Filter bookings for chart by selected month & hall
  const chartFilteredBookings = bookings.filter(b => {
    if (b.status === 'cancelled') return false;
    if (!b.eventDate.startsWith(activeTrendMonthMeta.monthKey)) return false;
    if (selectedHallFilter === 'all') return true;
    const selectedHallObj = halls.find(h => h.id === selectedHallFilter);
    return b.hallId === selectedHallFilter || (selectedHallObj && b.hallName === selectedHallObj.name);
  });

  // Construct continuous daily chart data for the selected month
  const dailyChartData = Array.from({ length: chartDaysInMonth }, (_, i) => {
    const dayNum = i + 1;
    const dateStr = `${activeTrendMonthMeta.monthKey}-${dayNum.toString().padStart(2, '0')}`;
    const dayLabel = `${activeTrendMonthMeta.short} ${dayNum}`;

    // Find all bookings on this specific day
    const dayBookings = chartFilteredBookings.filter(b => b.eventDate === dateStr);

    let dayRevenue = 0;
    let dayCosts = 0;
    const dayEventsList: string[] = [];

    dayBookings.forEach(b => {
      const fin = calculateEventFinancials(b);
      dayRevenue += fin.subtotalRevenue;
      dayCosts += fin.totalDirectCosts;
      dayEventsList.push(`${b.clientName} (${b.guestCount}g - ${b.hallName.replace('Crystal Plaza ', '')})`);
    });

    const dayProfit = dayRevenue - dayCosts;
    const dayMargin = dayRevenue > 0 ? (dayProfit / dayRevenue) * 100 : 0;

    return {
      date: dateStr,
      day: dayLabel,
      revenue: parseFloat(dayRevenue.toFixed(2)),
      costs: parseFloat(dayCosts.toFixed(2)),
      profit: parseFloat(dayProfit.toFixed(2)),
      margin: parseFloat(dayMargin.toFixed(1)),
      eventCount: dayBookings.length,
      events: dayEventsList,
    };
  });

  // Chart analytics summary metrics
  const totalChartRevenue = dailyChartData.reduce((sum, d) => sum + d.revenue, 0);
  const totalChartProfit = dailyChartData.reduce((sum, d) => sum + d.profit, 0);
  const daysWithEvents = dailyChartData.filter(d => d.revenue > 0);
  const peakDay = [...dailyChartData].sort((a, b) => b.revenue - a.revenue)[0];
  const averageDayRevenue = daysWithEvents.length > 0 ? totalChartRevenue / daysWithEvents.length : 0;

  // Custom Tooltip for the Recharts line chart
  const CustomChartTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-[#D5E5DE] text-xs space-y-1.5 min-w-[220px]">
          <div className="font-extrabold text-[#192A24] text-sm border-b border-[#E2ECE7] pb-1 flex justify-between items-center">
            <span>{data.day}, {activeTrendMonthMeta.year}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F5EE] text-[#236B50]">
              {data.eventCount} {data.eventCount === 1 ? 'Party' : 'Parties'}
            </span>
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66] flex items-center space-x-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#236B50]"></span>
                <span>Billed Revenue:</span>
              </span>
              <strong className="text-[#192A24] font-mono">{formatCurrency(data.revenue)}</strong>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66] flex items-center space-x-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]"></span>
                <span>Net Gross Profit:</span>
              </span>
              <strong className="text-[#236B50] font-mono">+{formatCurrency(data.profit)}</strong>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-[#5A6F66]">Hotel Direct Cost:</span>
              <span className="text-[#5A6F66] font-mono">{formatCurrency(data.costs)}</span>
            </div>

            <div className="flex justify-between items-center pt-1 border-t border-[#E2ECE7]">
              <span className="text-[#192A24] font-semibold">Profit Margin %:</span>
              <span className="font-extrabold text-[#236B50]">{data.margin}%</span>
            </div>
          </div>

          {data.events.length > 0 && (
            <div className="pt-1.5 border-t border-[#E2ECE7] text-[10px] text-[#5A6F66]">
              <div className="font-bold text-[#192A24] mb-0.5">Events Hosted:</div>
              {data.events.map((evt: string, idx: number) => (
                <div key={idx} className="truncate">• {evt}</div>
              ))}
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  // =========================================================================
  // PERIOD LEDGER TABLE (Daily / Weekly / Monthly)
  // =========================================================================
  const periodBookings = bookings.filter(b => {
    if (reportPeriod === 'daily') {
      return b.eventDate === todayStr;
    }
    if (reportPeriod === 'weekly') {
      return b.eventDate >= weekStartStr && b.eventDate <= weekEndStr;
    }
    if (reportPeriod === 'yearly') {
      return b.eventDate.startsWith(selectedYear);
    }
    return b.eventDate.startsWith(currentMonthStr);
  });

  const eventSummaries = periodBookings.map(b => ({
    booking: b,
    financials: calculateEventFinancials(b),
  }));

  const totalPeriodRevenue = eventSummaries.reduce((sum, item) => sum + item.financials.subtotalRevenue, 0);
  const totalPeriodCosts = eventSummaries.reduce((sum, item) => sum + item.financials.totalDirectCosts, 0);
  const totalPeriodFoodCost = eventSummaries.reduce((sum, item) => sum + item.financials.foodCost, 0);
  const totalPeriodFoodRevenue = eventSummaries.reduce((sum, item) => sum + item.financials.foodRevenue, 0);
  const totalPeriodProfit = totalPeriodRevenue - totalPeriodCosts;
  const averageMarginPercent = totalPeriodRevenue > 0 ? (totalPeriodProfit / totalPeriodRevenue) * 100 : 0;
  const foodCostRatioPercent = totalPeriodFoodRevenue > 0 ? (totalPeriodFoodCost / totalPeriodFoodRevenue) * 100 : 0;

  // CSV Export
  const handleExportCSV = () => {
    const headers = ['Booking #', 'Hotel', 'Client', 'Hall', 'Date', 'Guests', 'Revenue (AED)', 'Food Cost (AED)', 'Hall Cost (AED)', 'Staff Cost (AED)', 'Gross Profit (AED)', 'Margin %'];
    const rows = eventSummaries.map(s => [
      s.booking.bookingNumber,
      `"Crystal Plaza Hotel"`,
      `"${s.booking.clientName}"`,
      `"${s.booking.hallName}"`,
      s.booking.eventDate,
      s.booking.guestCount,
      s.financials.subtotalRevenue.toFixed(2),
      s.financials.foodCost.toFixed(2),
      s.financials.hallCost.toFixed(2),
      s.financials.staffingCost.toFixed(2),
      s.financials.netGrossProfit.toFixed(2),
      s.financials.overallProfitMarginPercent.toFixed(1),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `crystal_plaza_hotel_report_${reportPeriod}_${new Date().toISOString().substring(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-7 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center space-x-2 text-[#236B50] text-xs font-extrabold uppercase tracking-wider mb-1">
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Crystal Plaza Hotel • Financial Intelligence</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#192A24] font-['Plus_Jakarta_Sans'] flex items-center space-x-2.5 leading-snug">
            <TrendingUp className="w-6 h-6 text-[#236B50] shrink-0" />
            <span>Banquet &amp; Food Profitability Intelligence</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6F66] mt-0.5 max-w-2xl">
            Inspect current &amp; previous months general reports, multi-year Meta Ads ROAS ledgers, and event-level P&amp;L.
          </p>
        </div>

        {/* Main Intelligence View Switcher + GM Board Pack PDF */}
        <div className="flex flex-wrap items-center gap-2.5 self-start xl:self-auto max-w-full">
          {currentUser.role === 'general_manager' && onOpenBoardPack && (
            <button
              type="button"
              onClick={onOpenBoardPack}
              className="px-4 py-2.5 min-h-[40px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-amber-950 font-black text-xs shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Executive Board Pack PDF</span>
            </button>
          )}

          <div className="bg-[#EBF3EF] p-1.5 rounded-2xl border border-[#D5E5DE] flex flex-wrap gap-1 text-xs font-semibold shadow-xs max-w-full">
            <button
              type="button"
              onClick={() => setMainReportView('monthly_general')}
              className={`px-3.5 py-2 rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                mainReportView === 'monthly_general'
                  ? 'bg-[#236B50] text-white font-extrabold shadow-sm'
                  : 'text-[#3D5A4E] hover:text-[#192A24]'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Monthly General Report</span>
            </button>
            <button
              type="button"
              onClick={() => setMainReportView('annual_ledger')}
              className={`px-3.5 py-2 rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                mainReportView === 'annual_ledger'
                  ? 'bg-[#236B50] text-white font-extrabold shadow-sm'
                  : 'text-[#3D5A4E] hover:text-[#192A24]'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>12-Month &amp; Yearly Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => setMainReportView('trends_invoices')}
              className={`px-3.5 py-2 rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                mainReportView === 'trends_invoices'
                  ? 'bg-[#236B50] text-white font-extrabold shadow-sm'
                  : 'text-[#3D5A4E] hover:text-[#192A24]'
              }`}
            >
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span>Daily Trends &amp; Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => setMainReportView('event_ledger')}
              className={`px-3.5 py-2 rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                mainReportView === 'event_ledger'
                  ? 'bg-[#236B50] text-white font-extrabold shadow-sm'
                  : 'text-[#3D5A4E] hover:text-[#192A24]'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4 shrink-0" />
              <span>Event Costing Ledger</span>
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MONTHLY REVENUE GOAL SETTING CARD (Marketing & GM Only — Custom Goal Only)
          ===================================================================== */}
      <div className="bg-gradient-to-r from-emerald-950 via-[#1C5740] to-emerald-900 text-white p-5 sm:p-6 rounded-3xl shadow-sm border border-emerald-800/40 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center space-x-3.5 min-w-0 flex-1">
          <div className="w-12 h-12 rounded-2xl bg-amber-400 text-amber-950 flex items-center justify-center font-black shadow-md shrink-0">
            <Target className="w-6 h-6 text-amber-950" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200">
              <span className="font-bold text-amber-300">Management Target</span>
              <span aria-hidden="true">·</span>
              <span>Marketing &amp; General Manager Only</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-white mt-0.5 tabular-nums">
              Monthly Banquet Revenue Goal: AED {revenueGoal.toLocaleString()}
            </h3>
            <p className="text-xs text-emerald-200/80">
              Set a custom monthly sales benchmark for banquet halls. The live progress bar is reflected immediately on the Dashboard.
            </p>
            {goalSavedMsg && (
              <div className="mt-1.5 text-xs text-amber-300 font-bold flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{goalSavedMsg}</span>
              </div>
            )}
            {goalErrorMsg && (
              <div className="mt-1.5 text-xs text-rose-200 font-bold flex items-center space-x-1.5">
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>{goalErrorMsg}</span>
              </div>
            )}
          </div>
        </div>

        {canSetGoal ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseFloat(customGoalInput);
              handleUpdateGoal(parsed);
              if (Number.isFinite(parsed) && parsed > 0) {
                setCustomGoalInput('');
              }
            }}
            className="flex items-center gap-2 w-full lg:w-auto shrink-0"
          >
            <div className="relative flex-1 sm:flex-initial">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-500 pointer-events-none">
                AED
              </span>
              <input
                type="number"
                min="1"
                step="any"
                inputMode="numeric"
                value={customGoalInput}
                onChange={(e) => setCustomGoalInput(e.target.value)}
                placeholder="Enter custom goal"
                aria-label="Custom Monthly Revenue Goal in AED"
                className="w-full sm:w-44 min-h-[42px] pl-11 pr-3 py-2 bg-white text-neutral-900 rounded-xl text-xs font-mono tabular-nums font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 active:scale-98 text-amber-950 font-black text-xs rounded-xl shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              Set Goal
            </button>
          </form>
        ) : (
          <span className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-bold text-amber-200 self-start lg:self-auto whitespace-nowrap">
            Read-Only · Set by Marketing &amp; GM Only
          </span>
        )}
      </div>

      {/* =====================================================================
          VIEW 0: MONTHLY GENERAL REPORT (CURRENT & PREVIOUS MONTHS DROPDOWN)
          ===================================================================== */}
      {mainReportView === 'monthly_general' && (
        <div className="space-y-6">
          {/* Month Dropdown & Report Actions Toolbar */}
          <section className="bg-white border border-[#D5E5DE] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#236B50]">
                <span>{selectedMonthGeneralReport.isCurrentMonth ? 'Current Month General Report' : 'Previous Month Archive Report'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#5A6F66] font-semibold">
                  Compared vs {priorMonthGeneralReport.meta.label}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#192A24] tracking-tight">
                General Banquet &amp; Financial Report — {selectedMonthGeneralReport.meta.label}
              </h2>
              <p className="text-xs text-[#5A6F66]">
                Choose the current month or any previous month from the dropdown to inspect sales, hall split, direct COGS, receivables, and Meta Ads ROAS.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto xl:justify-end">
              {/* Month Selector Dropdown */}
              <div className="flex items-center gap-2 bg-[#F4F8F6] px-3.5 py-2 rounded-2xl border border-[#D5E5DE] min-h-[42px] w-full sm:w-auto">
                <Calendar className="w-4 h-4 text-[#236B50] shrink-0" />
                <label htmlFor="general-report-month-select" className="text-xs font-bold text-[#5A6F66] whitespace-nowrap">
                  Month:
                </label>
                <select
                  id="general-report-month-select"
                  value={selectedGeneralMonthKey}
                  onChange={(e) => setSelectedGeneralMonthKey(e.target.value)}
                  className="bg-transparent text-xs font-extrabold text-[#192A24] focus:outline-none cursor-pointer flex-1 sm:flex-initial pr-2"
                >
                  {availableReportMonths.map((opt) => (
                    <option key={opt.monthKey} value={opt.monthKey}>
                      {opt.optionLabel}
                    </option>
                  ))}
                </select>
              </div>

              {!selectedMonthGeneralReport.isCurrentMonth && (
                <button
                  type="button"
                  onClick={() => setSelectedGeneralMonthKey(currentMonthStr)}
                  className="px-3.5 py-2 min-h-[42px] rounded-xl bg-[#E8F5EE] hover:bg-[#D5ECE0] text-[#1C5740] border border-[#C5E5D5] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Jump to Current Month
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedGeneralMonthKey(priorMonthKey)}
                disabled={!availableReportMonths.some((m) => m.monthKey === priorMonthKey)}
                className="px-3.5 py-2 min-h-[42px] rounded-xl bg-white hover:bg-[#F4F8F6] disabled:opacity-40 text-[#192A24] border border-[#D5E5DE] text-xs font-bold transition-colors flex items-center space-x-1 cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Previous Month</span>
              </button>

              <button
                type="button"
                onClick={handleExportSelectedMonthCSV}
                className="px-3.5 py-2 min-h-[42px] rounded-xl bg-white hover:bg-[#F4F8F6] text-[#192A24] border border-[#D5E5DE] text-xs font-bold transition-colors flex items-center space-x-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#236B50] shrink-0" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setMonthlyPdfPreview(selectedMonthGeneralReport.aggregateForPdf)}
                className="px-4 py-2 min-h-[42px] rounded-xl bg-[#236B50] hover:bg-[#1B553F] text-white text-xs font-extrabold transition-colors flex items-center space-x-1.5 shadow-xs cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Print / PDF Report</span>
              </button>
            </div>
          </section>

          {/* 6-Card Executive KPI Strip for Selected Month */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {/* 1. Gross Revenue */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66]">
                Banquet Sales ({selectedMonthGeneralReport.meta.short})
              </div>
              <div className="text-xl font-black text-[#192A24] font-mono tabular-nums">
                {formatCurrency(selectedMonthGeneralReport.grossRevenueAED)}
              </div>
              <div className="text-xs font-bold tabular-nums">
                {momRevenueDeltaPct !== null ? (
                  <span className={momRevenueDelta >= 0 ? 'text-[#236B50]' : 'text-rose-700'}>
                    {momRevenueDelta >= 0 ? '+' : ''}
                    {momRevenueDeltaPct.toFixed(1)}% vs {priorMonthGeneralReport.meta.short}
                  </span>
                ) : selectedMonthGeneralReport.isCurrentMonth ? (
                  <span className="text-[#236B50]">{selectedMonthGoalProgress}% of monthly goal</span>
                ) : (
                  <span className="text-[#5A6F66]">Baseline period</span>
                )}
              </div>
            </div>

            {/* 2. Direct Costs */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66]">
                Total Direct COGS
              </div>
              <div className="text-xl font-black text-[#192A24] font-mono tabular-nums">
                {formatCurrency(selectedMonthGeneralReport.totalDirectCostsAED)}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                {selectedMonthGeneralReport.hasLiveBookings
                  ? `Food: ${formatCurrency(selectedMonthGeneralReport.foodCostAED)} · Hall: ${formatCurrency(selectedMonthGeneralReport.hallCostAED)}`
                  : 'Verified historical direct cost'}
              </div>
            </div>

            {/* 3. Net Gross Profit & Margin */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#236B50]">
                Gross Profit &amp; Margin
              </div>
              <div className="text-xl font-black text-[#236B50] font-mono tabular-nums">
                {formatCurrency(selectedMonthGeneralReport.grossProfitAED)}
              </div>
              <div className="text-xs font-bold text-[#236B50] tabular-nums">
                {formatPercent(selectedMonthGeneralReport.grossMarginPercent)} Net Margin
              </div>
            </div>

            {/* 4. Events & Guests */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66]">
                Banquet Parties &amp; Guests
              </div>
              <div className="text-xl font-black text-[#192A24] font-mono tabular-nums">
                {selectedMonthGeneralReport.partiesCount} {selectedMonthGeneralReport.partiesCount === 1 ? 'Event' : 'Events'}
              </div>
              <div className="text-xs text-[#5A6F66] tabular-nums">
                {selectedMonthGeneralReport.totalGuests.toLocaleString()} guests
                {selectedMonthGeneralReport.hasLiveBookings
                  ? ` (${selectedMonthGeneralReport.cateredCount} Catered · ${selectedMonthGeneralReport.hallOnlyCount} Hall-Only)`
                  : ''}
              </div>
            </div>

            {/* 5. Cash Collected & Balance Due */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66]">
                Cash &amp; Receivables
              </div>
              <div className="text-xl font-black text-[#192A24] font-mono tabular-nums">
                {selectedMonthGeneralReport.hasLiveBookings
                  ? formatCurrency(selectedMonthGeneralReport.liveCollected)
                  : formatCurrency(selectedMonthGeneralReport.grossRevenueAED)}
              </div>
              <div
                className={`text-xs font-bold tabular-nums ${
                  selectedMonthGeneralReport.liveBalanceDue > 0 ? 'text-amber-700' : 'text-[#236B50]'
                }`}
              >
                {selectedMonthGeneralReport.hasLiveBookings
                  ? selectedMonthGeneralReport.liveBalanceDue > 0
                    ? `Due: ${formatCurrency(selectedMonthGeneralReport.liveBalanceDue)}`
                    : 'All month balances settled'
                  : 'Historical settled ledger'}
              </div>
            </div>

            {/* 6. Meta Ads & Blended ROAS */}
            <div className="bg-white border border-[#D5E5DE] rounded-3xl p-5 shadow-xs space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5A6F66]">
                Meta Ad Spend &amp; ROAS
              </div>
              <div className="text-xl font-black text-amber-800 font-mono tabular-nums">
                {formatCurrency(selectedMonthGeneralReport.adSpendAED)}
              </div>
              <div className="text-xs font-bold text-[#236B50] tabular-nums">
                {selectedMonthGeneralReport.roas > 0
                  ? `${selectedMonthGeneralReport.roas.toFixed(2)}x ROAS · ${selectedMonthGeneralReport.leadsGenerated} leads`
                  : `${selectedMonthGeneralReport.leadsGenerated} leads recorded`}
              </div>
            </div>
          </div>

          {/* 2-Hall Breakdown Table (Live Booking Months) */}
          <section className="bg-white border border-[#E2ECE7] rounded-3xl overflow-hidden shadow-xs">
            <div className="p-5 sm:p-6 border-b border-[#E2ECE7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#192A24]">
                  Hall-by-Hall Performance Breakdown — {selectedMonthGeneralReport.meta.label}
                </h3>
                <p className="text-xs text-[#5A6F66]">
                  Revenue, direct costs, gross profit, and cash collections split across First Floor Big Hall and Suite Room Hall.
                </p>
              </div>
              <span className="text-xs font-bold text-[#236B50] whitespace-nowrap">
                {selectedMonthGeneralReport.hasLiveBookings
                  ? `${selectedMonthGeneralReport.partiesCount} Active / Completed Bookings`
                  : selectedMonthGeneralReport.isHistoricalOnly
                  ? 'Historical Aggregate Record'
                  : 'No Recorded Events'}
              </span>
            </div>

            {selectedMonthGeneralReport.hasLiveBookings ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAF9] text-[#5A6F66] uppercase text-[10px] font-extrabold border-b border-[#E2ECE7]">
                    <tr>
                      <th className="py-3 px-4">Banquet Hall</th>
                      <th className="py-3 px-4 text-center">Events (Cat / Hall)</th>
                      <th className="py-3 px-4 text-center">Guests</th>
                      <th className="py-3 px-4 text-right">Revenue</th>
                      <th className="py-3 px-4 text-right">Direct COGS</th>
                      <th className="py-3 px-4 text-right">Net Profit</th>
                      <th className="py-3 px-4 text-right">Margin %</th>
                      <th className="py-3 px-4 text-right">Collected</th>
                      <th className="py-3 px-4 text-right">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
                    {selectedMonthGeneralReport.hallBreakdown.map((h) => {
                      const margin = h.revenue > 0 ? (h.netProfit / h.revenue) * 100 : 0;
                      return (
                        <tr key={h.hallName} className="hover:bg-[#FAFDFB]">
                          <td className="py-3 px-4 font-extrabold text-[#192A24]">{h.hallName}</td>
                          <td className="py-3 px-4 text-center font-semibold text-[#3D5A4E]">
                            {h.events} ({h.catered} / {h.hallOnly})
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-[#192A24]">
                            {h.guests.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-[#192A24]">
                            {formatCurrency(h.revenue)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#5A6F66]">
                            {formatCurrency(h.directCosts)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-[#236B50]">
                            +{formatCurrency(h.netProfit)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-[#236B50]">
                            {formatPercent(margin)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#192A24]">
                            {formatCurrency(h.collected)}
                          </td>
                          <td className={`py-3 px-4 text-right font-mono font-bold ${h.balanceDue > 0 ? 'text-amber-700' : 'text-[#236B50]'}`}>
                            {formatCurrency(h.balanceDue)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-[#F4F8F6] font-extrabold">
                      <td className="py-3 px-4 text-[#192A24]">Hotel Combined Total</td>
                      <td className="py-3 px-4 text-center text-[#192A24]">
                        {selectedMonthGeneralReport.partiesCount} ({selectedMonthGeneralReport.cateredCount} / {selectedMonthGeneralReport.hallOnlyCount})
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[#192A24]">
                        {selectedMonthGeneralReport.totalGuests.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#192A24]">
                        {formatCurrency(selectedMonthGeneralReport.grossRevenueAED)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#5A6F66]">
                        {formatCurrency(selectedMonthGeneralReport.totalDirectCostsAED)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#236B50]">
                        +{formatCurrency(selectedMonthGeneralReport.grossProfitAED)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#236B50]">
                        {formatPercent(selectedMonthGeneralReport.grossMarginPercent)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#192A24]">
                        {formatCurrency(selectedMonthGeneralReport.liveCollected)}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono ${selectedMonthGeneralReport.liveBalanceDue > 0 ? 'text-amber-700' : 'text-[#236B50]'}`}>
                        {formatCurrency(selectedMonthGeneralReport.liveBalanceDue)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-5 sm:p-6 bg-[#FAFDFB] text-xs text-[#3D5A4E] space-y-2">
                {selectedMonthGeneralReport.isHistoricalOnly ? (
                  <>
                    <div className="font-extrabold text-[#192A24]">
                      Historical Month Summary ({selectedMonthGeneralReport.meta.label})
                    </div>
                    <p>
                      {selectedMonthGeneralReport.meta.label} is stored as a consolidated monthly hotel ledger ({selectedMonthGeneralReport.partiesCount} parties,{' '}
                      {selectedMonthGeneralReport.totalGuests.toLocaleString()} guests, Revenue {formatCurrency(selectedMonthGeneralReport.grossRevenueAED)}, Net Gross Profit{' '}
                      {formatCurrency(selectedMonthGeneralReport.grossProfitAED)}).
                    </p>
                    {selectedMonthGeneralReport.reportRecord?.topPerformingCampaign && (
                      <div className="text-[#236B50] font-semibold">
                        Top Campaign: {selectedMonthGeneralReport.reportRecord.topPerformingCampaign}
                      </div>
                    )}
                    {selectedMonthGeneralReport.reportRecord?.notes && (
                      <div className="text-[#5A6F66]">{selectedMonthGeneralReport.reportRecord.notes}</div>
                    )}
                  </>
                ) : (
                  <div className="text-[#5A6F66]">
                    No banquet events or Meta Ads reports were recorded for {selectedMonthGeneralReport.meta.label}.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Monthly Itemized Events List (Mobile Cards + Desktop Table) */}
          {selectedMonthGeneralReport.hasLiveBookings && (
            <section className="bg-white border border-[#E2ECE7] rounded-3xl overflow-hidden shadow-xs">
              <div className="p-5 sm:p-6 border-b border-[#E2ECE7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#192A24]">
                    Banquet Bookings Register — {selectedMonthGeneralReport.meta.label}
                  </h3>
                  <p className="text-xs text-[#5A6F66]">
                    Every non-cancelled banquet booking hosted or scheduled in {selectedMonthGeneralReport.meta.label}.
                  </p>
                </div>
                <span className="text-xs font-bold text-[#236B50] tabular-nums whitespace-nowrap">
                  {selectedMonthGeneralReport.completedCount} Finished · {selectedMonthGeneralReport.upcomingCount} Upcoming
                </span>
              </div>

              {/* Mobile Card View */}
              <div className="divide-y divide-[#E2ECE7] md:hidden">
                {selectedMonthGeneralReport.eventRows.map(({ booking, financials, payment, isEnded }) => (
                  <div key={booking.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-[#5A6F66]">
                          {booking.bookingNumber} · {booking.eventDate}
                        </div>
                        <div className="text-sm font-extrabold text-[#192A24]">{booking.clientName}</div>
                        <div className="text-[#3D5A4E]">
                          {booking.hallName} · {booking.hasFoodFromHotel ? 'Hotel Catered' : 'Hall-Only'} · {booking.guestCount} guests
                        </div>
                      </div>
                      <span className={`font-bold whitespace-nowrap ${isEnded ? 'text-[#236B50]' : 'text-blue-700'}`}>
                        {isEnded ? 'Finished' : 'Scheduled'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0F5F2] tabular-nums">
                      <div>
                        <span className="text-[11px] text-[#5A6F66] block">Revenue</span>
                        <span className="font-mono font-bold text-[#192A24]">{formatCurrency(financials.subtotalRevenue)}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#5A6F66] block">Profit</span>
                        <span className="font-mono font-extrabold text-[#236B50]">+{formatCurrency(financials.netGrossProfit)}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#5A6F66] block">Balance</span>
                        <span className={`font-mono font-bold ${payment.balanceToPay > 0 ? 'text-amber-700' : 'text-[#236B50]'}`}>
                          {payment.isBalanceSettled ? 'Settled' : formatCurrency(payment.balanceToPay)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAF9] text-[#5A6F66] uppercase text-[10px] font-extrabold border-b border-[#E2ECE7]">
                    <tr>
                      <th className="py-3 px-4">Booking # &amp; Client</th>
                      <th className="py-3 px-4">Hall &amp; Service</th>
                      <th className="py-3 px-4">Event Date</th>
                      <th className="py-3 px-4 text-center">Guests</th>
                      <th className="py-3 px-4 text-right">Revenue</th>
                      <th className="py-3 px-4 text-right">Direct COGS</th>
                      <th className="py-3 px-4 text-right">Gross Profit</th>
                      <th className="py-3 px-4 text-right">Payment Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
                    {selectedMonthGeneralReport.eventRows.map(({ booking, financials, payment, isEnded }) => (
                      <tr key={booking.id} className="hover:bg-[#FAFDFB]">
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-[#192A24]">{booking.clientName}</div>
                          <div className="text-[11px] font-mono text-[#5A6F66]">
                            {booking.bookingNumber} · {isEnded ? 'Party Ended' : 'Scheduled'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#192A24]">{booking.hallName}</div>
                          <div className="text-[11px] text-[#236B50] font-bold">
                            {booking.hasFoodFromHotel ? 'Hotel Catered' : 'Hall-Only'}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#5A6F66]">{booking.eventDate}</td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-[#192A24]">{booking.guestCount}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#192A24]">
                          {formatCurrency(financials.subtotalRevenue)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#5A6F66]">
                          {formatCurrency(financials.totalDirectCosts)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-[#236B50]">
                          +{formatCurrency(financials.netGrossProfit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">
                          {payment.isBalanceSettled ? (
                            <span className="text-[#236B50]">Settled</span>
                          ) : (
                            <span className="text-amber-700">Due {formatCurrency(payment.balanceToPay)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* =====================================================================
          VIEW 1: ANNUAL 12-MONTH LEDGER & MONTHLY/YEARLY REPORT GENERATOR
          ===================================================================== */}
      {mainReportView === 'annual_ledger' && (
        <BanquetHistoricalLedgerReport
          bookings={bookings}
          marketingReports={activeReports}
          currentUser={currentUser}
          onSaveReport={handleSaveReport}
          onSaveReportsBatch={handleSaveReportsBatch}
          onRestoreReports={handleRestoreReports}
          onNavigateToDataManagement={onNavigateToDataManagement}
        />
      )}

      {/* =====================================================================
          VIEW 2: DAILY REVENUE & INVOICE MARGIN TRENDS
          ===================================================================== */}
      {mainReportView === 'trends_invoices' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#E2ECE7]">
            <div className="text-xs text-[#5A6F66]">
              Filter period for daily/weekly/monthly finalized invoices:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reportPeriod === 'yearly' && (
                <div className="bg-[#EBF3EF] p-1 rounded-2xl border border-[#D5E5DE] flex text-xs font-semibold">
                  <button
                    onClick={() => setSelectedYear('2026')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      selectedYear === '2026' ? 'bg-[#236B50] text-white font-bold shadow-xs' : 'text-[#3D5A4E]'
                    }`}
                  >
                    2026
                  </button>
                  <button
                    onClick={() => setSelectedYear('2025')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      selectedYear === '2025' ? 'bg-[#236B50] text-white font-bold shadow-xs' : 'text-[#3D5A4E]'
                    }`}
                  >
                    2025
                  </button>
                </div>
              )}

              <div className="bg-[#EBF3EF] p-1 rounded-2xl border border-[#D5E5DE] flex text-xs font-semibold">
                <button
                  onClick={() => setReportPeriod('daily')}
                  className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                    reportPeriod === 'daily'
                      ? 'bg-[#236B50] text-white font-bold shadow-xs'
                      : 'text-[#3D5A4E] hover:text-[#192A24]'
                  }`}
                >
                  Daily
                </button>
                <button
                  onClick={() => setReportPeriod('weekly')}
                  className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                    reportPeriod === 'weekly'
                      ? 'bg-[#236B50] text-white font-bold shadow-xs'
                      : 'text-[#3D5A4E] hover:text-[#192A24]'
                  }`}
                >
                  Weekly
                </button>
                <button
                  onClick={() => setReportPeriod('monthly')}
                  className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                    reportPeriod === 'monthly'
                      ? 'bg-[#236B50] text-white font-bold shadow-xs'
                      : 'text-[#3D5A4E] hover:text-[#192A24]'
                  }`}
                >
                  Monthly
                </button>
                <button
                  onClick={() => setReportPeriod('yearly')}
                  className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                    reportPeriod === 'yearly'
                      ? 'bg-[#236B50] text-white font-bold shadow-xs'
                      : 'text-[#3D5A4E] hover:text-[#192A24]'
                  }`}
                >
                  Yearly
                </button>
              </div>

              <button
                onClick={handleExportCSV}
                className="flex items-center space-x-1.5 px-4 py-2 rounded-full bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] text-xs font-bold transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Remaining charts when mainReportView === 'trends_invoices' */}
      {mainReportView === 'trends_invoices' && (
        <>
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-6 shadow-sm space-y-6">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2ECE7] gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 text-[#236B50] text-xs font-extrabold uppercase tracking-wider">
              <TrendingUp className="w-4 h-4" />
              <span>Crystal Plaza Hotel • Financial Performance</span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#192A24]">
              Monthly Net Profit Margin Trends (Finalized Invoices)
            </h2>
            <p className="text-xs text-[#5A6F66]">
              Historical trajectory of net profit margins across months based strictly on finalized and paid banquet invoices.
            </p>
          </div>

          <div className="flex items-center space-x-2 self-start sm:self-auto">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#E8F5EE] text-[#236B50] border border-[#C5E5D5]">
              {finalizedInvoices.length} Finalized Invoices
            </span>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#FAF5E8] text-[#D97706] border border-[#F3E2B8]">
              Target: 45.0% Margin
            </span>
          </div>
        </div>

        {/* Quick KPI Cards for Financial Performance */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Average Net Margin</div>
            <div className="text-base sm:text-lg font-extrabold text-[#236B50] mt-0.5">
              {formatPercent(overallFinalizedMarginPercent)}
            </div>
            <div className="text-[10px] text-[#236B50] font-semibold mt-0.5">
              Across all finalized invoices
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Best Performing Month</div>
            <div className="text-base sm:text-lg font-extrabold text-[#192A24] mt-0.5">
              {bestMarginMonth?.monthLabel || 'N/A'}
            </div>
            <div className="text-[10px] text-[#236B50] font-bold mt-0.5">
              {bestMarginMonth?.marginPercent || 0}% Peak Margin
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Finalized Revenue</div>
            <div className="text-base sm:text-lg font-extrabold text-[#192A24] mt-0.5 font-mono">
              {formatCurrency(overallFinalizedRevenue)}
            </div>
            <div className="text-[10px] text-[#5A6F66] mt-0.5">
              {finalizedInvoices.length} Invoiced Parties
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Realized Net Profit</div>
            <div className="text-base sm:text-lg font-extrabold text-[#236B50] mt-0.5 font-mono">
              +{formatCurrency(overallFinalizedProfit)}
            </div>
            <div className="text-[10px] text-[#236B50] font-bold mt-0.5">
              AED Net Profit Generated
            </div>
          </div>
        </div>

        {/* Recharts Line Chart */}
        <div className="h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={monthlyFinancialData}
              margin={{ top: 15, right: 30, left: 0, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2ECE7" vertical={false} />
              <XAxis 
                dataKey="monthLabel" 
                tick={{ fontSize: 11, fill: '#5A6F66' }}
                stroke="#D5E5DE"
              />
              <YAxis 
                yAxisId="margin"
                domain={[0, 60]}
                unit="%"
                tick={{ fontSize: 11, fill: '#5A6F66' }}
                stroke="#D5E5DE"
              />
              <YAxis 
                yAxisId="rev"
                orientation="right"
                tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`}
                unit=" AED"
                tick={{ fontSize: 11, fill: '#5A6F66' }}
                stroke="#D5E5DE"
              />
              <Tooltip content={<CustomFinancialPerformanceTooltip />} />
              <Legend 
                wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
              />
              <ReferenceLine 
                yAxisId="margin" 
                y={45} 
                stroke="#D97706" 
                strokeDasharray="4 4" 
                label={{ value: 'Target 45% Margin', fill: '#D97706', fontSize: 10, position: 'insideTopLeft' }} 
              />
              <Line 
                yAxisId="margin"
                type="monotone" 
                dataKey="marginPercent" 
                name="Net Profit Margin (%)" 
                stroke="#236B50" 
                strokeWidth={3}
                dot={{ r: 5, fill: '#236B50', strokeWidth: 2, stroke: '#FFFFFF' }}
                activeDot={{ r: 8, fill: '#1E5D46' }}
              />
              <Line 
                yAxisId="rev"
                type="monotone" 
                dataKey="revenue" 
                name="Invoiced Revenue (AED)" 
                stroke="#10B981" 
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: '#10B981' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly Breakdown Cards */}
        <div className="pt-2 border-t border-[#E2ECE7]">
          <div className="text-xs font-bold text-[#192A24] mb-3 flex items-center space-x-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#236B50]" />
            <span>Monthly Finalized Invoices Summary Breakdown</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {monthlyFinancialData.map(m => {
              const meetsTarget = m.marginPercent >= 45.0;
              return (
                <div key={m.monthKey} className="p-3.5 rounded-2xl bg-[#FAFDFB] border border-[#E2ECE7] hover:border-[#CADBD2] transition-colors space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#192A24] text-xs">{m.monthLabel}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      meetsTarget ? 'bg-[#E8F5EE] text-[#236B50]' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {m.marginPercent}% Margin
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] text-[#5A6F66]">
                    <div className="flex justify-between">
                      <span>Invoiced Revenue:</span>
                      <strong className="text-[#192A24] font-mono">{formatCurrency(m.revenue)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Direct COGS:</span>
                      <span className="font-mono">{formatCurrency(m.costs)}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-[#E2ECE7]">
                      <span className="font-bold text-[#236B50]">Net Profit:</span>
                      <strong className="text-[#236B50] font-mono">+{formatCurrency(m.netProfit)}</strong>
                    </div>
                  </div>
                  <div className="text-[10px] text-[#5A6F66] flex justify-between pt-0.5">
                    <span>{m.invoiceCount} Invoices ({m.paidCount} Paid)</span>
                    <span>{m.guestCount} Guests</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* =====================================================================
          RECHARTS LINE CHART: DAILY BANQUET REVENUE TRENDS (Selected Month)
          ===================================================================== */}
      <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 sm:p-6 shadow-sm space-y-6">
        
        {/* Chart Header with Month & Venue Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-[#E2ECE7] gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-[#192A24]">
              Daily Banquet Revenue Trends — {activeTrendMonthMeta.label}
            </h2>
            <p className="text-xs text-[#5A6F66]">
              Daily banquet revenue and gross profit trajectory across {activeTrendMonthMeta.label} for Crystal Plaza Hotel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <div className="flex items-center gap-2 bg-[#F6FAF8] px-3 py-1.5 rounded-2xl border border-[#D5E5DE]">
              <Calendar className="w-3.5 h-3.5 text-[#236B50] shrink-0" />
              <select
                value={selectedGeneralMonthKey}
                onChange={(e) => setSelectedGeneralMonthKey(e.target.value)}
                aria-label="Choose month for daily banquet revenue chart"
                className="bg-transparent text-xs font-bold text-[#192A24] focus:outline-none cursor-pointer py-1 pr-1"
              >
                {availableReportMonths.map((opt) => (
                  <option key={opt.monthKey} value={opt.monthKey}>
                    {opt.optionLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center space-x-2 bg-[#F6FAF8] p-1.5 rounded-2xl border border-[#D5E5DE]">
              <span className="text-xs font-bold text-[#236B50] pl-2 flex items-center space-x-1">
                <Building className="w-3.5 h-3.5 shrink-0" />
                <span>Venue:</span>
              </span>
              <select
                value={selectedHallFilter}
                onChange={(e) => setSelectedHallFilter(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#192A24] focus:outline-none cursor-pointer py-1 px-2.5 rounded-xl"
              >
                <option value="all">Crystal Plaza Hotel (All Banquet Halls)</option>
                {halls.map(h => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Quick Analytic Metric Pills for Chart */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Month-to-Date Revenue</div>
            <div className="text-base sm:text-lg font-extrabold text-[#192A24] mt-0.5 font-mono">
              {formatCurrency(totalChartRevenue)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#E8F5EE] border border-[#C5E5D5]">
            <div className="text-[11px] text-[#1D6047] font-medium">Month-to-Date Profit</div>
            <div className="text-base sm:text-lg font-extrabold text-[#236B50] mt-0.5 font-mono">
              +{formatCurrency(totalChartProfit)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Peak Revenue Day</div>
            <div className="text-base sm:text-lg font-extrabold text-[#192A24] mt-0.5 font-mono">
              {peakDay?.revenue > 0 ? `${formatCurrency(peakDay.revenue)} (${peakDay.day})` : '0 AED'}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#F8FAF9] border border-[#E2ECE7]">
            <div className="text-[11px] text-[#5A6F66] font-medium">Average Active Day Revenue</div>
            <div className="text-base sm:text-lg font-extrabold text-[#192A24] mt-0.5 font-mono">
              {formatCurrency(averageDayRevenue)}
            </div>
          </div>
        </div>

        {/* The Recharts Line Chart Container */}
        <div className="w-full h-80 sm:h-96 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={dailyChartData}
              margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E5EFEA" vertical={false} />
              <XAxis 
                dataKey="day" 
                tick={{ fill: '#5A6F66', fontSize: 11, fontWeight: 500 }}
                axisLine={{ stroke: '#D5E5DE' }}
                tickLine={false}
                interval={2}
              />
              <YAxis 
                tick={{ fill: '#5A6F66', fontSize: 11 }}
                axisLine={{ stroke: '#D5E5DE' }}
                tickLine={false}
                tickFormatter={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}`}
              />
              <Tooltip content={<CustomChartTooltip />} />
              <Legend 
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '16px', fontSize: '12px', fontWeight: 600 }}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                name="Daily Banquet Revenue (AED)"
                stroke="#236B50"
                strokeWidth={3}
                dot={{ r: 3.5, fill: '#236B50', strokeWidth: 1.5, stroke: '#FFFFFF' }}
                activeDot={{ r: 6.5, fill: '#236B50', stroke: '#FFFFFF', strokeWidth: 2.5 }}
              />
              <Line
                type="monotone"
                dataKey="profit"
                name="Daily Gross Profit (AED)"
                stroke="#10B981"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 2.5, fill: '#10B981', strokeWidth: 1, stroke: '#FFFFFF' }}
                activeDot={{ r: 5.5, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      </>
      )}

      {/* =====================================================================
          VIEW 3: EVENT COSTING LEDGER & SUMMARY METRICS
          ===================================================================== */}
      {mainReportView === 'event_ledger' && (
        <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="text-xs font-bold text-[#5A6F66] uppercase tracking-wider">Period Gross Revenue</div>
          <div className="text-2xl font-extrabold text-[#192A24] mt-1.5">{formatCurrency(totalPeriodRevenue)}</div>
          <div className="text-xs text-[#5A6F66] mt-1">{periodBookings.length} Banquet Events ({reportPeriod})</div>
        </div>

        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="text-xs font-bold text-[#5A6F66] uppercase tracking-wider">Total Direct COGS</div>
          <div className="text-2xl font-extrabold text-[#192A24] mt-1.5">{formatCurrency(totalPeriodCosts)}</div>
          <div className="text-xs text-[#5A6F66] mt-1">Food: {formatCurrency(totalPeriodFoodCost)}</div>
        </div>

        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="text-xs font-bold text-[#236B50] uppercase tracking-wider">Net Gross Profit</div>
          <div className="text-2xl font-extrabold text-[#236B50] mt-1.5">+{formatCurrency(totalPeriodProfit)}</div>
          <div className="text-xs text-[#236B50] font-bold mt-1">AED Profit Generated</div>
        </div>

        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="text-xs font-bold text-[#5A6F66] uppercase tracking-wider">Average Profit Margin</div>
          <div className="text-2xl font-extrabold text-[#236B50] mt-1.5">{formatPercent(averageMarginPercent)}</div>
          <div className="text-xs text-[#5A6F66] mt-1">Food Cost: {formatPercent(foodCostRatioPercent)}</div>
        </div>
      </div>

      {/* =====================================================================
          INDIVIDUAL BANQUET EVENT FINANCIAL LEDGER TABLE
          ===================================================================== */}
      <div className="bg-white border border-[#E2ECE7] rounded-3xl overflow-hidden shadow-sm">
        <div className="p-5 sm:p-6 border-b border-[#E2ECE7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-[#192A24] text-base">Individual Banquet Event Financial Ledger</h3>
            <p className="text-xs text-[#5A6F66]">
              Detailed breakdown of revenue, kitchen food cost, and profit margin for each party at Crystal Plaza Hotel.
            </p>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#E8F5EE] text-[#236B50] border border-[#C5E5D5] self-start sm:self-auto whitespace-nowrap">
            {periodBookings.length} Events in {reportPeriod}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF9] text-[#5A6F66] border-b border-[#E2ECE7] font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">BEO Number & Client</th>
                <th className="py-3 px-4">Venue & Hall</th>
                <th className="py-3 px-4">Event Date</th>
                <th className="py-3 px-4 text-center">Guests</th>
                <th className="py-3 px-4 text-right">Charged Subtotal</th>
                <th className="py-3 px-4 text-right">Food Cost</th>
                <th className="py-3 px-4 text-right">Gross Profit</th>
                <th className="py-3 px-4 text-right">Profit Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2ECE7] tabular-nums">
              {eventSummaries.map(({ booking, financials }) => (
                <tr key={booking.id} className="hover:bg-[#F6FAF8] transition-colors">
                  <td className="py-3 px-4 font-bold text-[#192A24]">
                    <div>{booking.clientName}</div>
                    <span className="text-[11px] text-[#5A6F66] font-mono font-normal">{booking.bookingNumber}</span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#192A24]">{booking.hallName}</div>
                    <div className="text-[11px] text-[#236B50] font-bold">Crystal Plaza Hotel</div>
                  </td>
                  <td className="py-3 px-4 text-[#5A6F66] font-medium">{booking.eventDate}</td>
                  <td className="py-3 px-4 text-center font-bold text-[#192A24]">{booking.guestCount}</td>
                  <td className="py-3 px-4 text-right font-extrabold text-[#192A24] font-mono">
                    {formatCurrency(financials.subtotalRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#5A6F66]">
                    {formatCurrency(financials.foodCost)}
                  </td>
                  <td className="py-3 px-4 text-right font-extrabold text-[#236B50] font-mono">
                    +{formatCurrency(financials.netGrossProfit)}
                  </td>
                  <td className="py-3 px-4 text-right font-extrabold text-[#236B50]">
                    <span className="px-2 py-0.5 rounded-full bg-[#E8F5EE] border border-[#C5E5D5]">
                      {formatPercent(financials.overallProfitMarginPercent)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {monthlyPdfPreview && (
        <MonthlyReportDocModal
          data={monthlyPdfPreview}
          currentUser={currentUser}
          onClose={() => setMonthlyPdfPreview(null)}
        />
      )}
    </div>
  );
};
