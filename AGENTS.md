# Lineage – Engineering & Architectural Source of Truth (SSOT)

> **Canonical Document**: This file serves as the definitive source of truth for the **Lineage** architecture, security models, data contracts, and behavioral rules. All agents and contributors must adhere to these directives.

---

## 1. Cloudflare-Native Architecture (Zero External BaaS)

Lineage runs **100% natively on Cloudflare** with zero third-party backend-as-a-service (no Supabase, Firebase, or external DBs):
- **Edge Compute**: Cloudflare Workers with [Hono](https://hono.dev) framework (`src/worker/`).
- **Database**: Cloudflare D1 (Serverless SQLite) with [Drizzle ORM](https://orm.drizzle.team) (`lineage-db`).
  - **Automated Remote Migration & Deployment Invariants**:
    - **Remote Database Migrations**: Whenever any schema changes or D1 migrations are generated (via `pnpm db:generate`), the agent MUST apply them immediately to the remote production database (`pnpm db:migrate:remote`) autonomously without waiting for explicit user instructions.
    - **Automated Production Deployment**: Whenever major feature additions, architecture changes, or bug fixes are made and verified (`pnpm typecheck` and `pnpm build`), the agent MUST deploy immediately to the remote production Cloudflare Worker and static assets (`pnpm deploy`) autonomously. Never leave bug fixes or major changes undeployed. All remote deployments must be verified with a live smoke test / health check.
- **Storage**: Cloudflare R2 bucket (`lineage-media`) with inline base64 data URI fallback up to 1,000,000 bytes.
- **Bot Protection**: Cloudflare Turnstile with graceful fallback.
- **Authentication**: Native Google OAuth 2.0 with D1 session tables, HttpOnly `SameSite=Lax` cookies, and local developer authentication when in non-production environments.

---

## 2. Permalinks & Route Architecture

### Canonical Route Architecture
- **`/` (Public Landing Page)**: The introductory onboarding and marketing page with hero value proposition, "Start a lineage", Google authentication, and guest onboarding.
- **`/home` (Home Dashboard)**: The central hub for authenticated users and returning guests:
  - **Signed-in Users**: Displays **My Lineages** (owned/administered lineages) and **Shared with Me** (lineages where user is a member or visited via shared link). Each shared lineage card provides a **Remove from list** action (`DELETE /api/lineages/:id/history`).
  - **Guest Users**: Displays **Recently Viewed on this Device** backed by browser `localStorage` (`lineage_guest_history`), with one-click **Remove** per tree, plus a prompt to sign in with Google to sync across devices.
- **`/l/:id` (Lineage Canvas)**: All lineages use permanent unguessable UUIDs: `/l/<uuid>` (e.g. `/l/a887131f-602b-445b-a9cf-6658eb240f45`).
- **Never use `/pub/` or `/priv/` in URLs**:
  - Tree visibility can change at any time (public $\leftrightarrow$ private). URLs must remain permanent so shared links, emails, and bookmarks never break.
  - Opaque URLs prevent leaking privacy metadata to network monitors or referrer headers.
- **Strict UUID Permalinks (Zero Slugs)**: Raw slugs have been completely removed from the database schema and routing. All lineages are uniquely and permanently identified via opaque UUIDs (`/l/<uuid>`) to prevent guessing, collision, or breakage upon renaming.
- **Backward Compatibility**: The client router gracefully handles legacy `/p/:id`, `/tree/:id`, and `?lineage=<id>` parameters.
- **Brand Home Action**: Clicking the Lineage logo/brand in the navbar navigates to `/home` for authenticated users (or `/` for unauthenticated visitors without history).

### Shared Lineages History & Removal Protocol
- **Automatic Visit Tracking (Signed-in Users)**: When an authenticated user accesses any shared public or unlisted lineage (`/l/:id`), the backend auto-records/touches their view in `user_lineage_views`.
- **Unified Lineage Listing**: `GET /api/lineages` aggregates:
  1. Authored lineages (`role: 'owner'`).
  2. Member/admin assignments (`role: 'admin' | 'member'`).
  3. Shared lineages visited by the user (`role: 'shared'`).
- **History Removal**: Authenticated users can remove any shared or viewed lineage from their list via `DELETE /api/lineages/:id/history`. If the user is an invited `member`, it removes their membership; if viewed, it deletes their `user_lineage_views` record. Owners cannot remove their own authored lineages via this endpoint (they must use lineage deletion).
- **Guest Local History**: Unauthenticated visitors store recently viewed lineage metadata in `localStorage` under `lineage_guest_history`. They can view their recent lineages on `/home` and remove them from browser storage at any time.

---

## 3. Strict Role-Based Access Control (RBAC) & Proposal Isolation

### Role Hierarchy
1. **`owner` (Original Creator)**:
   - The user who created the lineage (`createdBy === userId`).
   - The sole owner of the lineage.
   - Has full direct edit permissions, member invitations, role management, lineage renaming, visibility changing (`public` / `unlisted` / `private`), lineage photo / cover image editing, soft-delete, and lineage deletion.
   - Has exclusive authority to change the share link type (visibility) and lineage preview photo.
   - Has exclusive authority to permanently purge the Recycle Bin (`DELETE /api/lineages/:id/bin`).
   - Has exclusive authority to edit the permissions of every admin however they like.
   - Immutable: cannot be removed or demoted.
2. **`admin` (Appointed Administrator with Customizable Permissions)**:
   - Collaborator with granular permissions that can be edited independently by the owner:
     - `canApprove`: Review proposals on canvas & avatar inspector.
     - `canEdit`: Directly edit tree relatives, add relatives via canvas handles (`+`).
     - `canDelete`: Soft-delete relatives and access the Recycle Bin.
     - `canAddAdmin`: Invite other admins and members to the lineage (delegable invitation authority).
   - Any combination of permissions can be granted or revoked by the owner at any time.
   - **Delegated Invitation Rules**: An admin with `canAddAdmin` may invite new collaborators, but may only grant `canApprove` and `canEdit` (defaults to true). `canDelete` and `canAddAdmin` are forcibly set to `false` for invitations created by non-owner admins, preventing privilege escalation.
   - **Creator-Exclusive Exclusions**: Admins CANNOT change lineage visibility/share link type (`public` / `unlisted` / `private`) or change the lineage cover/social preview photo. Those privileges are strictly reserved for the owner/creator.
   - Cannot modify member roles or other collaborators' permissions.
3. **`member` (Registered User)**:
   - Invited to private or shared lineages.
   - Can view the tree and propose additions/modifications.
   - **STRICT PROPOSAL ISOLATION**: Members can NEVER view other people's pending proposals or access the review drawer.
   - Elevated permissions are permanently disabled (`canApprove: false, canEdit: false, canDelete: false, canAddAdmin: false`).
4. **`guest` (Non-signed-in Visitor)**:
   - Anonymous visitor without an authenticated account (`user === null`).
   - **Lineage Access**: Can view public and unlisted lineages (`/l/:id`). Strictly barred from private lineages (returns HTTP 403 Forbidden).
   - **Proposing Additions & Edits**: Can propose new relatives and suggest edits to existing relatives on the canvas. Submissions require Cloudflare Turnstile human verification.
   - **Ephemeral In-Session Feedback**: Submitted proposals render on their canvas with pulsing outlines (`animate-pulse`) for the duration of their session (cleared upon page reload).
   - **Local Device History**: Visited lineages are tracked locally in browser `localStorage` (`lineage_guest_history`) and surfaced on `/home` with one-click removal.
   - **Strict Concealment & Isolation**: Completely barred from viewing other contributors' pending proposals, approving/rejecting proposals, soft deletes, the Recycle Bin, and member management.

### Role & Permission Management (Role Revocation & Demotion)
- **Dynamic Role Management (`PATCH /api/lineages/:id/admins/:userId`)**:
  - The lineage owner (Creator) can modify collaborator roles (`role: 'admin' | 'member'`) and granular permissions (`canApprove`, `canEdit`, `canDelete`, `canAddAdmin`) directly.
  - **Editing Admin Permissions**: The owner can customize every admin's permissions to any combination (`canApprove`, `canEdit`, `canDelete`, `canAddAdmin`) with immediate real-time effect.
  - **Taking Away Roles & Demotions**:
    - **Demoting Admins to Members**: The owner can demote any `admin` to a `member`, immediately stripping all elevated privileges (`canApprove = false, canEdit = false, canDelete = false, canAddAdmin = false`).
    - **Promoting Members to Admins**: The owner can promote any `member` to an `admin` and customize their permissions.
    - **Granular Permission Stripping**: The owner can selectively strip specific permissions (`canApprove`, `canEdit`, `canDelete`, `canAddAdmin`) from an admin without demoting them.
    - **Complete Access Revocation (`DELETE /api/lineages/:id/admins/:userId`)**: The owner can completely remove any collaborator from the lineage. The lineage creator is immutable and cannot be demoted or removed.
  - **Owner-Exclusive Authority**: Only the owner may grant or revoke `canDelete` and `canAddAdmin`. Admins with `canAddAdmin` may invite collaborators but can never confer those two elevated permissions, guaranteeing that administrative delegation cannot escalate into delete or re-delegation authority.

### The Proposal Isolation Invariant
- **Canvas-Native Single Action**: To eliminate redundant UI triggers and clutter, the top navbar Proposals button is eliminated. All pending proposals are surfaced directly on the canvas nodes where they belong (green for edits, blue for additions).
- **Backend Data Gating**: `GET /api/lineages/:id/proposals` strictly requires `requireLineageAdmin()`. Returns **HTTP 403 Forbidden** to non-admins.
- **Client Memory Protection**: If `role` is not `owner` or `admin`, `api.listProposals` is never invoked, and client proposals state remains `[]`. Proposals data never leaks into the client memory of untrusted users.

### Canvas Interaction & Viewport Pan Model (Zero Edit Toggle)
- **Zero Edit Toggle Button**: The artificial Edit/Done toggle button has been removed from the navbar and canvas. Canvas interaction is seamless and unified across all roles.
- **Mobile & Tablet Interaction Contract**:
  - Cards are **not draggable** on mobile and tablet (`nodesDraggable={false}`, `draggable={false}`). They strictly remain in their clean, auto-aligned positions.
  - **Naturally Light Inertia Scrolling**: Touching and dragging anywhere on the screen (including on top of cards) scrolls/pans the canvas with fluid 1:1 finger tracking and butter-smooth inertia momentum (1.75x fling release velocity and 0.984 exponential glide).
  - **Native Two-Finger Pinch-to-Zoom**: Pinching with two fingers on mobile and tablet scales the canvas fluidly between 0.02x and 2.5x centered around the fingers' midpoint with real-time viewport transform. When one finger lifts, the gesture transitions seamlessly back to single-finger panning without jumps or hitches.
  - **Strict Drag vs Tap Differentiation**: Card clicks track pointer displacement. Any movement exceeding 7px or active canvas drag is classified as pan/zoom and will NEVER open the person inspector drawer. Only clean taps open the detail drawer.
  - Directional `+` handles are **permanently visible** on mobile and tablet (`opacity-90 hover:opacity-100`) because touch screens lack hover capability.
- **Desktop PC Interaction Contract**:
  - Cards are **draggable** on PC (`nodesDraggable={true}`, `draggable={true}`) allowing users to arrange custom positions.
  - Directional `+` handles are **revealed on hover** (`opacity-0 group-hover:opacity-100 group-focus-within:opacity-100`).
  - Clicking a card opens the person inspector drawer.
- **Unified On-Canvas Auto-Align Control (Replaces 3-Button Stack)**:
  - The redundant 3-button zoom/fit stack (`+`, `-`, `[ ]`) has been completely replaced across mobile, tablet, and desktop layouts by a single on-canvas **Auto-align** button anchored at `bottom-left`.
  - Tapping or clicking this button recomputes the Dagre hierarchical layout and smoothly animates the viewport (`fitView` with 450ms duration, responsive padding, and maxZoom clamp) so the entire lineage tree is brought cleanly in front of the user if they were lost in empty canvas space.

### Delete Concealment & Recycle Bin (Soft Delete) Architecture
- **Strict Delete Concealment**: Normal members (`member`) and anonymous visitors (`guest`), as well as admins without the `canDelete` permission, must NEVER see any Delete buttons, Bin triggers, or deleted content. The Delete action and Recycle Bin are completely concealed from their UI and client memory.
- **Recycle Bin in Profile Bar**: The Recycle Bin is housed directly in the user profile menu with a real-time notification badge indicator strictly for new/unseen binned items (`unseenBinCount > 0`) rendered on the profile pill trigger, which automatically clears once the recycle bin is opened and remains cleared across reloads.
- **Independent Avatars & New Branches**: Unconnected/solo relatives can be initiated directly on the canvas via the high-visibility `[+ New branch]` button in the canvas controls. This allows distant branches and unlinked ancestors to be preserved immediately without waiting for bridge ancestors to be mapped.
- **Backend Gating**: All Bin endpoints (`GET /api/lineages/:id/bin`, `POST /api/lineages/:id/bin/:id/restore`) strictly require `requireLineagePermission(access, 'canDelete')` and return **HTTP 403 Forbidden** to unauthorized users.
- **Deleter Attribution**: When a relative is soft-deleted, the database records `deletedAt` and `deletedBy` (user ID). The Recycle Bin surfaces the deleter's full name, email, and timestamp.
- **Creator-Exclusive Permanent Purge**: Emptying the bin (`DELETE /api/lineages/:id/bin`) or permanently purging an individual record (`DELETE /api/lineages/:id/bin/:personId`) is strictly gated to the **original lineage creator** (`access.lineage.createdBy === actor.id`). Administrators cannot permanently wipe deleted records.

### Lineage Export Architecture & Formats
- **Canonical Trigger in Profile Bar**: Export is accessible via the user profile menu dropdown (`Export lineage`) whenever viewing an active tree (`current`). For unauthenticated visitors viewing a tree, an Export button is surfaced directly in the canvas toolbar.
- **Export Modal (`ExportModal.tsx`)**: Provides 5 instant download formats:
  1. **Standard GEDCOM 5.5.1 (`.ged`)**: Universal genealogy interchange format for Ancestry, MyHeritage, FamilySearch, Gramps, and RootsMagic with full individuals (`INDI`), family structures (`FAM`), vital events, and notes. (Free & Pro)
  2. **High-Res Vector SVG (`.svg`)**: Full vector graphic representation of the tree layout for 4K prints and archival viewing without watermarks. (Free & Pro)
  3. **Lineage JSON Backup (`.json`)**: Portable structured backup containing lineage metadata, relatives with canvas coordinates, and family relationships. (Free & Pro)
  4. **Spreadsheet CSV (`.csv`)**: Tabular export of all relatives, dates, birth/death places, and biographies. (Free & Pro)
  5. **Bulk Media & Photo Archive (`.zip`)**: Packaged archive of all original high-resolution ancestor portraits and metadata. Gated strictly to **Pro** to preserve edge media storage and egress bandwidth.
- **Export Gating Policy**: Pure data portability (GEDCOM, SVG, JSON, CSV) is completely free without watermarks; only resource-intensive bulk media packaging (.zip) is gated to Pro ($5/year).

---

## 4. Proposals & Diff Auditing Protocol

### Visual Canvas Proposal Highlighting (Admins & Creators Only)
- **Modified Existing Cards (Emerald Green)**:
  - If a pending proposal edits an existing person, that card renders with an **emerald green border & glowing ring** (`border-emerald-500 ring-2 ring-emerald-400/50 shadow-emerald-500/30`) and a *"Proposed edit"* badge.
  - Clicking this card opens the right-side avatar inspector drawer matching the standard avatar layout, highlighting modified fields in emerald with "Previously: [old value]" strikethrough, and providing one-click **Approve** and **Reject** buttons in the footer.
- **Brand New Cards (Sky Blue)**:
  - If a pending proposal introduces a whole new relative (`action === 'create'`), it appears directly on the canvas as a **sky blue card** (`border-sky-500 ring-2 ring-sky-400/50 shadow-sky-500/30 bg-sky-50/40 dark:bg-sky-950/30`) connected by a dashed lineage edge to its anchor relative.
  - Clicking the blue card opens the exact same right-side avatar inspector displaying the proposed portrait and all vital details, with one-click **Approve** / **Reject** in the footer.
- **Proposal Isolation**: Regular members and anonymous visitors NEVER see other users' pending proposals; they see only confirmed, approved lineage nodes, plus their own submitted proposals (see Contributor Proposal Persistence below).

### Multi-Node Branch Drafting & Proposals
- **Active Draft Node Handles**: Draft relative nodes retain active directional handles (`+`), allowing users to draft multi-generational or multi-relative family clusters (e.g. uncle, his wife, and children) in a single canvas session.
- **Atomic Branch Submission**: All staged draft persons and interconnecting relationships are bundled into a single proposal in D1 using client temporary IDs (`temp:*`).
- **In-Order Resolution on Approval**: During proposal approval in `src/worker/routes/proposals.ts`, newly created persons are inserted first to generate real UUIDs. The backend resolves all intra-proposal relationship references from the temporary ID map before executing relationship insertions, guaranteeing that multi-relative family clusters are committed atomically in one transaction.

### Dual-Model Relative Connection (Connecting Disjoint Relatives)
- **Model A: Desktop Canvas Drag-to-Connect**:
  - React Flow node handles are connectable (`isConnectable={true}`). Users can drag an edge from one relative card to another.
  - On drop, an interactive connection modal asks: *"How is [Person A] related to [Person B]?"* with options (*Parent, Child, Spouse, Sibling, Guardian*).
  - Admins commit the relationship directly to D1. Non-admins submit a relationship proposal.
- **Model B: Mobile & Precision In-Drawer Canvas Picker**:
  - In `PersonInspectorDrawer.tsx`, the "Connect relative" action is accessible to all users (showing "Propose connection" for non-admins).
  - Tapping **"Select on canvas"** enters canvas target mode, surfacing a floating top banner: *"Tap any relative on the canvas to connect with [Name]"*.
  - Tapping any card on canvas immediately establishes the relationship without manual keyboard searching.
- **Disjoint Component Side-by-Side Layout**:
  - `src/client/lib/layout.ts` partitions the lineage graph into disjoint connected components (branches).
  - Each family cluster is laid out independently using generation leveling, and clusters are positioned side-by-side with 112px separation so unlinked branches never collide or overlap.

### Contributor Proposal Persistence & Live Canvas Feedback
- **Submitted Proposal Retained on Canvas**: When a non-admin (logged-in member or guest) submits a proposal (either creating a new relative or editing an existing person), the proposed change does NOT vanish.
  - **Pending State**:
    - **Proposed Relative**: Sky blue card with "Proposed relative" badge connected to its anchor relative (`animate-pulse hover:animate-none`).
    - **Proposed Edit**: Emerald green glowing ring on the person's card with "Proposed edit" badge (`animate-pulse hover:animate-none`).
  - **Rejected State (Red/Rose Border & Direct Cross Button Dismissal)**:
    - If an admin rejects a proposal, it renders on the contributor's canvas with a **rose/red border & glowing ring** (`border-rose-500 ring-2 ring-rose-400/50 shadow-rose-500/30 bg-rose-50/40 dark:bg-rose-950/30`) and a *"Proposal rejected"* (or *"Edit rejected"*) badge without pulsing.
    - **Direct Cross (X) Dismiss Button on Avatar**: Rejected avatars render a high-visibility circular cross button (`X`) in the top-right corner (`-right-2 -top-2 bg-rose-600 hover:bg-rose-700 text-white ring-2 ring-parchment`). Clicking this `X` button immediately dismisses and purges the rejected proposal from canvas, state, and browser storage without opening the drawer.
    - Clicking the avatar body opens the inspector displaying:
      - Rose rejection alert with reviewer name, timestamp, and optional reviewer note/message (`proposal.reviewNote ?? proposal.rejectReason`).
      - A **"Dismiss proposal"** action that also removes the rejected proposal from canvas, local cache, and server database (`DELETE /api/lineages/:id/my-proposals/:id`).
      - An **"Edit & Resend proposal"** action: When the contributor modifies any detail (such as uploading an ancestor photo requested in the reviewer feedback, updating names, dates, or bio), an interactive **"Resend proposal"** button becomes active. If no changes have been made, the button remains strictly disabled and non-clickable. Resubmitting calls `POST /api/lineages/:id/proposals/:id/resubmit`, resetting the proposal status to pending in D1 and turning the canvas card back to a pulsing pending state.
- **In-Drawer Contributor View & Reviewer Feedback**:
  - For pending proposals: displays *"Pending review by admin"* alongside a *"Close"* button.
  - For approved proposals: when opened, displays an emerald callout with reviewer note/message if provided by the reviewer.
  - For rejected proposals: displays the rejection message and a *"Dismiss proposal"* button.
- **Reviewer Message Input (Admins & Owners)**:
  - When reviewing pending proposals, the right-side inspector provides an optional *"Message to submitter (optional)"* text field.
  - The reviewer's note is attached atomically upon clicking **Approve** or **Reject** and persisted in `proposals.review_note` and `proposals.reject_reason`.
- **"My Proposals" Modal & History Interface**:
  - Contributors access a dedicated **"My proposals"** item directly in the user profile dropdown (with canvas cards providing direct in-place access for active proposals).
  - Features real-time status badge indicators (rose badge if rejected proposals exist, amber if pending).
  - Provides filter tabs (*All*, *Pending*, *Approved*, *Rejected*), submission timestamps, reviewer messages, "View on canvas" navigation, and "Dismiss" for rejected proposals.
  - Backed by `GET /api/lineages/:id/my-proposals` for signed-in users and `POST /api/lineages/:id/guest-proposals/status` for anonymous guests.
- **Session & Refresh Persistence Rules**:
  - **Logged-In Contributor**: Their submitted proposals are synchronized with `GET /api/lineages/:id/my-proposals` and backed by `localStorage` under `lineage_my_proposals_${lineageId}_${userId}`. Across page reloads, pending and rejected proposals remain visible until approved or dismissed.
  - **Anonymous Guest**: Proposals are persisted in `localStorage` under `lineage_my_proposals_${lineageId}_guest`. On reload, proposal statuses and reviewer feedback notes are refreshed from the server via `POST /api/lineages/:id/guest-proposals/status`. Proposals remain visible until approved (pruned) or dismissed via the cross button on the avatar node or inspector.
- **Auto-Pruning on Approval**: When official tree data loads from the server and includes an approved person or update, matching locally tracked proposals are automatically pruned from client storage.

### Person Revision History & Commit Log
- The right-side inspector drawer includes a dedicated **History** button (strictly gated to `owner` and `admin`).
- Clicking **History** fetches the person's revision timeline via `GET /api/lineages/:id/persons/:id/history`.
- Displays commit cards detailing:
  - Date and exact timestamp.
  - Submitter name, email address, and role badge (`Creator`, `Admin`, or `Contributor`).
  - Commit status badge (Approved / Pending / Rejected).
  - Reviewer attribution: Displays reviewer's full name, email address, role badge, and review/rejection notes (`Approved by ...` or `Rejected by ...`).
  - Granular field-level changes applied in that revision (only changed fields, old strikethrough $\rightarrow$ new bold).
- **Universal Direct Action Audit Logging**:
  - Direct updates by Admins/Creators (`PATCH /api/lineages/:id/persons/:id`), new relative creations (`POST /api/lineages/:id/persons`), and historical restorations (`POST /api/lineages/:id/persons/:id/history/:changeId/apply`) automatically generate approved audit log records with author email attribution, guaranteeing zero blind spots in tree history.
- **Creator-Exclusive Granular Historical Restoration (`POST /api/lineages/:id/persons/:personId/history/:changeId/apply`)**:
  - The lineage creator (`owner`) has exclusive authority to cherry-pick or revive changes from past proposals (including those previously rejected by administrators, or older superseded revisions).
  - Normal admins and members cannot see or execute historical application (strictly returns **HTTP 403 Forbidden**).
  - **Granular Actions**: Individual historical entries provide distinct buttons:
    - **Apply photo**: Extracts and applies strictly the `photoKey` from that revision without overriding textual details, adjusting storage quota accounting accordingly.
    - **Apply info**: Extracts and applies strictly the biographical and vital fields (`name`, `birthDate`, `deathDate`, `birthPlace`, `deathPlace`, `bio`, etc.) while leaving the current live portrait untouched.
  - Applying a historical change immediately updates the live relative on the canvas and in the inspector with zero data loss or re-uploading.

### In-Inspector Visual Diffs
- The inspector drawer (`PersonInspectorDrawer.tsx`) displays:
  1. **Visual Photo Diff**: If a portrait was updated, render the proposed photo in the standard 3:4 portrait card, with a "Proposed new portrait" badge and previous photo reference.
  2. **Field-Level Diffing**: Compare `existing` person state with `proposed` payload. Changed fields feature emerald borders and a "Previously: [value]" label with strikethrough.
  3. **Status & Actions**: One-click **Approve** (applies batch SQL statement atomically in D1) or **Reject** with in-drawer confirmation.

---

## 5. Human Verification (Turnstile) Safeguards

- **Authenticated Exemption**: Authenticated/signed-in users automatically bypass Turnstile captcha verification. Logged-in humans are already authenticated by Google OAuth or session cookies.
- **Unconfigured Graceful Pass-Through**: If `TURNSTILE_SECRET_KEY` is not provisioned in Cloudflare environment secrets, verification passes rather than blocking human users with 403 errors.
- **Testing Token Support**: Cloudflare test tokens (`1x00000000000000000000AA`, `XXXX.DUMMY.TOKEN.XXXX`) must always be accepted.

---

## 6. Photo & Media Invariants

- **Aspect Ratio**: Standard 3:4 portrait ratio for all ancestor cards.
- **Crop Pipeline**: Client-side interactive cropping modal with zoom, pan, and real-time preview before uploading. Output is automatically rendered to a 1200×1600 canvas and compressed to WebP at 85% quality (`image/webp`, 0.85), producing high-fidelity ~150–250 KB portraits.
- **Storage Strategy**:
  - Primary: Cloudflare R2 bucket (`lineage-media`) via pre-signed URL or worker upload proxy.
  - Fallback: High-resolution data URI stored directly in D1 up to 1,000,000 characters.
- **Storage Quota & Accounting**:
  - Every lineage starts with a default free storage cap of **100 MB** (`104,857,600` bytes), capable of holding ~500 optimized ancestor portraits.
  - `POST /api/media` verifies that `storageUsedBytes + file.size <= storageLimitBytes` and rejects over-limit uploads with HTTP 413.
  - Upon successful upload, `storageUsedBytes` is atomically incremented on the lineage record.
  - Lineage settings surface a real-time progress meter showing consumed bytes and percentage capacity.

---

## 7. Universal UI/UX Invariants

- **Right-Side Inspector Drawer (`PersonInspectorDrawer.tsx`)**:
  - Clicking any person avatar or card never opens a centered popup modal. Instead, it opens a right-side docked inspector tab (`w-[420px]`) displaying their photo, vital dates, and bio.
  - Adding a relative via `+` handles instantly generates a temporary **empty placeholder box** on the canvas connected to the anchor person. Clicking that placeholder box focuses the right-side inspector.
  - For non-admins/proposers, the relative is only permanently saved and propagated to the shared lineage tree once approved by an admin.
- **Dark & Light Mode Parity**: Semantic CSS variables and Tailwind classes (`dark:bg-zinc-950`, `dark:text-zinc-100`, `dark:border-zinc-800`). Never hardcode arbitrary grays that break theme parity.
- **Production Cleanliness (Zero Demo Clutter)**: Production user interfaces must not display intrusive "Load demo" badges, pills, or duplicate buttons.
- **Single-Action Rule**: Every user intent on any screen must have exactly one canonical trigger. No duplicate CTAs in the same viewport.
- **Auto-Align Layout**: Dagre hierarchical layout engine arranges multi-generation trees automatically without manual node juggling.
- **Canvas Relationship Label Toggle**:
  - The top navbar provides a canonical **Relationships** toggle button (`Waypoints` icon) beside Auto-align, accessible to all users (creators, admins, members, guests).
  - Defaults to **OFF** (`showRelationships = false`).
  - When enabled, connecting lineage edges display elegant centered pills indicating the relationship kind (`Spouse`, `Sibling`, `Parent`, `Child`, `Guardian`).
  - When creating a new relative avatar (via `+` handles) or reviewing proposed additions, relationship labels are automatically computed and attached to connecting draft edges.
- **Full-App Localization (English & Hindi) & Dual-Script Avatars**:
  - **Zero-Latency i18n Architecture**: Powered by a lightweight `useSyncExternalStore` hook (`src/client/hooks/useLocale.ts`) reading and writing `localStorage['lineage_locale']`. Works identically for unauthenticated guests and authenticated users, auto-syncing across browser tabs via storage events. Automatically sets `document.documentElement.lang = locale`.
  - **Global Language Selector Popover (Left of Theme)**: Positioned directly to the left of the theme toggle in the top navbar on every screen. Toggles between English (`en`) and हिन्दी (`hi`).
  - **Dual-Script Avatar Adaptation**:
    - **English Mode (`en`)**: Primary headline is the English/Latin name (`person.name`), with secondary/Devanagari name (`person.nameAlt`) subtitled in parentheses if provided.
    - **Hindi Mode (`hi`)**: Whole application UI translates into authentic Hindi. On canvas avatars, the Devanagari/Hindi native name (`person.nameAlt`) takes center stage as the headline, with English/Latin name (`person.name`) subtitled in parentheses.
  - **Canvas Relationship Edge Translation**: When relationships toggle is ON, connecting edge labels dynamically translate (*जीवनसाथी, पिता, माता, संतान, सहोदर, अभिभावक*).
  - **Soft Non-Blocking Script Validation**:
    - Name inputs in `AddPersonModal`, `EditPersonModal`, and `PersonInspectorDrawer` feature gentle, non-blocking informational badges (`src/client/lib/scriptCheck.ts`).
    - If Devanagari script is typed into the primary/English name field, or Latin characters in the native name field, an informational hint appears.
    - Never disables buttons, blocks form submission, or obstructs saving.
- **Mobile Navbar & Slide-Over Drawer Architecture**:
  - **Mobile Top Bar (< sm / sm:hidden)**: Extremely minimal and decluttered upside bar containing strictly:
    - *Left*: Touch-friendly Hamburger Menu button (`Menu` icon) opening the vertical left slide-over drawer + Brand logo (`Trees` + "Lineage").
    - *Right*: Language selector popover (`Languages`), Theme toggle (`Sun` / `Moon`), and authentication trigger:
      - Authenticated: Only the clean circular avatar button (`h-8 w-8 rounded-full`), suppressing names, badges, and chevrons. Tapping opens the user menu.
      - Unauthenticated: Single "Sign in" pill button.
  - **Mobile Left Slide-Over Drawer**: Housing all navigation and tree manipulation commands in an accessible vertical sheet:
    - Current Lineage details, visibility badge, switch lineage popover, "+ Create new lineage", and "Dashboard" link.
    - Contextual tree actions (Auto-align, Relationships toggle with real-time On/Off state, Share lineage, Member management, Export lineage, Recycle bin, My proposals).
    - Plans & pricing, Dev login.
- **Global Error Boundary Protection**: Wrapped in `<ErrorBoundary>` (`src/client/components/ErrorBoundary.tsx`) across root application boundaries to catch any unexpected runtime exceptions and prevent full white/blank screen crashes.

---

## 8. High-Efficiency Caching & Instant Shared Link Loading

Public and shared lineages (`/l/:id`) are optimized for sub-100ms first paint and instant subsequent reloads:

### Static Asset Immutable Caching
- **Hashed Assets (`/assets/*`)**: Served with `Cache-Control: public, max-age=31536000, immutable`. Browsers never revalidate immutable bundles across sessions.
- **HTML Shell (`/index.html`)**: Served with `Cache-Control: public, max-age=0, must-revalidate` so client updates are immediately recognized without stale bundle drift.

### Cloudflare Edge Caching & ETag Validation
- **Deterministic ETag**: Computed from lineage metadata, updated timestamps, person count, relationship count, and access role.
- **HTTP 304 Not Modified**: If `If-None-Match` matches the computed ETag, the worker immediately short-circuits with HTTP 304 and 0 body bytes.
- **Edge Cache**: Anonymous requests to public/unlisted lineages are cached at Cloudflare's Edge using `caches.default` with `Cache-Control: public, max-age=15, stale-while-revalidate=120`.

### Client-Side SWR & Zero-Waterfall Boot
- **Synchronous Path Extraction**: The router parses the target lineage ID directly from the URL pathname (`/l/:id`) before React's first render.
- **SWR Session Storage**: If cached tree data exists in `sessionStorage` (`lineage_tree_<id>`), state is initialized immediately on mount. The tree renders in **0 milliseconds** with zero loading spinner or layout shift.
- **Parallel Network Requests**: On boot, `api.getTree` is fetched concurrently with `api.getConfig()`, `api.getMe()`, and `api.listLineages()`, eliminating sequential network waterfalls. Redundant duplicate fetches are suppressed.

### Social Preview & Open Graph Architecture (WhatsApp, Telegram, Twitter, iMessage)
- **Lineage Cover & Share Image (`coverImageKey`)**: Lineage owners and editors can upload and frame a custom landscape preview image (`1200×630`, 1.91:1 aspect ratio) directly from the **Share** modal. Uploads run client-side NSFW checks before saving.
- **Public Cover Delivery (`GET /api/lineages/:id/cover`)**: A dedicated public media endpoint serving the lineage preview image for social crawlers:
  - If stored in Cloudflare R2 (`MEDIA_BUCKET`): streams the binary image with `Content-Type: image/jpeg` (or WebP), immutable caching (`public, max-age=31536000, immutable`), and deterministic ETag validation.
  - If stored in fallback base64 data URIs: parses the binary payload into Uint8Array chunks and streams with `public, max-age=86400`.
  - If hosted externally: issues a `302 Found` redirect.
  - If the lineage is `private` or lacks a cover image: returns `404 Not Found` to prevent leaking private tree metadata.
- **Dynamic Edge Meta Tag Streaming (`HTMLRewriter`)**: When crawlers (WhatsApp, Facebook, Twitter, Slack, Telegram, Discord, Googlebot) or browsers request `/l/:id` (or `/tree/:id`, `/p/:id`):
  - Cloudflare Worker inspects the requested lineage in D1 serverlessly.
  - Uses `HTMLRewriter` to dynamically inject `<title>`, `<meta name="description">`, `<meta property="og:title">`, `<meta property="og:description">`, `<meta property="og:image">` (pointing to `${origin}/api/lineages/${lineageId}/cover`), `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`, and `<meta name="twitter:card" content="summary_large_image">`.
  - Strips any default static Open Graph tags to ensure zero duplicate tag conflicts across all social platforms.

---

## 9. Edge Rate Limiting & Anti-Abuse Defense Architecture

To protect Cloudflare D1 compute, R2 storage budgets, and upstream resources from scripted abuse, scrapers, and denial-of-service loops, the backend enforces a multi-tier sliding-window rate limiter in [`src/worker/lib/rateLimit.ts`](./src/worker/lib/rateLimit.ts).

### Dual-Window Sliding Architecture
Every rate limiter enforces two concurrent windows:
1. **Short Burst Window** (2–5 seconds): Blunts fast scripted bursts (e.g. loops firing 100 req/sec).
2. **Sustained Window** (60 seconds to 10 minutes): Governs throughput across normal human activity.

### Human Capability Limits Matrix

| Endpoint Scope | Target Route | Guest Limit | Member Limit | Admin Limit | Owner Limit | Key Identity |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Media Uploads** | `POST /api/media` | **Burst:** 1 / 3s<br>**Window:** 3 / min | **Burst:** 2 / 5s<br>**Window:** 8 / min | **Burst:** 3 / 5s<br>**Window:** 15 / min | **Burst:** 5 / 5s<br>**Window:** 25 / min | IP (guests) / User ID + IP |
| **Proposals** | `POST /api/lineages/:id/proposals` | **Burst:** 1 / 5s<br>**Window:** 5 / min | **Burst:** 2 / 5s<br>**Window:** 12 / min | **Burst:** 2 / 5s<br>**Window:** 12 / min | **Burst:** 2 / 5s<br>**Window:** 12 / min | IP (guests) / User ID |
| **Tree Mutations** | `POST/PATCH/DELETE /persons`, `/relationships` | Blocked (403) | Blocked (403) | **Burst:** 5 / 2s<br>**Window:** 45 / min | **Burst:** 5 / 2s<br>**Window:** 45 / min | User ID + IP |
| **Lineage Creation** | `POST /api/lineages` | Blocked (401) | **Window:** 3 / 10min | **Window:** 3 / 10min | **Window:** 3 / 10min | User ID |
| **Auth Operations** | `/api/auth/*` | **Burst:** 3 / 2s<br>**Window:** 15 / min | **Burst:** 3 / 2s<br>**Window:** 15 / min | **Burst:** 3 / 2s<br>**Window:** 15 / min | **Burst:** 3 / 2s<br>**Window:** 15 / min | IP |
| **Global API Baseline** | `/api/*` (reads & misc) | **Window:** 60 / min | **Window:** 180 / min | **Window:** 180 / min | **Window:** 180 / min | IP (guests) / User ID |

### HTTP 429 Protocol & Headers
When any client breaches a threshold:
- **HTTP Status**: `429 Too Many Requests`
- **Standard Headers**:
  - `Retry-After: <seconds>` (calculated dynamically from the oldest timestamp in the active window)
  - `X-RateLimit-Limit: <number>`
  - `X-RateLimit-Remaining: 0`
  - `X-RateLimit-Reset: <epoch_seconds>`
- **Response Body**:
  ```json
  {
    "error": "Too many requests. Please wait a moment before trying again.",
    "retryAfter": 5
  }
  ```
- **Health Exemption**: `/api/health` is strictly bypassed from rate limiting to preserve edge monitoring.

---

## 10. Pricing Tiers, Plan Comparison & Hard Quotas (Zero-Loophole Invariant)

To guarantee sustainable edge compute, prevent resource depletion, and provide transparent genealogical scaling, Lineage enforces server-side hard quotas across three canonical plans:

### Canonical Plan Comparison

| Feature / Limit | **Free (Standard)** 🌱 | **Pro (Annual)** 🌿 | **Decade Vault (10-Year Archival)** 🏛️ *(Best Value)* |
| :--- | :--- | :--- | :--- |
| **Pricing** | **$0** (Free Forever) | **$5 / year** | **$40 for 10 years** (~$4.00/yr) |
| **Owned Lineages Cap** | **3 lineages** | **25 lineages** | **100 lineages** |
| **Storage Cap per Lineage** | **100 MB** (~500 WebP portraits) | **5 GB** (~25,000 WebP portraits) | **10 GB** (~50,000 WebP portraits) |
| **Max Relatives per Lineage** | **500 relatives** | **10,000 relatives** | **50,000 relatives** |
| **Max Collaborators per Lineage** | **5 collaborators** | **50 collaborators** | **250 collaborators** |
| **Max Pending Proposals Cap** | **50 proposals** | **300 proposals** | **500 proposals** |
| **Data Portability Exports** | GEDCOM 5.5.1, 4K Vector SVG, JSON, CSV (Watermark-free) | GEDCOM 5.5.1, 4K Vector SVG, JSON, CSV (Watermark-free) | GEDCOM 5.5.1, 4K Vector SVG, JSON, CSV (Watermark-free) |
| **Bulk Media Archive Export (.zip)** | Pro / Archival only | **✓ Included** (Original portraits + manifest zip) | **✓ Included** (Original portraits + manifest zip) |
| **Dual-Language & Multi-Script** | Included | Included | Included |
| **Audit Log & Revisions** | Lifetime immutable revision log | Lifetime immutable revision log | Lifetime immutable revision log |
| **Archival Lifespan Guarantee** | Active session | 1 year renewable | 10 years guaranteed preservation |
| **Customer Support Distinction** | None (Zero artificial support tiers) | None (Zero artificial support tiers) | None (Zero artificial support tiers) |

### Plan Upgrades, Switching & Transition Lifecycle (`POST /api/user/plan`)
1. **Dynamic Tier Upgrades**:
   - Authenticated users can transition between `free`, `pro`, and `patron` (Decade Vault) via the canonical `/pricing` page or the in-app `PlanComparisonModal`.
   - Calling `POST /api/user/plan` atomically updates `users.plan` and `users.planExpiresAt` in D1 and cascades the updated quotas (`tier`, `storageLimitBytes`, `maxPersons`, `maxCollaborators`) to all lineages authored/owned by the user (`lineages.createdBy === user.id`).
   - **Expiration Lifecycle (`planExpiresAt`)**:
     - `patron`: Sets expiration to 10 years into the future (`10 * 365.25 days`). If user already has an active future expiration date, it adds 10 years to the current expiration.
     - `pro`: Sets expiration to 1 year into the future (`365.25 days`), extending from current expiration if already active.
     - `free`: Clears `planExpiresAt` (`null`).
   - **Expired Plan Fallback**: In `readSession`, if `planExpiresAt` has passed, the user's active session is dynamically evaluated as `free`, preventing unpaid access while keeping their existing family trees, relatives, and photos safely accessible.
   - The API returns `{ ok: true, plan, user }`, allowing the client to apply optimistic state updates immediately without waiting for background cache invalidation.
2. **Guest Onboarding**:
   - Unauthenticated visitors exploring `/pricing` or triggering Pro/Archival features (such as bulk media zip packaging) are prompted to sign in with Google OAuth before applying the upgrade.
3. **Zero Support Distinction**:
   - "Priority support" and artificial support tiers are strictly omitted from all data contracts, schemas, and comparison interfaces. All family genealogists receive the same robust edge reliability.
4. **Lifetime Revision History Rationale**:
   - All Free, Pro, and Decade Vault tiers provide lifetime immutable revision history and rollback capabilities. Cloudflare D1 serverless SQLite stores revision deltas averaging ~300–500 bytes; 10,000 edits consume less than 5 MB of the included 5 GB D1 database tier, costing virtually $0.00 while guaranteeing archival integrity.
5. **Data Portability vs. Heavy Media Egress Policy**:
   - Pure genealogical data portability (standard GEDCOM 5.5.1, 4K Vector SVG, Lineage JSON, CSV) is 100% free forever for all users without watermarks or downscaling, generated client-side with zero Cloudflare worker compute or egress cost.
   - Bulk media packaging (`generateMediaArchiveZip`) fetches all original ancestor portraits from Cloudflare R2 and packages them into a `.zip` archive on demand. This heavy egress and memory feature is gated strictly to Pro and Decade Vault tiers ($5/year or $40/10-years) to prevent denial-of-wallet resource depletion.

### Hard Quota & Anti-Loophole Invariants

1. **Mandatory Lineage Media Scoping**:
   - `POST /api/media` strictly requires a valid `lineageId`.
   - Before accepting any upload, the backend verifies `storageUsedBytes + file.size <= storageLimitBytes`.
   - If exceeded, returns **HTTP 413 Payload Too Large** (`"Lineage storage quota exceeded. Upgrade to Pro for more space."`).
   - Upon upload, `storageUsedBytes` is atomically incremented on the lineage record.
2. **Inline Base64 Byte Accounting**:
   - Submitting `photoKey` directly via `POST /api/lineages/:id/persons`, `PATCH /api/lineages/:id/persons/:id`, or proposals calculates actual payload bytes (`Math.round(base64.length * 0.75)`).
   - Verifies against `storageLimitBytes` and reconciles byte deltas (`newBytes - oldBytes`) on `storageUsedBytes`.
3. **Storage Reclaim on Recycle Bin Purge**:
   - When relatives are permanently purged from the Recycle Bin (`DELETE /api/lineages/:id/bin/:personId` or `DELETE /api/lineages/:id/bin`), their associated R2 media is deleted from `MEDIA_BUCKET` and reclaimed bytes are atomically deducted from `storageUsedBytes` clamped to `MAX(0, storage_used_bytes - reclaimed)`.
4. **Lineage & Entity Hard Caps**:
   - `POST /api/lineages` verifies owned lineages against user's plan cap. Returns **HTTP 403** if reached.
   - `POST /api/lineages/:id/persons` verifies active relative count against `lineage.maxPersons`. Returns **HTTP 403** if reached.
   - `POST /api/lineages/:id/admins` verifies collaborator count against `lineage.maxCollaborators`. Returns **HTTP 403** if reached.
   - `POST /api/lineages/:id/proposals` verifies pending proposal queue against `maxPendingProposals`. Returns **HTTP 429** if pending proposal backlog is saturated.
5. **Canonical Routing & Plan Comparison**:
   - `/pricing`: Dedicated route with 2 canonical plan cards (Free & Pro), full feature comparison matrix, and FAQ.
   - Plan comparison is accessible on-demand from the navbar, lineage settings storage meter, and quota notices.
   - **Zero-Drift SSOT Protocol**: Whenever pricing, tier limits, architectural patterns, or quotas are modified or specified by the user, this section must be updated in the same atomic commit.



