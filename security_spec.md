# Security Specification — Crystal Plaza Banquets Firestore Vault

## 1. Data Invariants
1. **Strict Workspace Ownership (Tenant Isolation)**: Every persistent record (`bookings`, `marketingReports`, `banquetLeads`, `recipes`, `ingredients`, `invoices`, `staffUsers`, `roles`, `deletedRecords`) lives inside `/workspaces/{workspaceId}` where `workspaceId == request.auth.uid`, and every document carries `ownerId == request.auth.uid`.
2. **Verified Identity Gate**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Timestamps**: `ownerId`, `id`, and `createdAt` are immutable after document creation (`createdAt == request.time` on create; `updatedAt == request.time` on update).
4. **No Shadow Fields**: Every `create` verifies `hasAll(...) && hasOnly(...)`; every `update` runs `isValid[Entity](incoming())` and restricts mutated keys with `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
5. **Bounded Strings & Lists (Denial-of-Wallet Guard)**: Every string checks `.size() <= MAX` and every array checks `.size() <= MAX`.
6. **Terminal State Locking**: Cancelled bookings (`status == 'cancelled'`) and GM-approved closed bookings (`costingStatus == 'approved'`) cannot be mutated by standard updates unless an authorized admin (`isAdmin()`) intervenes.
7. **PII & Credential Isolation**: `staffUsers` (containing salted PBKDF2 password hashes and usernames) and `bookings` / `banquetLeads` (containing client phone/email) reject any non-owner read/list/write.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Write**: Creating `/workspaces/userA/bookings/bk_1` with `request.auth == null`.
2. **Unverified Email Spoofing**: Authenticated user with `email: 'thunderloop1@gmail.com'` and `email_verified: false`.
3. **Cross-Tenant Read**: User B attempting `get` or `list` on `/workspaces/userA/bookings`.
4. **Identity Spoofing on Create**: User A creating `/workspaces/userA/bookings/bk_1` with `ownerId: 'userB'`.
5. **Shadow / Ghost Field Injection**: Creating a booking with an extra `isVerified: true` or `adminOverride: true` key.
6. **Value Poisoning on Update**: Updating a booking's `clientName` to a 5,000-character string or a boolean.
7. **ID Poisoning**: Creating a document whose ID exceeds 128 chars or contains spaces/slashes (`../admin`).
8. **Timestamp Forgery**: Creating a document with a backdated `createdAt` not equal to `request.time`.
9. **Immutable Field Tampering**: Updating `ownerId` or `createdAt` on an existing `marketingReports` doc.
10. **Terminal State Mutation**: Modifying `totalBillPayable` on a `cancelled` booking as a non-admin user.
11. **Oversized Array Exhaustion**: Writing `selectedFoodItems` with 500 elements (> 150 max).
12. **PII Leakage on Staff Credentials**: Non-owner authenticated user attempting `list` on `/workspaces/userA/staffUsers`.
