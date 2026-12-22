import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  ShieldPlus,
  Users,
  ShieldCheck,
  Search,
  Edit3,
  Trash2,
  Power,
  CheckCircle2,
  AlertCircle,
  Lock,
  X,
  Sliders,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { RoleDefinition, UserProfile, UserRole } from '../types';
import { AppStorage, DEFAULT_ROLE_DEFINITIONS } from '../services/storage';

interface RoleAccountManagerProps {
  allUsers: UserProfile[];
  currentUser: UserProfile;
  onRefreshState: () => void;
  embedded?: boolean;
}

type ManagerSubTab = 'accounts' | 'roles' | 'matrix';

const WORKSPACE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  {
    value: 'general_manager',
    label: 'General Manager Workspace',
    hint: 'Executive Reports, Pending Tracker, Receivables & Halls, Audit Logs, Roles & Accounts',
  },
  {
    value: 'marketing_executive',
    label: 'Marketing & Growth Workspace',
    hint: 'Growth Dashboard, Meta Ads & ROAS, Inquiries CRM, Room Service Costing, WhatsApp Guests, Roles & Accounts',
  },
  {
    value: 'fnb_supervisor',
    label: 'F&B Supervisor Workspace',
    hint: 'Supervisor Desk, Bookings & Calendar, Inquiries CRM, Invoices & Receipts',
  },
  {
    value: 'banquet_manager',
    label: 'Banquet Manager Workspace',
    hint: 'Supervisor Desk, Bookings & Calendar, Inquiries CRM, WhatsApp Guests, Invoices & Receipts',
  },
  {
    value: 'executive_chef',
    label: 'Executive Chef Workspace',
    hint: 'Chef Dashboard, Costing Queue, Party Menus (Read), Recipes & Calculators, Kitchen Logs',
  },
  {
    value: 'accounts_executive',
    label: 'Accounts & Finance Workspace',
    hint: 'Accounts Dashboard, FIFO Costing Queue, All Parties (Read), Invoices, Financial & YoY Reports',
  },
];

type PermissionKey = keyof UserProfile['permissions'];

const PERMISSION_GROUPS: {
  groupLabel: string;
  items: { key: PermissionKey; label: string; help: string }[];
}[] = [
  {
    groupLabel: 'Financial & Costing Visibility',
    items: [
      { key: 'canViewRevenue', label: 'View Revenue & Bills', help: 'See banquet billing totals and revenue charts' },
      { key: 'canViewProfits', label: 'View Profit & Margins', help: 'See gross profit, net margin %, and P&L figures' },
      { key: 'canViewCosting', label: 'View Costing & Expenses', help: 'See recipe, ingredient, and FIFO purchasing costs' },
      { key: 'canEditPricing', label: 'Edit Pricing / Unit Costs', help: 'Update package prices or FIFO purchasing rates' },
    ],
  },
  {
    groupLabel: 'Operations, Bookings & Kitchen',
    items: [
      { key: 'canManageBookings', label: 'Manage Bookings & Calendar', help: 'Create, edit, settle, and confirm party completion' },
      { key: 'canGenerateInvoices', label: 'Issue Client Invoices', help: 'Create and update banquet client invoices & receipts' },
      { key: 'canManageRecipes', label: 'Manage Kitchen Recipes', help: 'Create and edit banquet menu recipes & yields' },
      { key: 'canLogChefUsage', label: 'Log Chef Ingredient Usage', help: 'Enter actual ingredients consumed after events' },
      { key: 'canManageInventory', label: 'Manage Catalog / Stock', help: 'Maintain catalog & dish costings' },
    ],
  },
  {
    groupLabel: 'Marketing, Governance & Security',
    items: [
      { key: 'canManageMarketing', label: 'Manage Marketing & ROAS', help: 'Edit Meta Ads reports, leads, and room service costing' },
      { key: 'canModifyRecords', label: 'Modify Operational Records', help: 'Uncheck for strict executive read-only oversight' },
      { key: 'canApproveUnlocks', label: 'Approve Record Unlocks', help: 'Authorize post-costing unlock requests' },
      { key: 'canAccessBackups', label: 'Access Audit Vault & Backups', help: 'View full audit logs and encrypted backups' },
      { key: 'canManageUsers', label: 'Manage Roles & Accounts', help: 'Create roles, assign roles, and manage staff accounts' },
    ],
  },
];

const getInitials = (name: string) =>
  (name || 'Staff')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

