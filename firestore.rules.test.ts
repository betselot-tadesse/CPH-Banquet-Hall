/**
 * Firestore Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Run with @firebase/rules-unit-testing against local Firestore emulator.
 */
export const DIRTY_DOZEN_CASES = [
  { name: '1. Unauthenticated booking create denied', expected: 'PERMISSION_DENIED' },
  { name: '2. Unverified email admin spoof denied', expected: 'PERMISSION_DENIED' },
  { name: '3. Cross-tenant workspace booking list denied', expected: 'PERMISSION_DENIED' },
  { name: '4. OwnerId spoofing on create denied', expected: 'PERMISSION_DENIED' },
  { name: '5. Shadow ghost field injection denied', expected: 'PERMISSION_DENIED' },
  { name: '6. Oversized string value poisoning denied', expected: 'PERMISSION_DENIED' },
  { name: '7. ID poisoning with invalid chars denied', expected: 'PERMISSION_DENIED' },
  { name: '8. Client-forged timestamp backdating denied', expected: 'PERMISSION_DENIED' },
  { name: '9. Immutable ownerId/createdAt mutation denied', expected: 'PERMISSION_DENIED' },
  { name: '10. Cancelled booking mutation by non-admin denied', expected: 'PERMISSION_DENIED' },
  { name: '11. Oversized array (>150 items) denied', expected: 'PERMISSION_DENIED' },
  { name: '12. Cross-tenant staff credential list denied', expected: 'PERMISSION_DENIED' },
];
