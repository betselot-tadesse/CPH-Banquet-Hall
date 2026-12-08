import React, { useRef, useState } from 'react';
import { 
  X, 
  Printer, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  Calendar, 
  Clock, 
  MapPin, 
  User, 
  Phone, 
  Tag, 
  DollarSign, 
  ShieldCheck,
  CreditCard,
  Building2,
  Share2
} from 'lucide-react';
import { BookingEvent, BanquetPackage, BanquetHall } from '../types';
import { calculateEventFinancials, formatCurrency, getBookingPaymentSummary } from '../utils/costCalculations';
import { downloadElementAsPdf } from '../utils/pdfDownloader';

interface AdvanceBookingConfirmationModalProps {
  booking: BookingEvent;
  hall?: BanquetHall;
  pkg?: BanquetPackage;
  onClose: () => void;
  onUpdatePayment?: (booking: BookingEvent, newDeposit: number, newTotal?: number) => void;
}

export const AdvanceBookingConfirmationModal: React.FC<AdvanceBookingConfirmationModalProps> = ({
  booking,
  hall,
  pkg,
  onClose,
  onUpdatePayment,
}) => {
  const printRef = useRef<HTMLDivElement>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Unified exact financials
  const fin = calculateEventFinancials(booking);
  const paySummary = getBookingPaymentSummary(booking);
  const totalAgreed = paySummary.totalBill;
  const depositPaid = paySummary.totalPaid;
  const outstandingBalance = paySummary.balanceToPay;
  const isFullPayment = paySummary.isBalanceSettled;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = async () => {
    if (!printRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPdfNotice(null);
    const filename = `Advance_Booking_Voucher_${booking.bookingNumber}.pdf`;
    try {
      const ok = await downloadElementAsPdf(printRef.current, filename, {
        filename,
        orientation: 'portrait',
        format: 'a4',
        margin: [6, 6, 6, 6],
      });
      setPdfNotice(
        ok
          ? `Downloaded A4 Portrait PDF: ${filename}`
          : 'Auto-download did not complete — use Print -> Save as PDF.'
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 print:p-0 print:bg-white print:fixed print:inset-0">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-3xl max-h-[95dvh] sm:max-h-none overflow-y-auto shadow-2xl border border-[#D5E5DE] sm:my-auto print:shadow-none print:border-none print:max-w-none print:rounded-none">
        
        {/* Modal Toolbar (Hidden during print) */}
        <div className="print:hidden px-4 sm:px-6 py-3.5 sm:py-4 bg-[#F4F7F5] border-b border-[#E2ECE7] flex flex-col gap-2.5 sticky top-0 z-10">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#236B50]/10 flex items-center justify-center text-[#236B50] shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-extrabold text-[#192A24] text-sm sm:text-base truncate">
                  Advance Booking &amp; Payment Confirmation
                </h2>
                <p className="text-[11px] sm:text-xs text-[#52685F] truncate">
                  F&amp;B Supervisor: {booking.fnbRepresentative || "Francis D'Souza"} • Crystal Plaza Hotel
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 text-[#6E8279] hover:text-[#192A24] rounded-full hover:bg-slate-200/50 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close voucher modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloadingPdf}
              className="flex-1 sm:flex-none flex items-center justify-center space-x-1.5 px-4 min-h-[44px] sm:min-h-0 sm:py-2 rounded-xl bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download A4 PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center justify-center space-x-1.5 px-3.5 min-h-[44px] sm:min-h-0 sm:py-2 rounded-xl bg-white hover:bg-[#EBF3EF] text-[#236B50] border border-[#C5DCD2] text-xs font-bold transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>

          {pdfNotice && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{pdfNotice}</span>
              <button type="button" onClick={() => setPdfNotice(null)} className="underline text-[11px] font-bold cursor-pointer">
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* Printable Voucher Body */}
        <div ref={printRef} className="p-6 sm:p-8 space-y-6 print:p-6 print:space-y-4">
          
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between border-b-2 border-[#236B50] pb-5 gap-4">
            <div>
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#236B50] flex items-center justify-center text-white shadow-sm">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-xl font-black tracking-tight text-[#192A24]">
                    CRYSTAL PLAZA HOTEL
                  </h1>
                  <p className="text-[11px] font-bold text-[#236B50] uppercase tracking-wider">
                    Banquet, Conferences & Catering Department
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Al Majaz / Casmia, Sharjah, United Arab Emirates • Tel: +971 6 572 6666
              </p>
            </div>

            {/* Document Reference Badge */}
            <div className="text-right sm:border-l sm:border-slate-200 sm:pl-5">
              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-[#EBF3EF] text-[#236B50] border border-[#D5E5DE]">
                Official Guest Confirmation
              </span>
              <div className="text-base font-black text-[#192A24] font-mono mt-1.5">
                {booking.bookingNumber}
              </div>
              <div className="text-xs text-slate-500">
                Booked On: <span className="font-semibold text-slate-700">{booking.bookingDate || booking.createdAt.substring(0, 10)}</span>
              </div>
            </div>
          </div>

          {/* Payment Status Banner Stamp */}
          <div className={`p-4 rounded-2xl border flex items-center justify-between ${
            isFullPayment 
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900' 
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}>
            <div className="flex items-center space-x-3">
              {isFullPayment ? (
                <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <CheckCircle2 className="w-6 h-6 stroke-[2.5]" />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <AlertCircle className="w-6 h-6 stroke-[2.5]" />
                </div>
              )}
              <div>
                <div className="text-sm font-black uppercase tracking-wide">
                  {isFullPayment ? 'Full Payment Settled in Advance' : 'Booking Confirmed • Advance Deposit Received'}
                </div>
                <div className="text-xs mt-0.5 opacity-90">
                  {isFullPayment ? (
                    <span>Thank you! The entire booking amount has been settled in full. Zero balance remaining.</span>
                  ) : (
                    <span>Advance payment has been registered. Outstanding balance is due on the party date before event starts.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Rubber Stamp Graphic */}
            <div className={`hidden sm:flex flex-col items-center justify-center border-2 border-dashed rounded-xl px-3 py-1.5 rotate-[-2deg] font-black uppercase text-[10px] tracking-widest ${
              isFullPayment ? 'border-emerald-600 text-emerald-700' : 'border-amber-600 text-amber-700'
            }`}>
              <span>{isFullPayment ? 'PAID IN FULL' : 'ADVANCE VERIFIED'}</span>
              <span className="text-[8px] font-semibold">FRANCIS (F&B SUP)</span>
            </div>
          </div>

          {/* Event & Guest Schedule Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            
            {/* Left Card: Event Details */}
            <div className="bg-[#F8FAF9] rounded-2xl p-4 border border-[#E2ECE7] space-y-2.5">
              <div className="text-[11px] font-extrabold text-[#236B50] uppercase tracking-wider flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Reserved Event Schedule</span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700">
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Party Date:</span>
                  <span className="font-bold text-[#192A24]">{booking.eventDate}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Event Time Slot:</span>
                  <span className="font-bold capitalize text-[#192A24]">
                    {booking.eventTimeSpan || booking.timeSlot}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Venue / Partition:</span>
                  <span className="font-bold text-[#192A24]">{booking.venueFloor || booking.hallName || '—'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Hall Section:</span>
                  <span className="font-semibold text-slate-800">{booking.hallSection || '—'}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Guest Count:</span>
                  <span className="font-extrabold text-[#236B50]">{booking.guestCount} Guests</span>
                </div>
              </div>
            </div>

            {/* Right Card: Client & Lead Details */}
            <div className="bg-[#F8FAF9] rounded-2xl p-4 border border-[#E2ECE7] space-y-2.5">
              <div className="text-[11px] font-extrabold text-[#236B50] uppercase tracking-wider flex items-center space-x-1.5">
                <User className="w-3.5 h-3.5" />
                <span>Guest & Lead Channel Info</span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700">
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Client Name:</span>
                  <span className="font-bold text-[#192A24]">{booking.clientName}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Contact Phone:</span>
                  <span className="font-bold text-[#192A24]">{booking.clientPhone}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">Lead / Ad Source:</span>
                  <span className="font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[10px]">
                    {booking.leadSource || '—'}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-200">
                  <span className="text-slate-500">F&B Supervisor:</span>
                  <span className="font-bold text-[#236B50]">{booking.fnbRepresentative || "Francis D'Souza"}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Event Purpose:</span>
                  <span className="font-semibold text-slate-800">{booking.eventType || '—'}</span>
                </div>
              </div>
            </div>

          </div>

          {/* Financial Breakdown Table */}
          <div className="border border-[#E2ECE7] rounded-2xl overflow-hidden">
            <div className="bg-[#236B50] text-white px-4 py-2.5 flex items-center justify-between text-xs font-bold">
              <span>Financial Quotation & Advance Payment Record</span>
              <span className="text-[11px] font-medium text-[#CDE7DD]">Currency: United Arab Emirates Dirham (AED)</span>
            </div>

            <table className="w-full text-xs">
              <thead className="bg-[#F4F7F5] border-b border-[#E2ECE7] text-slate-600 font-bold">
                <tr>
                  <th className="py-2.5 px-4 text-left">Description</th>
                  <th className="py-2.5 px-3 text-center">Basis</th>
                  <th className="py-2.5 px-3 text-center">Rate</th>
                  <th className="py-2.5 px-4 text-right">Agreed Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2ECE7] text-slate-700">
                {booking.hasFoodFromHotel ? (
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      Buffet Catering Service & Complimentary Hall Privilege
                      <div className="text-[11px] font-normal text-slate-500">
                        {booking.selectedMenuName || (booking.buffetTier ? `${booking.buffetTier} Buffet` : 'Buffet Menu')} • Hall Rental FREE Offer
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">{booking.guestCount} Guests</td>
                    <td className="py-2.5 px-3 text-center">{booking.foodPricePerGuestCharged} AED</td>
                    <td className="py-2.5 px-4 text-right font-semibold">
                      {fin.foodRevenue.toFixed(2)} AED
                    </td>
                  </tr>
                ) : (
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      Banquet Hall Rental Only ({booking.hallSection || 'Full Hall'})
                      <div className="text-[11px] font-normal text-slate-500">
                        Hall Only Booking ({booking.hallRentalCharged} AED)
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">1 Event Slot</td>
                    <td className="py-2.5 px-3 text-center">{booking.hallRentalCharged} AED</td>
                    <td className="py-2.5 px-4 text-right font-semibold">
                      {booking.hallRentalCharged.toFixed(2)} AED
                    </td>
                  </tr>
                )}

                {booking.decorAndAVCharged > 0 && (
                  <tr>
                    <td className="py-2 px-4 text-slate-800">
                      Decorations, Audio-Visual & Staging
                    </td>
                    <td className="py-2 px-3 text-center">Package</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-4 text-right font-medium">
                      {booking.decorAndAVCharged.toFixed(2)} AED
                    </td>
                  </tr>
                )}

                {fin.beverageRevenue > 0 && (
                  <tr>
                    <td className="py-2 px-4 text-slate-800">
                      Beverage Station & Drinks Package
                    </td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-4 text-right font-medium">
                      {fin.beverageRevenue.toFixed(2)} AED
                    </td>
                  </tr>
                )}

                {fin.extrasRevenue > 0 && (
                  <tr>
                    <td className="py-2 px-4 text-slate-800">
                      Extra Charges / Add-ons
                    </td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-4 text-right font-medium">
                      {fin.extrasRevenue.toFixed(2)} AED
                    </td>
                  </tr>
                )}

                {booking.discountAmount > 0 && (
                  <tr className="text-emerald-700 bg-emerald-50/50">
                    <td className="py-2 px-4 font-medium">Agreed Discount Applied</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-4 text-right font-bold">
                      - {booking.discountAmount.toFixed(2)} AED
                    </td>
                  </tr>
                )}

                {(fin.serviceCharge + fin.municipalityFee + fin.taxAmount) > 0 && (
                  <tr>
                    <td className="py-2 px-4 text-slate-800">Taxes & Service Charges</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-3 text-center">-</td>
                    <td className="py-2 px-4 text-right font-medium">
                      {(fin.serviceCharge + fin.municipalityFee + fin.taxAmount).toFixed(2)} AED
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Bottom Totals */}
              <tfoot className="border-t-2 border-slate-300 bg-[#FAFBFB] text-xs font-bold">
                <tr>
                  <td colSpan={3} className="py-2 px-4 text-right text-slate-700">Total Agreed Contract Amount:</td>
                  <td className="py-2 px-4 text-right text-base font-black text-[#192A24]">
                    {totalAgreed.toFixed(2)} AED
                  </td>
                </tr>
                <tr className="bg-emerald-50/80 text-emerald-900 border-t border-emerald-200">
                  <td colSpan={3} className="py-2 px-4 text-right">
                    <span className="font-extrabold">Advance Deposit Received:</span>
                  </td>
                  <td className="py-2 px-4 text-right text-base font-black text-emerald-800">
                    {depositPaid.toFixed(2)} AED
                  </td>
                </tr>
                <tr className={isFullPayment ? 'bg-slate-50 text-slate-600' : 'bg-amber-100 text-amber-950 text-sm'}>
                  <td colSpan={3} className="py-2.5 px-4 text-right">
                    <span>Outstanding Balance Due:</span>
                    {!isFullPayment && (
                      <span className="block text-[10px] font-normal text-amber-800">
                        (To be paid on party date: {booking.eventDate})
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right text-lg font-black text-amber-900">
                    {outstandingBalance.toFixed(2)} AED
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Terms & Official Signatures */}
          <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 space-y-3">
            <div className="bg-[#F8FAF9] p-3 rounded-xl border border-slate-200 text-slate-600">
              <span className="font-bold text-[#192A24]">Important Banquet Terms:</span>
              <ul className="list-disc list-inside mt-1 space-y-0.5">
                <li>This advance confirmation confirms your reserved banquet hall slot at Crystal Plaza Hotel.</li>
                <li>{isFullPayment ? 'Full payment was settled in advance. No additional charge unless extra guests attend.' : 'Remaining outstanding balance must be fully settled on the day of the event prior to banquet service.'}</li>
                <li>Any changes in guest counts must be notified at least 24 hours prior to F&B Supervisor Francis D'Souza.</li>
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-4">
              <div className="border-t border-slate-300 pt-2 text-center">
                <div className="font-bold text-slate-800">{booking.clientName}</div>
                <div className="text-[10px] text-slate-400">Guest / Client Signature</div>
              </div>

              <div className="border-t border-slate-300 pt-2 text-center">
                <div className="font-bold text-[#236B50]">Francis D'Souza</div>
                <div className="text-[10px] text-slate-400">F&B Supervisor • Crystal Plaza Hotel</div>
                <div className="text-[9px] font-mono text-[#236B50] font-bold mt-0.5">Authorized & Certified Receipt</div>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer Actions (Hidden on print) */}
        <div className="print:hidden px-6 py-4 bg-[#F4F7F5] border-t border-[#E2ECE7] flex items-center justify-between">
          <div className="text-xs text-slate-600">
            Booking: <span className="font-bold text-[#192A24]">{booking.clientName}</span> ({booking.eventDate})
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              onClick={handlePrint}
              className="px-5 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] text-xs font-bold text-white shadow-sm transition-colors cursor-pointer flex items-center space-x-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Official PDF</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
