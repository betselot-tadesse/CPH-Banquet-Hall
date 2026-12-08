import React, { useRef, useState } from 'react';
import { 
  FileText, 
  CheckCircle2, 
  Printer, 
  X, 
  Building, 
  ChefHat, 
  Calculator, 
  ShieldCheck, 
  DollarSign, 
  Calendar, 
  Clock, 
  ArrowRight,
  Sparkles,
  Receipt,
  Download
} from 'lucide-react';
import { BookingEvent, UserProfile } from '../types';
import {
  formatCurrency,
  formatPercent,
  calculateHallFixedCost,
  HALL_FIXED_COST_PER_HOUR,
} from '../utils/costCalculations';
import { downloadElementAsPdf } from '../utils/pdfDownloader';

interface PostingReportModalProps {
  booking: BookingEvent;
  currentUser: UserProfile;
  onClose: () => void;
}

export const PostingReportModal: React.FC<PostingReportModalProps> = ({
  booking,
  currentUser,
  onClose,
}) => {
  const reportRef = useRef<HTMLDivElement>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);
  const entries = booking.chefPartyEntries || [];
  const guests = booking.guestCount || 0;
  const foodPricePerGuest = booking.foodPricePerGuestCharged || 0;
  const hasFood = Boolean(booking.hasFoodFromHotel);
  const billedFoodRevenue = hasFood ? foodPricePerGuest * guests : 0;
  const rawIngredientsCost = hasFood
    ? entries.reduce((s, e) => s + (e.calculatedCostAED || 0), 0)
    : 0;
  const totalDirectFoodCost = hasFood
    ? (entries.length > 0 ? rawIngredientsCost : (booking.foodCostActualTotal || 0))
    : 0;

  const hallHours = booking.bookingHours || 0;
  const hallRate = booking.hallCostPerHour && booking.hallCostPerHour > 0 ? booking.hallCostPerHour : HALL_FIXED_COST_PER_HOUR;
  const hallFixedCost = calculateHallFixedCost(booking.bookingHours, booking.hallDirectCost, hallRate);

  const beverageCost = booking.beverageCostTotal || 0;
  const decorAndAVCost = booking.decorAndAVCost || 0;
  const staffingCost = booking.staffingCost || 0;
  const otherCostLines = [
    ...(beverageCost > 0
      ? [{ code: '5041', creditCode: '2031', label: 'Other Cost — Beverage Cost', dept: 'Beverage / Bar', amount: beverageCost }]
      : []),
    ...(decorAndAVCost > 0
      ? [{ code: '5042', creditCode: '2032', label: 'Other Cost — Decor & AV Cost', dept: 'Events / AV', amount: decorAndAVCost }]
      : []),
    ...(staffingCost > 0
      ? [{ code: '5043', creditCode: '2033', label: 'Other Cost — Staffing Cost', dept: 'Banquet Ops', amount: staffingCost }]
      : []),
  ];
  const otherCostsTotal = otherCostLines.reduce((sum, item) => sum + item.amount, 0);

  const totalCombinedPostingCost = totalDirectFoodCost + hallFixedCost + otherCostsTotal;
  const grossProfit = billedFoodRevenue - totalDirectFoodCost;
  const foodCostPercent = billedFoodRevenue > 0 ? (totalDirectFoodCost / billedFoodRevenue) * 100 : 0;
  const marginPercent = billedFoodRevenue > 0 ? (grossProfit / billedFoodRevenue) * 100 : 0;

  const postingReportNum = booking.postingReportNumber || `CPH-GL-POST-${booking.bookingNumber.replace(/[^0-9]/g, '') || '2026-001'}`;
  const chefStampNum = booking.chefStampSerial || `CPH-CHEF-STAMP-${booking.bookingNumber.replace(/[^0-9]/g, '') || '2026-001'}`;
  const postingDate = booking.glPostingDate || booking.arunCostedAt || new Date().toISOString();
  const chefLogDate = booking.chefApprovedAt || booking.chefForwardedAt || booking.eventDate;

  const handleExportCSV = () => {
    const csvRows = [
      ['CRYSTAL PLAZA HOTEL - BANQUET COSTING GL POSTING REPORT'],
      ['Report Number', postingReportNum],
      ['Posting Reference', postingReportNum],
      ['GL Post Date', new Date(postingDate).toLocaleDateString('en-GB')],
      ['Client Name', booking.clientName],
      ['Booking Number', booking.bookingNumber],
      ['Party Date', booking.eventDate],
      ['Guests Served', booking.guestCount.toString()],
      ['Hall / Section', `${booking.hallName} (${booking.hallSection})`],
      ['Booking Mode', hasFood ? 'With Hotel Food' : 'Hall Only (No Food Costing)'],
      ['F&B Supervisor', booking.fnbRepresentative || booking.partyEndedConfirmedBy || 'F&B Supervisor'],
      ...(hasFood
        ? [
            ['Chef Stamp Paper Serial', chefStampNum],
            ['Chef Attestation By', booking.chefApprovedBy || 'Executive Chef'],
            ['Chef Log Timestamp', new Date(chefLogDate).toLocaleString('en-GB')],
          ]
        : []),
      ['FIFO Costing By', booking.arunCostedBy || 'Accounts Executive'],
      [],
      ...(hasFood
        ? [
            ['#', 'Ingredient', 'Amount Used (Locked by Chef)', 'Unit Purchasing Price (AED)', 'Calculated Direct Cost (AED)', 'Price Source'],
            ...entries.map((item, idx) => [
              (idx + 1).toString(),
              `"${item.ingredient.replace(/"/g, '""')}"`,
              `"${item.amountUsed}"`,
              (item.purchasingPriceAED || 0).toFixed(2),
              (item.calculatedCostAED || 0).toFixed(2),
              item.priceSource ? item.priceSource.replace('_', ' ') : 'Verified',
            ]),
            [],
            ['Food Costing (AED)', '', '', '', totalDirectFoodCost.toFixed(2)],
          ]
        : [['Food Costing', '', '', '', 'Hall Only (No Food Costing)']]),
      ['Banquet Hall Fixed Costing (' + (hallHours > 0 ? `${hallHours} hrs x ${hallRate} AED/hr` : `${hallRate} AED/hr Facility Overhead`) + ')', '', '', '', hallFixedCost.toFixed(2)],
      ...otherCostLines.map(item => [item.label + ' (AED)', '', '', '', item.amount.toFixed(2)]),
      ['TOTAL POSTED DIRECT COST (AED)', '', '', '', totalCombinedPostingCost.toFixed(2)],
      ...(hasFood
        ? [
            ['Billed Food Revenue (AED)', '', '', '', billedFoodRevenue.toFixed(2)],
            ['Gross Food Profit Margin (AED)', '', '', '', grossProfit.toFixed(2)],
            ['Food Cost %', '', '', '', `${foodCostPercent.toFixed(1)}%`],
          ]
        : []),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + csvRows.map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${postingReportNum}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!reportRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPdfMessage(null);
    try {
      const ok = await downloadElementAsPdf(reportRef.current, `${postingReportNum}.pdf`, {
        margin: [6, 6, 6, 6],
        filename: `${postingReportNum}.pdf`,
        orientation: 'portrait',
        format: 'a4',
      });
      setPdfMessage(
        ok
          ? `Downloaded A4 Portrait PDF: ${postingReportNum}.pdf`
          : 'Auto-download did not finish — use Print -> Save as PDF.'
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-4xl max-h-[95dvh] sm:max-h-[96vh] overflow-y-auto shadow-2xl border border-slate-200 p-4 sm:p-8 flex flex-col space-y-5 sm:space-y-6">
        
        {/* Top Control Bar */}
        <div className="flex flex-col gap-3 pb-4 border-b border-slate-200 print:hidden">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-800 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider bg-purple-700 text-white px-2.5 py-0.5 rounded-full">
                  General Ledger Posting Report
                </span>
                <h2 className="text-base sm:text-lg font-black text-slate-900 mt-0.5 truncate">
                  Official Banquet Costing &amp; Journal Entry
                </h2>
              </div>
            </div>

            <button
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close posting report"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex-1 sm:flex-none px-4 min-h-[44px] sm:min-h-0 sm:py-2 bg-purple-800 hover:bg-purple-900 active:scale-95 text-white text-xs font-black rounded-xl transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm disabled:opacity-50"
              title="Download official General Ledger Posting Report as A4 Portrait PDF"
            >
              <Download className="w-4 h-4 text-purple-200" />
              <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download A4 PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3.5 min-h-[44px] sm:min-h-0 sm:py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs"
              title="Download CSV Posting Journal"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 min-h-[44px] sm:min-h-0 sm:py-2 bg-[#236B50] hover:bg-[#1C5740] active:scale-95 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
          </div>

          {pdfMessage && (
            <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-950 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{pdfMessage}</span>
              <button type="button" onClick={() => setPdfMessage(null)} className="underline text-[11px] font-bold cursor-pointer">
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* Printable Document Body */}
        <div ref={reportRef} className="space-y-6 font-sans text-slate-900 border border-slate-300 rounded-3xl p-6 sm:p-8 bg-[#FCFDFD] shadow-2xs">
          
          {/* Official Letterhead Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b-2 border-slate-900 gap-4">
            <div>
              <div className="flex items-center space-x-2 text-[#236B50] font-black tracking-wider text-xs uppercase">
                <Building className="w-4 h-4" />
                <span>Crystal Plaza Hotel & Banquets</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-0.5">
                BANQUET COSTING &amp; ACCOUNTING POSTING VOUCHER
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Sharjah, United Arab Emirates • TRN: 100234891200003 • Hospitality Cost Control Division
              </p>
            </div>

            <div className="sm:text-right bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <div className="text-[10px] uppercase font-bold text-slate-500">Posting Reference ID</div>
              <div className="text-sm font-black font-mono text-purple-900">{postingReportNum}</div>
              <div className="text-[10px] text-slate-500 mt-1">
                GL Post Date: <strong className="text-slate-800">{new Date(postingDate).toLocaleDateString('en-GB')}</strong>
              </div>
              <div className="text-[10px] text-emerald-700 font-bold flex items-center justify-end space-x-1 mt-0.5">
                <CheckCircle2 className="w-3 h-3" />
                <span>Posted & Certified</span>
              </div>
            </div>
          </div>

          {/* Party & Booking Metadata Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-4 rounded-2xl border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Client / Host:</span>
              <strong className="text-slate-900 font-black">{booking.clientName}</strong>
              <span className="text-[10px] text-slate-500 block">{booking.eventType}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Booking Number:</span>
              <strong className="text-slate-900 font-mono">{booking.bookingNumber}</strong>
              <span className="text-[10px] text-slate-500 block">{booking.branch}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Party Date & Hall:</span>
              <strong className="text-slate-900 font-bold">{booking.eventDate}</strong>
              <span className="text-[10px] text-slate-500 block">
                {booking.hallName}{hallHours > 0 ? ` • ${hallHours} hrs` : ''}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Guest Headcount & Mode:</span>
              <strong className="text-[#236B50] font-black text-sm">{booking.guestCount} Guests</strong>
              <span className="text-[10px] text-slate-500 block">{hasFood ? 'With Hotel Food' : 'Hall Only (No Food)'}</span>
            </div>
          </div>

          {/* Section 1: Food Costing (Only if With Hotel Food; otherwise Hall Only notice) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs">
                  <ChefHat className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                  1. Food Costing {hasFood ? '(Executive Chef Kitchen Usage Log)' : '— Hall Only'}
                </h3>
              </div>
              {hasFood && (
                <span className="text-[11px] font-mono text-amber-900 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                  Chef Stamp #{chefStampNum} • Logged: {new Date(chefLogDate).toLocaleString('en-GB')}
                </span>
              )}
            </div>

            {!hasFood ? (
              <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50 text-xs text-slate-700 font-semibold">
                <strong>Hall Only Booking:</strong> No hotel food or kitchen ingredients apply to this event. Costing covers Banquet Hall Fixed Costing ({hallHours > 0 ? `${hallHours} hrs × ${hallRate} AED/hr` : `${hallRate} AED/hr`}){otherCostsTotal > 0 ? ' and recorded Other Direct Costs' : ''}.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 w-8">#</th>
                      <th className="py-2.5 px-3">Ingredient Used from Stocks</th>
                      <th className="py-2.5 px-3 w-36">Amount Used by Chef</th>
                      <th className="py-2.5 px-3 w-28 text-right">Unit Price</th>
                      <th className="py-2.5 px-3 w-32 text-right">Direct Cost</th>
                      <th className="py-2.5 px-3 w-28">Price Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {entries.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-500 font-mono text-[11px]">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <strong className="text-slate-900">{item.ingredient}</strong>
                          {item.foodItemName && (
                            <span className="block text-[10px] text-slate-500">Dish: {item.foodItemName}</span>
                          )}
                          {item.notes && (
                            <span className="block text-[10px] text-slate-400 italic">Chef note: {item.notes}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-black text-[#236B50]">
                          {item.amountUsed}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-700">
                          {item.purchasingPriceAED ? `${item.purchasingPriceAED.toFixed(2)} AED` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(item.calculatedCostAED || 0)}
                        </td>
                        <td className="py-2 px-3 text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold uppercase">
                            {item.priceSource ? item.priceSource.replace('_', ' ') : 'Verified'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-emerald-50/60 font-black text-xs text-[#236B50]">
                      <td colSpan={4} className="py-2.5 px-3 text-right">TOTAL FOOD COSTING:</td>
                      <td className="py-2.5 px-3 text-right font-mono text-sm">{formatCurrency(totalDirectFoodCost)}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 2: Cost Breakdown & Margin Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Food Costing</span>
              {hasFood ? (
                <>
                  <div className="text-base font-black text-rose-700 mt-1 tabular-nums">{formatCurrency(totalDirectFoodCost)}</div>
                  <span className="text-[10px] text-slate-500">
                    {(totalDirectFoodCost / Math.max(1, guests)).toFixed(2)} AED/guest &bull; {formatPercent(foodCostPercent)} of food rev
                  </span>
                </>
              ) : (
                <>
                  <div className="text-base font-black text-slate-700 mt-1">Hall Only</div>
                  <span className="text-[10px] text-slate-500">No hotel food costing</span>
                </>
              )}
            </div>

            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Banquet Hall Fixed Costing</span>
              <div className="text-base font-black text-slate-900 mt-1 tabular-nums">{formatCurrency(hallFixedCost)}</div>
              <span className="text-[10px] text-slate-500">
                {hallHours > 0 ? `${hallHours} hrs × ${hallRate} AED/hr` : `Facility Overhead (${hallRate} AED/hr)`}
              </span>
            </div>

            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Other Costs</span>
              <div className="text-base font-black text-slate-900 mt-1 tabular-nums">
                {otherCostsTotal > 0 ? formatCurrency(otherCostsTotal) : '0.00 AED'}
              </div>
              <span className="text-[10px] text-slate-500">
                {otherCostLines.length > 0
                  ? otherCostLines.map(o => o.label.replace('Other Cost — ', '')).join(', ')
                  : 'None recorded'}
              </span>
            </div>

            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Total Posted Cost</span>
              <div className="text-base font-black text-[#236B50] mt-1 tabular-nums">{formatCurrency(totalCombinedPostingCost)}</div>
              <span className="text-[10px] text-[#236B50] font-bold">
                {hasFood
                  ? `Food Margin: ${formatPercent(marginPercent)}`
                  : 'Hall + Other Direct Costs'}
              </span>
            </div>
          </div>

          {/* Section 3: General Ledger Accounting Posting Entry */}
          <div className="space-y-2.5">
            <div className="flex items-center space-x-2">
              <div className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center font-bold text-xs">
                <Calculator className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                2. General Ledger Accounting Journal Entry (Posted by {booking.arunCostedBy || 'Accounts Executive'})
              </h3>
            </div>

            <div className="border border-purple-200 rounded-2xl overflow-hidden bg-purple-50/20 shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-purple-100/70 text-purple-950 text-[10px] font-bold uppercase tracking-wider border-b border-purple-200">
                  <tr>
                    <th className="py-2 px-3">GL Account Code & Description</th>
                    <th className="py-2 px-3 w-36">Department</th>
                    <th className="py-2 px-3 w-32 text-right">Debit (AED)</th>
                    <th className="py-2 px-3 w-32 text-right">Credit (AED)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-100 bg-white font-mono text-xs tabular-nums">
                  {hasFood ? (
                    <>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>5010 - Food Costing (Banquet Food Ingredients)</strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">Banquet Kitchen</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{totalDirectFoodCost.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>1410 - Raw Food Inventory Provisions (Pantry Depletion)</strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">Store / Inventory</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{totalDirectFoodCost.toFixed(2)}</td>
                      </tr>
                    </>
                  ) : (
                    <tr className="bg-slate-50/60">
                      <td className="py-2 px-3 font-sans text-slate-700">
                        <strong>Hall Only — No Food Costing Required</strong>
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-500">Hall Only</td>
                      <td className="py-2 px-3 text-right text-slate-400">—</td>
                      <td className="py-2 px-3 text-right text-slate-400">—</td>
                    </tr>
                  )}

                  {hallFixedCost > 0 && (
                    <>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>
                            5030 - Banquet Hall Fixed Costing (Facility Overhead &middot; {hallHours > 0 ? `${hallHours} hrs × ${hallRate} AED/hr` : `${hallRate} AED/hr`})
                          </strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">Banquet Facility</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{hallFixedCost.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>2020 - Hall Facility Fixed Cost Allocation</strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">General Ledger</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{hallFixedCost.toFixed(2)}</td>
                      </tr>
                    </>
                  )}

                  {otherCostLines.map((item) => (
                    <React.Fragment key={item.code}>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>{item.code} - {item.label}</strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">{item.dept}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{item.amount.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">
                          <strong>{item.creditCode} - Accounts Payable &amp; {item.label}</strong>
                        </td>
                        <td className="py-2 px-3 text-slate-600">General Ledger</td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{item.amount.toFixed(2)}</td>
                      </tr>
                    </React.Fragment>
                  ))}

                  <tr className="bg-purple-100/50 font-black text-purple-950">
                    <td colSpan={2} className="py-2.5 px-3 text-right">BALANCED JOURNAL POSTING TOTALS:</td>
                    <td className="py-2.5 px-3 text-right">{totalCombinedPostingCost.toFixed(2)} AED</td>
                    <td className="py-2.5 px-3 text-right">{totalCombinedPostingCost.toFixed(2)} AED</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 4: Dual Official Digital Stamps & Signatures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t-2 border-slate-900">
            
            {/* Chef Official Stamp Box */}
            <div className="relative p-5 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50/40 flex flex-col justify-between min-h-[160px]">
              <div>
                <span className="text-[10px] font-black uppercase text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded">
                  Executive Chef Kitchen Certification
                </span>
                <p className="text-[11px] text-slate-700 mt-2 leading-relaxed">
                  "I hereby attest that the items and quantities entered reflect the genuine kitchen ingredients consumed for this banquet party."
                </p>
              </div>

              {/* Visual Stamp Seal */}
              <div className="flex items-center justify-between mt-3">
                <div>
                  <div className="font-bold text-xs text-slate-900">{booking.chefApprovedBy || 'Chef Karim Al-Mansoor'}</div>
                  <div className="text-[10px] text-slate-500">Executive Head Chef • Crystal Plaza Hotel</div>
                  <div className="text-[9px] text-amber-800 font-mono mt-0.5">{new Date(chefLogDate).toLocaleString('en-GB')}</div>
                </div>

                {/* Circular Stamp Graphic */}
                <div className="w-20 h-20 rounded-full border-4 border-double border-amber-600 flex flex-col items-center justify-center p-1 text-center rotate-[-8deg] bg-amber-50/80 shadow-xs select-none">
                  <div className="text-[7px] font-black uppercase text-amber-800 tracking-tighter">CRYSTAL PLAZA</div>
                  <div className="text-[8px] font-black uppercase text-amber-900 my-0.5">★ CHEF SEAL ★</div>
                  <div className="text-[6px] font-bold text-amber-800">APPROVED</div>
                  <div className="text-[6px] font-mono text-amber-950">{booking.eventDate.substring(5)}</div>
                </div>
              </div>
            </div>

            {/* Accounts Comptroller Stamp Box */}
            <div className="relative p-5 rounded-2xl border-2 border-dashed border-purple-400 bg-purple-50/40 flex flex-col justify-between min-h-[160px]">
              <div>
                <span className="text-[10px] font-black uppercase text-purple-900 bg-purple-200/80 px-2 py-0.5 rounded">
                  Accounts Comptroller GL Posting Certification
                </span>
                <p className="text-[11px] text-slate-700 mt-2 leading-relaxed">
                  "Purchasing prices audited via delivery invoices and master hotel rates. Costing verified and posted to general ledger accounts."
                </p>
              </div>

              {/* Visual Stamp Seal */}
              <div className="flex items-center justify-between mt-3">
                <div>
                  <div className="font-bold text-xs text-slate-900">{booking.arunCostedBy || 'Arun Kumar'}</div>
                  <div className="text-[10px] text-slate-500">Accounts Executive • Finance Division</div>
                  <div className="text-[9px] text-purple-800 font-mono mt-0.5">{new Date(postingDate).toLocaleString('en-GB')}</div>
                </div>

                {/* Circular Stamp Graphic */}
                <div className="w-20 h-20 rounded-full border-4 border-double border-purple-700 flex flex-col items-center justify-center p-1 text-center rotate-[6deg] bg-purple-50/80 shadow-xs select-none">
                  <div className="text-[7px] font-black uppercase text-purple-900 tracking-tighter">CRYSTAL PLAZA</div>
                  <div className="text-[8px] font-black uppercase text-purple-900 my-0.5">★ ACCOUNTS ★</div>
                  <div className="text-[6px] font-bold text-purple-800">GL POSTED</div>
                  <div className="text-[6px] font-mono text-purple-950">{new Date(postingDate).toISOString().substring(5, 10)}</div>
                </div>
              </div>
            </div>

          </div>

          <div className="text-center text-[10px] text-slate-400 pt-2">
            Generated via Crystal Plaza Hotel Integrated Costing & Banquets Operating System • Official Audit Trail Intact
          </div>

        </div>

      </div>
    </div>
  );
};
