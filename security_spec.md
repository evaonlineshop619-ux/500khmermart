# Security Specification — Atelier Frame

## 1. Data Invariants
1. **Identity Integrity**: Every slide in `/slides/{slideId}` MUST carry `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` MUST remain immutable on update.
2. **Public Display Boundary**: Unauthenticated public visitors may `get` or `list` `/slides/{slideId}` ONLY when `resource.data.visibility == 'public'` (no blanket reads; no PII fields stored on slides).
3. **Verified Writes Only**: Only authenticated users with `request.auth.token.email_verified == true` may create, update, or delete their own slides, and only verified admins may update `/albumConfig/display` or delete another user's slide.
4. **Volumetric & Format Bounds**: Document IDs MUST match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), strings are strictly length-bounded (`title <= 140`, `location <= 120`, `src <= 920000`), `src` MUST match an `http(s)://`, compressed `data:image/...;base64,`, or `/assets/` pattern, and `hiddenBuiltInIds` is bounded to `<= 20` items.
5. **Temporal Integrity**: `createdAt` and `updatedAt` MUST equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Slide Create**: `auth: null`, `create /slides/slide-1` -> Denied by `isVerifiedUser()`.
2. **Unverified Email Spoof**: `auth: { uid: "u1", token: { email: "evaonlineshop619@gmail.com", email_verified: false } }`, `create /slides/slide-1` -> Denied by `email_verified == true`.
3. **Identity Spoofing**: `auth: { uid: "attacker", token: { email_verified: true } }`, `create /slides/slide-1` with `{ ownerId: "victim", ... }` -> Denied by `incoming().ownerId == request.auth.uid`.
4. **Shadow Field Injection**: `create /slides/slide-1` with extra ghost field `{ isAdmin: true, ... }` -> Denied by `data.keys().hasOnly(...)`.
5. **Path ID Poisoning**: `create /slides/invalid$id..` or 200-char ID -> Denied by `isValidId(slideId)`.
6. **Payload Resource Exhaustion**: `create /slides/slide-2` with `title` > 140 chars or `src` > 450000 chars -> Denied by `.size()` bounds.
7. **XSS / JavaScript URI Injection**: `create /slides/slide-3` with `src: "javascript:alert(1)"` -> Denied by `data.src.matches(...)`.
8. **Client Timestamp Forgery**: `create /slides/slide-4` with `createdAt: "2020-01-01T00:00:00Z"` -> Denied by `incoming().createdAt == request.time`.
9. **Cross-Owner Update/Delete**: Non-admin `u2` attempting `update` or `delete` on `u1`'s slide -> Denied by `existing().ownerId == request.auth.uid || isAdmin()`.
10. **Immutable Field Mutation**: Owner `u1` attempting `update` changing `ownerId` or `createdAt` or `src` -> Denied by immutability + `affectedKeys().hasOnly(...)`.
11. **Private Slide Scraping**: Anonymous user `list /slides` without filtering `visibility == 'public'` (or attempting `get` on a `visibility: 'private'` slide) -> Denied because `allow list` evaluates `existing().visibility == 'public'`.
12. **Unauthorized Config / Admin Escalation**: Non-admin creating `/admins/attacker` or mutating `/albumConfig/display` -> Denied by `isAdmin()` and `/admins` write-deny.
