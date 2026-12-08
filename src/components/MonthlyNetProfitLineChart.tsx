import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { BookingEvent, MetaAdMonthlyReport } from '../types';
import {
  calculateEventFinancials,
  formatCurrency,
  getLiveTodayInfo,
} from '../utils/costCalculations';

interface MonthlyNetProfitLineChartProps {
  bookings: BookingEvent[];
  marketingReports: MetaAdMonthlyReport[];
}

const MONTHS = [
  { num: 1, short: 'Jan', full: 'January' },
  { num: 2, short: 'Feb', full: 'February' },
  { num: 3, short: 'Mar', full: 'March' },
  { num: 4, short: 'Apr', full: 'April' },
  { num: 5, short: 'May', full: 'May' },
  { num: 6, short: 'Jun', full: 'June' },
  { num: 7, short: 'Jul', full: 'July' },
  { num: 8, short: 'Aug', full: 'August' },
  { num: 9, short: 'Sep', full: 'September' },
  { num: 10, short: 'Oct', full: 'October' },
  { num: 11, short: 'Nov', full: 'November' },
  { num: 12, short: 'Dec', full: 'December' },
];

interface MonthlyNetProfitRow {
  month: string;
  fullMonth: string;
  monthNum: number;
  currentNetProfit: number | null;
  previousNetProfit: number | null;
  currentRevenue: number;
  previousRevenue: number;
  hasCurrentRecord: boolean;
  hasPreviousRecord: boolean;
  deltaAED: number | null;
  yoyPct: number | null;
}

