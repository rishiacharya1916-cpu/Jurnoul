# Firestore Security Spec — JOURNAL

## Data Invariants
1. Every document under `/users/{userId}/journals/{accountId}` and `/users/{userId}/meta/{docId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `ownerId` MUST match `request.auth.uid` on create and MUST remain immutable on update.
3. `createdAt` MUST equal `request.time` on create and MUST remain immutable on update.
4. `updatedAt` MUST equal `request.time` on both create and update.
5. `accountId`, `userId`, and `docId` MUST match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
6. Only `docId == 'preferences'` is allowed under `/users/{userId}/meta/{docId}`.
7. `name` MUST be a non-empty string with length `1..80`.
8. `trades` MUST be a list with `0 <= trades.size() <= 500`, and if non-empty, `trades[0]` must be a map containing valid `id`, `status`, `logic`, and `mistake` types/sizes.
9. `settings` MUST be a map containing strictly the 9 planner setting fields with exact types and finite ranges.
10. No shadow/extra fields are allowed on either `create` (`hasOnly`) or `update` (`affectedKeys().hasOnly`).
11. `allow list` on `/users/{userId}/journals` MUST enforce `request.auth.uid == userId && resource.data.ownerId == request.auth.uid`.
12. All other paths are denied by default (`allow read, write: if false`).

## Dirty Dozen Adversarial Payloads (all MUST be denied)
1. Unauthenticated read/write to `/users/u1/journals/acc_1`.
2. Authenticated user `u2` attempting `get`, `list`, `create`, `update`, or `delete` under `/users/u1/journals`.
3. Unverified email user (`email_verified: false`) writing to `/users/u1/journals/acc_1`.
4. Spoofed `ownerId` (`ownerId: "u2"`) on `create` under `/users/u1/journals/acc_1`.
5. Shadow/ghost field (`isAdmin: true`) injected on `create` or `update` of `/users/u1/journals/acc_1`.
6. Mutating immutable `ownerId` or `createdAt` during `update`.
7. Client-forged timestamp (`updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time`).
8. Invalid/poisoned document ID (`"acc$bad!"` or >128 chars).
9. Oversized `name` (>80 chars) or empty string `""`.
10. Oversized `trades` array (`trades.size() == 501`) or non-list `trades: "bad"`.
11. Missing required key or wrong type inside `settings` (e.g., `capitalCurrency: "EUR"` or `tradeCount: 9999`).
12. Writing to arbitrary unmodeled path `/users/u1/meta/other` or `/public/data`.
