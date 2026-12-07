# LifeOS Firestore Security Specification

## 1. Data Invariants
1. **Single-Owner Isolation**: Every user document and subcollection under `/users/{userId}/...` belongs strictly to `userId`. Only `request.auth != null && request.auth.uid == userId && request.auth.token.email_verified == true` can read or write.
2. **Master Gate**: All subcollection writes verify that the parent `/users/{userId}` document exists (or is created in the same batch via `existsAfter`) and that `incoming().ownerId == request.auth.uid`.
3. **Immutable Ownership & Creation Timestamps**: `ownerId` and `createdAt` cannot be modified after creation (`incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`).
4. **Server Timestamp Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Strict Key & Size Enforcement**: Every entity uses `keys().hasAll(...)` + `keys().hasOnly(...)` on create, `diff(existing()).affectedKeys().hasOnly(...)` on update, and `.size()` bounds on every string and array.
6. **Path Variable Hardening**: Every single-doc `get`, `create`, `update`, `delete` enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User Read**: User B attempts `get(/users/userA/transactions/tx1)` -> DENIED (`userId != request.auth.uid`).
2. **Cross-User List**: User B attempts `list(/users/userA/tasks)` -> DENIED (`resource.data.ownerId != request.auth.uid`).
3. **Identity Spoofing on Create**: User A creates `/users/userA/tasks/t1` with `ownerId: "userB"` -> DENIED (`incoming().ownerId != request.auth.uid`).
4. **Shadow/Ghost Field Injection**: User A creates `/users/userA/tasks/t1` with extra `isAdmin: true` -> DENIED (`keys().hasOnly(...)`).
5. **Unverified Email Write**: User A with `email_verified: false` creates `/users/userA/notes/n1` -> DENIED.
6. **Client Timestamp Forgery**: User A creates `/users/userA/habits/h1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
7. **Immutable Field Mutation**: User A updates `/users/userA/tasks/t1` attempting to alter `createdAt` or `ownerId` -> DENIED (`affectedKeys().hasOnly(...)`).
8. **ID Poisoning**: User A writes `/users/userA/notes/../../evil` or 200-char ID -> DENIED (`isValidId`).
9. **1MB String Exhaustion**: User A creates a task with a 10,000-char `title` -> DENIED (`title.size() <= 200`).
10. **Unbounded Array Attack**: User A updates `/users/userA/tasks/t1` with 100 `tags` -> DENIED (`tags.size() <= 15`).
11. **Value Type Poisoning**: User A updates `Task.priority` to boolean `true` -> DENIED (`isValidTask`).
12. **Orphan Subcollection Write**: User A writes `/users/userA/habits/h1` when `/users/userA` does not exist -> DENIED (`exists` / `existsAfter` Master Gate).
