# Production Pilot — Security Specification (v2: Per-User Isolation & Pilot Profile)

## 1. Data Invariants
1. Default-deny catch-all at the root of `/databases/{database}/documents`.
2. Every read/write requires a signed-in user with `request.auth.token.email_verified == true` (except `/test/connection` single-doc `get` for signed-in users).
3. **`/productions/{productionId}` is strictly private per user**:
   - `get`, `list`, and `delete` all enforce `existing().ownerId == request.auth.uid`. No user can read, list, or delete another user's calculations.
   - `create` requires `incoming().ownerId == request.auth.uid`, `incoming().workspaceId == 'copag-production'`, `incoming().createdAt == request.time`, strict key allowlist (`hasAll` + `hasOnly`), bounded string lengths, valid `shift` enum, valid `dateIso` pattern, and bounded `selectedTypes` array (`1..2`, `['standard', 'euro']`).
   - `update` is denied (`if false`) — saved tickets remain immutable.
4. **`/users/{userId}` stores the operator's chosen `pilotName`**:
   - `get`, `create`, and `update` strictly enforce `userId == request.auth.uid` and `ownerId == request.auth.uid`.
   - `list` and `delete` are denied.
   - `isValidUserProfile()` enforces exact keys (`ownerId`, `pilotName`, `updatedAt`), `pilotName` size `1..80`, and `updatedAt == request.time`.
   - `update` enforces `incoming().ownerId == existing().ownerId` and `affectedKeys().hasOnly(['pilotName', 'updatedAt'])`.
5. **`/settings/machineCatalog`** remains shared among verified operators with strict schema validation and `affectedKeys().hasOnly(...)` on update; `list` and `delete` are denied.

## 2. Dirty Dozen Malicious Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/productions/run1` or `/users/u1`.
2. Unverified-email user (`email_verified: false`) reading or writing `/productions` or `/users`.
3. User A attempting `get` or `list` on User B's `/productions` documents (`ownerId != request.auth.uid`).
4. User A attempting `delete` on User B's `/productions` document.
5. Spoofed `ownerId` (`ownerId: 'victim_uid'`) when creating `/productions/run1`.
6. Shadow/ghost field (`isAdmin: true`) injected into `/productions/run1` or `/users/u1`.
7. Invalid `shift` enum or oversized `operator` (>80 chars) or `dateIso` not matching `^\d{4}-\d{2}-\d{2}$`.
8. Forged client `createdAt` or `updatedAt` timestamp (not equal to `request.time`).
9. User A attempting `get`, `create`, or `update` on `/users/userB`, or `list` on `/users`.
10. Changing `ownerId` on `/users/{userId}` during update, or setting empty/oversized `pilotName` (>80 chars).
11. Oversized document IDs (>128 chars) or invalid characters (`../bad$id`).
12. Creating/updating `/settings/otherDoc`, adding shadow fields to `/settings/machineCatalog`, or deleting `/settings/machineCatalog`.