export const MonthlyNetProfitLineChart: React.FC<MonthlyNetProfitLineChartProps> = ({
  bookings,
  marketingReports,
}) => {
  const { currentYearStr, currentMonthStr } = getLiveTodayInfo();
  const liveCurrentYear = parseInt(currentYearStr, 10) || new Date().getFullYear();

  const availableTargetYears = useMemo(() => {
    const years = new Set<number>([liveCurrentYear, 2026]);
    marketingReports.forEach((r) => {
      const yr = parseInt(r.monthKey.substring(0, 4), 10);
      if (!isNaN(yr) && yr >= 2021 && yr <= 2035) years.add(yr);
    });
    bookings.forEach((b) => {
      if (b.status === 'cancelled' || !b.eventDate) return;
      const yr = parseInt(b.eventDate.substring(0, 4), 10);
      if (!isNaN(yr) && yr >= 2021 && yr <= 2035) years.add(yr);
    });
    return Array.from(years)
      .filter((y) => y >= 2025)
      .sort((a, b) => b - a);
  }, [liveCurrentYear, marketingReports, bookings]);

  const [selectedCurrentYear, setSelectedCurrentYear] = useState<number>(liveCurrentYear);
  const previousYear = selectedCurrentYear - 1;

  const computeMonthlyNetProfit = (year: number, monthNum: number) => {
    const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;
    const report = marketingReports.find((r) => r.monthKey === monthKey);
    const monthBookings = bookings.filter(
      (b) => b.status !== 'cancelled' && b.eventDate?.startsWith(monthKey)
    );
    const hasLiveBookings = monthBookings.length > 0;

    let revenue = 0;
    let directCosts = 0;

    if (hasLiveBookings) {
      monthBookings.forEach((b) => {
        const fin = calculateEventFinancials(b);
        revenue += fin.subtotalRevenue;
        directCosts += fin.totalDirectCosts;
      });
    } else if (report?.historicalBanquetRevenue !== undefined) {
      revenue = report.historicalBanquetRevenue;
      directCosts = report.historicalDirectCosts ?? 0;
    }

    const adSpend = report?.adSpendAED || 0;
    const hasRecord =
      hasLiveBookings ||
      Boolean(
        report &&
          ((report.historicalBanquetRevenue ?? 0) > 0 || (report.adSpendAED ?? 0) > 0)
      );
    const netProfit = parseFloat((revenue - directCosts - adSpend).toFixed(2));

    return {
      monthKey,
      hasRecord,
      revenue: parseFloat(revenue.toFixed(2)),
      netProfit,
    };
  };

  const { chartData, summary } = useMemo(() => {
    const rows: MonthlyNetProfitRow[] = MONTHS.map((m) => {
      const curr = computeMonthlyNetProfit(selectedCurrentYear, m.num);
      const prev = computeMonthlyNetProfit(previousYear, m.num);

      const isCurrentOrPastInLiveYear =
        selectedCurrentYear < liveCurrentYear || curr.monthKey <= currentMonthStr;

      const currentVal =
        curr.hasRecord || (isCurrentOrPastInLiveYear && curr.revenue > 0)
          ? curr.netProfit
          : null;
      const prevVal = prev.hasRecord ? prev.netProfit : null;

      const deltaAED =
        currentVal !== null && prevVal !== null
          ? parseFloat((currentVal - prevVal).toFixed(2))
          : null;
      const yoyPct =
        currentVal !== null && prevVal !== null && Math.abs(prevVal) > 0
          ? parseFloat((((currentVal - prevVal) / Math.abs(prevVal)) * 100).toFixed(1))
          : null;

      return {
        month: m.short,
        fullMonth: m.full,
        monthNum: m.num,
        currentNetProfit: currentVal,
        previousNetProfit: prevVal,
        currentRevenue: curr.revenue,
        previousRevenue: prev.revenue,
        hasCurrentRecord: curr.hasRecord,
        hasPreviousRecord: prev.hasRecord,
        deltaAED,
        yoyPct,
      };
    });

    const matchedRows = rows.filter(
      (r) => r.currentNetProfit !== null && r.previousNetProfit !== null
    );
    const activeCurrentRows = rows.filter((r) => r.currentNetProfit !== null);
    const activePrevRows = rows.filter((r) => r.previousNetProfit !== null);

    const matchedCurrentYTD = matchedRows.reduce(
      (s, r) => s + (r.currentNetProfit ?? 0),
      0
    );
    const matchedPreviousYTD = matchedRows.reduce(
      (s, r) => s + (r.previousNetProfit ?? 0),
      0
    );
    const fullPreviousYearTotal = activePrevRows.reduce(
      (s, r) => s + (r.previousNetProfit ?? 0),
      0
    );
    const yoyDeltaAED = matchedCurrentYTD - matchedPreviousYTD;
    const yoyGrowthPct =
      Math.abs(matchedPreviousYTD) > 0
        ? (yoyDeltaAED / Math.abs(matchedPreviousYTD)) * 100
        : null;

    const peakCurrentMonth = [...activeCurrentRows].sort(
      (a, b) => (b.currentNetProfit ?? -Infinity) - (a.currentNetProfit ?? -Infinity)
    )[0];

    return {
      chartData: rows,
      summary: {
        matchedMonthsCount: matchedRows.length,
        activeCurrentCount: activeCurrentRows.length,
        matchedCurrentYTD,
        matchedPreviousYTD,
        fullPreviousYearTotal,
        yoyDeltaAED,
        yoyGrowthPct,
        peakCurrentMonth,
      },
    };
  }, [
    selectedCurrentYear,
    previousYear,
    liveCurrentYear,
    currentMonthStr,
    bookings,
    marketingReports,
  ]);

  const formatYAxis = (v: number) => {
    if (v === 0) return '0';
    return Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`;
  };

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const d: MonthlyNetProfitRow = payload[0].payload;
    const isGrowth = (d.deltaAED ?? 0) >= 0;

    return (
      <div className="bg-white/95 backdrop-blur-sm p-3.5 rounded-xl shadow-lg border border-[#D5E5DE] text-xs space-y-2 min-w-[240px]">
        <div className="font-extrabold text-[#192A24] border-b border-[#E2ECE7] pb-1.5 flex items-center justify-between gap-3">
          <span>{d.fullMonth} Net Profit</span>
          {d.yoyPct !== null && (
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold font-mono tabular-nums ${
                isGrowth
                  ? 'bg-emerald-50 text-[#236B50] border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {d.yoyPct > 0 ? '+' : ''}
              {d.yoyPct}% YoY
            </span>
          )}
        </div>

        <div className="space-y-1.5 font-mono tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className="font-sans text-[#5A6F66] flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#236B50] inline-block" />
              <span>FY {selectedCurrentYear}:</span>
            </span>
            <strong className="text-[#236B50]">
              {d.currentNetProfit !== null
                ? formatCurrency(d.currentNetProfit)
                : 'No Data'}
            </strong>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="font-sans text-[#5A6F66] flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] inline-block" />
              <span>FY {previousYear}:</span>
            </span>
            <strong className="text-amber-800">
              {d.previousNetProfit !== null
                ? formatCurrency(d.previousNetProfit)
                : 'No Data'}
            </strong>
          </div>

          {d.deltaAED !== null && (
            <div className="pt-1.5 border-t border-[#E2ECE7] flex items-center justify-between gap-4">
              <span className="font-sans text-[#5A6F66]">Seasonal YoY Delta:</span>
              <strong className={isGrowth ? 'text-[#236B50]' : 'text-rose-700'}>
                {d.deltaAED > 0 ? '+' : ''}
                {formatCurrency(d.deltaAED)}
              </strong>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border border-[#D5E5DE] space-y-5">
      {/* Header & Year Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E2ECE7]">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#236B50] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" />
            <span>Performance · Seasonal Net Profit Trend</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#192A24] mt-0.5 font-['Plus_Jakarta_Sans']">
            Monthly Net Profit: FY {selectedCurrentYear} vs. FY {previousYear}
          </h2>
          <p className="text-xs text-[#5A6F66] mt-0.5">
            Tracks net banquet profit (Revenue minus direct food/hall costs and Meta Ad spend) across calendar months to highlight seasonal growth.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start lg:self-auto">
          <div className="flex items-center p-1 bg-[#F4F8F6] rounded-xl border border-[#D5E5DE] text-xs font-semibold">
            {availableTargetYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedCurrentYear(yr)}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  selectedCurrentYear === yr
                    ? 'bg-[#236B50] text-white font-bold'
                    : 'text-[#486356] hover:text-[#192A24]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {yr} vs {yr - 1}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2ECE7] border-b border-[#E2ECE7] pb-4">
        <div className="py-1 sm:pr-5">
          <div className="text-xs font-medium text-[#5A6F66]">
            FY {selectedCurrentYear} Net Profit ({summary.matchedMonthsCount}m Matched)
          </div>
          <div className="text-lg font-extrabold text-[#236B50] mt-0.5 font-mono tabular-nums">
            {formatCurrency(summary.matchedCurrentYTD)}
          </div>
        </div>

        <div className="py-2 sm:py-1 sm:px-5">
          <div className="text-xs font-medium text-[#5A6F66]">
            FY {previousYear} Same-Period Profit ({summary.matchedMonthsCount}m)
          </div>
          <div className="text-lg font-extrabold text-amber-800 mt-0.5 font-mono tabular-nums">
            {formatCurrency(summary.matchedPreviousYTD)}
          </div>
        </div>

        <div className="py-2 sm:py-1 sm:px-5">
          <div className="text-xs font-medium text-[#5A6F66]">Seasonal YoY Profit Growth</div>
          <div className="text-lg font-extrabold mt-0.5 font-mono tabular-nums flex items-center gap-1.5">
            <span className={summary.yoyDeltaAED >= 0 ? 'text-[#236B50]' : 'text-rose-700'}>
              {summary.yoyGrowthPct !== null
                ? `${summary.yoyGrowthPct >= 0 ? '+' : ''}${summary.yoyGrowthPct.toFixed(1)}%`
                : '—'}
            </span>
            <span
              className={`text-xs font-semibold inline-flex items-center ${
                summary.yoyDeltaAED >= 0 ? 'text-[#236B50]' : 'text-rose-700'
              }`}
            >
              {summary.yoyDeltaAED >= 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {summary.yoyDeltaAED >= 0 ? '+' : ''}
              {formatCurrency(summary.yoyDeltaAED)}
            </span>
          </div>
        </div>

        <div className="pt-2 sm:py-1 sm:pl-5">
          <div className="text-xs font-medium text-[#5A6F66]">
            Peak Profit Month ({selectedCurrentYear})
          </div>
          <div className="text-base font-extrabold text-[#192A24] mt-0.5 flex items-baseline justify-between gap-2">
            <span className="inline-flex items-center gap-1">
              {summary.peakCurrentMonth ? (
                <>
                  {summary.yoyDeltaAED >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5 text-[#236B50]" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>{summary.peakCurrentMonth.fullMonth}</span>
                </>
              ) : (
                '—'
              )}
            </span>
            <span className="font-mono tabular-nums text-[#236B50] text-sm">
              {summary.peakCurrentMonth?.currentNetProfit !== null &&
              summary.peakCurrentMonth?.currentNetProfit !== undefined
                ? formatCurrency(summary.peakCurrentMonth.currentNetProfit)
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Recharts LineChart: Current Year vs Previous Year Monthly Net Profit */}
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 12, right: 16, left: 6, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2ECE7" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 12, fontWeight: 700, fill: '#3D5A4E' }}
              axisLine={{ stroke: '#D5E5DE' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatYAxis}
              tick={{ fontSize: 11, fill: '#5A6F66' }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine y={0} stroke="#CBD5E1" strokeDasharray="3 3" />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '8px' }}
            />
            <Line
              type="monotone"
              dataKey="previousNetProfit"
              name={`FY ${previousYear} Monthly Net Profit (AED)`}
              stroke="#D97706"
              strokeWidth={2.25}
              strokeDasharray="6 4"
              dot={{ r: 3.5, fill: '#D97706', stroke: '#FFFFFF', strokeWidth: 1.5 }}
              activeDot={{ r: 5.5, fill: '#B45309', stroke: '#FFFFFF', strokeWidth: 2 }}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="currentNetProfit"
              name={`FY ${selectedCurrentYear} Monthly Net Profit (AED)`}
              stroke="#236B50"
              strokeWidth={3}
              dot={{ r: 4.5, fill: '#236B50', stroke: '#FFFFFF', strokeWidth: 2 }}
              activeDot={{ r: 6.5, fill: '#194D38', stroke: '#FFFFFF', strokeWidth: 2 }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
};
