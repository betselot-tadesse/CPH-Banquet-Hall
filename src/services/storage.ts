import { 
  BanquetHall, RawIngredient, RecipeMenuItem, BanquetPackage, 
  BookingEvent, Invoice, UserProfile, UserRole, RoleDefinition, BackupRecord, AuditLog,
  KitchenStockMovement, RoomServiceDish, MetaAdMonthlyReport,
  HotelRoomGuest, WhatsAppRetargetingOffer, RetargetingStatus,
  WhatsAppMessageTemplate, PaymentRecord, CancellationPolicyDetails,
  TentativeHoldDetails, NotificationItem, EventChecklistItem,
  BanquetLead, InquiryStage, BanquetFollowUpTemplate
} from '../types';
import { 
  INITIAL_USERS, INITIAL_HALLS, INITIAL_INGREDIENTS, 
  INITIAL_RECIPES, INITIAL_PACKAGES, INITIAL_BOOKINGS, 
  INITIAL_INVOICES, INITIAL_BACKUPS, INITIAL_AUDIT_LOGS,
  INITIAL_STOCK_MOVEMENTS, INITIAL_ROOM_SERVICE_DISHES,
  INITIAL_MARKETING_REPORTS, INITIAL_HOTEL_ROOM_GUESTS,
  INITIAL_WHATSAPP_OFFERS, INITIAL_WHATSAPP_TEMPLATES,
  INITIAL_BANQUET_LEADS, BANQUET_FOLLOW_UP_TEMPLATES
} from '../data/initialData';
import {
  calculateEventFinancials,
  getBookingPaymentSummary,
  getFunctionProspectusFinancials,
  getDaysUntilEvent,
  getLiveTodayInfo,
  isPartyConfirmedEnded,
  HALL_FIXED_COST_PER_HOUR,
  calculateHallFixedCost,
  getDefaultHallHoursForTimeSlot,
} from '../utils/costCalculations';
import { hashPassword, verifyPassword } from '../utils/passwordCrypto';
import {
  DeletedTombstone,
  SyncCollectionName,
  markRecordDirty,
  pushMonthlyRevenueGoalToCloud,
  pushBookingToCloud,
  deleteBookingFromCloud,
  pushMarketingReportToCloud,
  deleteMarketingReportFromCloud,
  pushLeadToCloud,
  deleteLeadFromCloud,
  pushIngredientToCloud,
  deleteIngredientFromCloud,
  pushRecipeToCloud,
  deleteRecipeFromCloud,
  pushInvoiceToCloud,
  deleteInvoiceFromCloud,
  pushStaffUserToCloud,
  deleteStaffUserFromCloud,
  pushRoleToCloud,
  deleteRoleFromCloud,
  pushTombstoneToCloud,
  removeTombstoneFromCloud,
} from './firestoreSync';

const STORAGE_KEYS = {
  USERS: 'crystalplazabanquets_users',
  DELETED_USER_IDS: 'crystalplazabanquets_deleted_user_ids',
  DELETED_TOMBSTONES: 'crystalplazabanquets_deleted_tombstones',
  ROLES: 'crystalplazabanquets_roles',
  ACTIVE_USER: 'crystalplazabanquets_active_user',
  HALLS: 'crystalplazabanquets_halls',
  INGREDIENTS: 'crystalplazabanquets_ingredients',
  RECIPES: 'crystalplazabanquets_recipes',
  PACKAGES: 'crystalplazabanquets_packages',
  BOOKINGS: 'crystalplazabanquets_bookings',
  INVOICES: 'crystalplazabanquets_invoices',
  BACKUPS: 'crystalplazabanquets_backups',
  AUDIT_LOGS: 'crystalplazabanquets_audit_logs',
  STOCK_MOVEMENTS: 'crystalplazabanquets_stock_movements',
  ROOM_SERVICE_DISHES: 'crystalplazabanquets_room_service_dishes',
  MARKETING_REPORTS: 'crystalplazabanquets_marketing_reports',
  HOTEL_ROOM_GUESTS: 'crystalplazabanquets_hotel_room_guests',
  WHATSAPP_OFFERS: 'crystalplazabanquets_whatsapp_offers',
  WHATSAPP_TEMPLATES: 'crystalplazabanquets_whatsapp_templates',
  BANQUET_LEADS: 'crystalplazabanquets_leads',
  NOTIFICATIONS: 'crystalplazabanquets_notifications',
  MONTHLY_REVENUE_GOAL: 'crystalplazabanquets_monthly_revenue_goal',
  CPH1_ACTUALS_SYNC: 'crystalplazabanquets_cph1_actuals_sync_v4',
};

export const DEFAULT_ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'role_general_manager',
    name: 'General Manager',
    baseRole: 'general_manager',
    description: 'Executive reporting, receivables oversight, pending workflow tracker, audit logs, and role & account governance.',
    isSystem: true,
    permissions: {
      canViewProfits: true,
      canViewCosting: true,
      canViewRevenue: true,
      canModifyRecords: false,
      canEditPricing: false,
      canManageBookings: false,
      canManageRecipes: false,
      canLogChefUsage: false,
      canManageInventory: false,
      canGenerateInvoices: false,
      canAccessBackups: true,
      canManageUsers: true,
      canManageMarketing: false,
      canApproveUnlocks: true,
    },
  },
  {
    id: 'role_marketing_executive',
    name: 'Marketing Executive',
    baseRole: 'marketing_executive',
    description: 'Meta Ads ROAS, lead pipeline CRM, WhatsApp guest retargeting, room service costing, reports, and role & account governance.',
    isSystem: true,
    permissions: {
      canViewProfits: true,
      canViewRevenue: true,
      canViewCosting: true,
      canModifyRecords: true,
      canEditPricing: true,
      canManageBookings: true,
      canManageRecipes: false,
      canLogChefUsage: false,
      canManageInventory: true,
      canGenerateInvoices: true,
      canAccessBackups: true,
      canManageUsers: true,
      canManageMarketing: true,
      canApproveUnlocks: false,
    },
  },
  {
    id: 'role_fnb_supervisor',
    name: 'F&B Supervisor',
    baseRole: 'fnb_supervisor',
    description: 'Banquet hall bookings, schedules, cash settlements, party completion confirmation, and client invoices.',
    isSystem: true,
    permissions: {
      canViewProfits: false,
      canViewCosting: false,
      canViewRevenue: true,
      canModifyRecords: true,
      canEditPricing: true,
      canManageBookings: true,
      canManageRecipes: false,
      canLogChefUsage: false,
      canManageInventory: false,
      canGenerateInvoices: true,
      canAccessBackups: false,
      canManageUsers: false,
      canManageMarketing: false,
      canApproveUnlocks: false,
    },
  },
  {
    id: 'role_banquet_manager',
    name: 'Banquet Manager',
    baseRole: 'banquet_manager',
    description: 'Full banquet sales desk, calendar availability, lead pipeline, guest retargeting, and invoice collection.',
    isSystem: true,
    permissions: {
      canViewProfits: false,
      canViewCosting: false,
      canViewRevenue: true,
      canModifyRecords: true,
      canEditPricing: true,
      canManageBookings: true,
      canManageRecipes: false,
      canLogChefUsage: false,
      canManageInventory: false,
      canGenerateInvoices: true,
      canAccessBackups: false,
      canManageUsers: false,
      canManageMarketing: false,
      canApproveUnlocks: false,
    },
  },
  {
    id: 'role_executive_chef',
    name: 'Executive Chef',
    baseRole: 'executive_chef',
    description: 'Kitchen recipes, portion costing calculators, and FIFO ingredient usage logging after catered banquets.',
    isSystem: true,
    permissions: {
      canViewProfits: false,
      canViewCosting: true,
      canViewRevenue: false,
      canModifyRecords: true,
      canEditPricing: false,
      canManageBookings: false,
      canManageRecipes: true,
      canLogChefUsage: true,
      canManageInventory: false,
      canGenerateInvoices: false,
      canAccessBackups: false,
      canManageUsers: false,
      canManageMarketing: false,
      canApproveUnlocks: false,
    },
  },
  {
    id: 'role_accounts_executive',
    name: 'Accounts Executive',
    baseRole: 'accounts_executive',
    description: 'FIFO purchasing rate costing for Chef-finished events, hall-only fixed costing, GL reports, and invoices.',
    isSystem: true,
    permissions: {
      canViewProfits: true,
      canViewCosting: true,
      canViewRevenue: true,
      canModifyRecords: false,
      canEditPricing: true,
      canManageBookings: false,
      canManageRecipes: false,
      canLogChefUsage: false,
      canManageInventory: false,
      canGenerateInvoices: false,
      canAccessBackups: false,
      canManageUsers: false,
      canManageMarketing: false,
      canApproveUnlocks: false,
    },
  },
];

// Safe getItem with fallback & container-type validation
function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    if (typeof fallback === 'object' && fallback !== null) {
      return (typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
    }
    return parsed as T;
  } catch (e) {
    console.error(`Failed to load key ${key}`, e);
    return fallback;
  }
}

