import React, { useRef, useState } from 'react';
import {
  X,
  Download,
  Printer,
  Building2,
  ShieldCheck,
  GitMerge,
  CalendarCheck2,
  ChefHat,
  BarChart3,
  FileText,
  CheckCircle2,
  Lock,
  Sparkles,
  Megaphone,
  Receipt,
  Clock,
  AlertTriangle,
  Database,
} from 'lucide-react';
import { BookingEvent, UserProfile } from '../types';
import { downloadElementAsPdf } from '../utils/pdfDownloader';
import { HALL_FIXED_COST_PER_HOUR } from '../utils/costCalculations';

interface SystemPresentationPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  bookings?: BookingEvent[];
}

const SLIDE_TITLES = [
  { id: 1, label: '01. Executive Overview' },
  { id: 2, label: '02. RBAC & Roles' },
  { id: 3, label: '03. Party Lifecycle' },
  { id: 4, label: '04. Booking & Pricing' },
  { id: 5, label: '05. Culinary & GL' },
  { id: 6, label: '06. Dashboards & CRM' },
  { id: 7, label: '07. Docs & Security' },
];

export const SystemPresentationPdfModal: React.FC<SystemPresentationPdfModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  bookings = [],
}) => {
  const deckRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  if (!isOpen) return null;

  const activeBookingsCount = bookings.filter((b) => b.status !== 'cancelled' && !b.partyEnded).length;
  const totalRecordsCount = bookings.length;
  const generatedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const handleDownloadPdf = async () => {
    if (!deckRef.current || isDownloading) return;
    setIsDownloading(true);
    setDownloadFeedback(null);
    try {
      const ok = await downloadElementAsPdf(
        deckRef.current,
        'Crystal-Plaza-Banquets-System-Presentation.pdf',
        {
          filename: 'Crystal-Plaza-Banquets-System-Presentation.pdf',
          orientation: 'landscape',
          format: 'a4',
          unit: 'mm',
          margin: [5, 5, 5, 5],
        }
      );
      if (ok) {
        setDownloadFeedback({
          type: 'success',
          message: 'Downloaded A4 Landscape PDF (Crystal-Plaza-Banquets-System-Presentation.pdf)',
        });
      } else {
        setDownloadFeedback({
          type: 'error',
          message: 'Direct download did not complete — use Print Slides -> Save as PDF (A4 Landscape).',
        });
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const scrollToSlide = (slideNum: number) => {
    const el = document.getElementById(`presentation-slide-${slideNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0D1E18]/80 backdrop-blur-xs flex flex-col overflow-hidden print:static print:inset-auto print:bg-white print:block print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-label="System Features & Architecture Presentation PDF"
    >
      {/* Top Action Toolbar (Hidden when printing or exporting PDF) */}
      <div className="bg-white border-b border-[#D5E5DE] px-3 sm:px-6 py-2.5 sm:py-3 flex flex-col gap-2 shrink-0 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#236B50] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#192A24] leading-tight truncate">
                System Presentation Deck &amp; Feature Guide
              </h2>
              <p className="text-[11px] text-[#5A6F66] font-medium truncate">
                7 A4 Landscape Slides &middot; Complete Workflows, Formulas &amp; Role Controls
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center justify-center space-x-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 rounded-xl bg-[#F2F7F5] hover:bg-[#E5EFEA] text-[#192A24] border border-[#D5E5DE] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-[#236B50]" />
              <span className="hidden sm:inline">Print Slides</span>
              <span className="sm:hidden">Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloading}
              className="flex-1 sm:flex-none flex items-center justify-center space-x-1.5 px-4 min-h-[44px] sm:min-h-0 sm:py-2 rounded-xl bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? 'Generating A4 PDF...' : 'Download Presentation PDF'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer flex items-center justify-center"
              aria-label="Close presentation viewer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Slide Jump Strip (Scrollable on mobile & tablet, compact bar on desktop) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {SLIDE_TITLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToSlide(s.id)}
              className="px-2.5 py-1.5 text-[11px] font-bold text-[#3D5A4E] bg-[#F2F7F5] hover:text-[#192A24] hover:bg-[#E5EFEA] border border-[#DCE8E2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>

        {downloadFeedback && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${
              downloadFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            <span>{downloadFeedback.message}</span>
            <button
              type="button"
              onClick={() => setDownloadFeedback(null)}
              className="text-[11px] font-bold underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Scrollable A4 Landscape Slide Canvas */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-8 space-y-6 sm:space-y-8 print:p-0 print:space-y-0 print:overflow-visible">
        <div
          ref={deckRef}
          data-pdf-orientation="landscape"
          className="mx-auto max-w-[1120px] space-y-6 sm:space-y-8 print:max-w-none print:space-y-0"
        >
          {/* ================================================================
              SLIDE 1: COVER & SYSTEM ARCHITECTURE OVERVIEW
          ================================================================ */}
          <section
            id="presentation-slide-1"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-5 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-6">
              {/* Top Slide Header */}
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-[#236B50] tracking-wide">
                    Crystal Plaza Banquets &middot; Crystal Plaza Hotel, Sharjah, UAE &middot; TRN 100234891200003
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-[#192A24] tracking-tight leading-tight">
                    Banquet Costing, Operations &amp; Revenue Management System
                  </h1>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 01 of 07</div>
                  <div className="text-[11px] text-[#5A6F66] tabular-nums">Prepared {generatedDate}</div>
                </div>
              </div>

              {/* Core Purpose Strip */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center space-x-2 text-[#236B50] font-bold text-xs">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Zero Revenue Leakage</span>
                  </div>
                  <p className="text-xs text-[#3D5A4E] leading-relaxed">
                    Enforces advance payment logging, 100% balance gating before BEO release, and immutable audit trails across every event.
                  </p>
                </div>

                <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center space-x-2 text-[#236B50] font-bold text-xs">
                    <GitMerge className="w-4 h-4" />
                    <span>Departmental Segregation</span>
                  </div>
                  <p className="text-xs text-[#3D5A4E] leading-relaxed">
                    Strict 5-role RBAC separates sales booking, F&amp;B execution, Chef kitchen quantities, Accounts FIFO pricing, and GM oversight.
                  </p>
                </div>

                <div className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center space-x-2 text-[#236B50] font-bold text-xs">
                    <BarChart3 className="w-4 h-4" />
                    <span>Real-Time Profitability</span>
                  </div>
                  <p className="text-xs text-[#3D5A4E] leading-relaxed">
                    Pairs theoretical buffet budgets with Chef actual ingredient logs, {HALL_FIXED_COST_PER_HOUR} AED/hr hall costing, and Meta Ads ROAS attribution.
                  </p>
                </div>
              </div>

              {/* Active Banquet Venues (Strictly 2 Halls) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-[#192A24] flex items-center space-x-2">
                    <Building2 className="w-4 h-4 text-[#236B50]" />
                    <span>Active Hotel Banquet Venues (2 Categories Only)</span>
                  </h2>
                  <span className="text-[11px] font-semibold text-[#5A6F66] tabular-nums">
                    Live Registry: {totalRecordsCount} total records &middot; {activeBookingsCount} active events
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#192A24]">01. First Floor Big Hall</h3>
                      <span className="text-xs font-mono font-bold text-[#236B50] tabular-nums">30 &ndash; 350 Guests &middot; 5,800 sq ft</span>
                    </div>
                    <p className="text-xs text-[#3D5A4E] leading-relaxed">
                      Primary grand hall supporting 3 configurable partitions (Left Side, Center, Right Side), stage &amp; projector, buffet island warmers, and private VIP room.
                    </p>
                    <div className="text-[11px] text-[#5A6F66] pt-1 border-t border-[#EDF3F0] flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                      <span>With Food: Free Hall Offer (0 AED)</span>
                      <span>&middot;</span>
                      <span>Hall Only Baseline: 1,500 AED Full / 1,000 AED One-Side</span>
                    </div>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#192A24]">02. Suite room Hall</h3>
                      <span className="text-xs font-mono font-bold text-[#236B50] tabular-nums">20 &ndash; 120 Guests &middot; 2,200 sq ft</span>
                    </div>
                    <p className="text-xs text-[#3D5A4E] leading-relaxed">
                      Dedicated boutique hall tailored for intimate family celebrations, executive meetings, and private banquets with dedicated serving line &amp; audio setup.
                    </p>
                    <div className="text-[11px] text-[#5A6F66] pt-1 border-t border-[#EDF3F0] flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                      <span>With Food: Free Hall Offer (0 AED)</span>
                      <span>&middot;</span>
                      <span>Hall Costing: {HALL_FIXED_COST_PER_HOUR} AED / booked hour</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Six Integrated System Modules */}
              <div className="space-y-2">
                <h2 className="text-sm font-extrabold text-[#192A24]">Core System Modules</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  {[
                    { title: 'Bookings & Calendar', desc: 'Scheduling, holds, hours & pricing' },
                    { title: 'Chef Costing Queue', desc: 'Menus A-L, BOM & stock usage' },
                    { title: 'Accounts & GL', desc: 'FIFO pricing, OCR/Excel & vouchers' },
                    { title: 'Growth & CRM', desc: 'Meta Ads ROAS, leads & WhatsApp' },
                    { title: 'Analytics & AI', desc: 'YoY ledgers, heatmaps & Q&A' },
                    { title: 'Vault & Audit', desc: 'AES-256 backups & tamper logs' },
                  ].map((m) => (
                    <div key={m.title} className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-lg p-3">
                      <div className="font-bold text-[#192A24]">{m.title}</div>
                      <div className="text-[11px] text-[#5A6F66] mt-0.5 leading-snug">{m.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets Management Platform &middot; System Presentation</span>
              <span>Prepared by {currentUser.name} ({currentUser.title})</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 2: ROLE-BASED ACCESS CONTROL (RBAC) & GOVERNANCE MATRIX
          ================================================================ */}
          <section
            id="presentation-slide-2"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">02. Security &amp; Organizational Governance</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Role-Based Access Control (5 Staff Profiles &amp; Strict Permissions)
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 02 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">PIN-Protected Role Views</div>
                </div>
              </div>

              <p className="text-xs text-[#3D5A4E] leading-relaxed max-w-4xl">
                Every staff member operates inside a dedicated, least-privilege workspace. Sensitive financial margins, supplier unit costs, and client pricing are strictly isolated between F&amp;B operations, kitchen production, accounting, marketing, and executive oversight.
              </p>

              {/* RBAC Matrix Table */}
              <div className="border border-[#D5E5DE] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#236B50] text-white">
                      <th className="py-2.5 px-3 font-bold">Staff Role &amp; Profile</th>
                      <th className="py-2.5 px-3 font-bold">Primary Modules</th>
                      <th className="py-2.5 px-3 font-bold">Allowed Actions</th>
                      <th className="py-2.5 px-3 font-bold">Strict Restrictions &amp; Blinders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7]">
                    <tr className="bg-white">
                      <td className="py-3 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">General Manager</div>
                        <div className="text-[11px] text-[#5A6F66]">Abhishek Kumar &middot; Executive</div>
                      </td>
                      <td className="py-3 px-3 align-top text-[#3D5A4E]">
                        Executive Reports, Annual &amp; YoY Reports, AI Analysis, Revenue Goal Setting
                      </td>
                      <td className="py-3 px-3 align-top text-[#192A24]">
                        Inspect all P&amp;L, hall profitability, audit logs; <strong>Approve GM Unlock Requests</strong> for locked costed records.
                      </td>
                      <td className="py-3 px-3 align-top text-amber-900 bg-amber-50/40">
                        Strictly Read-Only: Cannot create, edit, cancel bookings, or alter kitchen/accounting figures.
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-3 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">F&amp;B Supervisor</div>
                        <div className="text-[11px] text-[#5A6F66]">Banquet Ops Lead</div>
                      </td>
                      <td className="py-3 px-3 align-top text-[#3D5A4E]">
                        Supervisor Desk, Bookings &amp; Calendar, Inquiries CRM, Invoices, AI Analysis
                      </td>
                      <td className="py-3 px-3 align-top text-[#192A24]">
                        Register bookings (With Food / Hall Only), set hall hours &amp; pricing, collect advances &amp; cash settlement, print FP &amp; BEO, confirm party ended.
                      </td>
                      <td className="py-3 px-3 align-top text-amber-900 bg-amber-50/40">
                        Zero visibility into internal food costing, supplier prices, or net profit margins. Cannot cancel completed halls.
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-3 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Executive Chef</div>
                        <div className="text-[11px] text-[#5A6F66]">Executive Head Chef</div>
                      </td>
                      <td className="py-3 px-3 align-top text-[#3D5A4E]">
                        Chef Dashboard, Costing Queue, Party Menus (Read), Recipes &amp; Calculators, Voucher Logs
                      </td>
                      <td className="py-3 px-3 align-top text-[#192A24]">
                        Manage recipes &amp; BOMs, log actual kitchen ingredient quantities (party batch or dish-by-dish), issue digital Chef Stamp &amp; forward to Accounts.
                      </td>
                      <td className="py-3 px-3 align-top text-amber-900 bg-amber-50/40">
                        Strictly blocked from viewing client bills, hall rental revenue, advances, or net hotel profit.
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-3 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Accounts Executive</div>
                        <div className="text-[11px] text-[#5A6F66]">Purchasing &amp; Costing</div>
                      </td>
                      <td className="py-3 px-3 align-top text-[#3D5A4E]">
                        Accounts Dashboard, FIFO Costing Queue, Purchasing Costing, Financial &amp; YoY Reports, Invoices
                      </td>
                      <td className="py-3 px-3 align-top text-[#192A24]">
                        Match Chef quantities against Excel/OCR/Master Catalog unit prices, generate 3-part GL Posting Reports (Food/Hall-Only, 50 AED/hr Hall, Other Costs), lock finished records.
                      </td>
                      <td className="py-3 px-3 align-top text-amber-900 bg-amber-50/40">
                        Cannot alter client bookings or modify Chef-stamped ingredient quantities; once posted, record is locked.
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-3 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Marketing Executive</div>
                        <div className="text-[11px] text-[#5A6F66]">Betselot &middot; Growth Lead</div>
                      </td>
                      <td className="py-3 px-3 align-top text-[#3D5A4E]">
                        Growth Dashboard, Meta Ads &amp; ROAS, Inquiries CRM, WhatsApp Guests, Bookings, Vault
                      </td>
                      <td className="py-3 px-3 align-top text-[#192A24]">
                        Import Meta Ads OCR/monthly reports, track ROAS/CPL, manage CRM leads, run WhatsApp room-guest retargeting, export/restore encrypted backups.
                      </td>
                      <td className="py-3 px-3 align-top text-amber-900 bg-amber-50/40">
                        Strictly blocked from entering or modifying Chef recipes and kitchen ingredient usage logs.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Governance Callout */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-xl p-3 flex items-start space-x-2.5">
                  <Lock className="w-4 h-4 text-[#236B50] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#192A24]">Immutable Chef Quantities</div>
                    <div className="text-[11px] text-[#5A6F66]">Once stamped by Chef, ingredient weights cannot be altered by Accounts.</div>
                  </div>
                </div>
                <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-xl p-3 flex items-start space-x-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#236B50] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#192A24]">GM Unlock Protocol</div>
                    <div className="text-[11px] text-[#5A6F66]">GL-posted records lock automatically and require General Manager approval to reopen.</div>
                  </div>
                </div>
                <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-xl p-3 flex items-start space-x-2.5">
                  <Clock className="w-4 h-4 text-[#236B50] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#192A24]">Hall-Only Isolation</div>
                    <div className="text-[11px] text-[#5A6F66]">Dry-hire bookings stay strictly within F&amp;B &amp; Accounts without triggering Chef workflows.</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Role-Based Access &amp; Internal Controls</span>
              <span>Segregation of Duties Compliance</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 3: END-TO-END PARTY LIFECYCLE & WORKFLOW
          ================================================================ */}
          <section
            id="presentation-slide-3"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">03. End-to-End Operational Workflow</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    How a Banquet Moves From Inquiry to Final GL Settlement
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 03 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">8 Automated Stage Gates</div>
                </div>
              </div>

              {/* 8-Step Pipeline Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  {
                    step: 'Stage 01',
                    owner: 'Marketing / F&B',
                    title: 'Lead Capture & CRM',
                    desc: 'Inquiries from Meta Ads, Instagram, WhatsApp, or walk-ins enter the CRM pipeline with source tracking and 1-click booking conversion.',
                  },
                  {
                    step: 'Stage 02',
                    owner: 'F&B Supervisor',
                    title: 'Booking & Hall Conflict Guard',
                    desc: 'Selects First Floor Big Hall or Suite room Hall, checks 1-party-per-date conflict, sets hours (50 AED/hr cost), service mode, and advance.',
                  },
                  {
                    step: 'Stage 03',
                    owner: 'F&B Supervisor',
                    title: 'Function Prospectus & Edits',
                    desc: 'Generates pre-party Function Prospectus (FP Sheet). Supports full Edit Modal & A4 Quick Edit prior to final BEO / completion.',
                  },
                  {
                    step: 'Stage 04',
                    owner: 'F&B · Chef · Marketing',
                    title: '5-Day & 48h Smart Alerts',
                    desc: 'Triggers 5-day advance reminders across F&B, Chef & Marketing plus a 48-hour Priority Banner for unpaid balance or missing final confirmation.',
                  },
                  {
                    step: 'Stage 05',
                    owner: 'F&B Supervisor',
                    title: '100% Balance Settlement',
                    desc: 'Guest settles remaining balance (Cash/Card/Bank/Cheque). System unlocks the Official 2-Page BEO only when Balance Due reaches 0.00 AED.',
                  },
                  {
                    step: 'Stage 06',
                    owner: 'F&B Supervisor',
                    title: 'Date-Gated Party Ended',
                    desc: 'Future bookings never auto-complete. On or after event date, F&B explicitly confirms "Party Ended" to close the event and notify Chef.',
                  },
                  {
                    step: 'Stage 07',
                    owner: 'Executive Chef',
                    title: 'Kitchen Usage & Chef Stamp',
                    desc: 'For hotel-catered banquets, Chef logs actual ingredients (party batch or item-by-item), deducts stock, applies digital stamp & forwards.',
                  },
                  {
                    step: 'Stage 08',
                    owner: 'Accounts & GM',
                    title: 'FIFO Costing & GL Lock',
                    desc: 'Accounts posts the GL Voucher (Food Costing or Hall Only + 50 AED/hr Hall Fixed Cost + Other Costs if any) and locks the record under GM unlock control.',
                  },
                ].map((stage) => (
                  <div
                    key={stage.step}
                    className="bg-[#FAFDFB] border border-[#DCE8E2] rounded-xl p-4 flex flex-col justify-between space-y-2"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-extrabold text-[#236B50]">{stage.step}</span>
                        <span className="font-semibold text-[#5A6F66]">{stage.owner}</span>
                      </div>
                      <h3 className="text-sm font-extrabold text-[#192A24]">{stage.title}</h3>
                      <p className="text-[11px] text-[#3D5A4E] leading-relaxed">{stage.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Mandatory State & Gating Rules Summary */}
              <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#F4F8F6] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-extrabold text-[#192A24] flex items-center space-x-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>No Premature Auto-Completion</span>
                  </div>
                  <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                    If a party&rsquo;s registered date is in the future (<code className="font-mono text-[#192A24]">eventDate &gt; today</code>), the system blocks marking it completed until the date arrives and F&amp;B Supervisor confirms completion.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="font-extrabold text-[#192A24] flex items-center space-x-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#236B50]" />
                    <span>FP Sheet vs Official BEO Gate</span>
                  </div>
                  <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                    While any balance remains unpaid, the booking opens as a Function Prospectus (FP Sheet). Settling 100% of the Agreed Total Bill immediately unlocks the Official 2-Page BEO.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="font-extrabold text-[#192A24] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#236B50]" />
                    <span>Completed Hall Protection</span>
                  </div>
                  <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                    Once a hall event is completed or F&amp;B confirms the party ended, all cancellation controls are disabled at both UI and storage/handler layers.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Lifecycle &amp; Gate Enforcement</span>
              <span>Automated Cross-Role Workflow Notifications</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 4: BOOKING ENGINE, PRICING RULES & GUARDRAILS
          ================================================================ */}
          <section
            id="presentation-slide-4"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">04. Commercial &amp; Scheduling Engine</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Booking Rules, Hall Hours Costing &amp; Pricing Modes
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 04 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">2 Service Modes &middot; 50 AED/hr Facility Cost</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Left Column: Service Modes & Pricing */}
                <div className="space-y-3.5">
                  <h3 className="text-sm font-extrabold text-[#192A24] flex items-center space-x-2">
                    <CalendarCheck2 className="w-4 h-4 text-[#236B50]" />
                    <span>Dual Commercial Booking Modes</span>
                  </h3>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 space-y-2 bg-[#FAFDFB]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#192A24]">Mode A: With Hotel Food (Buffet Catering)</span>
                      <span className="text-[11px] font-bold text-[#236B50]">Free Hall Offer (0 AED Rental)</span>
                    </div>
                    <ul className="text-[11px] text-[#3D5A4E] space-y-1 leading-relaxed list-disc pl-4">
                      <li>Hall rental fee is waived (0.00 AED) when food is catered by Crystal Plaza Hotel.</li>
                      <li>Supports standardized Menus A&ndash;L across Arabic, Asian, Continental &amp; Filipino selections (60 / 80 / 100 AED per guest tiers) or fixed package pricing.</li>
                      <li>Enforces operational rules: 30-guest minimum threshold and 1,500 AED minimum floor validation (50 AED/guest floor).</li>
                      <li>Automatically routes to Chef &amp; Accounts costing queue after F&amp;B confirms party ended.</li>
                    </ul>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 space-y-2 bg-[#FAFDFB]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#192A24]">Mode B: Hall Only (Dry Hire)</span>
                      <span className="text-[11px] font-bold text-[#236B50]">Handled by F&amp;B Supervisor Only</span>
                    </div>
                    <ul className="text-[11px] text-[#3D5A4E] space-y-1 leading-relaxed list-disc pl-4">
                      <li>Zero food revenue or kitchen costing triggers; Chef queue is bypassed cleanly.</li>
                      <li><strong>Explicit Pricing Breakdown</strong> in payment terms: editable <strong>Original Price (AED)</strong>, editable <strong>Discount (AED)</strong>, and auto-computed <strong>Total Bill (Agreed Price)</strong> = <code className="font-mono">Original &minus; Discount</code>.</li>
                      <li>Supports Full Hall (1,500 AED default) or partitioned One-Side Hall (1,000 AED default) on First Floor Big Hall &amp; Suite room Hall.</li>
                    </ul>
                  </div>
                </div>

                {/* Right Column: Hall Hours Costing & Guardrails */}
                <div className="space-y-3.5">
                  <h3 className="text-sm font-extrabold text-[#192A24] flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-[#236B50]" />
                    <span>Hall Booking Hours &amp; Fixed Costing</span>
                  </h3>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#192A24]">Mandatory Duration &amp; Cost Formula</span>
                      <span className="text-xs font-mono font-extrabold text-[#236B50] tabular-nums">{HALL_FIXED_COST_PER_HOUR}.00 AED / Hour</span>
                    </div>
                    <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Every booking records how many hours the guest reserves the hall (defaults: Morning 5 hrs, Evening 6 hrs, Full Day 15 hrs, or custom hours). Internal hall direct cost is computed automatically for Accounts &amp; GM P&amp;L:
                    </p>
                    <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-lg px-3 py-2 font-mono text-xs text-[#192A24] font-bold tabular-nums">
                      Hall Fixed Cost (AED) = Booking Hours &times; 50.00 AED/hr
                    </div>
                    <div className="text-[11px] text-[#5A6F66]">
                      Synced automatically across Booking Form, A4 Pre-Event Quick Edit, Profit Calculations, and GL Posting Reports.
                    </div>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                    <div className="text-xs font-extrabold text-[#192A24]">Scheduling, Filtering &amp; Protection Controls</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#3D5A4E]">
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Conflict &amp; Tentative Holds</div>
                        <div>Enforces 1 party per date conflict check plus 24h / 48h tentative hold timers with auto-expiry tracking.</div>
                      </div>
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Precision Registry Filters</div>
                        <div>Filter by Hall (First Floor Big Hall / Suite room Hall), Date Range (All / Upcoming / Past / Specific Month), Search &amp; Sort.</div>
                      </div>
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Pre-Prospectus Editability</div>
                        <div>Full Edit Modal and A4 Quick Edit allow instant updates to guest count, hall, hours, menu, and pricing before finalization.</div>
                      </div>
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Completed Hall Cancel Block</div>
                        <div>Cancellation requires policy selection + reason log and is strictly blocked on completed or ended halls.</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Commercial &amp; Booking Rules</span>
              <span>Synced Single Source of Truth across Forms, A4 Sheets &amp; Ledgers</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 5: CULINARY COSTING, INVENTORY & GL ACCOUNTING
          ================================================================ */}
          <section
            id="presentation-slide-5"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">05. Kitchen Operations &amp; Financial Accounting</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Culinary Costing, FIFO Price Matching &amp; General Ledger Posting
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 05 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">Chef &rarr; Accounts &rarr; GL Voucher</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Column 1: Executive Chef Kitchen Workflow */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 text-[#236B50]">
                      <ChefHat className="w-4.5 h-4.5" />
                      <h3 className="text-sm font-extrabold text-[#192A24]">1. Executive Chef Kitchen Entry</h3>
                    </div>
                    <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Once F&amp;B confirms a catered party ended, it appears in the Chef&rsquo;s Costing Queue with read-only menu &amp; guest counts (client revenue stays hidden).
                    </p>
                    <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4">
                      <li><strong>Two Costing Modes</strong>: <em>Party Batch</em> (bulk banquet ingredients) &amp; <em>Item-by-Item</em> (à la carte / room service dish costing).</li>
                      <li><strong>Master Recipe Catalogue</strong>: Built-in BOMs for Menus A&ndash;L scaling theoretical food cost per guest.</li>
                      <li><strong>Live Stock Deduction</strong>: Deducts actual quantities from raw ingredient stock ledger (<code className="font-mono">KitchenStockMovement</code>).</li>
                      <li><strong>Digital Chef Stamp</strong>: Locks ingredient weights with serial <code className="font-mono">CPH-CHEF-STAMP-*</code> and forwards to Accounts.</li>
                    </ul>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-[11px] text-amber-950">
                    <strong>Variance Guard:</strong> Flags any event where actual kitchen food cost exceeds theoretical budget by &gt; 10%.
                  </div>
                </div>

                {/* Column 2: Accounts Purchasing & FIFO Assistant */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 text-[#236B50]">
                      <Receipt className="w-4.5 h-4.5" />
                      <h3 className="text-sm font-extrabold text-[#192A24]">2. Accounts FIFO Price Matching</h3>
                    </div>
                    <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Accounts receives the Chef-stamped voucher in the FIFO Costing Queue. Chef quantities are locked; Accounts applies verified purchasing unit prices via 4 tools:
                    </p>
                    <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4">
                      <li><strong>Excel Spreadsheet Import</strong>: Upload supplier price sheets (<code className="font-mono">.xlsx / .csv</code>) to auto-match items.</li>
                      <li><strong>OCR Delivery Invoice Scan</strong>: Extract supplier prices directly from scanned invoice images/text.</li>
                      <li><strong>Quick Paste Parser</strong>: Paste supplier rate lines for instant fuzzy ingredient matching.</li>
                      <li><strong>CPH Master Catalog</strong>: Built-in 26-item hotel purchasing price benchmark with unit conversion (<code className="font-mono">kg, L, carton, tin, pcs</code>).</li>
                    </ul>
                  </div>
                  <div className="bg-[#EBF3EF] border border-[#C5E5D5] rounded-lg p-2.5 text-[11px] text-[#192A24]">
                    <strong>Immutable Audit:</strong> Accounts cannot alter Chef ingredient amounts; all edits apply strictly to unit pricing.
                  </div>
                </div>

                {/* Column 3: GL Posting & Margin Formula */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 text-[#236B50]">
                      <FileText className="w-4.5 h-4.5" />
                      <h3 className="text-sm font-extrabold text-[#192A24]">3. GL Posting &amp; Net Profit</h3>
                    </div>
                    <p className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Issues an Official GL Posting Report (<code className="font-mono">CPH-GL-POST-*</code>) (CSV/PDF) containing strictly three cost lines: Food Costing (or &ldquo;Hall Only&rdquo;), Hall Fixed Costing ({HALL_FIXED_COST_PER_HOUR} AED/hr), and Other Costs (if any):
                    </p>
                    <div className="border border-[#E2ECE7] rounded-lg overflow-hidden text-[11px]">
                      <table className="w-full text-left border-collapse">
                        <tbody className="divide-y divide-[#EDF3F0] tabular-nums">
                          <tr className="bg-[#F4F8F6]">
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#236B50]">5010</td>
                            <td className="py-1.5 px-2.5 font-semibold text-[#192A24]">Food Costing (Actual ingredients; &ldquo;Hall Only&rdquo; if no hotel food)</td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#236B50]">5030</td>
                            <td className="py-1.5 px-2.5 font-semibold text-[#192A24]">Banquet Hall Fixed Costing (Hours &times; {HALL_FIXED_COST_PER_HOUR} AED/hr)</td>
                          </tr>
                          <tr className="bg-[#F4F8F6]">
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#236B50]">5041&ndash;5043</td>
                            <td className="py-1.5 px-2.5 font-semibold text-[#192A24]">Other Direct Costs (Beverage, Decor/AV, Staffing &mdash; only if &gt; 0)</td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#236B50]">1410 / 2020</td>
                            <td className="py-1.5 px-2.5 font-semibold text-[#192A24]">Inventory Depletion &amp; Hall Facility Cost Allocation</td>
                          </tr>
                          <tr className="bg-[#F4F8F6]">
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[#236B50]">2031&ndash;2033</td>
                            <td className="py-1.5 px-2.5 font-semibold text-[#192A24]">Accounts Payable for Other Direct Costs (only if &gt; 0)</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-lg p-2.5 font-mono text-[10.5px] font-bold text-[#192A24] tabular-nums leading-snug">
                    Posted Cost = Food (or Hall Only) + (Hours &times; 50 AED) + Other Costs &bull; Net Profit = Subtotal Rev &minus; Posted Cost
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Culinary Costing &amp; GL Integration</span>
              <span>Food Cost % &amp; Profit Health Bands (Exceptional &ge;55% &middot; Healthy &ge;40%)</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 6: DASHBOARDS, ALERTS, MARKETING CRM & AI ANALYSIS
          ================================================================ */}
          <section
            id="presentation-slide-6"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">06. Executive Visibility, Alerts &amp; Growth Engine</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Real-Time Dashboards, Proactive Reminders, CRM &amp; AI Insights
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 06 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">Intelligence Across Operations &amp; Marketing</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Quadrant 1: Executive Summary & Alerts */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] space-y-2">
                  <div className="flex items-center space-x-2">
                    <BarChart3 className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Executive Summary &amp; Operational Alerts</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>GM &amp; Supervisor Summary Widget</strong>: High-level cards for Total Monthly Revenue, Active Bookings &amp; Guests, and Total Outstanding Receivables split cleanly across <em>First Floor Big Hall</em> &amp; <em>Suite room Hall</em>.</li>
                    <li><strong>48-Hour Priority Notification Banner</strong>: Highlights Today&rsquo;s / imminent events carrying unresolved balances or missing F&amp;B Supervisor final readiness confirmation, with 1-click cash settlement &amp; confirm actions.</li>
                    <li><strong>5-Day Upcoming Party Reminders</strong>: Automated alerts for F&amp;B, Chef &amp; Marketing 5 days ahead of scheduled events.</li>
                    <li><strong>Daily Operations Checklist &amp; Goal Tracker</strong>: Interactive setup tasks per event alongside live monthly revenue goal progress.</li>
                  </ul>
                </div>

                {/* Quadrant 2: Meta Ads & ROAS + OCR Import */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] space-y-2">
                  <div className="flex items-center space-x-2">
                    <Megaphone className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Meta Ads Attribution, ROAS &amp; OCR Import</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>ROAS &amp; Seasonality Analytics</strong>: Compares monthly Meta Ad Spend, Cost Per Lead (CPL), Bookings vs. Leads funnel conversion, and Banquet Revenue across 2025&ndash;2026.</li>
                    <li><strong>OCR Meta Ads Import</strong>: Drop Ads Manager screenshots or CSV/table rows into <code className="font-mono">MetaAdsOcrImportModal</code> to batch-import monthly spend &amp; lead metrics with 1-click Undo snapshot protection.</li>
                    <li><strong>Rolling Forecast Widget</strong>: Projects revenue pace against confirmed pipeline and historical seasonality.</li>
                  </ul>
                </div>

                {/* Quadrant 3: Inquiries CRM & WhatsApp Retargeting */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Inquiries CRM &amp; WhatsApp Guest Retargeting</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Inquiries Pipeline (CRM)</strong>: Tracks every lead from Meta Instagram/Facebook, Google, Walk-in, or Hotel Guest with expected guests, hall preference, and stage status.</li>
                    <li><strong>1-Click Lead-to-Booking Conversion</strong>: Converts qualified inquiries directly into live banquet bookings with deposit and per-guest rates.</li>
                    <li><strong>WhatsApp Hotel Room Guest Retargeting</strong>: Converts in-house hotel guests into celebration/banquet bookings using pre-approved bilingual/Arabic/English follow-up templates.</li>
                  </ul>
                </div>

                {/* Quadrant 4: Role-Scoped AI Analysis Panel */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Role-Scoped AI Analysis &amp; Interactive Q&amp;A</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>4 Focus Modes</strong>: <em>Executive Overview</em>, <em>Margins &amp; Food Cost</em>, <em>Halls &amp; Collections</em>, and <em>Meta Ads &amp; Funnel</em>.</li>
                    <li><strong>RBAC-Filtered Snapshots</strong>: AI snapshot builder strictly respects each user&rsquo;s permissions (e.g., hides revenue from Chef, hides kitchen costing from F&amp;B Supervisor).</li>
                    <li><strong>Live Data Q&amp;A</strong>: Managers and staff can ask natural-language questions over live bookings, receivables, hall utilization, and campaign ROI.</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Proactive Operations &amp; Growth Intelligence</span>
              <span>Unified Operational Alerts + Marketing Attribution</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 7: DOCUMENTS SUITE, ANALYTICS & SECURITY VAULT
          ================================================================ */}
          <section
            id="presentation-slide-7"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">07. Output Documents, Financial Reports &amp; Resilience</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Printable Document Suite, Executive Ledgers &amp; Encrypted Vault
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 07 of 07</div>
                  <div className="text-[11px] text-[#5A6F66]">A4 Print &amp; PDF Ready</div>
                </div>
              </div>

              {/* Top: 4 Official Documents */}
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-[#192A24]">Official Printable &amp; Downloadable PDF Documents</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="border border-[#D5E5DE] rounded-xl p-3.5 bg-[#FAFDFB] space-y-1">
                    <div className="font-extrabold text-[#192A24]">1. Function Prospectus (FP)</div>
                    <div className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Issued while balance is pending. Covers hall partition, timings, hours, guest count, buffet menu, and payment terms notice.
                    </div>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-3.5 bg-[#FAFDFB] space-y-1">
                    <div className="font-extrabold text-[#192A24]">2. Official 2-Page BEO</div>
                    <div className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Unlocked upon 100% balance settlement. Page 1 details operational event order; Page 2 shows itemized financial &amp; costing ledger.
                    </div>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-3.5 bg-[#FAFDFB] space-y-1">
                    <div className="font-extrabold text-[#192A24]">3. GL Posting Voucher</div>
                    <div className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      Accounts audit certificate showing Food Costing (or Hall Only), Hall Fixed Costing ({HALL_FIXED_COST_PER_HOUR} AED/hr), and Other Costs if any (CSV &amp; PDF).
                    </div>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-3.5 bg-[#FAFDFB] space-y-1">
                    <div className="font-extrabold text-[#192A24]">4. Tax Invoices &amp; Receipts</div>
                    <div className="text-[11px] text-[#3D5A4E] leading-relaxed">
                      UAE TRN-compliant client invoices (<code className="font-mono">Issued / Partially Paid / Paid</code>) + individual Cash/Card/Transfer advance receipts.
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom 2-Column Split: Reports & Security Vault */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Annual, YoY &amp; Profitability Analytics</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Historical Banquet Ledger</strong>: Consolidates monthly banquet counts, guest volume, ad spend, revenue, and net profit across 2025 &amp; 2026.</li>
                    <li><strong>Banquet Profitability Heatmap</strong>: Visualizes monthly margin percentages across Classic 60, Deluxe 80, Royal 100, Hall Only, and CPH1 Ledger rows.</li>
                    <li><strong>Hall &amp; Trend Charts</strong>: Revenue vs Projected Area Chart, Monthly Net Profit Line Chart, MoM Growth Radial, and Margin Matrix by First Floor Big Hall &amp; Suite room Hall.</li>
                  </ul>
                </div>

                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <Database className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Encrypted Backup Vault &amp; Audit Trail</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>AES-256 Encrypted Snapshots</strong>: One-click vault snapshots with <strong>SHA-256 checksum</strong> verification and portable <code className="font-mono">.json</code> export/restore.</li>
                    <li><strong>Chronological Audit Log</strong>: Records every critical action &mdash; bookings, edits, cancellations with policy reason, cash settlements, Chef stamps, GL postings, and GM unlock approvals.</li>
                    <li><strong>Chef &amp; Accounts Log Tabs</strong>: Dedicated searchable voucher and payment history views inside the System Vault.</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Crystal Plaza Hotel, Sharjah UAE</span>
              <span>End of Presentation &middot; Click &ldquo;Download Presentation PDF&rdquo; or &ldquo;Print Slides&rdquo;</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