const getWorkspaceShortLabel = (role: UserRole) => {
  switch (role) {
    case 'general_manager':
      return 'GM Executive';
    case 'marketing_executive':
      return 'Marketing Growth';
    case 'fnb_supervisor':
      return 'F&B Supervisor';
    case 'banquet_manager':
      return 'Banquet Manager';
    case 'executive_chef':
      return 'Executive Chef';
    case 'accounts_executive':
      return 'Accounts Finance';
    default:
      return role;
  }
};

const getWorkspaceAccent = (role: UserRole) => {
  switch (role) {
    case 'general_manager':
      return 'bg-emerald-50 text-[#236B50] border-emerald-200';
    case 'marketing_executive':
      return 'bg-teal-50 text-teal-900 border-teal-200';
    case 'executive_chef':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'fnb_supervisor':
    case 'banquet_manager':
      return 'bg-blue-50 text-blue-900 border-blue-200';
    case 'accounts_executive':
      return 'bg-purple-50 text-purple-900 border-purple-200';
    default:
      return 'bg-slate-50 text-slate-800 border-slate-200';
  }
};

export const RoleAccountManager: React.FC<RoleAccountManagerProps> = ({
  allUsers,
  currentUser,
  onRefreshState,
  embedded = false,
}) => {
  const canManage = AppStorage.canManageRolesAndAccounts(currentUser);
  const [roles, setRoles] = useState<RoleDefinition[]>(() => AppStorage.getRoles());

  useEffect(() => {
    setRoles(AppStorage.getRoles());
  }, [allUsers]);
  const [activeTab, setActiveTab] = useState<ManagerSubTab>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Account create/edit modal state
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [accountName, setAccountName] = useState('');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountUsername, setAccountUsername] = useState('');
  const [accountRoleId, setAccountRoleId] = useState<string>(roles[0]?.id || 'role_fnb_supervisor');
  const [accountPassword, setAccountPassword] = useState('');
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [accountIsActive, setAccountIsActive] = useState(true);
  const [accountCustomPermsOpen, setAccountCustomPermsOpen] = useState(false);
  const [accountPermissions, setAccountPermissions] = useState<UserProfile['permissions']>(
    () => ({ ...(DEFAULT_ROLE_DEFINITIONS[2].permissions) })
  );
  const [accountFormError, setAccountFormError] = useState<string | null>(null);

  // Role create/edit modal state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleBaseWorkspace, setRoleBaseWorkspace] = useState<UserRole>('fnb_supervisor');
  const [roleDescription, setRoleDescription] = useState('');
  const [rolePermissions, setRolePermissions] = useState<UserProfile['permissions']>(
    () => ({ ...(DEFAULT_ROLE_DEFINITIONS[2].permissions) })
  );
  const [roleFormError, setRoleFormError] = useState<string | null>(null);

  // Confirm delete state (avoids window.confirm)
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [confirmDeleteRoleId, setConfirmDeleteRoleId] = useState<string | null>(null);

  const syncAfterMutation = (message?: string) => {
    setRoles(AppStorage.getRoles());
    onRefreshState();
    if (message) {
      setFeedback({ type: 'success', text: message });
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUsers.filter(u => {
      const isUserActive = u.isActive !== false;
      if (statusFilter === 'active' && !isUserActive) return false;
      if (statusFilter === 'inactive' && isUserActive) return false;
      if (roleFilter !== 'all' && u.customRoleId !== roleFilter && u.role !== roleFilter) return false;
      if (q) {
        return (
          u.name.toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          u.title.toLowerCase().includes(q) ||
          (u.customRoleName || u.role).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allUsers, searchQuery, roleFilter, statusFilter]);

  const stats = useMemo(() => {
    const activeCount = allUsers.filter(u => u.isActive !== false).length;
    const customRolesCount = roles.filter(r => !r.isSystem).length;
    const managerCount = allUsers.filter(
      u =>
        u.isActive !== false &&
        (u.role === 'general_manager' || u.role === 'marketing_executive') &&
        Boolean(u.permissions?.canManageUsers)
    ).length;
    return {
      totalAccounts: allUsers.length,
      activeCount,
      customRolesCount,
      managerCount,
    };
  }, [allUsers, roles]);

  if (!canManage) {
    return (
      <div className="bg-white border border-[#E2ECE7] rounded-3xl p-8 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-[#192A24]">Restricted to General Manager &amp; Marketing</h2>
        <p className="text-xs sm:text-sm text-[#5A6F66] max-w-md mx-auto">
          Creating custom roles, assigning staff roles, and managing user accounts is strictly limited to authorized General Manager and Marketing Executive accounts.
        </p>
      </div>
    );
  }

  // Handlers for Account Modal
  const openCreateAccountModal = () => {
    const defaultRole = roles.find(r => r.baseRole === 'fnb_supervisor') || roles[0];
    setEditingUserId(null);
    setAccountName('');
    setAccountTitle('');
    setAccountUsername('');
    setAccountRoleId(defaultRole?.id || 'role_fnb_supervisor');
    setAccountPassword('');
    setShowAccountPassword(false);
    setAccountIsActive(true);
    setAccountCustomPermsOpen(false);
    setAccountPermissions({ ...(defaultRole?.permissions || DEFAULT_ROLE_DEFINITIONS[2].permissions) });
    setAccountFormError(null);
    setAccountModalOpen(true);
  };

  const openEditAccountModal = (u: UserProfile) => {
    const matchedRole =
      roles.find(r => r.id === u.customRoleId) ||
      roles.find(r => r.baseRole === u.role) ||
      roles[0];
    setEditingUserId(u.id);
    setAccountName(u.name);
    setAccountTitle(u.title);
    setAccountUsername(u.username || '');
    setAccountRoleId(matchedRole?.id || 'role_fnb_supervisor');
    setAccountPassword('');
    setShowAccountPassword(false);
    setAccountIsActive(u.isActive !== false);
    setAccountCustomPermsOpen(false);
    setAccountPermissions({ ...u.permissions });
    setAccountFormError(null);
    setAccountModalOpen(true);
  };

  const handleAccountRoleTemplateChange = (nextRoleId: string) => {
    setAccountRoleId(nextRoleId);
    const matched = roles.find(r => r.id === nextRoleId);
    if (matched) {
      setAccountPermissions({ ...matched.permissions });
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountFormError(null);
    setIsSavingAccount(true);
    try {
      const res = await AppStorage.saveUserAccount(
        {
          id: editingUserId || undefined,
          name: accountName,
          title: accountTitle,
          username: accountUsername,
          roleId: accountRoleId,
          password: accountPassword || undefined,
          isActive: accountIsActive,
          permissions: accountPermissions,
        },
        currentUser
      );

      if (!res.success) {
        setAccountFormError(res.error || 'Could not save staff account.');
        return;
      }

      setAccountModalOpen(false);
      syncAfterMutation(
        editingUserId
          ? `Updated account @${res.user?.username} (${res.user?.name}).`
          : `Created account @${res.user?.username} (${res.user?.name}) with role "${res.user?.customRoleName}".`
      );
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleInlineAssignRole = (userId: string, roleId: string) => {
    const res = AppStorage.assignUserRole(userId, roleId, currentUser);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Role assignment failed.' });
      return;
    }
    syncAfterMutation(`Assigned "${res.user?.customRoleName}" to ${res.user?.name}.`);
  };

  const handleToggleActive = (u: UserProfile) => {
    const nextState = u.isActive === false;
    const res = AppStorage.toggleUserActiveStatus(u.id, nextState, currentUser);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Could not update account status.' });
      return;
    }
    syncAfterMutation(`${u.name} is now ${nextState ? 'Active' : 'Inactive'}.`);
  };

  const handleDeleteUser = (userId: string) => {
    const res = AppStorage.deleteUserAccount(userId, currentUser);
    setConfirmDeleteUserId(null);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Could not remove account.' });
      return;
    }
    syncAfterMutation('Staff account removed.');
  };

  // Handlers for Role Modal
  const openCreateRoleModal = () => {
    const baseTemplate = DEFAULT_ROLE_DEFINITIONS.find(r => r.baseRole === 'fnb_supervisor') || DEFAULT_ROLE_DEFINITIONS[2];
    setEditingRole(null);
    setRoleName('');
    setRoleBaseWorkspace('fnb_supervisor');
    setRoleDescription('');
    setRolePermissions({ ...baseTemplate.permissions });
    setRoleFormError(null);
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (role: RoleDefinition) => {
    setEditingRole(role);
    setRoleName(role.name);
    setRoleBaseWorkspace(role.baseRole);
    setRoleDescription(role.description);
    setRolePermissions({ ...role.permissions });
    setRoleFormError(null);
    setRoleModalOpen(true);
  };

  const handleWorkspaceChangeForNewRole = (baseRole: UserRole) => {
    setRoleBaseWorkspace(baseRole);
    if (!editingRole) {
      const template = DEFAULT_ROLE_DEFINITIONS.find(r => r.baseRole === baseRole);
      if (template) {
        setRolePermissions({ ...template.permissions });
      }
    }
  };

  const handleSaveRole = (e: React.FormEvent) => {
    e.preventDefault();
    setRoleFormError(null);
    const res = AppStorage.saveRoleDefinition(
      {
        id: editingRole?.id,
        name: roleName,
        baseRole: roleBaseWorkspace,
        description: roleDescription,
        permissions: rolePermissions,
      },
      currentUser
    );
    if (!res.success) {
      setRoleFormError(res.error || 'Could not save role.');
      return;
    }
    setRoleModalOpen(false);
    syncAfterMutation(
      editingRole
        ? `Updated role "${res.role?.name}" and synced permissions to assigned accounts.`
        : `Created custom role "${res.role?.name}". You can now assign it to staff accounts.`
    );
  };

  const handleDeleteRole = (roleId: string) => {
    const res = AppStorage.deleteRoleDefinition(roleId, currentUser);
    setConfirmDeleteRoleId(null);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Could not delete role.' });
      return;
    }
    syncAfterMutation('Custom role deleted.');
  };

  return (
    <div className={embedded ? 'space-y-5' : 'space-y-6 pb-12'}>
      {/* Page Title Header (hidden when embedded in BackupSecurity subtab if preferred, kept clean when standalone) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className={`${embedded ? 'text-lg' : 'text-xl sm:text-2xl'} font-extrabold text-[#192A24] font-['Plus_Jakarta_Sans'] flex items-center gap-2.5`}>
            <ShieldCheck className="w-6 h-6 text-[#236B50] shrink-0" />
            <span>Roles, Permissions &amp; Staff Account Management</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6F66] mt-0.5">
            Authorized for General Manager &amp; Marketing Executive: create custom roles, assign permissions, and manage hotel staff accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateRoleModal}
            className="min-h-[42px] px-4 py-2 rounded-full bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] border border-[#C5E5D5] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldPlus className="w-4 h-4 shrink-0" />
            <span>Create Custom Role</span>
          </button>
          <button
            type="button"
            onClick={openCreateAccountModal}
            className="min-h-[42px] px-4 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>Add Staff Account</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#E8F5EE] border-[#C5E5D5] text-[#1D6047]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unboxed KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E2ECE7] rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6F66]">Total Accounts</div>
          <div className="text-2xl font-extrabold text-[#192A24] tabular-nums mt-1">{stats.totalAccounts}</div>
          <div className="text-[11px] text-[#5A6F66] mt-0.5">All staff profiles</div>
        </div>
        <div className="bg-white border border-[#E2ECE7] rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6F66]">Active Accounts</div>
          <div className="text-2xl font-extrabold text-[#236B50] tabular-nums mt-1">{stats.activeCount}</div>
          <div className="text-[11px] text-[#5A6F66] mt-0.5">Enabled in Role Switcher</div>
        </div>
        <div className="bg-white border border-[#E2ECE7] rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6F66]">Configured Roles</div>
          <div className="text-2xl font-extrabold text-[#192A24] tabular-nums mt-1">{roles.length}</div>
          <div className="text-[11px] text-[#5A6F66] mt-0.5 tabular-nums">{stats.customRolesCount} custom created</div>
        </div>
        <div className="bg-white border border-[#E2ECE7] rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6F66]">Role Admins</div>
          <div className="text-2xl font-extrabold text-[#192A24] tabular-nums mt-1">{stats.managerCount}</div>
          <div className="text-[11px] text-[#5A6F66] mt-0.5">Active GM &amp; Marketing</div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-[#EBF3EF] p-1 rounded-2xl border border-[#D5E5DE] inline-flex flex-wrap gap-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'accounts'
              ? 'bg-[#236B50] text-white shadow-xs'
              : 'text-[#3D5A4E] hover:text-[#192A24]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Staff Accounts &amp; Role Assignment ({allUsers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'roles'
              ? 'bg-[#236B50] text-white shadow-xs'
              : 'text-[#3D5A4E] hover:text-[#192A24]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Roles &amp; Templates ({roles.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('matrix')}
          className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'matrix'
              ? 'bg-[#236B50] text-white shadow-xs'
              : 'text-[#3D5A4E] hover:text-[#192A24]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Permission Matrix</span>
        </button>
      </div>

      {/* =====================================================================
          TAB 1: STAFF ACCOUNTS & INLINE ROLE ASSIGNMENT
         ===================================================================== */}
      {activeTab === 'accounts' && (
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#6E8279] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff by name, username, title, or role..."
                className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#FAFCFB] text-xs font-medium text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter accounts by role"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
              >
                <option value="all">All Roles ({allUsers.length})</option>
                {roles.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                aria-label="Filter accounts by status"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-[#D5E5DE] text-xs text-[#5A6F66]">
              No staff accounts match your search or filters.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block border border-[#E2ECE7] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAF9] text-[#5A6F66] border-b border-[#E2ECE7] font-bold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Staff Member</th>
                        <th className="py-3 px-4">Username &amp; Title</th>
                        <th className="py-3 px-4">Assigned Role (Instant Change)</th>
                        <th className="py-3 px-4">Workspace</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2ECE7]">
                      {filteredUsers.map(u => {
                        const isSelf = u.id === currentUser.id;
                        const isActive = u.isActive !== false;
                        const selectedRoleId =
                          roles.find(r => r.id === u.customRoleId)?.id ||
                          roles.find(r => r.baseRole === u.role)?.id ||
                          '';

                        return (
                          <tr key={u.id} className={`hover:bg-[#F8FCFA] transition-colors ${!isActive ? 'opacity-65' : ''}`}>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-xs border shrink-0 ${getWorkspaceAccent(u.role)}`}
                                  aria-hidden="true"
                                >
                                  {getInitials(u.name)}
                                </div>
                                <div>
                                  <div className="font-bold text-[#192A24] flex items-center gap-1.5">
                                    <span>{u.name}</span>
                                    {isSelf && (
                                      <span className="text-[10px] font-bold text-[#236B50]">(Current Session)</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#5A6F66]">
                                    {u.permissions.canManageUsers ? 'Can Manage Roles & Accounts' : u.permissions.canModifyRecords === false ? 'Executive Read-Only' : 'Operational Access'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#192A24]">{u.title}</div>
                              <div className="text-[11px] text-[#5A6F66] flex items-center gap-2">
                                <span className="font-mono font-semibold text-[#236B50]">
                                  {u.username.includes('@') ? u.username : `@${u.username}`}
                                </span>
                                <span>·</span>
                                <span>{u.hasPassword ? 'Password set' : 'Set password in Edit'}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <select
                                value={selectedRoleId}
                                onChange={(e) => handleInlineAssignRole(u.id, e.target.value)}
                                aria-label={`Assign role to ${u.name}`}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50] max-w-[210px]"
                              >
                                {roles.map(r => (
                                  <option key={r.id} value={r.id}>
                                    {r.name}{r.isSystem ? '' : ' (Custom)'}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-lg border whitespace-nowrap ${getWorkspaceAccent(u.role)}`}>
                                {getWorkspaceShortLabel(u.role)}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-bold ${isActive ? 'text-[#236B50]' : 'text-rose-700'}`}>
                                {isActive ? '● Active' : '○ Inactive'}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditAccountModal(u)}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#D5E5DE] hover:bg-[#EBF3EF] text-[#192A24] font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                                  title="Edit account & permissions"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => handleToggleActive(u)}
                                  className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    isActive
                                      ? 'border-amber-200 text-amber-900 hover:bg-amber-50'
                                      : 'border-emerald-200 text-[#236B50] hover:bg-emerald-50'
                                  }`}
                                  title={isSelf ? 'Cannot deactivate current session' : isActive ? 'Deactivate account' : 'Reactivate account'}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                  <span>{isActive ? 'Disable' : 'Enable'}</span>
                                </button>
                                {!isSelf && (
                                  confirmDeleteUserId === u.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteUser(u.id)}
                                        className="px-2 py-1.5 rounded-lg bg-rose-600 text-white font-bold text-[11px] cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteUserId(null)}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 font-bold text-[11px] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(u.id)}
                                      className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                                      title="Remove staff account"
                                      aria-label={`Remove ${u.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile / Tablet Stacked Account Cards */}
              <div className="lg:hidden space-y-3">
                {filteredUsers.map(u => {
                  const isSelf = u.id === currentUser.id;
                  const isActive = u.isActive !== false;
                  const selectedRoleId =
                    roles.find(r => r.id === u.customRoleId)?.id ||
                    roles.find(r => r.baseRole === u.role)?.id ||
                    '';

                  return (
                    <div
                      key={u.id}
                      className={`border border-[#E2ECE7] rounded-2xl p-4 space-y-3 bg-white ${!isActive ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-xs border shrink-0 ${getWorkspaceAccent(u.role)}`}>
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[#192A24] text-sm truncate">
                              {u.name} {isSelf ? '· You' : ''}
                            </div>
                            <div className="text-xs text-[#5A6F66] truncate">{u.title}</div>
                            <div className="text-[11px] text-[#236B50] font-mono font-semibold truncate">
                              {u.username.includes('@') ? u.username : `@${u.username}`} · {u.hasPassword ? 'Password set' : 'No password yet'}
                            </div>
                          </div>
                        </div>
                        <span className={`text-[11px] font-bold shrink-0 ${isActive ? 'text-[#236B50]' : 'text-rose-700'}`}>
                          {isActive ? '● Active' : '○ Inactive'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5A6F66]">
                          Assigned Role
                        </label>
                        <select
                          value={selectedRoleId}
                          onChange={(e) => handleInlineAssignRole(u.id, e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#D5E5DE] bg-[#FAFCFB] text-xs font-bold text-[#192A24]"
                        >
                          {roles.map(r => (
                            <option key={r.id} value={r.id}>
                              {r.name} ({getWorkspaceShortLabel(r.baseRole)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditAccountModal(u)}
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-[#192A24] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Account</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleActive(u)}
                          className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-[#192A24] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{isActive ? 'Disable' : 'Enable'}</span>
                        </button>
                        {!isSelf && (
                          confirmDeleteUserId === u.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u.id)}
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs cursor-pointer"
                            >
                              Confirm Remove
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              className="min-h-[42px] min-w-[42px] px-3 py-2 rounded-xl border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                              aria-label={`Remove ${u.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: CREATE & MANAGE ROLES / TEMPLATES
         ===================================================================== */}
      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {roles.map(role => {
            const assignedCount = allUsers.filter(
              u => u.customRoleId === role.id || (!u.customRoleId && u.role === role.baseRole)
            ).length;
            const enabledLabels = PERMISSION_GROUPS.flatMap(g => g.items)
              .filter(item => Boolean(role.permissions[item.key]))
              .map(item => item.label);

            return (
              <div
                key={role.id}
                className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-extrabold text-[#192A24] text-base">{role.name}</h3>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#5A6F66]">
                          {role.isSystem ? 'Built-in' : 'Custom Role'}
                        </span>
                      </div>
                      <div className="mt-1">
                        <span className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${getWorkspaceAccent(role.baseRole)}`}>
                          {getWorkspaceShortLabel(role.baseRole)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-extrabold text-[#192A24] tabular-nums">{assignedCount}</div>
                      <div className="text-[10px] text-[#5A6F66] font-semibold">Assigned</div>
                    </div>
                  </div>

                  <p className="text-xs text-[#5A6F66] leading-relaxed">{role.description}</p>

                  <div className="pt-2 border-t border-[#F0F5F2] space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A6F66]">
                      Enabled Permissions ({enabledLabels.length})
                    </div>
                    <p className="text-xs text-[#2D483D] leading-relaxed">
                      {enabledLabels.length > 0 ? enabledLabels.join(' · ') : 'View-only baseline'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E2ECE7]">
                  <button
                    type="button"
                    onClick={() => openEditRoleModal(role)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#D5E5DE] hover:bg-[#EBF3EF] text-[#192A24] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Permissions</span>
                  </button>

                  {!role.isSystem && (
                    confirmDeleteRoleId === role.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteRole(role.id)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoleId(null)}
                          className="min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoleId(role.id)}
                        className="min-h-[40px] min-w-[40px] px-2.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                        title="Delete custom role"
                        aria-label={`Delete ${role.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          TAB 3: LIVE PERMISSION MATRIX
         ===================================================================== */}
      {activeTab === 'matrix' && (
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="font-extrabold text-[#192A24] text-base">Effective Account Permission Matrix</h3>
            <p className="text-xs text-[#5A6F66]">
              Live permission audit across every active and inactive staff account.
            </p>
          </div>
          <div className="border border-[#E2ECE7] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAF9] text-[#5A6F66] border-b border-[#E2ECE7] font-bold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Staff Account</th>
                    <th className="py-3 px-3">Assigned Role</th>
                    <th className="py-3 px-3 text-center">Profit %</th>
                    <th className="py-3 px-3 text-center">Bookings</th>
                    <th className="py-3 px-3 text-center">Chef Usage</th>
                    <th className="py-3 px-3 text-center">Pricing</th>
                    <th className="py-3 px-3 text-center">Invoices</th>
                    <th className="py-3 px-3 text-center">Marketing</th>
                    <th className="py-3 px-3 text-center">Backups</th>
                    <th className="py-3 px-3 text-center">Roles &amp; Users</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2ECE7]">
                  {allUsers.map(u => (
                    <tr key={u.id} className="hover:bg-[#F8FCFA]">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#192A24]">{u.name}</div>
                        <div className="text-[11px] text-[#5A6F66]">{u.title}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#192A24] whitespace-nowrap">
                        {u.customRoleName || getWorkspaceShortLabel(u.role)}
                      </td>
                      {(
                        [
                          'canViewProfits',
                          'canManageBookings',
                          'canLogChefUsage',
                          'canEditPricing',
                          'canGenerateInvoices',
                          'canManageMarketing',
                          'canAccessBackups',
                          'canManageUsers',
                        ] as PermissionKey[]
                      ).map(key => (
                        <td key={key} className="py-3 px-3 text-center">
                          {u.permissions[key] ? (
                            <span className="text-[#236B50] font-extrabold">✓</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CREATE / EDIT STAFF ACCOUNT
         ===================================================================== */}
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto shadow-2xl border border-[#D5E5DE]">
            <div className="px-5 sm:px-6 py-4 bg-[#F6FAF8] border-b border-[#E5EFEA] flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#236B50]/10 text-[#236B50] flex items-center justify-center">
                  <UserPlus className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-[#192A24] text-sm sm:text-base">
                    {editingUserId ? 'Edit Staff Account & Permissions' : 'Add New Staff Account'}
                  </h3>
                  <p className="text-[11px] text-[#5A6F66]">
                    Assign a system or custom role and configure account access
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[#5A6F66] hover:text-[#192A24] flex items-center justify-center cursor-pointer"
                aria-label="Close account modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="p-5 sm:p-6 space-y-4">
              {accountFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{accountFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="e.g. Tariq Al Mansoor"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={accountTitle}
                    onChange={(e) => setAccountTitle(e.target.value)}
                    placeholder="e.g. Banquet Coordinator"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Username or Email *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={80}
                    autoComplete="username"
                    value={accountUsername}
                    onChange={(e) => setAccountUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="name@crystalplazahotel.com or chef"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                  <p className="text-[10px] text-[#5A6F66]">3–80 chars (email address or username)</p>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider flex items-center gap-1">
                    <KeyRound className="w-3 h-3" />
                    <span>{editingUserId ? 'Reset Password (optional)' : 'Password * (min 6 chars)'}</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showAccountPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required={!editingUserId}
                      minLength={accountPassword.length > 0 || !editingUserId ? 6 : undefined}
                      maxLength={128}
                      value={accountPassword}
                      onChange={(e) => setAccountPassword(e.target.value)}
                      placeholder={editingUserId ? 'Leave blank to keep current password' : 'Enter strong password'}
                      className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-xl border border-[#D5E5DE] text-xs font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAccountPassword(prev => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A6F66] hover:text-[#192A24] cursor-pointer"
                      aria-label={showAccountPassword ? 'Hide password' : 'Show password'}
                    >
                      {showAccountPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Assigned Role Template *
                  </label>
                  <select
                    value={accountRoleId}
                    onChange={(e) => handleAccountRoleTemplateChange(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    {roles.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name} — {getWorkspaceShortLabel(r.baseRole)}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D5E5DE] bg-[#FAFCFB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accountIsActive}
                    onChange={(e) => setAccountIsActive(e.target.checked)}
                    className="w-4 h-4 accent-[#236B50]"
                  />
                  <span className="text-xs font-bold text-[#192A24]">Account Active (Allowed to Sign In)</span>
                </label>
              </div>

              {/* Optional Fine-Grained Permission Overrides */}
              <div className="border border-[#E2ECE7] rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAccountCustomPermsOpen(!accountCustomPermsOpen)}
                  className="w-full px-4 py-3 bg-[#F8FAF9] flex items-center justify-between text-xs font-bold text-[#192A24] cursor-pointer"
                >
                  <span>Customize Individual Account Permissions (Optional)</span>
                  <span className="text-[#236B50]">{accountCustomPermsOpen ? 'Hide' : 'Customize'}</span>
                </button>
                {accountCustomPermsOpen && (
                  <div className="p-4 space-y-4 bg-white border-t border-[#E2ECE7]">
                    {PERMISSION_GROUPS.map(group => (
                      <div key={group.groupLabel} className="space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A6F66]">
                          {group.groupLabel}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {group.items.map(item => (
                            <label
                              key={item.key}
                              className="flex items-start gap-2.5 p-2.5 rounded-xl border border-[#E5EFEA] hover:bg-[#FAFCFB] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(accountPermissions[item.key])}
                                onChange={(e) =>
                                  setAccountPermissions(prev => ({ ...prev, [item.key]: e.target.checked }))
                                }
                                className="mt-0.5 w-4 h-4 accent-[#236B50]"
                              />
                              <div>
                                <div className="text-xs font-bold text-[#192A24]">{item.label}</div>
                                <div className="text-[11px] text-[#5A6F66]">{item.help}</div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 pt-3 border-t border-[#E5EFEA]">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-full border border-[#D5E5DE] text-xs font-bold text-[#3D5A4E] hover:bg-[#F6FAF8] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingAccount}
                  className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {isSavingAccount
                    ? 'Saving...'
                    : editingUserId
                    ? 'Save Account Changes'
                    : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CREATE / EDIT CUSTOM ROLE
         ===================================================================== */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto shadow-2xl border border-[#D5E5DE]">
            <div className="px-5 sm:px-6 py-4 bg-[#F6FAF8] border-b border-[#E5EFEA] flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#236B50]/10 text-[#236B50] flex items-center justify-center">
                  <ShieldPlus className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-[#192A24] text-sm sm:text-base">
                    {editingRole ? `Edit Role: ${editingRole.name}` : 'Create Custom Staff Role'}
                  </h3>
                  <p className="text-[11px] text-[#5A6F66]">
                    Define workspace access and permissions synced to all assigned staff
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[#5A6F66] hover:text-[#192A24] flex items-center justify-center cursor-pointer"
                aria-label="Close role modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="p-5 sm:p-6 space-y-4">
              {roleFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{roleFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Role Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingRole?.isSystem)}
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="e.g. Banquet Coordinator, Sous Chef"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] text-xs font-semibold text-[#192A24] disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                    Workspace Navigation Layout *
                  </label>
                  <select
                    disabled={Boolean(editingRole?.isSystem)}
                    value={roleBaseWorkspace}
                    onChange={(e) => handleWorkspaceChangeForNewRole(e.target.value as UserRole)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D5E5DE] bg-white text-xs font-bold text-[#192A24] disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                  >
                    {WORKSPACE_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F6FAF8] border border-[#E2ECE7] text-[11px] text-[#3D5A4E]">
                <span className="font-bold">Included Workspace Tabs: </span>
                {WORKSPACE_OPTIONS.find(o => o.value === roleBaseWorkspace)?.hint}
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider">
                  Role Description
                </label>
                <textarea
                  rows={2}
                  value={roleDescription}
                  onChange={(e) => setRoleDescription(e.target.value)}
                  placeholder="Describe responsibilities for this hotel role..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D5E5DE] text-xs font-medium text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50]"
                />
              </div>

              <div className="space-y-4 pt-1">
                {PERMISSION_GROUPS.map(group => (
                  <div key={group.groupLabel} className="space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A6F66]">
                      {group.groupLabel}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.items.map(item => (
                        <label
                          key={item.key}
                          className="flex items-start gap-2.5 p-2.5 rounded-xl border border-[#E5EFEA] hover:bg-[#FAFCFB] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(rolePermissions[item.key])}
                            onChange={(e) =>
                              setRolePermissions(prev => ({ ...prev, [item.key]: e.target.checked }))
                            }
                            className="mt-0.5 w-4 h-4 accent-[#236B50]"
                          />
                          <div>
                            <div className="text-xs font-bold text-[#192A24]">{item.label}</div>
                            <div className="text-[11px] text-[#5A6F66]">{item.help}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 pt-3 border-t border-[#E5EFEA]">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-full border border-[#D5E5DE] text-xs font-bold text-[#3D5A4E] hover:bg-[#F6FAF8] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-full bg-[#236B50] hover:bg-[#1C5740] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {editingRole ? 'Save Role & Sync Accounts' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
