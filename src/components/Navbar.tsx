import React, { useState } from 'react';
import { 
  Home, 
  CalendarDays, 
  Calendar,
  UtensilsCrossed, 
  Boxes, 
  FileText, 
  Activity, 
  ShieldCheck, 
  UserCheck, 
  LogOut, 
  Menu, 
  X,
  ChevronDown,
  Megaphone,
  BarChart2,
  MessageSquare,
  Clock,
  Plus,
  MoreHorizontal,
  Building2,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  Database,
} from 'lucide-react';
import { UserProfile, UserRole, BookingEvent, MetaAdMonthlyReport } from '../types';
import { AppStorage } from '../services/storage';
import {
  getLiveTodayInfo,
  getBookingPaymentSummary,
  isPartyConfirmedEnded,
  getDaysUntilEvent,
} from '../utils/costCalculations';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  onSwitchUser: (user: UserProfile) => void;
  bookings?: BookingEvent[];
  marketingReports?: MetaAdMonthlyReport[];
  lastBackupTime?: string;
  mobileOpen?: boolean;
  setMobileOpen?: (open: boolean) => void;
  onOpenBookingModal?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  currentUser,
  allUsers,
  onSwitchUser,
  bookings = [],
  marketingReports = [],
  mobileOpen = false,
  setMobileOpen = () => {},
  onOpenBookingModal,
}) => {
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const { todayStr, previousMonthStr } = getLiveTodayInfo();

  const openRoleModal = () => {
    setLoginUsername('');
    setLoginPassword('');
    setShowLoginPassword(false);
    setLoginError(null);
    setRoleModalOpen(true);
  };

  const handleUsernameSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsSigningIn(true);
    try {
      const res = await AppStorage.authenticateUser(loginUsername, loginPassword);
      if (!res.success || !res.user) {
        setLoginError(res.error || 'Invalid username or password.');
        return;
      }
      onSwitchUser(res.user);
      setLoginUsername('');
      setLoginPassword('');
      setRoleModalOpen(false);
      setMobileOpen(false);
    } finally {
      setIsSigningIn(false);
    }
  };

  // Compute pending items for Chef and Accounts
  const chefPendingCount = bookings.filter(b => 
    b.status !== 'cancelled' &&
    b.hasFoodFromHotel && 
    b.partyEnded && 
    (!b.chefApproved || b.costingStatus === 'party_ended_pending_chef') &&
    b.costingStatus !== 'forwarded_to_accounts' &&
    b.costingStatus !== 'costed_by_arun' &&
    b.costingStatus !== 'approved'
  ).length;

  // Strictly ONLY catered bookings where Chef ALREADY finished fulfilling ingredients
  const accountsPendingCount = bookings.filter(b => 
    b.status !== 'cancelled' &&
    b.hasFoodFromHotel && 
    (b.costingStatus === 'forwarded_to_accounts' || Boolean(b.chefApproved)) &&
    !b.arunCostedAt &&
    b.costingStatus !== 'costed_by_arun' &&
    b.costingStatus !== 'approved'
  ).length;

  // Completed Hall-Only bookings routed directly to Accounts (skips Chef)
  const accountsHallOnlyPendingCount = bookings.filter(b =>
    b.status !== 'cancelled' &&
    !b.hasFoodFromHotel &&
    (b.partyEnded || b.costingStatus === 'hall_only_pending_accounts') &&
    !b.arunCostedAt &&
    b.costingStatus !== 'costed_by_arun' &&
    b.costingStatus !== 'approved'
  ).length;

  const gmPendingBookingsCount = bookings.filter(b => {
    if (b.status === 'cancelled') return false;
    const ended = isPartyConfirmedEnded(b, todayStr);
    const dateArrived = Boolean(b.eventDate && b.eventDate <= todayStr);
    const pay = getBookingPaymentSummary(b);
    const daysLeft = getDaysUntilEvent(b.eventDate, todayStr);
    const supNeedsAction =
      Boolean(b.isTentative) ||
      (!ended && dateArrived) ||
      (!pay.isBalanceSettled && (ended || dateArrived)) ||
      (!ended && Number.isFinite(daysLeft) && daysLeft >= 0 && daysLeft <= 5 && !b.fnbFinalConfirmed);
    const chefNeedsAction =
      b.hasFoodFromHotel &&
      ended &&
      !b.chefApproved &&
      b.costingStatus !== 'forwarded_to_accounts' &&
      b.costingStatus !== 'costed_by_arun' &&
      b.costingStatus !== 'approved';
    const acctNeedsAction =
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
        !b.postingReportGenerated);
    return supNeedsAction || chefNeedsAction || acctNeedsAction;
  }).length;

  const previousMonthMetaReport = marketingReports.find(r => r.monthKey === previousMonthStr);
  const isPreviousMonthMetaMissing = !(
    previousMonthMetaReport &&
    ((previousMonthMetaReport.adSpendAED ?? 0) > 0 ||
      (previousMonthMetaReport.leadsGenerated ?? 0) > 0 ||
      (previousMonthMetaReport.campaigns?.length ?? 0) > 0)
  );
  const gmPendingCount = gmPendingBookingsCount + (isPreviousMonthMetaMissing ? 1 : 0);

  const gmOverdueReceivablesCount = bookings.filter(b => {
    if (b.status === 'cancelled') return false;
    const pay = getBookingPaymentSummary(b);
    if (pay.balanceToPay <= 0.01) return false;
    const ended = isPartyConfirmedEnded(b, todayStr);
    const dateArrived = Boolean(b.eventDate && b.eventDate <= todayStr);
    return ended || dateArrived;
  }).length;

  // Role-based navigation filtering: streamlined, non-redundant role workflows
  const allNavItems = [
    { 
      id: 'dashboard', 
      label: currentUser.role === 'general_manager'
        ? 'Executive Reports'
        : currentUser.role === 'executive_chef'
        ? 'Chef Dashboard'
        : currentUser.role === 'accounts_executive'
        ? 'Accounts Dashboard'
        : currentUser.role === 'marketing_executive'
        ? 'Growth Dashboard'
        : 'Supervisor Desk', 
      icon: Home, 
      roles: ['general_manager', 'marketing_executive', 'fnb_supervisor', 'banquet_manager', 'executive_chef', 'accounts_executive'] 
    },
    {
      id: 'gm_pending',
      label: 'Pending',
      icon: Clock,
      roles: ['general_manager'],
      badge: gmPendingCount,
      badgeColor: 'bg-amber-400 text-amber-950',
    },
    {
      id: 'gm_oversight',
      label: 'Receivables & Halls',
      icon: Building2,
      roles: ['general_manager'],
      badge: gmOverdueReceivablesCount > 0 ? gmOverdueReceivablesCount : undefined,
      badgeColor: 'bg-rose-400 text-rose-950',
    },
    {
      id: 'reports',
      label: currentUser.role === 'general_manager'
        ? 'Annual & YoY Reports'
        : currentUser.role === 'accounts_executive'
        ? 'Financial & YoY Reports'
        : 'Reports & Ledgers',
      icon: FileText,
      roles: ['general_manager', 'accounts_executive', 'marketing_executive']
    },
    { 
      id: 'costing_required', 
      label: currentUser.role === 'accounts_executive' ? 'FIFO Costing Queue' : 'Costing Queue', 
      icon: Clock, 
      roles: ['executive_chef', 'accounts_executive'],
      badge: currentUser.role === 'executive_chef' ? chefPendingCount : (accountsPendingCount + accountsHallOnlyPendingCount),
      badgeColor: currentUser.role === 'executive_chef' ? 'bg-amber-400 text-amber-950' : 'bg-purple-300 text-purple-950',
    },
    { 
      id: 'bookings', 
      label: currentUser.role === 'executive_chef' 
        ? 'Party Menus (Read)' 
        : currentUser.role === 'accounts_executive' 
        ? 'All Parties (Read)' 
        : currentUser.role === 'marketing_executive' 
        ? 'Bookings & Parties' 
        : 'Bookings & Calendar', 
      icon: CalendarDays, 
      roles: ['marketing_executive', 'fnb_supervisor', 'banquet_manager', 'executive_chef', 'accounts_executive'] 
    },
    { 
      id: 'costing', 
      label: 'Recipes & Calculators', 
      icon: UtensilsCrossed, 
      roles: ['executive_chef'],
    },
    { 
      id: 'marketing', 
      label: 'Meta Ads & ROAS', 
      icon: BarChart2, 
      roles: ['marketing_executive'] 
    },
    { 
      id: 'room_service', 
      label: 'Room Service Costing', 
      icon: UtensilsCrossed, 
      roles: ['marketing_executive'] 
    },
    { 
      id: 'marketing_kpi', 
      label: 'Inquiries Pipeline (CRM)', 
      icon: Megaphone, 
      roles: ['marketing_executive', 'banquet_manager', 'fnb_supervisor'] 
    },
    { 
      id: 'guest_retargeting', 
      label: 'WhatsApp Guests', 
      icon: MessageSquare, 
      roles: ['marketing_executive', 'banquet_manager'] 
    },
    { 
      id: 'invoices', 
      label: 'Invoices & Receipts', 
      icon: FileText, 
      roles: ['accounts_executive', 'fnb_supervisor', 'banquet_manager'] 
    },
    {
      id: 'data_management',
      label: 'Data Management',
      icon: Database,
      roles: ['general_manager', 'marketing_executive', 'accounts_executive', 'fnb_supervisor', 'banquet_manager'],
    },
    { 
      id: 'roles_accounts', 
      label: 'Roles & Accounts', 
      icon: UserCheck, 
      roles: ['general_manager', 'marketing_executive'] 
    },
    { 
      id: 'backups', 
      label: currentUser.role === 'executive_chef' 
        ? 'Chef Voucher Logs' 
        : currentUser.role === 'accounts_executive' 
        ? 'Accounts Costing Logs'
        : currentUser.role === 'general_manager'
        ? 'Audit Log & Trail'
        : 'System & Logs Vault', 
      icon: currentUser.role === 'executive_chef' || currentUser.role === 'accounts_executive' ? Clock : ShieldCheck, 
      roles: ['general_manager', 'marketing_executive', 'accounts_executive', 'executive_chef'] 
    },
  ];

  const navItems = allNavItems.filter(item => {
    if (!item.roles.includes(currentUser.role)) return false;
    if (item.id === 'roles_accounts' && !currentUser.permissions?.canManageUsers) return false;
    return true;
  });

  const getRoleBadgeColor = (role: UserRole) => {
    switch (role) {
      case 'general_manager':
        return 'bg-emerald-100 text-[#236B50] border-emerald-300';
      case 'marketing_executive':
        return 'bg-teal-100 text-teal-900 border-teal-300';
      case 'executive_chef':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      case 'banquet_manager':
      case 'fnb_supervisor':
        return 'bg-blue-100 text-blue-900 border-blue-300';
      case 'accounts_executive':
        return 'bg-purple-100 text-purple-900 border-purple-300';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-300';
    }
  };

  const navContent = (
    <div className="flex flex-col justify-between h-full py-7 px-5 text-white">
      {/* Top Brand Logo - Exactly as shown in the screenshot */}
      <div className="space-y-6">
        <div 
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center space-x-3 cursor-pointer group px-2"
        >
          {/* Flash / Leaf Logo Mark */}
          <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white backdrop-blur-sm group-hover:bg-white/25 transition-all">
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white text-white">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
          </div>
          <div>
            <div className="font-extrabold text-sm tracking-tight font-['Plus_Jakarta_Sans'] leading-tight">
              Crystal Plaza Banquets
            </div>
            <div className="text-[10px] text-[#A5D1C1] font-semibold tracking-wide">
              Crystal Plaza Hotel
            </div>
          </div>
        </div>

        {/* Navigation Items with Active Dot Indicator */}
        <nav className="space-y-1.5 pt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-xs sm:text-sm font-medium transition-all group ${
                  isActive
                    ? 'text-white font-bold bg-white/10 shadow-sm'
                    : 'text-[#B4D9CB] hover:text-white hover:bg-white/5'
                }`}
              >
                <div className="flex items-center space-x-3.5">
                  <Icon className={`w-4 h-4 sm:w-4.5 sm:h-4.5 transition-colors ${
                    isActive ? 'text-white' : 'text-[#A3CBB9] group-hover:text-white'
                  }`} />
                  <span className="tracking-tight">{item.label}</span>
                </div>

                <div className="flex items-center space-x-2">
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${item.badgeColor || 'bg-amber-400 text-amber-950'} shadow-xs animate-pulse`}>
                      {item.badge}
                    </span>
                  )}
                  {/* Solid white circular active dot indicator on the right - as seen in the uploaded UI screenshot! */}
                  {isActive && (
                    <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
                  )}
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Profile & Switch Role / Logout Pill Button */}
      <div className="pt-6 border-t border-white/10 space-y-3">
        {/* Active staff summary */}
        <div className="px-2">
          <div className="text-[10px] text-[#A5D1C1] font-medium uppercase tracking-wider">Active Staff</div>
          <div className="font-bold text-xs text-white truncate">{currentUser.name}</div>
          <div className="text-[10px] text-[#CBE7DC] truncate">
            @{currentUser.username} · {currentUser.customRoleName ? `${currentUser.customRoleName} · ` : ''}{currentUser.title}
          </div>
        </div>

        {/* White pill button: Switch Role / Sign In */}
        <button
          onClick={openRoleModal}
          className="w-full py-2.5 px-4 rounded-full bg-white text-[#236B50] hover:bg-[#F0F7F4] active:scale-98 transition-all flex items-center justify-center space-x-2 text-xs font-bold shadow-md cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 rotate-180" />
          <span>Sign In / Switch Role</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar - Deep pine green #236B50 (Locked Navigation) */}
      <aside className="hidden lg:flex flex-col w-64 bg-[#236B50] rounded-l-[32px] shrink-0 border-r border-[#1D5E46]/20 select-none sticky top-0 h-full max-h-[96vh] overflow-y-auto">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#236B50] h-full shadow-2xl z-10 overflow-y-auto">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 text-white/80 hover:text-white min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </div>
        </div>
      )}

      {/* Mobile-First Thumb-Zone Bottom Navigation Bar (Role-Optimized for Chef & F&B Supervisor) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#236B50] border-t border-white/15 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-[0_-8px_24px_rgba(13,30,24,0.2)] print:hidden"
      >
        {currentUser.role === 'executive_chef' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'dashboard' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Home className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('costing_required')}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'costing_required' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Clock className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Queue</span>
              {chefPendingCount > 0 && (
                <span className="absolute top-0.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-amber-950 text-[9px] font-black flex items-center justify-center">
                  {chefPendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'bookings' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <CalendarDays className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Menus</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('costing')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'costing' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <UtensilsCrossed className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Recipes</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[#BEE0D3] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">More</span>
            </button>
          </>
        ) : currentUser.role === 'fnb_supervisor' || currentUser.role === 'banquet_manager' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'dashboard' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Home className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Desk</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'bookings' || activeTab === 'banquet_calendar' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <CalendarDays className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Bookings</span>
            </button>
            <button
              type="button"
              onClick={() => (onOpenBookingModal ? onOpenBookingModal() : setActiveTab('bookings'))}
              className="mx-1 min-w-[64px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-white text-[#236B50] font-extrabold px-2.5 shadow-md active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="w-4.5 h-4.5 stroke-[2.6]" />
              <span className="text-[10px] leading-none">New</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invoices')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'invoices' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <FileText className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[#BEE0D3] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">More</span>
            </button>
          </>
        ) : currentUser.role === 'accounts_executive' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'dashboard' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Home className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('costing_required')}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'costing_required' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Clock className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">FIFO</span>
              {(accountsPendingCount + accountsHallOnlyPendingCount) > 0 && (
                <span className="absolute top-0.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-purple-300 text-purple-950 text-[9px] font-black flex items-center justify-center tabular-nums">
                  {accountsPendingCount + accountsHallOnlyPendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invoices')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'invoices' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <FileText className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'reports' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <FileText className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Reports</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[#BEE0D3] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">More</span>
            </button>
          </>
        ) : currentUser.role === 'marketing_executive' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'dashboard' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Home className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Growth</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('room_service')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'room_service' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <UtensilsCrossed className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Room Cost</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('marketing_kpi')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'marketing_kpi' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Megaphone className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Leads</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('marketing')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'marketing' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <BarChart2 className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">ROAS</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[#BEE0D3] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">More</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'dashboard' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Home className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Reports</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gm_pending')}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'gm_pending' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Clock className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Pending</span>
              {gmPendingCount > 0 && (
                <span className="absolute top-0.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-amber-950 text-[9px] font-black flex items-center justify-center tabular-nums">
                  {gmPendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gm_oversight')}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'gm_oversight' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <Building2 className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Halls</span>
              {gmOverdueReceivablesCount > 0 && (
                <span className="absolute top-0.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-400 text-rose-950 text-[9px] font-black flex items-center justify-center tabular-nums">
                  {gmOverdueReceivablesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backups')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                activeTab === 'backups' ? 'text-white bg-white/15 font-bold' : 'text-[#BEE0D3]'
              }`}
            >
              <ShieldCheck className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">Audit</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[#BEE0D3] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
              <span className="text-[10px] leading-none">More</span>
            </button>
          </>
        )}
      </nav>

      {/* Role Switcher Modal */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-2xl border border-[#D5E5DE]">
            <div className="px-5 sm:px-6 py-4 sm:py-5 bg-[#F6FAF8] border-b border-[#E5EFEA] flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full bg-[#236B50]/10 flex items-center justify-center text-[#236B50]">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-[#192A24] text-sm sm:text-base">Staff Sign In &amp; Role Switcher</h3>
                  <p className="text-[11px] text-[#6E8279]">Sign in with username &amp; password or choose a staff profile</p>
                </div>
              </div>
              <button
                onClick={() => setRoleModalOpen(false)}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-[#6E8279] hover:text-[#192A24] p-1 rounded-lg cursor-pointer"
                aria-label="Close role switcher"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              {/* Username & Password Sign-In Form */}
              <form
                onSubmit={handleUsernameSignIn}
                className="p-4 rounded-2xl bg-[#F6FAF8] border border-[#D5E5DE] space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#192A24]">
                  <KeyRound className="w-4 h-4 text-[#236B50]" />
                  <span>Sign In with Username &amp; Password</span>
                </div>

                {loginError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#5A6F66]">@</span>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value.replace(/^@+/, '').replace(/\s+/g, ''))}
                      placeholder="Username"
                      aria-label="Username"
                      className="w-full min-h-[42px] pl-7 pr-3 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                    />
                  </div>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Password"
                      aria-label="Password"
                      className="w-full min-h-[42px] pl-3 pr-9 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(prev => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A6F66] hover:text-[#192A24] cursor-pointer"
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSigningIn}
                    className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    {isSigningIn ? 'Signing In...' : 'Sign In'}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6F66]">
                  Staff Directory (Quick Role Switch)
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {allUsers.map((user) => {
                    const isSelected = user.id === currentUser.id;
                    const isInactive = user.isActive === false;
                    const initials = (user.name || 'Staff')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map(part => part[0]?.toUpperCase() || '')
                      .join('');
                    const roleLabel = (user.customRoleName || user.role.replace('_', ' ')).toUpperCase();
                    return (
                      <button
                        key={user.id}
                        type="button"
                        disabled={isInactive}
                        onClick={() => {
                          if (isInactive) return;
                          onSwitchUser(user);
                          setRoleModalOpen(false);
                          setMobileOpen(false);
                        }}
                        className={`flex items-start space-x-3.5 p-3.5 min-h-[56px] rounded-2xl border text-left transition-all ${
                          isInactive
                            ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                            : isSelected
                            ? 'bg-[#EBF5F1] border-[#236B50] shadow-sm ring-1 ring-[#236B50] cursor-pointer'
                            : 'bg-white border-[#E5EFEA] hover:bg-[#F9FCFA] hover:border-[#CADBD2] cursor-pointer'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-xs border shadow-sm shrink-0 mt-0.5 ${getRoleBadgeColor(user.role)}`}
                          aria-hidden="true"
                        >
                          {initials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#192A24] text-sm truncate">
                              {user.name}{isInactive ? ' (Inactive)' : ''}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${getRoleBadgeColor(user.role)}`}>
                              {roleLabel}
                            </span>
                          </div>
                          <p className="text-xs text-[#52685F] font-medium truncate">
                            <span className="font-mono font-bold text-[#236B50]">@{user.username}</span> · {user.title}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-3.5 sm:py-4 bg-[#F6FAF8] border-t border-[#E5EFEA] flex flex-col-reverse sm:flex-row items-center justify-between gap-2 sticky bottom-0">
              {(currentUser.role === 'general_manager' || currentUser.role === 'marketing_executive') &&
              currentUser.permissions?.canManageUsers ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('roles_accounts');
                    setRoleModalOpen(false);
                    setMobileOpen(false);
                  }}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] border border-[#C5E5D5] text-xs font-bold rounded-full transition-colors cursor-pointer"
                >
                  Manage Roles &amp; Accounts
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2 bg-[#236B50] hover:bg-[#1E5C45] text-white text-xs font-bold rounded-full transition-colors shadow-sm cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
