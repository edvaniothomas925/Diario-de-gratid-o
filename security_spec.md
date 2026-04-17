# Security Specification: Diário da Gratidão

## Data Invariants
1. **User Profile Integrity**: Users can only create their own profile and cannot elevate their own role to 'admin' during creation.
2. **Entry Ownership**: Users can only read, create, update, and delete their own gratitude entries.
3. **Mission Isolation**: Missions concluded by a user (completions) must be linked to their own user document.
4. **Admin Monopoly**: Only admins can manage (create/update/delete) posts, missions, and practical exercises.
5. **Contact Integrity**: Anyone can send a contact message, but only admins can read or manage them.
6. **Immutable Identity**: Field like `uid`, `userId`, `authorId` must match the authenticated user and remain immutable after creation.
7. **Pillar 7 (Atomicity)**: Completion of a mission should ideally check for mission existence (though relational sync via subcollection is used).

## The "Dirty Dozen" Payloads

### 1. The Role Escalation Attack
**Attempt**: authenticated user `user123` tries to create a profile with `role: 'admin'`.
**Payload**: `{ uid: "user123", displayName: "Attacker", role: "admin" }` to `/users/user123`
**Result**: `PERMISSION_DENIED`

### 2. The Identity Spoofing (Entry)
**Attempt**: `user123` tries to create an entry for `user456`.
**Payload**: `{ uid: "user456", content: "Not mine", timestamp: 123456 }` to `/users/user456/entries/newEntry`
**Result**: `PERMISSION_DENIED`

### 3. The Shadow Update
**Attempt**: `user123` tries to update an entry adding an extra field `isVerified: true`.
**Payload**: `{ content: "Updated", isVerified: true }` to `/users/user123/entries/existingEntry`
**Result**: `PERMISSION_DENIED` (if using strict schema check)

### 4. Admin Content Hijack
**Attempt**: authenticated non-admin tries to create a mission.
**Payload**: `{ title: "Free points", description: "Easy", points: 1000, category: "Diário", active: true }` to `/missions/newMission`
**Result**: `PERMISSION_DENIED`

### 5. PII Siphoning (Contacts)
**Attempt**: authenticated non-admin tries to list all contact messages.
**Query**: `collection(db, 'contacts')`
**Result**: `PERMISSION_DENIED`

### 6. The ID Poisoning
**Attempt**: `user123` tries to create a completion with a 1MB string as missionId.
**Payload**: `{ missionId: "A".repeat(1024*1024), timestamp: 1234 }` to `/users/user123/completions/invalidId`
**Result**: `PERMISSION_DENIED` (due to `isValidId` and size checks)

### 7. Global Admin Bypass
**Attempt**: `user123` tries to write to a random path like `/config/global`.
**Payload**: `{ some: "data" }`
**Result**: `PERMISSION_DENIED`

### 8. Verification Spoofing
**Attempt**: `user123` (unverified email) tries to comment on a post where `isVerified()` is required.
**Payload**: `{ userId: "user123", userName: "Guest", content: "Hi", timestamp: 123 }` to `/posts/123/comments/456`
**Result**: `PERMISSION_DENIED`

### 9. Point Fabrication
**Attempt**: `user123` tries to increase their own points without completing a mission (direct update).
**Payload**: `{ points: 999999 }` to `/users/user123`
**Result**: `PERMISSION_DENIED` (only allowed fields/admin logic)

### 10. The Orphaned Write
**Attempt**: Creating a completion for a non-existent mission (not easily blocked in simple rules without `exists`, but we use subcollection to minimize impact).
*Note: We will use exists() check for missions.*

### 11. Comment Scraper
**Attempt**: Authenticated user tries to read private user entries of another user.
**Path**: `/users/otherUser/entries`
**Result**: `PERMISSION_DENIED`

### 12. Terminal State Lockup
**Attempt**: Updating a read contact message back to unread (if terminal status existed, but here we just restrict to admin).

## The Test Runner (Plan)
We will verify these via manual inspection and ensuring the rules handle the specific `isAdmin` case that failed.

