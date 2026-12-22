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
  ArrowRight,
  Users,
} from 'lucide-react';
import { BookingEvent, UserProfile } from '../types';
import { downloadElementAsPdf, getLastGeneratedPdf } from '../utils/pdfDownloader';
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
  { id: 3, label: '03. Role Ops Flow' },
  { id: 4, label: '04. Party Lifecycle' },
  { id: 5, label: '05. Booking & Pricing' },
  { id: 6, label: '06. Culinary & GL' },
  { id: 7, label: '07. Dashboards & CRM' },
  { id: 8, label: '08. Docs & Security' },
];

export const SystemPresentationPdfModal: React.FC<SystemPresentationPdfModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  bookings = [],
}) => {
  const deckRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    pdfUrl?: string;
    filename?: string;
  } | null>(null);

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
      const filename = 'Crystal-Plaza-Banquets-System-Presentation.pdf';
      const ok = await downloadElementAsPdf(deckRef.current, filename, {
        filename,
        orientation: 'landscape',
        format: 'a4',
        unit: 'mm',
        margin: [5, 5, 5, 5],
      });
      const artifact = getLastGeneratedPdf();
      if (ok) {
        setDownloadFeedback({
          type: 'success',
          message: `Downloaded A4 Landscape PDF (${filename})`,
          pdfUrl: artifact?.url,
          filename: artifact?.filename || filename,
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
                8 A4 Landscape Slides &middot; Role Operations Flow, Workflows, Formulas &amp; Reports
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
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
              downloadFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            <span>{downloadFeedback.message}</span>
            <div className="flex items-center gap-3 shrink-0">
              {downloadFeedback.pdfUrl && (
                <a
                  href={downloadFeedback.pdfUrl}
                  download={downloadFeedback.filename || 'Crystal-Plaza-Banquets-System-Presentation.pdf'}
                  className="px-2.5 py-1 rounded-lg bg-[#236B50] text-white text-[11px] font-bold hover:bg-[#1C5740] transition-colors"
                >
                  Save PDF File
                </a>
              )}
              <button
                type="button"
                onClick={() => setDownloadFeedback(null)}
                className="text-[11px] font-bold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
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
                  <div className="text-xs font-bold text-[#192A24]">Slide 01 of 08</div>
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
                    Username &amp; Password RBAC with custom role creation separates sales booking, F&amp;B execution, Chef quantities, Accounts FIFO pricing, and GM oversight.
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
                      <span className="text-xs font-mono font-bold text-[#236B50] tabular-nums">30 &ndash; 150 Guests (Max 150) &middot; 5,800 sq ft</span>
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
                      <span className="text-xs font-mono font-bold text-[#236B50] tabular-nums">20 &ndash; 50 Guests (Max 50) &middot; 2,200 sq ft</span>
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
                    { title: 'Monthly & YoY Reports', desc: 'Month dropdown, heatmaps & PDFs' },
                    { title: 'Data Mgmt & Roles', desc: 'Firebase sync, past sales & RBAC' },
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
                    Dynamic Role-Based Access Control (Custom Roles &amp; Accounts)
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 02 of 08</div>
                  <div className="text-[11px] text-[#5A6F66]">Username &amp; Password Auth &middot; Custom RBAC</div>
                </div>
              </div>

              <p className="text-xs text-[#3D5A4E] leading-relaxed max-w-4xl">
                Every staff user logs in with dedicated <strong>Username &amp; Password</strong> credentials inside a least-privilege workspace. <strong>General Manager</strong> and <strong>Marketing Executive</strong> can create custom roles, assign permissions, and manage active staff accounts via <strong>Roles &amp; Accounts</strong>.
              </p>

              {/* RBAC Matrix Table */}
              <div className="border border-[#D5E5DE] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#236B50] text-white">
                      <th className="py-2 px-3 font-bold">Staff Role &amp; Profile</th>
                      <th className="py-2 px-3 font-bold">Primary Modules</th>
                      <th className="py-2 px-3 font-bold">Allowed Actions</th>
                      <th className="py-2 px-3 font-bold">Strict Restrictions &amp; Blinders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7]">
                    <tr className="bg-white">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">General Manager</div>
                        <div className="text-[11px] text-[#5A6F66]">Abhishek Kumar &middot; Executive</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#3D5A4E]">
                        Executive Reports, Pending Role Tracker, Receivables &amp; Halls, Monthly &amp; YoY Reports, Data Management, Roles &amp; Accounts, Board Pack PDF
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#192A24]">
                        Inspect all P&amp;L, hall yield, overdue receivables, bottlenecks &amp; audit logs; create/assign roles, manage staff accounts &amp; export Board Pack PDF.
                      </td>
                      <td className="py-2.5 px-3 align-top text-amber-900 bg-amber-50/40">
                        Operational Read-Only: Cannot create, edit, cancel bookings, or alter kitchen/accounting figures.
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">F&amp;B Supervisor</div>
                        <div className="text-[11px] text-[#5A6F66]">Banquet Ops Lead</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#3D5A4E]">
                        Supervisor Desk, Bookings &amp; Calendar, Inquiries CRM, Invoices, Data Management
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#192A24]">
                        Register bookings (With Food / Hall Only), set hall hours &amp; setup dropdowns, collect advances &amp; balance, print FP &amp; BEO, confirm party ended.
                      </td>
                      <td className="py-2.5 px-3 align-top text-amber-900 bg-amber-50/40">
                        Zero visibility into internal food costing, supplier prices, or net profit margins. Cannot cancel completed halls.
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Executive Chef</div>
                        <div className="text-[11px] text-[#5A6F66]">Executive Head Chef</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#3D5A4E]">
                        Chef Dashboard, Costing Queue, Party Menus (Read), Recipes &amp; Calculators, Voucher Logs
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#192A24]">
                        Manage recipes &amp; BOMs, log actual kitchen ingredient quantities (party batch or dish-by-dish), issue digital Chef Stamp &amp; forward to Accounts.
                      </td>
                      <td className="py-2.5 px-3 align-top text-amber-900 bg-amber-50/40">
                        Strictly blocked from viewing client bills, hall rental revenue, advances, or net hotel profit.
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Accounts Executive</div>
                        <div className="text-[11px] text-[#5A6F66]">Purchasing &amp; Costing</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#3D5A4E]">
                        Accounts Dashboard, FIFO Costing Queue (with Hall-Only &amp; GL Reports), Monthly &amp; YoY Reports, Invoices, Data Management
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#192A24]">
                        Match Chef quantities against Excel/OCR/Master Catalog unit prices, generate 3-part GL Posting Reports (Food/Hall-Only, 50 AED/hr Hall, Other Costs), lock finished records.
                      </td>
                      <td className="py-2.5 px-3 align-top text-amber-900 bg-amber-50/40">
                        Cannot alter client bookings or modify Chef-stamped ingredient quantities; once posted, record is locked.
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-extrabold text-[#192A24]">Marketing Executive</div>
                        <div className="text-[11px] text-[#5A6F66]">Betselot &middot; Growth Lead</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#3D5A4E]">
                        Growth Dashboard, Room Service Costing, Meta Ads &amp; ROAS, Inquiries CRM, WhatsApp Guests, Data Management, Roles &amp; Accounts
                      </td>
                      <td className="py-2.5 px-3 align-top text-[#192A24]">
                        Manage Room Service costing, import Meta Ads &amp; pre-software totals, manage CRM &amp; WhatsApp guests, plus create/assign roles and manage staff accounts.
                      </td>
                      <td className="py-2.5 px-3 align-top text-amber-900 bg-amber-50/40">
                        Cannot modify Chef banquet party ingredient logs or Accounts GL postings.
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
                    <div className="font-bold text-[#192A24]">Hall-Only Direct Routing</div>
                    <div className="text-[11px] text-[#5A6F66]">Dry-hire halls skip Executive Chef completely and route to Accounts upon completion for Hall Fixed &amp; Additional Costing.</div>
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
              SLIDE 3: ROLE-BY-ROLE OPERATIONS FLOW (BOOKING TO REPORT)
          ================================================================ */}
          <section
            id="presentation-slide-3"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-6 sm:p-8 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-5"
          >
            <div className="space-y-3.5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-3">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50] flex items-center space-x-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>03. Role-by-Role Operational &amp; Reporting Process Flow</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#192A24] tracking-tight">
                    How Roles Execute Operations: From Booking Registration to Report Generation
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 03 of 08</div>
                  <div className="text-[11px] text-[#5A6F66]">Booking &rarr; Execution &rarr; GL &rarr; Reports</div>
                </div>
              </div>

              {/* 6-Step Visual Handoff Chain */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                {[
                  { num: 'Step 1', role: 'Marketing / F&B', title: 'Inquiry & Booking', note: 'Hall, menu, hours & advance' },
                  { num: 'Step 2', role: 'F&B Supervisor', title: 'FP Sheet & 100% Pay', note: '0 AED balance unlocks BEO' },
                  { num: 'Step 3', role: 'F&B Supervisor', title: 'Party Ended Gate', note: 'Food -> Chef | Hall -> Accts' },
                  { num: 'Step 4', role: 'Executive Chef', title: 'Kitchen Stamp', note: 'Food Qty log (Food Only)' },
                  { num: 'Step 5', role: 'Accounts Exec', title: 'FIFO & GL Lock', note: 'Pricing + 50 AED/hr + Lock' },
                  { num: 'Step 6', role: 'Mktg / Accts / GM', title: 'Report Suite', note: 'Monthly, GL, YoY & Board Pack' },
                ].map((s, idx) => (
                  <div key={s.num} className="relative bg-[#F4F8F6] border border-[#DCE8E2] rounded-lg p-2.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-[#236B50]">{s.num}</span>
                      {idx < 5 && <ArrowRight className="w-3 h-3 text-[#236B50] hidden lg:block" />}
                    </div>
                    <div className="font-extrabold text-[#192A24] mt-0.5 leading-tight">{s.title}</div>
                    <div className="text-[10px] font-bold text-[#236B50]">{s.role}</div>
                    <div className="text-[10px] text-[#5A6F66] leading-tight mt-0.5">{s.note}</div>
                  </div>
                ))}
              </div>

              {/* Detailed Role Execution & Reporting Matrix */}
              <div className="border border-[#D5E5DE] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#236B50] text-white">
                      <th className="py-1.5 px-2.5 font-bold w-[17%]">Stage &amp; Owner Role</th>
                      <th className="py-1.5 px-2.5 font-bold w-[18%]">Trigger / Input</th>
                      <th className="py-1.5 px-2.5 font-bold w-[31%]">Operational Actions Executed</th>
                      <th className="py-1.5 px-2.5 font-bold w-[17%]">Handoff / Gate</th>
                      <th className="py-1.5 px-2.5 font-bold w-[17%]">Reports Generated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7]">
                    <tr className="bg-white">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">01. Booking Capture</div>
                        <div className="text-[10px] font-bold text-[#236B50]">Marketing / F&amp;B Sup</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Meta Ad, WhatsApp, or walk-in banquet inquiry
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Converts CRM lead or registers booking; checks 1-party-per-date conflict, hall limit (Big &le;150, Suite &le;50), hours ({HALL_FIXED_COST_PER_HOUR} AED/hr basis), menu/hall-only mode &amp; Advance Payment.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Issues Booking ID; enters F&amp;B Pre-Party queue.
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        CRM Conversion &amp; Advance Payment Receipt
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">02. Prep &amp; Settlement</div>
                        <div className="text-[10px] font-bold text-[#236B50]">F&amp;B Supervisor</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Booked event + 5-Day &amp; 48h Alerts
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Prints Function Prospectus (FP Sheet) for Guest &amp; Supervisor sign-off; collects final balance via Cash/Card/Bank/Cheque prior to party start.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        <strong>0.00 AED</strong> balance unlocks Official 2-Page BEO.
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        FP Sheet, Paid Tax Invoice &amp; 2-Page BEO
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">03. Execution &amp; Close</div>
                        <div className="text-[10px] font-bold text-[#236B50]">F&amp;B Supervisor</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Event date arrives (<code className="font-mono">date &le; today</code>)
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Executes banquet service; clicks <strong>Confirm Party Ended</strong> (locks cancellation controls). Branches automatically by service mode.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Food &rarr; <strong>Chef</strong>;<br />Hall Only &rarr; <strong>Accounts</strong>
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        Party Completion &amp; Hall Utilization Record
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">04. Kitchen Costing</div>
                        <div className="text-[10px] font-bold text-[#236B50]">Executive Chef (Food)</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Catered event in Chef Queue (price-blind)
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Views menu &amp; guests only; logs actual ingredients used (Party Batch or Item-by-Item), deducts inventory, flags &gt;10% variance &amp; issues Digital Stamp.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Weights lock immutably; moves to Accounts Queue.
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        Chef Voucher (<code className="font-mono">CPH-CHEF-STAMP</code>) &amp; Variance Log
                      </td>
                    </tr>

                    <tr className="bg-white">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">05. FIFO &amp; GL Lock</div>
                        <div className="text-[10px] font-bold text-[#236B50]">Accounts Executive</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Chef Stamp or Hall-Only direct route
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Matches Excel/OCR/Catalog prices to Chef weights (or confirms Hall Only) + calculates <strong>Hours &times; {HALL_FIXED_COST_PER_HOUR} AED</strong> + Other Costs; posts 3-part GL.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Record locks; requires <strong>GM Unlock</strong> to edit.
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        GL Posting Report (<code className="font-mono">CPH-GL-POST</code> CSV/PDF)
                      </td>
                    </tr>

                    <tr className="bg-[#FAFDFB]">
                      <td className="py-1.5 px-2.5 align-top">
                        <div className="font-extrabold text-[#192A24]">06. Reports &amp; Audit</div>
                        <div className="text-[10px] font-bold text-[#236B50]">Mktg &middot; Accts &middot; GM</div>
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Posted events, Meta spend &amp; month close
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#192A24]">
                        Marketing submits completed-month Meta &amp; historical reports; Accounts reviews Monthly/YoY P&amp;L; GM audits Pending Role Tracker, Receivables &amp; Audit Log.
                      </td>
                      <td className="py-1.5 px-2.5 align-top text-[#3D5A4E]">
                        Board &amp; Dept PDF Sign-Off Archive
                      </td>
                      <td className="py-1.5 px-2.5 align-top font-semibold text-[#192A24]">
                        Monthly Meta, Historical, YoY &amp; <strong>GM Board Pack PDF</strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Dual Routing & Report Ownership Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-xl px-3.5 py-2.5">
                  <span className="font-extrabold text-[#192A24]">Dual Operational Paths: </span>
                  <span className="text-[#3D5A4E]">
                    <strong>With Food:</strong> Booking &rarr; F&amp;B &rarr; Chef &rarr; Accounts &rarr; Reports &nbsp;|&nbsp; <strong>Hall Only:</strong> Booking &rarr; F&amp;B &rarr; Accounts Direct &rarr; Reports
                  </span>
                </div>
                <div className="bg-[#F4F8F6] border border-[#DCE8E2] rounded-xl px-3.5 py-2.5">
                  <span className="font-extrabold text-[#192A24]">Report Ownership: </span>
                  <span className="text-[#3D5A4E]">
                    <strong>Marketing:</strong> Monthly Meta &amp; Historical Audit &middot; <strong>Accounts:</strong> GL, Invoices &amp; YoY Finance &middot; <strong>GM:</strong> Pending Tracker &amp; Board Pack PDF
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-[#E2ECE7] flex items-center justify-between text-[11px] text-[#5A6F66]">
              <span>Crystal Plaza Banquets &middot; Role Operations Process &amp; Handover Architecture</span>
              <span>Zero-Gap Traceability from Initial Inquiry to Executive Reporting</span>
            </div>
          </section>

          <div className="page-break" />

          {/* ================================================================
              SLIDE 4: END-TO-END PARTY LIFECYCLE & WORKFLOW
          ================================================================ */}
          <section
            id="presentation-slide-4"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">04. End-to-End Operational Lifecycle</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    8 Automated Stage Gates: Inquiry to GL Settlement &amp; Reporting
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 04 of 08</div>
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
                    title: 'Booking & Capacity Guard',
                    desc: 'Selects First Floor Big Hall (max 150) or Suite room Hall (max 50), checks date conflict, sets hours (50 AED/hr cost), setup & advance.',
                  },
                  {
                    step: 'Stage 03',
                    owner: 'F&B Supervisor',
                    title: 'FP Sheet & Dual Sign-Off',
                    desc: 'Generates pre-party Function Prospectus with fixed pre-party payment terms and Guest + Supervisor signatures (no Manager sign needed).',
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
                    owner: 'Accounts · Mktg · GM',
                    title: 'GL Lock & Report Generation',
                    desc: 'Accounts posts the 3-part GL Voucher and locks the event; metrics flow immediately into Monthly Meta/Financial Reports, Historical Ledgers & the GM Board Pack PDF.',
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
              SLIDE 5: BOOKING ENGINE, PRICING RULES & GUARDRAILS
          ================================================================ */}
          <section
            id="presentation-slide-5"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">05. Commercial &amp; Scheduling Engine</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Booking Rules, Hall Hours Costing &amp; Pricing Modes
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 05 of 08</div>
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
                      <li>Enforces hall capacity ceilings: up to 150 guests (First Floor Big Hall, min 30) and up to 50 guests (Suite room Hall, min 20) plus 1,500 AED floor validation.</li>
                      <li>Automatically routes to Chef &amp; Accounts costing queue after F&amp;B confirms party ended.</li>
                    </ul>
                  </div>

                  <div className="border border-[#D5E5DE] rounded-xl p-4 space-y-2 bg-[#FAFDFB]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#192A24]">Mode B: Hall Only (Dry Hire)</span>
                      <span className="text-[11px] font-bold text-[#236B50]">F&amp;B Completion &rarr; Accounts Direct</span>
                    </div>
                    <ul className="text-[11px] text-[#3D5A4E] space-y-1 leading-relaxed list-disc pl-4">
                      <li>Skips Executive Chef kitchen workflows cleanly; once F&amp;B marks it completed, it routes directly to Accounts.</li>
                      <li>Accounts enters Banquet Hall Fixed Costing (50 AED/hr) and any Additional Costing (Beverage, Decor/AV, Staffing) to post the GL voucher.</li>
                      <li>Supports explicit Original Price &minus; Discount billing and Full Hall (1,500 AED) or One-Side Hall (1,000 AED) across both halls.</li>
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
                    <div className="text-xs font-extrabold text-[#192A24]">Scheduling, Setup Dropdowns &amp; Protection Controls</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#3D5A4E]">
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Conflict &amp; Tentative Holds</div>
                        <div>Enforces 1 party per date conflict check plus 24h / 48h tentative hold timers with auto-expiry tracking.</div>
                      </div>
                      <div className="bg-[#FAFDFB] border border-[#E2ECE7] rounded-lg p-2.5">
                        <div className="font-bold text-[#192A24]">Smart Setup Dropdowns</div>
                        <div>Table Cloth Color &amp; Seating Style feature preset dropdowns with &ldquo;Other&rdquo; custom text persistence.</div>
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
              SLIDE 6: CULINARY COSTING, INVENTORY & GL ACCOUNTING
          ================================================================ */}
          <section
            id="presentation-slide-6"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">06. Kitchen Operations &amp; Financial Accounting</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Culinary Costing, FIFO Price Matching &amp; General Ledger Posting
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 06 of 08</div>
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
                      <li><strong>Two Costing Modes</strong>: <em>Party Batch</em> (bulk banquet supplies) &amp; <em>Item-by-Item</em> (banquet course breakdown).</li>
                      <li><strong>Master Recipe Catalogue</strong>: Built-in BOMs for Menus A&ndash;L scaling theoretical food cost per guest.</li>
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
              SLIDE 7: DASHBOARDS, ALERTS, MARKETING CRM & GM PENDING TRACKER
          ================================================================ */}
          <section
            id="presentation-slide-7"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">07. Executive Visibility, Alerts &amp; Growth Engine</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Real-Time Dashboards, Proactive Reminders, CRM &amp; GM Pending Tracker
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 07 of 08</div>
                  <div className="text-[11px] text-[#5A6F66]">Operations Oversight &amp; Marketing Attribution</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Quadrant 1: Executive Summary & Monthly Dropdown */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] space-y-2">
                  <div className="flex items-center space-x-2">
                    <BarChart3 className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Executive Summary, Alerts &amp; Monthly Dropdown</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Monthly General Reports Dropdown</strong>: Switch seamlessly between the current month and any previous month to inspect Banquet P&amp;L, hall yield, and printable PDF reports.</li>
                    <li><strong>GM &amp; Supervisor Summary Widget</strong>: Cards for Monthly Revenue, Active Bookings &amp; Guests, and Receivables split across <em>First Floor Big Hall</em> (max 150) &amp; <em>Suite room Hall</em> (max 50).</li>
                    <li><strong>48-Hour Priority &amp; 5-Day Reminders</strong>: Highlights imminent events needing balance settlement or readiness sign-off, with 1-click cash desk settlement.</li>
                  </ul>
                </div>

                {/* Quadrant 2: Meta Ads & ROAS + OCR Import */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-[#FAFDFB] space-y-2">
                  <div className="flex items-center space-x-2">
                    <Megaphone className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Meta Ads Attribution, ROAS &amp; Prior-Month Reporting</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Completed-Month Report Cadence</strong>: Tracks prior-month Meta Ads completion cleanly (for example, in December Marketing generates &amp; submits November&rsquo;s report).</li>
                    <li><strong>ROAS &amp; OCR Meta Ads Import</strong>: Drop Ads Manager screenshots or CSV rows to batch-import monthly spend, CPL, clicks, and leads with 1-click Undo snapshot protection.</li>
                    <li><strong>Rolling Forecast &amp; Seasonality</strong>: Compares monthly ad attribution against confirmed banquet revenue across multi-year ledgers.</li>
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

                {/* Quadrant 4: GM Pending Role Workflow Tracker */}
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">GM Pending Role Accountability Tracker</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>End-to-End Stage Visibility</strong>: Tracks every booking step across Supervisor (Confirm &amp; Collect Cash), Chef (Log Food Used), and Accounts (FIFO / Hall-Only Costing &amp; GL).</li>
                    <li><strong>Role Bottleneck Filtering</strong>: Filters pending bookings by responsible role and verifies Marketing&rsquo;s completed previous-month Meta Ads report status.</li>
                    <li><strong>Instant Document Inspection</strong>: Opens any booking&rsquo;s FP Sheet or Official BEO directly from the GM oversight queue.</li>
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
              SLIDE 8: DOCUMENTS SUITE, ANALYTICS & SECURITY VAULT
          ================================================================ */}
          <section
            id="presentation-slide-8"
            className="presentation-slide-page a4-document-page bg-white rounded-2xl border border-[#D5E5DE] shadow-lg overflow-hidden p-7 sm:p-9 flex flex-col justify-between min-h-[680px] print:rounded-none print:border-0 print:shadow-none print:p-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-[#E2ECE7] pb-4">
                <div>
                  <div className="text-[11px] font-bold text-[#236B50]">08. Output Documents, Financial Reports &amp; Resilience</div>
                  <h2 className="text-2xl font-extrabold text-[#192A24] tracking-tight">
                    Printable Document Suite, Executive Ledgers &amp; Encrypted Vault
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-[#192A24]">Slide 08 of 08</div>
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
                      Issued pre-settlement with fixed notice (<em>Full payments should be done before party starts</em>) plus Guest &amp; Supervisor signatures only.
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

              {/* Bottom 2-Column Split: Reports & Persistent Data Management */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Monthly Reports Dropdown &amp; Historical Entry</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Current &amp; Previous Months Report</strong>: Select any month from the General Report dropdown to view Banquet revenue, costs, Meta Ads ROI, and export printable monthly PDFs.</li>
                    <li><strong>Pre-Software Historical Registration</strong>: Enter prior banquet sales (individual parties or monthly totals) and legacy Meta Ads spend inside <strong>Data Management</strong>.</li>
                    <li><strong>Banquet Heatmap &amp; Hall Analytics</strong>: Visualizes multi-year YoY margins across First Floor Big Hall (max 150) &amp; Suite room Hall (max 50).</li>
                  </ul>
                </div>

                <div className="border border-[#D5E5DE] rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center space-x-2">
                    <Database className="w-4 h-4 text-[#236B50]" />
                    <h3 className="text-sm font-extrabold text-[#192A24]">Data Management, Firebase Cloud Vault &amp; Audit Trail</h3>
                  </div>
                  <ul className="text-[11px] text-[#3D5A4E] space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>Persistent Cloud &amp; Update-Safe Storage</strong>: Syncs bookings, Meta reports, accounts, and roles to Firebase Firestore &amp; local storage with Deletion Tombstones so saved records remain intact across software updates until manually deleted.</li>
                    <li><strong>AES-256 Encrypted Snapshots</strong>: Export/restore SHA-256 checksummed <code className="font-mono">.json</code> backup files at any time.</li>
                    <li><strong>Chronological Audit Log</strong>: Records bookings, settlements, Chef stamps, GL postings, role/account updates, and manual deletions.</li>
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
