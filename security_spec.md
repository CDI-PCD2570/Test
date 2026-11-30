# Security Specification (Firestore Rules)

## 1. Data Invariants
1. `app_config/default_sheet` stores only non-PII spreadsheet connection pointers (`sheetId`, `sheetName`, `gid`, `spreadsheetTitle`, `autoSyncSeconds`, `updatedByUid`, `createdAt`, `updatedAt`). Collection listing (`list`) is disabled.
2. Only verified authenticated Google users (`request.auth.token.email_verified == true`) can create, update, or delete `app_config/default_sheet` or write to `/users/{userId}` and `/users/{userId}/saved_sheets/{savedId}`.
3. Every document write enforces strict `hasAll` / `hasOnly` key allowlists, string `.size()` limits, `isValidId()`, UID integrity (`updatedByUid == request.auth.uid`, `uid == request.auth.uid`, `ownerId == request.auth.uid`), and server timestamps (`request.time`).
4. `users/{userId}/saved_sheets/{savedId}` enforces Master Gate (`exists(/databases/$(database)/documents/users/$(userId))`) and owner-scoped `list` (`resource.data.ownerId == request.auth.uid`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated write to `/app_config/default_sheet` -> `PERMISSION_DENIED`
2. Unverified email write (`email_verified == false`) to `/app_config/default_sheet` -> `PERMISSION_DENIED`
3. Shadow field injection (`{ ..., isAdmin: true }`) on `/app_config/default_sheet` -> `PERMISSION_DENIED`
4. Identity spoofing (`updatedByUid != request.auth.uid`) on `/app_config/default_sheet` -> `PERMISSION_DENIED`
5. Invalid `sheetId` regex or oversized string (>160 chars) -> `PERMISSION_DENIED`
6. Forged client timestamp (`updatedAt != request.time`) -> `PERMISSION_DENIED`
7. Collection scraping `list` on `/app_config` or `/users` -> `PERMISSION_DENIED`
8. Cross-user `get` on `/users/otherUid` -> `PERMISSION_DENIED`
9. Oversized document ID (>128 chars or invalid chars) on `/users/{userId}` -> `PERMISSION_DENIED`
10. Orphaned subcollection write to `/users/{userId}/saved_sheets/{savedId}` without parent `/users/{userId}` -> `PERMISSION_DENIED`
11. Mutating immutable `createdAt` or `ownerId` during `update` -> `PERMISSION_DENIED`
12. Invalid `autoSyncSeconds` value (e.g. `-1` or `9999`) -> `PERMISSION_DENIED`