function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to save key ${key}`, e);
  }
}

// Pseudo SHA-256 hash generator for backup checksums
export function generateChecksum(content: string): string {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  return `sha256_${hex}_${Date.now().toString(16)}`;
}

// AES-256 Simulation: encodes JSON with an encryption envelop & key verification
export function encryptPayload(data: unknown, secretKey: string = 'CRYSTAL-PLAZA-BANQUETS-AES256-VAULT-2026'): string {
  const jsonString = JSON.stringify(data);
  const encoded = btoa(unescape(encodeURIComponent(jsonString)));
  const payload = {
    cipher: 'AES-256-GCM',
    timestamp: new Date().toISOString(),
    keyFingerprint: generateChecksum(secretKey),
    dataBlock: encoded,
  };
  return JSON.stringify(payload, null, 2);
}

export function decryptPayload<T>(encryptedJson: string): T {
  const envelope = JSON.parse(encryptedJson);
  if (!envelope.dataBlock) {
    throw new Error('Invalid backup file format: missing dataBlock envelope.');
  }
  const decoded = decodeURIComponent(escape(atob(envelope.dataBlock)));
  return JSON.parse(decoded) as T;
}

export class AppStorage {
  private static runCloudSync(promise: Promise<unknown>): void {
    promise.catch((err) => {
      console.error('Background cloud sync warning:', err);
    });
  }

  static getDeletedTombstones(): DeletedTombstone[] {
    return loadFromStorage<DeletedTombstone[]>(STORAGE_KEYS.DELETED_TOMBSTONES, []).filter(
      (t): t is DeletedTombstone =>
        Boolean(t && typeof t === 'object' && typeof t.collectionName === 'string' && typeof t.recordId === 'string')
    );
  }

  static setDeletedTombstones(tombstones: DeletedTombstone[]): void {
    saveToStorage(STORAGE_KEYS.DELETED_TOMBSTONES, tombstones);
  }

  static getDeletedIdSet(collectionName: SyncCollectionName): Set<string> {
    return new Set(
      this.getDeletedTombstones()
        .filter((t) => t.collectionName === collectionName)
        .map((t) => t.recordId)
    );
  }

  static recordDeletionTombstone(
    collectionName: SyncCollectionName,
    recordId: string,
    deletedBy?: string
  ): DeletedTombstone {
    const id = `${collectionName}__${recordId}`;
    const entry: DeletedTombstone = {
      id,
      collectionName,
      recordId,
      deletedBy: deletedBy || 'Staff',
      deletedAt: new Date().toISOString(),
    };
    const existing = this.getDeletedTombstones().filter((t) => t.id !== id);
    const updated = [entry, ...existing];
    this.setDeletedTombstones(updated);
    this.runCloudSync(pushTombstoneToCloud(entry));
    return entry;
  }

  static removeDeletionTombstone(collectionName: SyncCollectionName, recordId: string): void {
    const id = `${collectionName}__${recordId}`;
    const next = this.getDeletedTombstones().filter((t) => t.id !== id);
    this.setDeletedTombstones(next);
    this.runCloudSync(removeTombstoneFromCloud(id));
  }

  static canManageRolesAndAccounts(actor?: UserProfile | null): boolean {
    if (!actor || actor.isActive === false) return false;
    return (
      (actor.role === 'general_manager' || actor.role === 'marketing_executive') &&
      Boolean(actor.permissions?.canManageUsers)
    );
  }

  private static sessionUser: UserProfile | null = null;

  private static normalizeUsername(raw?: string, fallbackName?: string, fallbackEmail?: string): string {
    const candidate = (raw || fallbackEmail || fallbackName || 'staff')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9._@+-]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    return candidate.length >= 3 ? candidate.slice(0, 80) : `${candidate || 'staff'}_user`.slice(0, 80);
  }

  private static normalizeUserProfile(u: UserProfile): UserProfile {
    const defaultRole = DEFAULT_ROLE_DEFINITIONS.find(r => r.baseRole === u.role);
    const matchedInit = INITIAL_USERS.find(init => init.id === u.id);
    const legacyUsernameMap: Record<string, string> = {
      user_gm: 'abhishek',
      user_marketing: 'betselot',
      user_accounts: 'accounts',
    };
    const currentClean = (u.username || '').trim().replace(/^@+/, '').toLowerCase();
    const isLegacyDefaultAccount = Boolean(
      matchedInit && legacyUsernameMap[u.id] && (!currentClean || currentClean === legacyUsernameMap[u.id])
    );

    const resolvedUsername = isLegacyDefaultAccount
      ? matchedInit!.username
      : u.username
      ? this.normalizeUsername(u.username)
      : matchedInit?.username || this.normalizeUsername(undefined, u.name, u.email);

    const resolvedEmail =
      u.email ||
      (resolvedUsername.includes('@') ? resolvedUsername : matchedInit?.email);

    const resolvedPasswordHash = isLegacyDefaultAccount
      ? matchedInit?.passwordHash
      : u.passwordHash || matchedInit?.passwordHash;

    const hasPassword = Boolean(resolvedPasswordHash);
    return {
      ...u,
      username: resolvedUsername,
      email: resolvedEmail,
      passwordHash: resolvedPasswordHash,
      hasPassword,
      isActive: u.isActive !== false,
      customRoleId: u.customRoleId || defaultRole?.id,
      customRoleName: u.customRoleName || defaultRole?.name,
      permissions: {
        ...(defaultRole?.permissions || INITIAL_USERS[2].permissions),
        ...(u.permissions || {}),
      },
    };
  }

  static getUsers(): UserProfile[] {
    let hasStoredUsers = false;
    try {
      hasStoredUsers = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.USERS));
    } catch {
      hasStoredUsers = false;
    }

    const deletedIds = new Set(loadFromStorage<string[]>(STORAGE_KEYS.DELETED_USER_IDS, []));
    const rawUsers = loadFromStorage<UserProfile[]>(STORAGE_KEYS.USERS, INITIAL_USERS)
      .filter((u): u is UserProfile => Boolean(u && typeof u === 'object' && typeof u.id === 'string'));

    if (!hasStoredUsers) {
      const seeded = INITIAL_USERS.map(u => this.normalizeUserProfile(u));
      saveToStorage(STORAGE_KEYS.USERS, seeded);
      return seeded;
    }

    const existingIds = new Set(rawUsers.map(u => u.id));
    const missingInitials = INITIAL_USERS.filter(u => !existingIds.has(u.id) && !deletedIds.has(u.id));
    const combined = [...rawUsers, ...missingInitials].map(u => {
      const normalized = this.normalizeUserProfile(u);
      const changed =
        normalized.username !== u.username ||
        normalized.passwordHash !== u.passwordHash ||
        normalized.hasPassword !== u.hasPassword;
      if (changed) {
        markRecordDirty('staffUsers', normalized.id);
      }
      return normalized;
    });

    const needsPersist =
      missingInitials.length > 0 ||
      combined.some((u, idx) => {
        const raw = rawUsers[idx];
        return !raw || raw.username !== u.username || raw.passwordHash !== u.passwordHash || raw.hasPassword !== u.hasPassword;
      });
    if (needsPersist) {
      saveToStorage(STORAGE_KEYS.USERS, combined);
    }
    return combined;
  }

  static setUsers(users: UserProfile[]): void {
    saveToStorage(STORAGE_KEYS.USERS, users.map(u => this.normalizeUserProfile(u)));
  }

  static getRoles(): RoleDefinition[] {
    let hasStoredRoles = false;
    try {
      hasStoredRoles = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.ROLES));
    } catch {
      hasStoredRoles = false;
    }

    const loaded = loadFromStorage<RoleDefinition[]>(STORAGE_KEYS.ROLES, DEFAULT_ROLE_DEFINITIONS)
      .filter((r): r is RoleDefinition => Boolean(r && typeof r === 'object' && typeof r.id === 'string' && typeof r.name === 'string'));

    if (!hasStoredRoles || loaded.length === 0) {
      saveToStorage(STORAGE_KEYS.ROLES, DEFAULT_ROLE_DEFINITIONS);
      return DEFAULT_ROLE_DEFINITIONS;
    }

    const existingIds = new Set(loaded.map(r => r.id));
    const missingDefaults = DEFAULT_ROLE_DEFINITIONS.filter(r => !existingIds.has(r.id));
    if (missingDefaults.length > 0) {
      const merged = [...missingDefaults, ...loaded];
      saveToStorage(STORAGE_KEYS.ROLES, merged);
      return merged;
    }
    return loaded;
  }

  static setRoles(roles: RoleDefinition[]): void {
    saveToStorage(STORAGE_KEYS.ROLES, roles);
  }

  static saveRoleDefinition(
    input: {
      id?: string;
      name: string;
      baseRole: UserRole;
      description: string;
      permissions: UserProfile['permissions'];
    },
    actor: UserProfile
  ): { success: boolean; role?: RoleDefinition; error?: string } {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can create or edit roles.' };
    }

    const trimmedName = input.name.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 60) {
      return { success: false, error: 'Role name must be between 2 and 60 characters.' };
    }

    const trimmedDesc = (input.description || '').trim().slice(0, 240);
    const roles = this.getRoles();
    const existing = input.id ? roles.find(r => r.id === input.id) : undefined;
    const duplicateName = roles.some(
      r => r.id !== input.id && r.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      return { success: false, error: `A role named "${trimmedName}" already exists.` };
    }

    // Prevent stripping user-management rights from the actor's currently assigned role
    const actorUsers = this.getUsers();
    const actorUsesThisRole = existing && actor.customRoleId === existing.id;
    if (actorUsesThisRole && !input.permissions.canManageUsers) {
      return { success: false, error: 'You cannot remove User & Role Management permission from your own active role.' };
    }

    const nowIso = new Date().toISOString();
    const savedRole: RoleDefinition = {
      id: existing ? existing.id : `role_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: existing?.isSystem ? existing.name : trimmedName,
      baseRole: existing?.isSystem ? existing.baseRole : input.baseRole,
      description: trimmedDesc || 'Custom hotel staff role',
      isSystem: Boolean(existing?.isSystem),
      permissions: { ...input.permissions },
      createdBy: existing?.createdBy || actor.name,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextRoles = existing
      ? roles.map(r => (r.id === savedRole.id ? savedRole : r))
      : [...roles, savedRole];
    this.setRoles(nextRoles);
    this.removeDeletionTombstone('roles', savedRole.id);
    this.runCloudSync(pushRoleToCloud(savedRole));

    // Sync updated role metadata & permissions to all assigned staff accounts
    const updatedUsers = actorUsers.map(u => {
      if (u.customRoleId === savedRole.id) {
        const syncedUser = this.normalizeUserProfile({
          ...u,
          role: savedRole.baseRole,
          customRoleName: savedRole.name,
          permissions: { ...savedRole.permissions },
          updatedAt: nowIso,
        });
        this.runCloudSync(pushStaffUserToCloud(syncedUser));
        return syncedUser;
      }
      return u;
    });
    this.setUsers(updatedUsers);

    const activeUser = this.getActiveUser();
    const refreshedActive = updatedUsers.find(u => u.id === activeUser.id);
    if (refreshedActive) {
      this.setActiveUser(refreshedActive);
    }

    this.addAuditLog(
      existing ? 'Updated Staff Role' : 'Created Custom Role',
      `${existing ? 'Updated' : 'Created'} role "${savedRole.name}" (workspace: ${savedRole.baseRole.replace(/_/g, ' ')}) by ${actor.name}.`,
      'Security',
      actor
    );

    return { success: true, role: savedRole };
  }

  static deleteRoleDefinition(
    roleId: string,
    actor: UserProfile
  ): { success: boolean; error?: string } {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can delete roles.' };
    }
    const roles = this.getRoles();
    const target = roles.find(r => r.id === roleId);
    if (!target) {
      return { success: false, error: 'Role not found.' };
    }
    if (target.isSystem) {
      return { success: false, error: 'Built-in system roles cannot be deleted.' };
    }
    const assignedUsers = this.getUsers().filter(u => u.customRoleId === roleId);
    if (assignedUsers.length > 0) {
      return {
        success: false,
        error: `Reassign ${assignedUsers.length} active/inactive account(s) using "${target.name}" before deleting this role.`,
      };
    }

    this.setRoles(roles.filter(r => r.id !== roleId));
    this.recordDeletionTombstone('roles', roleId, actor.name);
    this.runCloudSync(deleteRoleFromCloud(roleId));
    this.addAuditLog(
      'Deleted Custom Role',
      `Deleted custom role "${target.name}" by ${actor.name}.`,
      'Security',
      actor
    );
    return { success: true };
  }

  private static countOtherActiveManagers(users: UserProfile[], excludeUserId: string): number {
    return users.filter(
      u =>
        u.id !== excludeUserId &&
        u.isActive !== false &&
        (u.role === 'general_manager' || u.role === 'marketing_executive') &&
        Boolean(u.permissions?.canManageUsers)
    ).length;
  }

  static async saveUserAccount(
    input: {
      id?: string;
      name: string;
      title: string;
      username: string;
      roleId: string;
      password?: string;
      isActive?: boolean;
      permissions?: UserProfile['permissions'];
    },
    actor: UserProfile
  ): Promise<{ success: boolean; user?: UserProfile; error?: string }> {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can manage staff accounts.' };
    }

    const name = input.name.trim();
    const title = input.title.trim();
    const username = input.username.trim().replace(/^@+/, '').toLowerCase();
    if (!name || name.length < 2 || name.length > 80) {
      return { success: false, error: 'Full name must be between 2 and 80 characters.' };
    }
    if (!title || title.length < 2 || title.length > 90) {
      return { success: false, error: 'Job title must be between 2 and 90 characters.' };
    }
    if (!/^[a-z0-9._@+-]{3,80}$/.test(username)) {
      return {
        success: false,
        error: 'Username or email must be 3 to 80 characters (letters, numbers, @, dots, underscores, +, or hyphens).',
      };
    }

    const roles = this.getRoles();
    const selectedRole = roles.find(r => r.id === input.roleId);
    if (!selectedRole) {
      return { success: false, error: 'Please select a valid role template.' };
    }

    const users = this.getUsers();
    const existing = input.id ? users.find(u => u.id === input.id) : undefined;
    if (users.some(u => u.id !== input.id && u.username.trim().toLowerCase() === username)) {
      return { success: false, error: `Username "@${username}" is already taken.` };
    }

    const nextIsActive = input.isActive !== false;
    const nextPermissions: UserProfile['permissions'] = {
      ...selectedRole.permissions,
      ...(input.permissions || {}),
    };

    const rawPassword = input.password ?? '';
    if (!existing && rawPassword.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters when creating a new account.' };
    }
    if (rawPassword.length > 0 && (rawPassword.length < 6 || rawPassword.length > 128)) {
      return { success: false, error: 'Password must be between 6 and 128 characters.' };
    }

    // Prevent self-lockout or removing the final active GM/Marketing account manager
    if (existing) {
      if (existing.id === actor.id) {
        if (!nextIsActive) {
          return { success: false, error: 'You cannot deactivate your own currently active session.' };
        }
        if (
          (selectedRole.baseRole !== 'general_manager' && selectedRole.baseRole !== 'marketing_executive') ||
          !nextPermissions.canManageUsers
        ) {
          return { success: false, error: 'You cannot strip your own active Role & Account Management access.' };
        }
      }

      const willRemainManager =
        nextIsActive &&
        (selectedRole.baseRole === 'general_manager' || selectedRole.baseRole === 'marketing_executive') &&
        Boolean(nextPermissions.canManageUsers);

      if (!willRemainManager && this.countOtherActiveManagers(users, existing.id) === 0) {
        return { success: false, error: 'At least one active General Manager or Marketing Executive with user-management rights must remain.' };
      }
    }

    const nextPasswordHash = rawPassword.length >= 6
      ? await hashPassword(rawPassword)
      : existing?.passwordHash;

    const nowIso = new Date().toISOString();
    const savedUser: UserProfile = this.normalizeUserProfile({
      id: existing ? existing.id : `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      username,
      email: username.includes('@') ? username : existing?.email,
      title,
      avatar: existing?.avatar || '',
      passwordHash: nextPasswordHash,
      hasPassword: Boolean(nextPasswordHash),
      role: selectedRole.baseRole,
      customRoleId: selectedRole.id,
      customRoleName: selectedRole.name,
      isActive: nextIsActive,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      permissions: nextPermissions,
    });

    const nextUsers = existing
      ? users.map(u => (u.id === savedUser.id ? savedUser : u))
      : [...users, savedUser];
    this.setUsers(nextUsers);
    this.removeDeletionTombstone('staffUsers', savedUser.id);
    this.runCloudSync(pushStaffUserToCloud(savedUser));

    // Ensure removed ID list doesn't block a recreated ID
    const deletedIds = loadFromStorage<string[]>(STORAGE_KEYS.DELETED_USER_IDS, []).filter(id => id !== savedUser.id);
    saveToStorage(STORAGE_KEYS.DELETED_USER_IDS, deletedIds);

    const activeUser = this.getActiveUser();
    if (activeUser.id === savedUser.id) {
      this.setActiveUser(savedUser);
    }

    this.addAuditLog(
      existing ? 'Updated Staff Account' : 'Created Staff Account',
      `${existing ? 'Updated' : 'Created'} account "${savedUser.name}" (@${savedUser.username}) with role "${selectedRole.name}" (${savedUser.isActive ? 'Active' : 'Inactive'}) by ${actor.name}.`,
      'Security',
      actor
    );

    return { success: true, user: savedUser };
  }

  static async authenticateUser(
    usernameInput: string,
    passwordInput: string
  ): Promise<{ success: boolean; user?: UserProfile; error?: string }> {
    const cleanUsername = usernameInput.trim().replace(/^@+/, '').toLowerCase();
    if (!cleanUsername || !passwordInput) {
      return { success: false, error: 'Please enter both username/email and password.' };
    }

    const users = this.getUsers();
    const target = users.find(
      u =>
        u.username.trim().toLowerCase() === cleanUsername ||
        (u.email && u.email.trim().toLowerCase() === cleanUsername)
    );
    if (!target) {
      return { success: false, error: 'Invalid username/email or password.' };
    }
    if (target.isActive === false) {
      return { success: false, error: 'This account is currently inactive. Contact General Manager or Marketing.' };
    }
    if (!target.passwordHash) {
      return {
        success: false,
        error: `No password has been set for ${target.username} yet. An authorized manager must set a password in Roles & Accounts first.`,
      };
    }

    const matches = await verifyPassword(passwordInput, target.passwordHash);
    if (!matches) {
      this.addAuditLog(
        'Failed Sign-In Attempt',
        `Rejected invalid password attempt for ${target.username}.`,
        'Security',
        target
      );
      return { success: false, error: 'Invalid username/email or password.' };
    }

    return { success: true, user: target };
  }

  static assignUserRole(
    userId: string,
    roleId: string,
    actor: UserProfile
  ): { success: boolean; user?: UserProfile; error?: string } {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can assign roles.' };
    }
    const users = this.getUsers();
    const target = users.find(u => u.id === userId);
    if (!target) {
      return { success: false, error: 'Staff account not found.' };
    }
    const roleDef = this.getRoles().find(r => r.id === roleId);
    if (!roleDef) {
      return { success: false, error: 'Selected role was not found.' };
    }

    if (
      target.id === actor.id &&
      ((roleDef.baseRole !== 'general_manager' && roleDef.baseRole !== 'marketing_executive') ||
        !roleDef.permissions.canManageUsers)
    ) {
      return { success: false, error: 'Switch to another admin account before changing your own active role to a non-manager role.' };
    }

    const willRemainManager =
      target.isActive !== false &&
      (roleDef.baseRole === 'general_manager' || roleDef.baseRole === 'marketing_executive') &&
      Boolean(roleDef.permissions.canManageUsers);

    if (!willRemainManager && this.countOtherActiveManagers(users, target.id) === 0) {
      return { success: false, error: 'At least one active General Manager or Marketing Executive with user-management access must remain.' };
    }

    const updatedUser = this.normalizeUserProfile({
      ...target,
      role: roleDef.baseRole,
      customRoleId: roleDef.id,
      customRoleName: roleDef.name,
      permissions: { ...roleDef.permissions },
      updatedAt: new Date().toISOString(),
    });

    const nextUsers = users.map(u => (u.id === userId ? updatedUser : u));
    this.setUsers(nextUsers);
    this.runCloudSync(pushStaffUserToCloud(updatedUser));

    const activeUser = this.getActiveUser();
    if (activeUser.id === updatedUser.id) {
      this.setActiveUser(updatedUser);
    }

    this.addAuditLog(
      'Assigned Staff Role',
      `Assigned role "${roleDef.name}" (${roleDef.baseRole.replace(/_/g, ' ')}) to ${updatedUser.name} by ${actor.name}.`,
      'Security',
      actor
    );

    return { success: true, user: updatedUser };
  }

  static toggleUserActiveStatus(
    userId: string,
    isActive: boolean,
    actor: UserProfile
  ): { success: boolean; error?: string } {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can manage account status.' };
    }
    const users = this.getUsers();
    const target = users.find(u => u.id === userId);
    if (!target) {
      return { success: false, error: 'Account not found.' };
    }
    if (!isActive && target.id === actor.id) {
      return { success: false, error: 'You cannot deactivate your own active session.' };
    }
    if (!isActive && this.countOtherActiveManagers(users, target.id) === 0) {
      return { success: false, error: 'Cannot deactivate the last active GM/Marketing account manager.' };
    }

    const updated = users.map(u => {
      if (u.id === userId) {
        const nextUser = this.normalizeUserProfile({ ...u, isActive, updatedAt: new Date().toISOString() });
        this.runCloudSync(pushStaffUserToCloud(nextUser));
        return nextUser;
      }
      return u;
    });
    this.setUsers(updated);

    this.addAuditLog(
      isActive ? 'Reactivated Staff Account' : 'Deactivated Staff Account',
      `${isActive ? 'Reactivated' : 'Deactivated'} staff account "${target.name}" (@${target.username}) by ${actor.name}.`,
      'Security',
      actor
    );
    return { success: true };
  }

  static deleteUserAccount(
    userId: string,
    actor: UserProfile
  ): { success: boolean; error?: string } {
    if (!this.canManageRolesAndAccounts(actor)) {
      return { success: false, error: 'Only General Manager or Marketing Executive can remove accounts.' };
    }
    const users = this.getUsers();
    const target = users.find(u => u.id === userId);
    if (!target) {
      return { success: false, error: 'Account not found.' };
    }
    if (target.id === actor.id) {
      return { success: false, error: 'You cannot remove your own currently signed-in account.' };
    }
    if (this.countOtherActiveManagers(users, target.id) === 0) {
      return { success: false, error: 'Cannot remove the last active GM/Marketing account manager.' };
    }

    this.setUsers(users.filter(u => u.id !== userId));
    const deletedIds = Array.from(new Set([...loadFromStorage<string[]>(STORAGE_KEYS.DELETED_USER_IDS, []), userId]));
    saveToStorage(STORAGE_KEYS.DELETED_USER_IDS, deletedIds);
    this.recordDeletionTombstone('staffUsers', userId, actor.name);
    this.runCloudSync(deleteStaffUserFromCloud(userId));

    this.addAuditLog(
      'Removed Staff Account',
      `Removed staff account "${target.name}" (@${target.username}) by ${actor.name}.`,
      'Security',
      actor
    );
    return { success: true };
  }

  static clearLegacyActiveUserSession(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER);
      }
    } catch {
      // Ignore storage cleanup issues
    }
  }

  static getAuthenticatedUser(): UserProfile | null {
    if (!this.sessionUser) return null;
    const users = this.getUsers();
    const matched = users.find(u => u.id === this.sessionUser?.id && u.isActive !== false);
    this.sessionUser = matched || null;
    return this.sessionUser;
  }

  static getActiveUser(): UserProfile {
    const authed = this.getAuthenticatedUser();
    if (authed) return authed;
    return {
      id: 'sys_unauthenticated',
      name: 'Crystal Plaza Staff',
      username: 'staff',
      role: 'fnb_supervisor',
      title: 'Staff Session',
      avatar: '',
      permissions: INITIAL_USERS[2].permissions,
    };
  }

  static setActiveUser(user: UserProfile | null): void {
    this.clearLegacyActiveUserSession();
    this.sessionUser = user ? this.normalizeUserProfile(user) : null;
  }

  static clearActiveUser(): void {
    this.clearLegacyActiveUserSession();
    this.sessionUser = null;
  }

  static getHalls(): BanquetHall[] {
    const loaded = loadFromStorage<BanquetHall[]>(STORAGE_KEYS.HALLS, INITIAL_HALLS);
    const validIds = new Set(INITIAL_HALLS.map(h => h.id));
    const isAlreadyMigrated =
      Array.isArray(loaded) &&
      loaded.length === INITIAL_HALLS.length &&
      loaded.every(h => validIds.has(h.id) && (h.branch === 'CPH1' || h.branch === 'CPH2')) &&
      loaded[0]?.name === INITIAL_HALLS[0].name &&
      loaded[0]?.capacityMin === INITIAL_HALLS[0].capacityMin &&
      loaded[0]?.capacityMax === INITIAL_HALLS[0].capacityMax &&
      loaded[1]?.name === INITIAL_HALLS[1].name &&
      loaded[1]?.capacityMin === INITIAL_HALLS[1].capacityMin &&
      loaded[1]?.capacityMax === INITIAL_HALLS[1].capacityMax;

    if (!isAlreadyMigrated) {
      saveToStorage(STORAGE_KEYS.HALLS, INITIAL_HALLS);
      return INITIAL_HALLS;
    }
    return loaded;
  }

  static setHalls(halls: BanquetHall[]): void {
    saveToStorage(STORAGE_KEYS.HALLS, halls);
  }

  static getIngredients(): RawIngredient[] {
    const deletedIds = this.getDeletedIdSet('ingredients');
    let hasStored = false;
    try {
      hasStored = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.INGREDIENTS));
    } catch {
      hasStored = false;
    }
    const raw = hasStored
      ? loadFromStorage<RawIngredient[]>(STORAGE_KEYS.INGREDIENTS, [])
      : INITIAL_INGREDIENTS;
    const list = raw.filter(i => i && typeof i.id === 'string' && !deletedIds.has(i.id));
    if (!hasStored) {
      saveToStorage(STORAGE_KEYS.INGREDIENTS, list);
    }
    // Ensure every ingredient has packaging breakdown fields populated
    const initialMap = new Map(INITIAL_INGREDIENTS.map(i => [i.id, i]));
    return list.map(item => {
      const init = initialMap.get(item.id);
      return {
        ...init,
        ...item,
        packagingUnit: item.packagingUnit || init?.packagingUnit || 'Pack',
        subUnitName: item.subUnitName || init?.subUnitName || item.unit || 'units',
        subUnitsPerPackage: item.subUnitsPerPackage || init?.subUnitsPerPackage || 1,
        stockSubUnits: item.stockSubUnits !== undefined 
          ? item.stockSubUnits 
          : (init?.stockSubUnits !== undefined 
              ? init.stockSubUnits 
              : Math.round(item.stockQuantity * (init?.subUnitsPerPackage || 1))),
        packageCostAED: item.packageCostAED || init?.packageCostAED || item.costPerUnit,
        subUnitCostAED: item.subUnitCostAED || init?.subUnitCostAED || (item.costPerUnit / (init?.subUnitsPerPackage || 1)),
        reorderSubUnits: item.reorderSubUnits !== undefined ? item.reorderSubUnits : (init?.reorderSubUnits || item.reorderLevel),
        storageLocation: item.storageLocation || init?.storageLocation || 'Main Kitchen Storage',
      };
    });
  }

  static setIngredients(ingredients: RawIngredient[]): void {
    saveToStorage(STORAGE_KEYS.INGREDIENTS, ingredients);
  }

  static saveIngredientRecord(ingredient: RawIngredient): void {
    this.removeDeletionTombstone('ingredients', ingredient.id);
    const stamped: RawIngredient = { ...ingredient, updatedAt: new Date().toISOString() };
    const current = this.getIngredients();
    const exists = current.some(i => i.id === stamped.id);
    const updated = exists ? current.map(i => (i.id === stamped.id ? stamped : i)) : [...current, stamped];
    this.setIngredients(updated);
    this.runCloudSync(pushIngredientToCloud(stamped));
  }

  static deleteIngredientRecord(ingredientId: string, actor?: UserProfile): void {
    this.recordDeletionTombstone('ingredients', ingredientId, actor?.name);
    const current = this.getIngredients().filter(i => i.id !== ingredientId);
    this.setIngredients(current);
    this.runCloudSync(deleteIngredientFromCloud(ingredientId));
  }

  static getStockMovements(): KitchenStockMovement[] {
    return loadFromStorage(STORAGE_KEYS.STOCK_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
  }

  static addStockMovement(movement: KitchenStockMovement): void {
    const current = this.getStockMovements();
    const updated = [movement, ...current].slice(0, 500); // keep last 500
    saveToStorage(STORAGE_KEYS.STOCK_MOVEMENTS, updated);
  }

  static deductKitchenStock(
    ingredientId: string, 
    subUnitsToDeduct: number, 
    reason: string, 
    performedBy: string
  ): { success: boolean; remainingSubUnits: number; remainingCartons: number; message: string } {
    const ingredients = this.getIngredients();
    const target = ingredients.find(i => i.id === ingredientId);
    if (!target) {
      return { success: false, remainingSubUnits: 0, remainingCartons: 0, message: 'Ingredient not found.' };
    }

    const currentSubUnits = target.stockSubUnits !== undefined ? target.stockSubUnits : target.stockQuantity;
    const newSubUnits = Math.max(0, parseFloat((currentSubUnits - subUnitsToDeduct).toFixed(2)));
    const perPack = target.subUnitsPerPackage || 1;
    const newCartons = parseFloat((newSubUnits / perPack).toFixed(2));

    const nowIso = new Date().toISOString();
    let updatedIngredient: RawIngredient | undefined;
    const updatedIngredients = ingredients.map(i => {
      if (i.id === ingredientId) {
        updatedIngredient = {
          ...i,
          stockSubUnits: newSubUnits,
          stockQuantity: newCartons,
          updatedAt: nowIso,
        };
        return updatedIngredient;
      }
      return i;
    });

    this.setIngredients(updatedIngredients);
    if (updatedIngredient) {
      this.runCloudSync(pushIngredientToCloud(updatedIngredient));
    }

    // Record movement
    const movement: KitchenStockMovement = {
      id: `mov_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      ingredientId: target.id,
      ingredientName: target.name,
      type: reason.toLowerCase().includes('room service') ? 'room_service_prep' : 'party_buffet_deduction',
      quantityChanged: -subUnitsToDeduct,
      packagesEquivalent: `-${subUnitsToDeduct} ${target.subUnitName || 'units'} (-${(subUnitsToDeduct / perPack).toFixed(2)} ${target.packagingUnit || 'packs'})`,
      remainingSubUnits: newSubUnits,
      reasonOrReference: reason,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      performedBy,
    };
    this.addStockMovement(movement);

    return {
      success: true,
      remainingSubUnits: newSubUnits,
      remainingCartons: newCartons,
      message: `Successfully deducted ${subUnitsToDeduct} ${target.subUnitName || 'units'}. Remaining: ${newSubUnits} ${target.subUnitName || 'units'} (${newCartons} ${target.packagingUnit || 'packs'}).`
    };
  }

  static addKitchenStock(
    ingredientId: string,
    subUnitsToAdd: number,
    packageCount: number,
    costPerPackage: number,
    supplier: string,
    batchNumber: string,
    invoiceRef: string,
    performedBy: string
  ): void {
    const ingredients = this.getIngredients();
    const nowIso = new Date().toISOString();
    let updatedIngredient: RawIngredient | undefined;
    const updated = ingredients.map(i => {
      if (i.id === ingredientId) {
        const perPack = i.subUnitsPerPackage || 1;
        const currentSubUnits = i.stockSubUnits !== undefined ? i.stockSubUnits : i.stockQuantity * perPack;
        const newSubUnits = currentSubUnits + subUnitsToAdd;
        const newCartons = parseFloat((newSubUnits / perPack).toFixed(2));
        updatedIngredient = {
          ...i,
          stockSubUnits: newSubUnits,
          stockQuantity: newCartons,
          packageCostAED: costPerPackage > 0 ? costPerPackage : i.packageCostAED,
          costPerUnit: costPerPackage > 0 ? costPerPackage : i.costPerUnit,
          subUnitCostAED: costPerPackage > 0 ? parseFloat((costPerPackage / perPack).toFixed(2)) : i.subUnitCostAED,
          supplier: supplier || i.supplier,
          batchNumber: batchNumber || i.batchNumber,
          lastPurchaseDate: nowIso.substring(0, 10),
          updatedAt: nowIso,
        };
        return updatedIngredient;
      }
      return i;
    });

    this.setIngredients(updated);
    if (updatedIngredient) {
      this.runCloudSync(pushIngredientToCloud(updatedIngredient));
    }

    const target = ingredients.find(i => i.id === ingredientId);
    if (target) {
      this.addStockMovement({
        id: `mov_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        ingredientId: target.id,
        ingredientName: target.name,
        type: 'purchase_receipt',
        quantityChanged: subUnitsToAdd,
        packagesEquivalent: `+${packageCount} ${target.packagingUnit || 'packs'} (+${subUnitsToAdd} ${target.subUnitName || 'units'})`,
        remainingSubUnits: (target.stockSubUnits || 0) + subUnitsToAdd,
        reasonOrReference: `Purchase Invoice: ${invoiceRef || 'Manual Delivery Batch'} (${supplier || target.supplier})`,
        timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
        performedBy,
      });
    }
  }

  static getRoomServiceDishes(): RoomServiceDish[] {
    return loadFromStorage(STORAGE_KEYS.ROOM_SERVICE_DISHES, INITIAL_ROOM_SERVICE_DISHES);
  }

  static saveRoomServiceDish(dish: RoomServiceDish): void {
    const current = this.getRoomServiceDishes();
    const exists = current.some(d => d.id === dish.id);
    const updated = exists ? current.map(d => d.id === dish.id ? dish : d) : [...current, dish];
    saveToStorage(STORAGE_KEYS.ROOM_SERVICE_DISHES, updated);
  }

  static deleteRoomServiceDish(dishId: string): void {
    const current = this.getRoomServiceDishes();
    const updated = current.filter(d => d.id !== dishId);
    saveToStorage(STORAGE_KEYS.ROOM_SERVICE_DISHES, updated);
  }

  static getRecipes(): RecipeMenuItem[] {
    const deletedIds = this.getDeletedIdSet('recipes');
    let hasStored = false;
    try {
      hasStored = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.RECIPES));
    } catch {
      hasStored = false;
    }
    const raw = hasStored
      ? loadFromStorage<RecipeMenuItem[]>(STORAGE_KEYS.RECIPES, [])
      : INITIAL_RECIPES;
    const filtered = raw.filter(r => r && typeof r.id === 'string' && !deletedIds.has(r.id));
    if (!hasStored) {
      saveToStorage(STORAGE_KEYS.RECIPES, filtered);
    }
    return filtered;
  }

  static setRecipes(recipes: RecipeMenuItem[]): void {
    saveToStorage(STORAGE_KEYS.RECIPES, recipes);
  }

  static saveRecipeRecord(recipe: RecipeMenuItem): void {
    this.removeDeletionTombstone('recipes', recipe.id);
    const stamped: RecipeMenuItem = { ...recipe, updatedAt: new Date().toISOString() };
    const current = this.getRecipes();
    const exists = current.some(r => r.id === stamped.id);
    const updated = exists ? current.map(r => (r.id === stamped.id ? stamped : r)) : [stamped, ...current];
    this.setRecipes(updated);
    this.runCloudSync(pushRecipeToCloud(stamped));
  }

  static deleteRecipeRecord(recipeId: string, actor?: UserProfile): void {
    this.recordDeletionTombstone('recipes', recipeId, actor?.name);
    const current = this.getRecipes().filter(r => r.id !== recipeId);
    this.setRecipes(current);
    this.runCloudSync(deleteRecipeFromCloud(recipeId));
  }

  static getPackages(): BanquetPackage[] {
    return loadFromStorage(STORAGE_KEYS.PACKAGES, INITIAL_PACKAGES);
  }

  static setPackages(packages: BanquetPackage[]): void {
    saveToStorage(STORAGE_KEYS.PACKAGES, packages);
  }

  private static ensureCph1ActualsSynced(): void {
    try {
      if (localStorage.getItem(STORAGE_KEYS.CPH1_ACTUALS_SYNC) === '1') return;

      // NON-DESTRUCTIVE SEEDING: Only add verified 2025-2026 actuals that are not yet stored and not deleted.
      // Never strip or overwrite any user-entered reports or bookings!
      const deletedReports = this.getDeletedIdSet('marketingReports');
      const verifiedActuals = INITIAL_MARKETING_REPORTS.filter(
        r => r.monthKey >= '2025-01' && r.monthKey <= '2026-08' && !deletedReports.has(r.id)
      );
      const rawReports = localStorage.getItem(STORAGE_KEYS.MARKETING_REPORTS);
      if (rawReports) {
        const parsed = JSON.parse(rawReports);
        if (Array.isArray(parsed)) {
          const existingMap = new Map<string, MetaAdMonthlyReport>();
          parsed.forEach((r: MetaAdMonthlyReport) => {
            if (r && typeof r === 'object' && typeof r.monthKey === 'string' && !deletedReports.has(r.id)) {
              existingMap.set(r.monthKey, r);
            }
          });
          verifiedActuals.forEach(v => {
            if (!existingMap.has(v.monthKey)) {
              existingMap.set(v.monthKey, v);
            }
          });
          const mergedReports = Array.from(existingMap.values()).sort((a, b) =>
            (b.monthKey || '').localeCompare(a.monthKey || '')
          );
          saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, mergedReports);
        }
      } else {
        saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, verifiedActuals);
      }

      localStorage.setItem(STORAGE_KEYS.CPH1_ACTUALS_SYNC, '1');
    } catch {
      // Safe fallback if localStorage unavailable
    }
  }

  static getBookings(): BookingEvent[] {
    this.ensureCph1ActualsSynced();
    const { todayStr } = getLiveTodayInfo();
    const deletedBookingIds = this.getDeletedIdSet('bookings');
    let hasStoredBookings = false;
    try {
      hasStoredBookings = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.BOOKINGS));
    } catch {
      hasStoredBookings = false;
    }

    const loaded = loadFromStorage<BookingEvent[]>(STORAGE_KEYS.BOOKINGS, hasStoredBookings ? [] : INITIAL_BOOKINGS)
      .filter((b): b is BookingEvent => Boolean(b && typeof b === 'object' && typeof b.id === 'string' && !deletedBookingIds.has(b.id)));

    let merged = hasStoredBookings
      ? [...loaded]
      : [...loaded, ...INITIAL_BOOKINGS.filter(b => !deletedBookingIds.has(b.id) && !loaded.some(lb => lb.id === b.id))];
    
    const now = new Date();

    // Ensure financial calculations, payment tracking, and locks are fully populated
    merged = merged.map((b, idx) => {
      const initMatch = INITIAL_BOOKINGS.find(ib => ib.id === b.id);
      const normalizedBranch: 'CPH1' | 'CPH2' = b.branch === 'CPH2' ? 'CPH2' : 'CPH1';
      const safeEventDate = typeof b.eventDate === 'string' && b.eventDate.trim()
        ? b.eventDate
        : (typeof b.bookingDate === 'string' && b.bookingDate.trim() ? b.bookingDate : todayStr);
      const safeBookingNumber = typeof b.bookingNumber === 'string' && b.bookingNumber.trim()
        ? b.bookingNumber
        : `CPH-BK-${idx + 1}`;
      let updatedBooking: BookingEvent = {
        ...b,
        branch: normalizedBranch,
        bookingNumber: safeBookingNumber,
        eventDate: safeEventDate,
        clientName: typeof b.clientName === 'string' && b.clientName.trim() ? b.clientName : 'Guest',
        hallName: typeof b.hallName === 'string' && b.hallName.trim() ? b.hallName : 'First Floor Big Hall',
        guestCount: Number(b.guestCount) || 0,
      };

      if (initMatch && initMatch.chefPartyEntries && (!b.chefPartyEntries || b.chefPartyEntries.length === 0)) {
        updatedBooking = {
          ...updatedBooking,
          costingMethod: initMatch.costingMethod || 'party_batch',
          costingStatus: initMatch.costingStatus || 'costed_by_arun',
          chefPartyEntries: initMatch.chefPartyEntries,
          chefForwardedAt: initMatch.chefForwardedAt,
          arunApprovedAt: initMatch.arunApprovedAt,
          arunAccountsNotes: initMatch.arunAccountsNotes,
        };
      }

      // Sync forwarded_to_accounts if initial booking was marked as chef approved awaiting Accounts (only if event date has arrived)
      if (
        initMatch &&
        initMatch.costingStatus === 'forwarded_to_accounts' &&
        updatedBooking.costingStatus !== 'costed_by_arun' &&
        updatedBooking.costingStatus !== 'approved' &&
        (!updatedBooking.eventDate || updatedBooking.eventDate <= todayStr)
      ) {
        updatedBooking.costingStatus = 'forwarded_to_accounts';
        updatedBooking.chefApproved = true;
        updatedBooking.chefApprovedAt = initMatch.chefApprovedAt || updatedBooking.chefApprovedAt || '2026-10-08T14:30:00Z';
        updatedBooking.chefApprovedBy = initMatch.chefApprovedBy || 'Executive Chef';
        updatedBooking.chefStampSerial = initMatch.chefStampSerial || updatedBooking.chefStampSerial;
        updatedBooking.partyEnded = true;
      }

      // Seed payments array if missing but depositPaid exists
      if ((!updatedBooking.payments || updatedBooking.payments.length === 0) && (updatedBooking.depositPaid && updatedBooking.depositPaid > 0)) {
        updatedBooking.payments = [
          {
            id: `pay_init_${updatedBooking.id}`,
            bookingId: updatedBooking.id,
            date: updatedBooking.bookingDate || new Date().toISOString().substring(0, 10),
            amount: updatedBooking.depositPaid,
            paymentType: 'advance',
            paymentMode: (updatedBooking.advancePaymentMode as any) || 'Cash',
            receiptNumber: `CPH-RCP-${updatedBooking.bookingNumber.replace(/[^0-9]/g, '')}-01`,
            receivedBy: updatedBooking.fnbRepresentative || 'F&B Supervisor',
            notes: 'Advance booking deposit received at confirmation',
            createdAt: updatedBooking.createdAt || new Date().toISOString(),
          }
        ];
      }

      // Normalize legacy auto-injected tax/fee defaults that were never billed on client agreement
      if (
        updatedBooking.taxPercent === 5 &&
        updatedBooking.serviceChargePercent === 10 &&
        (updatedBooking.municipalityFeePercent === 10 || updatedBooking.municipalityFeePercent === undefined)
      ) {
        updatedBooking.taxPercent = 0;
        updatedBooking.serviceChargePercent = 0;
        updatedBooking.municipalityFeePercent = 0;
      }

      // Sync Hall Fixed Costing (50 AED/hr) when bookingHours is present
      if (updatedBooking.bookingHours && updatedBooking.bookingHours > 0) {
        const rate = updatedBooking.hallCostPerHour && updatedBooking.hallCostPerHour > 0
          ? updatedBooking.hallCostPerHour
          : HALL_FIXED_COST_PER_HOUR;
        updatedBooking.hallCostPerHour = rate;
        updatedBooking.hallDirectCost = calculateHallFixedCost(updatedBooking.bookingHours, updatedBooking.hallDirectCost, rate);
      }

      // Compute exact Total Bill, Advance & Balance to Pay consistently
      const summary = getBookingPaymentSummary(updatedBooking);
      updatedBooking.totalBillPayable = summary.totalBill;
      updatedBooking.depositPaid = summary.totalPaid;
      updatedBooking.balanceToPay = summary.balanceToPay;
      if (summary.isBalanceSettled && !updatedBooking.finalPaymentConfirmed) {
        updatedBooking.finalPaymentConfirmed = true;
      }

      // Hall-Only parties skip Chef completely and go directly to Accounts after completion for fixed + additional costing
      if (!updatedBooking.hasFoodFromHotel) {
        if (updatedBooking.costingStatus === 'party_ended_pending_chef' || updatedBooking.costingStatus === 'forwarded_to_accounts') {
          updatedBooking.costingStatus = 'not_started';
        }
        if (
          updatedBooking.status !== 'cancelled' &&
          updatedBooking.partyEnded &&
          (!updatedBooking.eventDate || updatedBooking.eventDate <= todayStr) &&
          !updatedBooking.arunCostedAt &&
          updatedBooking.costingStatus !== 'costed_by_arun' &&
          updatedBooking.costingStatus !== 'approved'
        ) {
          updatedBooking.costingStatus = 'hall_only_pending_accounts';
        }
      }

      // Auto-lock if chef finished or accounts costed
      if ((updatedBooking.costingStatus === 'costed_by_arun' || updatedBooking.costingStatus === 'forwarded_to_accounts') && !updatedBooking.lockDetails) {
        updatedBooking.lockDetails = {
          isLocked: true,
          lockedAt: updatedBooking.arunCostedAt || updatedBooking.chefForwardedAt || new Date().toISOString(),
          lockedBy: updatedBooking.arunCostedBy || updatedBooking.chefApprovedBy || 'Executive System',
          lockStage: updatedBooking.costingStatus === 'costed_by_arun' ? 'accounts_costed' : 'chef_finished',
        };
      }

      // Check tentative hold expiry: if hold expired and no advance received, reopen date
      if (updatedBooking.isTentative && updatedBooking.tentativeHold?.holdExpiresAt && updatedBooking.status !== 'cancelled') {
        const expiresAt = new Date(updatedBooking.tentativeHold.holdExpiresAt);
        if (now > expiresAt && updatedBooking.depositPaid <= 0) {
          updatedBooking.status = 'cancelled';
          updatedBooking.cancellationReason = 'Tentative Hold Expired (No Advance Received within 48h)';
          updatedBooking.isTentative = false;
        }
      }

      // Strict Business Rule:
      // 1) A party whose registered eventDate has NOT arrived yet (> todayStr) cannot have ended or completed.
      // 2) A party cannot be 'completed' without explicit F&B confirmation (partyEnded === true).
      if (updatedBooking.status !== 'cancelled' && updatedBooking.eventDate && updatedBooking.eventDate > todayStr) {
        updatedBooking.partyEnded = false;
        updatedBooking.partyEndedAt = undefined;
        updatedBooking.partyEndedConfirmedBy = undefined;
        if (updatedBooking.status === 'completed') {
          updatedBooking.status = 'confirmed';
        }
        if (
          updatedBooking.costingStatus === 'party_ended_pending_chef' ||
          updatedBooking.costingStatus === 'forwarded_to_accounts' ||
          updatedBooking.costingStatus === 'hall_only_pending_accounts' ||
          updatedBooking.costingStatus === 'costed_by_arun' ||
          updatedBooking.costingStatus === 'approved'
        ) {
          updatedBooking.costingStatus = 'not_started';
          updatedBooking.postingReportGenerated = false;
          updatedBooking.chefApproved = false;
          updatedBooking.chefApprovedAt = undefined;
          updatedBooking.arunCostedAt = undefined;
          updatedBooking.lockDetails = undefined;
        }
      } else if (updatedBooking.status === 'completed' && !updatedBooking.partyEnded) {
        updatedBooking.status = 'confirmed';
      }

      return updatedBooking;
    });

    saveToStorage(STORAGE_KEYS.BOOKINGS, merged);
    return merged;
  }

  static setBookings(bookings: BookingEvent[]): void {
    const { todayStr } = getLiveTodayInfo();
    const normalized = bookings.map(b => {
      const isFutureEvent = Boolean(b.status !== 'cancelled' && b.eventDate && b.eventDate > todayStr);
      const normalizedPartyEnded = isFutureEvent ? false : Boolean(b.partyEnded);
      const normalizedStatus =
        isFutureEvent && b.status === 'completed'
          ? 'confirmed'
          : b.status === 'completed' && !normalizedPartyEnded
          ? 'confirmed'
          : b.status;

      const resolvedHallRate = b.hallCostPerHour && b.hallCostPerHour > 0 ? b.hallCostPerHour : HALL_FIXED_COST_PER_HOUR;
      const resolvedHallDirectCost = b.bookingHours && b.bookingHours > 0
        ? calculateHallFixedCost(b.bookingHours, b.hallDirectCost, resolvedHallRate)
        : b.hallDirectCost;

      const resolvedCostingStatus =
        !b.hasFoodFromHotel &&
        normalizedPartyEnded &&
        normalizedStatus !== 'cancelled' &&
        !b.arunCostedAt &&
        b.costingStatus !== 'costed_by_arun' &&
        b.costingStatus !== 'approved'
          ? 'hall_only_pending_accounts'
          : b.costingStatus;

      const sanitized: BookingEvent = {
        ...b,
        costingStatus: resolvedCostingStatus,
        hallCostPerHour: b.bookingHours && b.bookingHours > 0 ? resolvedHallRate : b.hallCostPerHour,
        hallDirectCost: resolvedHallDirectCost,
        status: normalizedStatus,
        partyEnded: normalizedPartyEnded,
        partyEndedAt: normalizedPartyEnded ? b.partyEndedAt : undefined,
        partyEndedConfirmedBy: normalizedPartyEnded ? b.partyEndedConfirmedBy : undefined,
      };
      const summary = getBookingPaymentSummary(sanitized);
      return {
        ...sanitized,
        totalBillPayable: summary.totalBill,
        depositPaid: summary.totalPaid,
        balanceToPay: summary.balanceToPay,
        finalPaymentConfirmed: Boolean(sanitized.finalPaymentConfirmed) || (summary.totalBill > 0 && summary.balanceToPay <= 0.01),
      };
    });
    saveToStorage(STORAGE_KEYS.BOOKINGS, normalized);
  }

  static saveBookingRecord(booking: BookingEvent): BookingEvent[] {
    this.removeDeletionTombstone('bookings', booking.id);
    const stamped: BookingEvent = {
      ...booking,
      updatedAt: new Date().toISOString(),
    };
    const current = this.getBookings();
    const exists = current.some(b => b.id === stamped.id);
    const next = exists ? current.map(b => (b.id === stamped.id ? stamped : b)) : [stamped, ...current];
    this.setBookings(next);
    const refreshedList = this.getBookings();
    const saved = refreshedList.find(b => b.id === stamped.id) || stamped;
    this.runCloudSync(pushBookingToCloud(saved));
    return refreshedList;
  }

  static deleteBookingRecord(bookingId: string, actor?: UserProfile): BookingEvent[] {
    this.recordDeletionTombstone('bookings', bookingId, actor?.name);
    const next = this.getBookings().filter(b => b.id !== bookingId);
    this.setBookings(next);
    this.runCloudSync(deleteBookingFromCloud(bookingId));
    return next;
  }

  // Check if a date + hall is already booked (One party per hall per date rule)
  static checkDateConflict(
    eventDate: string, 
    excludeBookingId?: string, 
    hallId?: string, 
    isMultiHall: boolean = true
  ): { hasConflict: boolean; conflictBooking?: BookingEvent } {
    const all = this.getBookings();
    const conflict = all.find(b => {
      if (b.status === 'cancelled') return false;
      if (excludeBookingId && b.id === excludeBookingId) return false;
      if (b.eventDate !== eventDate) return false;
      if (isMultiHall && hallId && b.hallId !== hallId) return false;
      return true;
    });

    return {
      hasConflict: Boolean(conflict),
      conflictBooking: conflict,
    };
  }

  // Add Payment with payment tracking
  static addPayment(
    bookingId: string, 
    payment: Omit<PaymentRecord, 'id' | 'bookingId' | 'receiptNumber' | 'createdAt'>,
    user?: UserProfile
  ): PaymentRecord {
    const bookings = this.getBookings();
    const target = bookings.find(b => b.id === bookingId);
    if (!target) throw new Error('Booking not found');

    const receiptNumber = `CPH-RCP-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const newRecord: PaymentRecord = {
      ...payment,
      id: `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      bookingId,
      receiptNumber,
      createdAt: new Date().toISOString(),
    };

    const currentPayments = target.payments || [];
    const updatedPayments = [...currentPayments, newRecord];
    const preFp = getFunctionProspectusFinancials(target);
    const shouldFreezeFp = payment.paymentType === 'balance' || Boolean(target.partyEnded) || Boolean(target.finalPaymentConfirmed);

    const nowIso = new Date().toISOString();
    const updatedBookings = bookings.map(b => {
      if (b.id === bookingId) {
        const nextBooking: BookingEvent = {
          ...b,
          payments: updatedPayments,
          fpPrePartyTotalBill: b.fpPrePartyTotalBill ?? (shouldFreezeFp ? preFp.fpTotalBill : undefined),
          fpPrePartyAdvancePaid: b.fpPrePartyAdvancePaid ?? (shouldFreezeFp ? preFp.fpAdvancePaid : undefined),
          fpPrePartyAdvanceMode: b.fpPrePartyAdvanceMode ?? (shouldFreezeFp ? (preFp.fpAdvanceMode || undefined) : undefined),
          isTentative: false, // Advance received confirms tentative hold
          updatedAt: nowIso,
        };
        const nextSummary = getBookingPaymentSummary(nextBooking);
        return {
          ...nextBooking,
          depositPaid: nextSummary.totalPaid,
          totalBillPayable: nextSummary.totalBill,
          balanceToPay: nextSummary.balanceToPay,
          finalPaymentConfirmed: nextSummary.isBalanceSettled,
        };
      }
      return b;
    });

    this.setBookings(updatedBookings);
    const syncedPaymentBooking = this.getBookings().find(b => b.id === bookingId);
    if (syncedPaymentBooking) {
      this.runCloudSync(pushBookingToCloud(syncedPaymentBooking));
    }
    this.addAuditLog(
      'Recorded Client Payment',
      `Payment of ${newRecord.amount} AED (${newRecord.paymentType.toUpperCase()} via ${newRecord.paymentMode}) recorded for ${target.bookingNumber} (${target.clientName}). Receipt #${receiptNumber}.`,
      'Invoice',
      user
    );

    this.addNotification({
      title: 'Payment Received',
      message: `${newRecord.amount} AED payment recorded for ${target.clientName} (${target.bookingNumber}) via ${newRecord.paymentMode}. Receipt #${receiptNumber}.`,
      type: 'payment_received',
      targetRoles: 'all',
      bookingId,
    });

    return newRecord;
  }

  // Cancel booking with mandatory reason & policy
  static cancelBookingWithPolicy(
    bookingId: string,
    policy: CancellationPolicyDetails,
    user?: UserProfile
  ): BookingEvent {
    const bookings = this.getBookings();
    const target = bookings.find(b => b.id === bookingId);
    if (!target) throw new Error('Booking not found');
    if (target.status === 'completed' || target.partyEnded || isPartyConfirmedEnded(target)) {
      throw new Error('Completed banquet bookings cannot be cancelled.');
    }

    const nowIso = new Date().toISOString();
    const updated: BookingEvent = {
      ...target,
      status: 'cancelled',
      cancellationReason: policy.reason,
      cancellationPolicy: policy,
      cancelledAt: nowIso,
      cancelledBy: user?.name || policy.cancelledBy || 'F&B Supervisor',
      isTentative: false,
      updatedAt: nowIso,
    };

    const nextBookings = bookings.map(b => b.id === bookingId ? updated : b);
    this.setBookings(nextBookings);
    this.runCloudSync(pushBookingToCloud(updated));

    this.addAuditLog(
      'Cancelled Banquet Booking',
      `Booking ${target.bookingNumber} on ${target.eventDate} was cancelled by ${user?.name || policy.cancelledBy}. Reason: "${policy.reason}". Policy: ${policy.advanceAction} (${policy.refundAmount} AED). Date is now freed.`,
      'Booking',
      user
    );

    this.addNotification({
      title: 'Banquet Cancelled & Date Freed',
      message: `Banquet on ${target.eventDate} for ${target.clientName} cancelled by ${user?.name || policy.cancelledBy}. Reason: "${policy.reason}". Date is now free for booking.`,
      type: 'cancellation',
      targetRoles: 'all',
      bookingId,
    });

    return updated;
  }

  // Booking Lock: Request & GM Approve
  static requestUnlock(bookingId: string, reason: string, user?: UserProfile): void {
    const bookings = this.getBookings();
    const nowIso = new Date().toISOString();
    const updated = bookings.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          updatedAt: nowIso,
          lockDetails: {
            ...(b.lockDetails || { isLocked: true }),
            unlockRequested: true,
            unlockRequestReason: reason,
            unlockRequestedBy: user?.name || 'Staff',
            unlockRequestedAt: nowIso,
          }
        };
      }
      return b;
    });
    this.setBookings(updated);
    const unlockedReq = updated.find(b => b.id === bookingId);
    if (unlockedReq) this.runCloudSync(pushBookingToCloud(unlockedReq));

    const target = bookings.find(b => b.id === bookingId);
    this.addAuditLog(
      'Unlock Requested for Booking',
      `${user?.name} requested unlock for ${target?.bookingNumber || bookingId}. Reason: "${reason}"`,
      'Booking',
      user
    );

    this.addNotification({
      title: 'Record Unlock Requested',
      message: `Unlock requested for ${target?.clientName || 'Booking'} (${target?.bookingNumber}) by ${user?.name}. Reason: "${reason}". Requires GM approval.`,
      type: 'unlock_requested',
      targetRoles: ['general_manager'],
      bookingId,
    });
  }

  static approveUnlock(bookingId: string, gmUser?: UserProfile): void {
    const bookings = this.getBookings();
    const nowIso = new Date().toISOString();
    const updated = bookings.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          updatedAt: nowIso,
          lockDetails: {
            isLocked: false,
            unlockApprovedBy: gmUser?.name || 'Abhishek Kumar (GM)',
            unlockApprovedAt: nowIso,
          }
        };
      }
      return b;
    });
    this.setBookings(updated);
    const unlockedApp = updated.find(b => b.id === bookingId);
    if (unlockedApp) this.runCloudSync(pushBookingToCloud(unlockedApp));

    const target = bookings.find(b => b.id === bookingId);
    this.addAuditLog(
      'Booking Unlock Approved by GM',
      `General Manager ${gmUser?.name} approved unlock request for ${target?.bookingNumber}. Record is now temporarily unlocked for revision.`,
      'Booking',
      gmUser
    );

    this.addNotification({
      title: 'Record Unlock Approved',
      message: `General Manager approved unlock for ${target?.clientName} (${target?.bookingNumber}). Record is now unlocked for updates.`,
      type: 'new_booking',
      targetRoles: 'all',
      bookingId,
    });
  }

  // Notifications Storage
  static getNotifications(): NotificationItem[] {
    const defaults: NotificationItem[] = [
      {
        id: 'notif_init_1',
        timestamp: '2026-10-14 09:00',
        title: 'Banquet Scheduled: Mr. Betsy',
        message: 'F&B Supervisor scheduled celebration party on Oct 14, 2026 (30 guests, First Floor Big Hall).',
        type: 'new_booking',
        targetRoles: 'all',
        bookingId: 'bk_betsy_301',
        isRead: false,
      },
      {
        id: 'notif_init_2',
        timestamp: '2026-10-14 10:15',
        title: 'Advance Payment Received',
        message: '1,500.00 AED advance received for Mr. Betsy via Cash. Receipt #CPH-RCP-2026-301-01.',
        type: 'payment_received',
        targetRoles: 'all',
        bookingId: 'bk_betsy_301',
        isRead: false,
      }
    ];
    const loaded = loadFromStorage(STORAGE_KEYS.NOTIFICATIONS, defaults)
      .filter((n): n is NotificationItem => Boolean(n && typeof n === 'object' && typeof n.id === 'string'))
      .map(n => ({ ...n, timestamp: typeof n.timestamp === 'string' ? n.timestamp : '' }));
    
    // Automatically guarantee notification exists for:
    // 1. F&B Supervisor: parties whose date has arrived/ended and are awaiting confirmation
    // 2. Executive Chef: parties ended by F&B Supervisor awaiting kitchen quantities
    // 3. Accounts: parties forwarded by Executive Chef awaiting purchasing prices
    try {
      const rawBookings = loadFromStorage<BookingEvent[]>(STORAGE_KEYS.BOOKINGS, INITIAL_BOOKINGS)
        .filter((b): b is BookingEvent => Boolean(b && typeof b === 'object' && typeof b.id === 'string'));
      const { todayStr } = getLiveTodayInfo();
      let updatedList = [...loaded];
      let hasNew = false;

      // 1. Prompt for F&B Supervisor (only once party eventDate has arrived/passed)
      const unconfirmedEnded = rawBookings.filter(b => 
        Boolean(b.eventDate) &&
        b.eventDate <= todayStr && 
        !b.partyEnded && 
        b.status !== 'cancelled'
      );
      unconfirmedEnded.forEach(pb => {
        const exists = updatedList.some(n => n.bookingId === pb.id && n.type === 'party_ended_confirm_prompt');
        if (!exists) {
          updatedList.unshift({
            id: `notif_confirm_ended_${pb.id}`,
            timestamp: `${pb.eventDate} 22:00`,
            title: `Party Ended? Confirm Conclusion: ${pb.clientName}`,
            message: pb.hasFoodFromHotel
              ? `The party date for ${pb.clientName} (${pb.bookingNumber}) on ${pb.eventDate} has concluded. Do you want to confirm the party has ended? Confirming will forward to Executive Chef.`
              : `The Hall-Only booking for ${pb.clientName} (${pb.bookingNumber}) on ${pb.eventDate} has concluded. Confirming completion routes directly to Accounts for Hall Fixed & Additional Costing.`,
            type: 'party_ended_confirm_prompt',
            targetRoles: ['fnb_supervisor', 'banquet_manager', 'general_manager'],
            bookingId: pb.id,
            isRead: false,
            actionRequired: 'confirm_party_ended',
          });
          hasNew = true;
        }
      });

      // 2. Executive Chef: parties ended by F&B Supervisor awaiting kitchen usage
      const pendingChefCostings = rawBookings.filter(b => 
        b.status !== 'cancelled' &&
        b.hasFoodFromHotel && 
        b.partyEnded && 
        (!b.chefApproved || b.costingStatus === 'party_ended_pending_chef') &&
        b.costingStatus !== 'forwarded_to_accounts' &&
        b.costingStatus !== 'costed_by_arun' &&
        b.costingStatus !== 'approved'
      );
      pendingChefCostings.forEach(pb => {
        const exists = updatedList.some(n => n.bookingId === pb.id && n.type === 'chef_action_required');
        if (!exists) {
          updatedList.unshift({
            id: `notif_chef_req_${pb.id}`,
            timestamp: pb.partyEndedAt ? pb.partyEndedAt.replace('T', ' ').substring(0, 16) : `${pb.eventDate} 23:00`,
            title: `Kitchen Costing Required: ${pb.clientName}`,
            message: `F&B Supervisor confirmed party ended for ${pb.clientName} (${pb.bookingNumber}). Please log actual ingredient usage in your 'Costing Required' tab and forward to Accounts.`,
            type: 'chef_action_required',
            targetRoles: ['executive_chef', 'general_manager'],
            bookingId: pb.id,
            isRead: false,
            actionRequired: 'cost_party_chef',
          });
          hasNew = true;
        }
      });

      // 3. Accounts FIFO: catered parties finished & forwarded by Executive Chef awaiting purchasing prices
      const pendingAccountsCostings = rawBookings.filter(b => 
        b.status !== 'cancelled' &&
        b.hasFoodFromHotel &&
        (b.costingStatus === 'forwarded_to_accounts' || Boolean(b.chefApproved)) &&
        !b.arunCostedAt &&
        b.costingStatus !== 'costed_by_arun' &&
        b.costingStatus !== 'approved'
      );
      pendingAccountsCostings.forEach(pb => {
        const exists = updatedList.some(n => n.bookingId === pb.id && (n.type === 'chef_finished' || n.title.includes('Purchasing Costing') || n.title.includes('Costing Action')));
        if (!exists) {
          updatedList.unshift({
            id: `notif_pending_costing_${pb.id}`,
            timestamp: pb.chefApprovedAt ? pb.chefApprovedAt.replace('T', ' ').substring(0, 16) : `${pb.eventDate} 23:10`,
            title: `FIFO Purchasing Costing Ready: ${pb.clientName}`,
            message: `Executive Chef finished fulfilling ingredients for ${pb.clientName} (${pb.bookingNumber}). Ready in Accounts FIFO Costing Queue.`,
            type: 'chef_finished',
            targetRoles: ['accounts_executive', 'general_manager'],
            bookingId: pb.id,
            isRead: false,
            actionRequired: 'cost_party_accounts',
          });
          hasNew = true;
        }
      });

      // 3b. Accounts Hall-Only: completed Hall-Only parties routed directly to Accounts for fixed & additional costing
      const pendingHallOnlyAccounts = rawBookings.filter(b =>
        b.status !== 'cancelled' &&
        !b.hasFoodFromHotel &&
        b.partyEnded &&
        (!b.eventDate || b.eventDate <= todayStr) &&
        !b.arunCostedAt &&
        b.costingStatus !== 'costed_by_arun' &&
        b.costingStatus !== 'approved'
      );
      pendingHallOnlyAccounts.forEach(pb => {
        const exists = updatedList.some(n => n.bookingId === pb.id && n.type === 'hall_only_accounts_costing');
        if (!exists) {
          updatedList.unshift({
            id: `notif_hall_only_accounts_${pb.id}`,
            timestamp: pb.partyEndedAt ? pb.partyEndedAt.replace('T', ' ').substring(0, 16) : `${pb.eventDate} 23:05`,
            title: `Hall-Only Costing Required: ${pb.clientName}`,
            message: `Hall-Only booking ${pb.bookingNumber} (${pb.clientName}) completed. Enter Banquet Hall Fixed Costing (50 AED/hr) and any additional costing directly in Accounts.`,
            type: 'hall_only_accounts_costing',
            targetRoles: ['accounts_executive', 'general_manager'],
            bookingId: pb.id,
            isRead: false,
            actionRequired: 'cost_hall_only_accounts',
          });
          hasNew = true;
        }
      });

      // 4. F&B Supervisor: Mandatory Balance Settlement Required for F&B-Confirmed Ended Parties!
      const endedPartiesWithBalance = rawBookings.filter(b => {
        if (!isPartyConfirmedEnded(b, todayStr)) return false;
        const summary = getBookingPaymentSummary(b);
        return summary.balanceToPay > 0.01 && !summary.isBalanceSettled;
      });

      endedPartiesWithBalance.forEach(pb => {
        const exists = updatedList.some(n => n.bookingId === pb.id && (n.type === 'mandatory_settle_balance' || n.actionRequired === 'settle_balance'));
        if (!exists) {
          const summary = getBookingPaymentSummary(pb);
          const balance = summary.balanceToPay;
          
          updatedList.unshift({
            id: `notif_mandatory_settle_${pb.id}`,
            timestamp: pb.partyEndedAt ? pb.partyEndedAt.replace('T', ' ').substring(0, 16) : `${pb.eventDate} 23:15`,
            title: `⚠️ Mandatory: Settle Balance for ${pb.clientName}`,
            message: `Party for ${pb.clientName} (${pb.bookingNumber}) on ${pb.eventDate} has ended. Outstanding balance of AED ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} must be collected and settled immediately by F&B Supervisor. This is mandatory.`,
            type: 'mandatory_settle_balance',
            targetRoles: ['fnb_supervisor', 'banquet_manager', 'general_manager'],
            bookingId: pb.id,
            isRead: false,
            actionRequired: 'settle_balance',
          });
          hasNew = true;
        }
      });

      // 5. 5-Day Advance Party Reminder for F&B Supervisor, Executive Chef, and Marketing
      const activeNearbyParties = rawBookings.filter((b) => {
        if (b.status === 'cancelled' || isPartyConfirmedEnded(b, todayStr)) return false;
        const daysUntil = getDaysUntilEvent(b.eventDate, todayStr);
        return Number.isFinite(daysUntil) && daysUntil >= 0 && daysUntil <= 5;
      });

      const activeNearbyKeys = new Set(activeNearbyParties.map((b) => `notif_5d_${b.id}_${b.eventDate}`));
      const beforeCleanupCount = updatedList.length;
      updatedList = updatedList.filter((n) => {
        if (n.type !== 'upcoming_party_5d_reminder') return true;
        return activeNearbyKeys.has(n.id);
      });
      if (updatedList.length !== beforeCleanupCount) {
        hasNew = true;
      }

      activeNearbyParties.forEach((pb) => {
        const notifId = `notif_5d_${pb.id}_${pb.eventDate}`;
        const exists = updatedList.some((n) => n.id === notifId);
        if (!exists) {
          const daysUntil = getDaysUntilEvent(pb.eventDate, todayStr);
          const countdownLabel =
            daysUntil === 0
              ? 'Today'
              : daysUntil === 1
              ? 'Tomorrow (1 Day Left)'
              : `In ${daysUntil} Days`;
          const foodTag = pb.hasFoodFromHotel ? 'Hotel Food & Beverage' : 'Hall Only (Supervisor Managed)';
          updatedList.unshift({
            id: notifId,
            timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
            title: `⏰ 5-Day Party Reminder (${countdownLabel}): ${pb.clientName}`,
            message: `${pb.eventType || 'Banquet Party'} on ${pb.eventDate} at ${pb.hallName} (${pb.branch}) • ${pb.guestCount} guests • ${foodTag}. F&B, Kitchen, and Marketing teams please review readiness.`,
            type: 'upcoming_party_5d_reminder',
            targetRoles: ['fnb_supervisor', 'banquet_manager', 'executive_chef', 'marketing_executive'],
            bookingId: pb.id,
            isRead: false,
          });
          hasNew = true;
        }
      });

      if (hasNew) {
        saveToStorage(STORAGE_KEYS.NOTIFICATIONS, updatedList);
        return updatedList;
      }
    } catch {
      // Safe fallback to loaded
    }

    return loaded;
  }

  static setNotifications(notifications: NotificationItem[]): void {
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS, notifications);
  }

  static addNotification(notif: Omit<NotificationItem, 'id' | 'timestamp' | 'isRead'>): NotificationItem {
    const current = this.getNotifications();
    const newNotif: NotificationItem = {
      ...notif,
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      isRead: false,
    };
    const updated = [newNotif, ...current].slice(0, 50);
    this.setNotifications(updated);
    return newNotif;
  }

  static markNotificationsAsRead(): void {
    const current = this.getNotifications();
    const updated = current.map(n => ({ ...n, isRead: true }));
    this.setNotifications(updated);
  }

  static getInvoices(): Invoice[] {
    this.ensureCph1ActualsSynced();
    const deletedInvoiceIds = this.getDeletedIdSet('invoices');
    let hasStoredInvoices = false;
    try {
      hasStoredInvoices = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.INVOICES));
    } catch {
      hasStoredInvoices = false;
    }
    const raw = hasStoredInvoices
      ? loadFromStorage<Invoice[]>(STORAGE_KEYS.INVOICES, [])
      : INITIAL_INVOICES;
    const merged = raw
      .filter((i): i is Invoice => Boolean(i && typeof i === 'object' && typeof i.id === 'string' && !deletedInvoiceIds.has(i.id)))
      .map(inv => ({
        ...inv,
        branch: (inv.branch === 'CPH2' ? 'CPH2' : 'CPH1') as 'CPH1' | 'CPH2',
      }));
    if (!hasStoredInvoices) {
      saveToStorage(STORAGE_KEYS.INVOICES, merged);
    }
    return merged;
  }

  static setInvoices(invoices: Invoice[]): void {
    saveToStorage(STORAGE_KEYS.INVOICES, invoices);
  }

  static saveInvoiceRecord(invoice: Invoice): void {
    this.removeDeletionTombstone('invoices', invoice.id);
    const stamped: Invoice = { ...invoice, updatedAt: new Date().toISOString() };
    const current = this.getInvoices();
    const exists = current.some(i => i.id === stamped.id);
    const updated = exists ? current.map(i => (i.id === stamped.id ? stamped : i)) : [stamped, ...current];
    this.setInvoices(updated);
    this.runCloudSync(pushInvoiceToCloud(stamped));
  }

  static deleteInvoiceRecord(invoiceId: string, actor?: UserProfile): void {
    this.recordDeletionTombstone('invoices', invoiceId, actor?.name);
    const current = this.getInvoices().filter(i => i.id !== invoiceId);
    this.setInvoices(current);
    this.runCloudSync(deleteInvoiceFromCloud(invoiceId));
  }

  static getBackups(): BackupRecord[] {
    return loadFromStorage(STORAGE_KEYS.BACKUPS, INITIAL_BACKUPS);
  }

  static setBackups(backups: BackupRecord[]): void {
    saveToStorage(STORAGE_KEYS.BACKUPS, backups);
  }

  static getAuditLogs(): AuditLog[] {
    return loadFromStorage(STORAGE_KEYS.AUDIT_LOGS, INITIAL_AUDIT_LOGS);
  }

  static addAuditLog(action: string, details: string, category: AuditLog['category'], user?: UserProfile): void {
    const logs = this.getAuditLogs();
    const currentUser = user || this.getActiveUser();
    const newLog: AuditLog = {
      id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      userId: currentUser.id,
      userName: currentUser.name,
      action,
      details,
      category,
    };
    saveToStorage(STORAGE_KEYS.AUDIT_LOGS, [newLog, ...logs].slice(0, 100));
  }

  static createEncryptedBackup(initiator: string): BackupRecord {
    const fullState = {
      users: this.getUsers(),
      roles: this.getRoles(),
      halls: this.getHalls(),
      ingredients: this.getIngredients(),
      recipes: this.getRecipes(),
      packages: this.getPackages(),
      bookings: this.getBookings(),
      invoices: this.getInvoices(),
    };

    const encryptedContent = encryptPayload(fullState);
    const checksum = generateChecksum(encryptedContent);
    const sizeBytes = new Blob([encryptedContent]).size;

    const newRecord: BackupRecord = {
      id: `bak_${Date.now()}`,
      timestamp: new Date().toISOString(),
      sizeBytes,
      sha256Hash: checksum,
      encryptionAlgorithm: 'AES-256-GCM',
      recordsCount: {
        bookings: fullState.bookings.length,
        recipes: fullState.recipes.length,
        ingredients: fullState.ingredients.length,
        invoices: fullState.invoices.length,
      },
      status: 'Synced to Cloud Vault',
      initiatedBy: initiator,
    };

    const backups = this.getBackups();
    this.setBackups([newRecord, ...backups]);
    this.addAuditLog('Encrypted Cloud Backup Created', `Full business snapshot encrypted (${Math.round(sizeBytes / 1024)} KB) with SHA-256 checksum ${checksum.substring(0, 16)}...`, 'Security');
    return newRecord;
  }

  static exportEncryptedFile(): { blob: Blob; filename: string } {
    const fullState = {
      exportedAt: new Date().toISOString(),
      system: 'Crystal Plaza Banquets Hotel Suite v2.4',
      users: this.getUsers(),
      roles: this.getRoles(),
      halls: this.getHalls(),
      ingredients: this.getIngredients(),
      recipes: this.getRecipes(),
      packages: this.getPackages(),
      bookings: this.getBookings(),
      invoices: this.getInvoices(),
      marketingReports: this.getMarketingReports(),
      banquetLeads: this.getBanquetLeads(),
      deletedTombstones: this.getDeletedTombstones(),
      monthlyRevenueGoal: this.getMonthlyRevenueGoal(),
    };
    const encryptedContent = encryptPayload(fullState);
    const blob = new Blob([encryptedContent], { type: 'application/json' });
    const filename = `crystal_plaza_banquets_vault_backup_${new Date().toISOString().substring(0, 10)}.enc.json`;
    return { blob, filename };
  }

  private static extractSnapshotTimestampMs(item: unknown): number {
    if (!item || typeof item !== 'object') return 0;
    const rec = item as Record<string, unknown>;
    const keys = [
      rec.updatedAt,
      rec.insertedAt,
      rec.lastFollowUpAt,
      rec.arunCostedAt,
      rec.chefApprovedAt,
      rec.partyEndedAt,
      rec.finalSettledAt,
      rec.cancelledAt,
      rec.createdAt,
    ];
    let best = 0;
    for (const val of keys) {
      if (typeof val === 'string' && val.trim()) {
        const parsed = Date.parse(val);
        if (Number.isFinite(parsed) && parsed > best) best = parsed;
      }
    }
    return best;
  }

  private static parseSnapshotPayload(jsonContent: string): Record<string, unknown> {
    if (jsonContent.includes('dataBlock')) {
      return decryptPayload<Record<string, unknown>>(jsonContent);
    }
    return JSON.parse(jsonContent) as Record<string, unknown>;
  }

  static restoreFromEncryptedJson(jsonContent: string): { success: boolean; message: string } {
    try {
      const payloadData = this.parseSnapshotPayload(jsonContent);

      if (Array.isArray(payloadData.deletedTombstones)) this.setDeletedTombstones(payloadData.deletedTombstones as DeletedTombstone[]);
      if (Array.isArray(payloadData.roles)) {
        const roles = payloadData.roles as RoleDefinition[];
        this.setRoles(roles);
        roles.forEach((r) => markRecordDirty('roles', r.id));
      }
      if (Array.isArray(payloadData.users)) {
        const users = payloadData.users as UserProfile[];
        this.setUsers(users);
        users.forEach((u) => markRecordDirty('staffUsers', u.id));
      }
      if (Array.isArray(payloadData.halls)) this.setHalls(payloadData.halls as BanquetHall[]);
      if (Array.isArray(payloadData.ingredients)) {
        const ings = payloadData.ingredients as RawIngredient[];
        this.setIngredients(ings);
        ings.forEach((i) => markRecordDirty('ingredients', i.id));
      }
      if (Array.isArray(payloadData.recipes)) {
        const recs = payloadData.recipes as RecipeMenuItem[];
        this.setRecipes(recs);
        recs.forEach((r) => markRecordDirty('recipes', r.id));
      }
      if (Array.isArray(payloadData.packages)) this.setPackages(payloadData.packages as BanquetPackage[]);
      if (Array.isArray(payloadData.bookings)) {
        const bks = payloadData.bookings as BookingEvent[];
        this.setBookings(bks);
        bks.forEach((b) => markRecordDirty('bookings', b.id));
      }
      if (Array.isArray(payloadData.invoices)) {
        const invs = payloadData.invoices as Invoice[];
        this.setInvoices(invs);
        invs.forEach((i) => markRecordDirty('invoices', i.id));
      }
      if (Array.isArray(payloadData.marketingReports)) {
        const reps = payloadData.marketingReports as MetaAdMonthlyReport[];
        this.setMarketingReports(reps);
        reps.forEach((r) => markRecordDirty('marketingReports', r.id));
      }
      if (Array.isArray(payloadData.banquetLeads)) {
        const leads = payloadData.banquetLeads as BanquetLead[];
        this.saveBanquetLeads(leads);
        leads.forEach((l) => markRecordDirty('banquetLeads', l.id));
      }
      if (typeof payloadData.monthlyRevenueGoal === 'number' && payloadData.monthlyRevenueGoal > 0) {
        this.setMonthlyRevenueGoal(payloadData.monthlyRevenueGoal);
      }

      this.addAuditLog('System Restored from Backup', 'Successfully decrypted and restored database records from backup file.', 'Security');
      return { success: true, message: 'Database successfully restored from verified encrypted snapshot.' };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Invalid file';
      return { success: false, message: `Decryption or restore failed: ${msg}` };
    }
  }

  static mergeFromEncryptedJson(
    jsonContent: string
  ): { success: boolean; message: string; addedCount?: number; updatedCount?: number } {
    try {
      const payloadData = this.parseSnapshotPayload(jsonContent);
      let addedCount = 0;
      let updatedCount = 0;

      // Merge deletion tombstones first
      const existingTombstones = this.getDeletedTombstones();
      const incomingTombstones = Array.isArray(payloadData.deletedTombstones)
        ? (payloadData.deletedTombstones as DeletedTombstone[])
        : [];
      const tombMap = new Map<string, DeletedTombstone>();
      [...existingTombstones, ...incomingTombstones].forEach((t) => {
        if (t && t.collectionName && t.recordId) {
          tombMap.set(`${t.collectionName}__${t.recordId}`, t);
        }
      });
      const mergedTombstones = Array.from(tombMap.values());
      this.setDeletedTombstones(mergedTombstones);

      const tombSetFor = (col: SyncCollectionName) =>
        new Set(mergedTombstones.filter((t) => t.collectionName === col).map((t) => t.recordId));

      const mergeCollection = <T extends { id: string }>(
        col: SyncCollectionName,
        localList: T[],
        incomingRaw: unknown,
        keyFn?: (item: T) => string
      ): T[] => {
        if (!Array.isArray(incomingRaw)) return localList;
        const tombSet = tombSetFor(col);
        const map = new Map<string, T>();
        const secondaryMap = new Map<string, string>();
        for (const item of localList) {
          if (item && typeof item.id === 'string' && !tombSet.has(item.id)) {
            map.set(item.id, item);
            if (keyFn) {
              const k = keyFn(item);
              if (k) secondaryMap.set(k, item.id);
            }
          }
        }
        for (const rawItem of incomingRaw) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const inc = rawItem as T;
          if (typeof inc.id !== 'string' || !inc.id || tombSet.has(inc.id)) continue;
          const secondaryId = !map.has(inc.id) && keyFn ? secondaryMap.get(keyFn(inc)) : undefined;
          const existingId = map.has(inc.id) ? inc.id : secondaryId;
          if (!existingId) {
            map.set(inc.id, inc);
            markRecordDirty(col, inc.id);
            addedCount += 1;
          } else {
            const existing = map.get(existingId)!;
            const incTs = this.extractSnapshotTimestampMs(inc);
            const curTs = this.extractSnapshotTimestampMs(existing);
            if (incTs > curTs + 500) {
              const normalized = existingId !== inc.id ? ({ ...inc, id: existingId } as T) : inc;
              map.set(existingId, normalized);
              markRecordDirty(col, existingId);
              updatedCount += 1;
            }
          }
        }
        return Array.from(map.values());
      };

      this.setRoles(mergeCollection('roles', this.getRoles(), payloadData.roles));
      this.setUsers(mergeCollection('staffUsers', this.getUsers(), payloadData.users));
      this.setIngredients(mergeCollection('ingredients', this.getIngredients(), payloadData.ingredients));
      this.setRecipes(mergeCollection('recipes', this.getRecipes(), payloadData.recipes));
      this.setBookings(mergeCollection('bookings', this.getBookings(), payloadData.bookings));
      this.setInvoices(mergeCollection('invoices', this.getInvoices(), payloadData.invoices));
      this.setMarketingReports(
        mergeCollection('marketingReports', this.getMarketingReports(), payloadData.marketingReports, (r) => r.monthKey)
      );
      this.saveBanquetLeads(mergeCollection('banquetLeads', this.getBanquetLeads(), payloadData.banquetLeads));

      if (typeof payloadData.monthlyRevenueGoal === 'number' && payloadData.monthlyRevenueGoal > 0) {
        this.setMonthlyRevenueGoal(payloadData.monthlyRevenueGoal);
      }

      this.addAuditLog(
        'Merged Snapshot Data',
        `Merged snapshot cleanly (+${addedCount} added, ${updatedCount} newer updated) without overwriting existing records.`,
        'Security'
      );
      return {
        success: true,
        addedCount,
        updatedCount,
        message: `Merged snapshot cleanly: ${addedCount} new record(s) added, ${updatedCount} newer record(s) updated.`,
      };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Invalid snapshot file';
      return { success: false, message: `Snapshot merge failed: ${msg}` };
    }
  }

  static getMarketingReports(): MetaAdMonthlyReport[] {
    this.ensureCph1ActualsSynced();
    const deletedReportIds = this.getDeletedIdSet('marketingReports');
    let hasStored = false;
    try {
      hasStored = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.MARKETING_REPORTS));
    } catch {
      hasStored = false;
    }
    const raw = hasStored
      ? loadFromStorage<MetaAdMonthlyReport[]>(STORAGE_KEYS.MARKETING_REPORTS, [])
      : INITIAL_MARKETING_REPORTS;
    const loaded = raw
      .filter((r): r is MetaAdMonthlyReport => Boolean(r && typeof r === 'object' && typeof r.monthKey === 'string' && !deletedReportIds.has(r.id)))
      .sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || ''));
    if (!hasStored) {
      saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, loaded);
    }
    return loaded;
  }

  static setMarketingReports(reports: MetaAdMonthlyReport[]): void {
    saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, reports);
  }

  static saveMarketingReport(report: MetaAdMonthlyReport): void {
    this.removeDeletionTombstone('marketingReports', report.id);
    const stamped: MetaAdMonthlyReport = { ...report, updatedAt: new Date().toISOString() };
    const current = this.getMarketingReports();
    const exists = current.some(r => r.monthKey === stamped.monthKey || r.id === stamped.id);
    const updated = exists 
      ? current.map(r => (r.monthKey === stamped.monthKey || r.id === stamped.id) ? stamped : r)
      : [stamped, ...current];
    updated.sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || ''));
    saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, updated);
    this.runCloudSync(pushMarketingReportToCloud(stamped));
  }

  static deleteMarketingReportRecord(reportId: string, actor?: UserProfile): void {
    this.recordDeletionTombstone('marketingReports', reportId, actor?.name);
    const updated = this.getMarketingReports().filter(r => r.id !== reportId);
    saveToStorage(STORAGE_KEYS.MARKETING_REPORTS, updated);
    this.runCloudSync(deleteMarketingReportFromCloud(reportId));
  }

  // =========================================================================
  // MONTHLY REVENUE GOAL STORAGE
  // =========================================================================
  static getMonthlyRevenueGoal(): number {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return 80000;
      const val = window.localStorage.getItem(STORAGE_KEYS.MONTHLY_REVENUE_GOAL);
      if (!val) return 80000;
      const num = parseFloat(val);
      return isNaN(num) || num <= 0 ? 80000 : num;
    } catch {
      return 80000;
    }
  }

  static setMonthlyRevenueGoal(goal: number, fromCloudSync: boolean = false): void {
    try {
      if (goal > 0 && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEYS.MONTHLY_REVENUE_GOAL, goal.toString());
        window.dispatchEvent(new Event('banquet-goal-updated'));
        if (!fromCloudSync) {
          this.runCloudSync(pushMonthlyRevenueGoalToCloud(goal));
        }
      }
    } catch (e) {
      console.error('Failed to save monthly revenue goal', e);
    }
  }

  // =========================================================================
  // HOTEL ROOM GUESTS RETARGETING STORAGE
  // =========================================================================
  static getHotelRoomGuests(): HotelRoomGuest[] {
    const loaded = loadFromStorage<HotelRoomGuest[]>(STORAGE_KEYS.HOTEL_ROOM_GUESTS, INITIAL_HOTEL_ROOM_GUESTS);
    // If empty or never seeded, seed with INITIAL_HOTEL_ROOM_GUESTS
    if (!loaded || loaded.length === 0) {
      saveToStorage(STORAGE_KEYS.HOTEL_ROOM_GUESTS, INITIAL_HOTEL_ROOM_GUESTS);
      return INITIAL_HOTEL_ROOM_GUESTS;
    }
    return loaded;
  }

  static saveHotelRoomGuests(guests: HotelRoomGuest[]): void {
    saveToStorage(STORAGE_KEYS.HOTEL_ROOM_GUESTS, guests);
  }

  static updateHotelRoomGuest(updatedGuest: HotelRoomGuest): void {
    const current = this.getHotelRoomGuests();
    const exists = current.some(g => g.id === updatedGuest.id);
    const nextList = exists
      ? current.map(g => g.id === updatedGuest.id ? updatedGuest : g)
      : [updatedGuest, ...current];
    this.saveHotelRoomGuests(nextList);
  }

  static getWhatsAppOffers(): WhatsAppRetargetingOffer[] {
    const loaded = loadFromStorage<WhatsAppRetargetingOffer[]>(STORAGE_KEYS.WHATSAPP_OFFERS, INITIAL_WHATSAPP_OFFERS);
    if (!loaded || loaded.length === 0) {
      saveToStorage(STORAGE_KEYS.WHATSAPP_OFFERS, INITIAL_WHATSAPP_OFFERS);
      return INITIAL_WHATSAPP_OFFERS;
    }
    return loaded;
  }

  static saveWhatsAppOffers(offers: WhatsAppRetargetingOffer[]): void {
    saveToStorage(STORAGE_KEYS.WHATSAPP_OFFERS, offers);
  }

  static getWhatsAppTemplates(): WhatsAppMessageTemplate[] {
    const loaded = loadFromStorage<WhatsAppMessageTemplate[]>(STORAGE_KEYS.WHATSAPP_TEMPLATES, INITIAL_WHATSAPP_TEMPLATES);
    if (!loaded || loaded.length === 0) {
      saveToStorage(STORAGE_KEYS.WHATSAPP_TEMPLATES, INITIAL_WHATSAPP_TEMPLATES);
      return INITIAL_WHATSAPP_TEMPLATES;
    }
    return loaded;
  }

  static saveWhatsAppTemplates(templates: WhatsAppMessageTemplate[]): void {
    saveToStorage(STORAGE_KEYS.WHATSAPP_TEMPLATES, templates);
  }

  // -------------------------------------------------------------
  // Banquet Inquiries & Lead Pipeline Methods
  // -------------------------------------------------------------
  static getBanquetLeads(): BanquetLead[] {
    const deletedLeadIds = this.getDeletedIdSet('banquetLeads');
    let hasStored = false;
    try {
      hasStored = typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(STORAGE_KEYS.BANQUET_LEADS));
    } catch {
      hasStored = false;
    }
    const raw = hasStored
      ? loadFromStorage<BanquetLead[]>(STORAGE_KEYS.BANQUET_LEADS, [])
      : INITIAL_BANQUET_LEADS;
    const loaded = raw.filter(l => l && typeof l.id === 'string' && !deletedLeadIds.has(l.id));
    if (!hasStored) {
      saveToStorage(STORAGE_KEYS.BANQUET_LEADS, loaded);
    }
    const validNames = new Set(INITIAL_HALLS.map(h => h.name));
    let changed = false;
    const normalized = loaded.map(lead => {
      if (lead.hallPreference && !validNames.has(lead.hallPreference)) {
        changed = true;
        const lower = lead.hallPreference.toLowerCase();
        const mapped =
          lower.includes('suite') || lower.includes('dana') || lower.includes('terrace') || lower.includes('emerald')
            ? 'Suite room Hall'
            : 'First Floor Big Hall';
        return { ...lead, hallPreference: mapped };
      }
      return lead;
    });
    if (changed) {
      saveToStorage(STORAGE_KEYS.BANQUET_LEADS, normalized);
    }
    return normalized;
  }

  static saveBanquetLeads(leads: BanquetLead[]): void {
    saveToStorage(STORAGE_KEYS.BANQUET_LEADS, leads);
  }

  static saveBanquetLead(lead: BanquetLead): BanquetLead {
    this.removeDeletionTombstone('banquetLeads', lead.id);
    const stamped: BanquetLead = { ...lead, updatedAt: new Date().toISOString() };
    const leads = this.getBanquetLeads();
    const index = leads.findIndex(l => l.id === stamped.id);
    let updated: BanquetLead[];
    if (index >= 0) {
      updated = leads.map(l => l.id === stamped.id ? stamped : l);
    } else {
      updated = [stamped, ...leads];
    }
    this.saveBanquetLeads(updated);
    this.runCloudSync(pushLeadToCloud(stamped));
    return stamped;
  }

  static updateLeadStage(leadId: string, stage: InquiryStage, user?: UserProfile): BanquetLead | null {
    const leads = this.getBanquetLeads();
    const target = leads.find(l => l.id === leadId);
    if (!target) return null;

    const nowIso = new Date().toISOString();
    const updated: BanquetLead = {
      ...target,
      stage,
      lastFollowUpAt: nowIso,
      updatedAt: nowIso,
    };
    this.saveBanquetLeads(leads.map(l => l.id === leadId ? updated : l));
    this.runCloudSync(pushLeadToCloud(updated));

    this.addAuditLog(
      'Updated Lead Stage',
      `Lead "${target.clientName}" moved to stage: ${stage.replace('_', ' ').toUpperCase()}`,
      'Booking',
      user
    );

    return updated;
  }

  static deleteBanquetLead(leadId: string, actor?: UserProfile): void {
    this.recordDeletionTombstone('banquetLeads', leadId, actor?.name);
    const leads = this.getBanquetLeads();
    this.saveBanquetLeads(leads.filter(l => l.id !== leadId));
    this.runCloudSync(deleteLeadFromCloud(leadId));
  }

  // 1-Click Convert Lead to Confirmed Banquet Booking!
  static convertLeadToBooking(
    leadId: string, 
    extra?: { 
      hallId?: string; 
      packageId?: string; 
      foodPricePerGuestCharged?: number;
      depositAmount?: number;
    },
    user?: UserProfile
  ): { booking: BookingEvent; lead: BanquetLead } {
    const leads = this.getBanquetLeads();
    const lead = leads.find(l => l.id === leadId);
    if (!lead) throw new Error('Lead not found');

    const bookings = this.getBookings();
    const halls = this.getHalls();
    const packages = this.getPackages();

    const selectedHall =
      halls.find(h => h.id === extra?.hallId) ||
      halls.find(h => h.name.toLowerCase() === (lead.hallPreference || '').toLowerCase()) ||
      ((lead.hallPreference || '').toLowerCase().includes('suite')
        ? halls.find(h => h.id === 'hall_suite_room')
        : halls[0]) ||
      halls[0];
    const selectedPackage = packages.find(p => p.id === extra?.packageId) || packages[0];
    const eventDate = lead.targetEventDate || new Date().toISOString().substring(0, 10);
    const guestCount = lead.estimatedGuests || 0;
    const foodPrice = extra?.foodPricePerGuestCharged || 0;
    const deposit = extra?.depositAmount || 0;

    const bookingNum = `CPH-${eventDate.substring(0, 4)}-${(bookings.length + 1).toString().padStart(3, '0')}`;
    const newBookingId = `b_${Date.now()}`;
    const totalBill = foodPrice * guestCount;

    const newBooking: BookingEvent = {
      id: newBookingId,
      bookingNumber: bookingNum,
      branch: 'CPH1',
      clientName: lead.clientName,
      clientPhone: lead.phone,
      clientEmail: lead.email,
      bookingDate: new Date().toISOString().substring(0, 10),
      eventDate,
      timeSlot: 'evening',
      bookingHours: getDefaultHallHoursForTimeSlot('evening'),
      hallId: selectedHall.id,
      hallName: selectedHall.name,
      hallSection: 'Full Banquet Hall',
      hallOffer: 'free_with_food',
      eventType: lead.eventType || '',
      guestCount,
      agreementType: 'per_person',
      packageId: selectedPackage?.id,
      selectedMenuName: lead.buffetPreference || undefined,
      customRecipeItemIds: [],
      foodPricePerGuestCharged: foodPrice,
      packageFixedPriceCharged: 0,
      hallRentalCharged: 0,
      hallCostPerHour: HALL_FIXED_COST_PER_HOUR,
      hallDirectCost: calculateHallFixedCost(getDefaultHallHoursForTimeSlot('evening'), 0, HALL_FIXED_COST_PER_HOUR),
      foodCostPerGuestTheoretical: 0,
      decorAndAVCharged: 0,
      decorAndAVCost: 0,
      beveragePriceCharged: 0,
      beverageCostTotal: 0,
      staffingCost: 0,
      extraCharges: 0,
      discountAmount: 0,
      taxPercent: 0,
      municipalityFeePercent: 0,
      serviceChargePercent: 0,
      depositPaid: deposit,
      totalBillPayable: totalBill,
      balanceToPay: Math.max(0, totalBill - deposit),
      chefUsageLogged: false,
      hasFoodFromHotel: true,
      costingMethod: 'party_batch',
      costingStatus: 'not_started',
      status: 'confirmed',
      venueFloor: lead.hallPreference || selectedHall?.name || '',
      fnbRepresentative: user?.name || 'F&B Supervisor',
      leadSource: lead.source,
      payments: deposit > 0 ? [
        {
          id: `pay_${Date.now()}`,
          bookingId: newBookingId,
          date: new Date().toISOString().substring(0, 10),
          amount: deposit,
          paymentType: 'advance',
          paymentMode: 'Cash',
          receiptNumber: `CPH-RCP-${Date.now().toString().slice(-5)}`,
          receivedBy: user?.name || 'F&B Supervisor',
          notes: 'Advance deposit upon conversion from inquiry pipeline',
          createdAt: new Date().toISOString(),
        }
      ] : [],
      createdAt: new Date().toISOString(),
    };

    const convNowIso = new Date().toISOString();
    newBooking.updatedAt = convNowIso;

    // Save new booking
    this.removeDeletionTombstone('bookings', newBooking.id);
    this.setBookings([newBooking, ...bookings]);
    this.runCloudSync(pushBookingToCloud(newBooking));

    // Update lead stage to converted_won
    const updatedLead: BanquetLead = {
      ...lead,
      stage: 'converted_won',
      convertedBookingId: newBookingId,
      updatedAt: convNowIso,
      notes: `${lead.notes || ''} [Converted to Booking ${bookingNum} on ${convNowIso.substring(0, 10)}]`,
    };
    this.saveBanquetLeads(leads.map(l => l.id === leadId ? updatedLead : l));
    this.runCloudSync(pushLeadToCloud(updatedLead));

    // Audit log
    this.addAuditLog(
      'Converted Ad Lead to Banquet Booking',
      `Lead "${lead.clientName}" converted to confirmed booking ${bookingNum} for ${eventDate} (${guestCount} guests). Advance: AED ${deposit}.`,
      'Booking',
      user
    );

    // Notification
    this.addNotification({
      title: 'New Booking from Ad Lead!',
      message: `${lead.clientName} converted from ${lead.source.replace(/_/g, ' ')} to Booking ${bookingNum} on ${eventDate}.`,
      type: 'new_booking',
      targetRoles: 'all',
      bookingId: newBookingId,
    });

    return { booking: newBooking, lead: updatedLead };
  }

  static resetToDefault(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        Object.values(STORAGE_KEYS).forEach((key) => window.localStorage.removeItem(key));
      }
    } catch (e) {
      console.error('Failed to reset localStorage', e);
    }
    window.location.reload();
  }
}

export const StorageService = AppStorage;
