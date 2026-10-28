# Lineage

An infinite-canvas collaborative genealogy and family tree platform built **100% on Cloudflare** with **zero external database dependencies**.

- **Live URL**: [https://lineage.touchwood.workers.dev](https://lineage.touchwood.workers.dev)
- **Architecture**: Cloudflare Workers (Hono) + D1 (SQLite via Drizzle) + R2 + Turnstile
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + `@xyflow/react` + `@dagrejs/dagre`

---

## Key Features

- **Spatial Infinite Canvas**: Infinite pan, zoom, dot-grid canvas, and interactive MiniMap.
- **Strictly Structured Portrait Cards**: 3:4 portrait nodes with lifespan, maiden name, and 4-way connection handles (`+` for Parent, Child, Sibling, Partner).
- **Auto-Align Hierarchy**: One-click Dagre tree layout organizes balanced generational tiers automatically.
- **Visual Before/After Proposal Diffs**: Side-by-side photo comparisons and granular field-level diffs for proposed changes.
- **Strict Proposal Isolation**: Only lineage creators (`owner`) and appointed `admin`s can view or approve proposals; guests and regular members cannot view pending proposals.
- **Permanent `/l/:id` URLs**: Stable, unguessable UUID links that never break when visibility changes.
- **In-App Photo Cropper**: 3:4 portrait cropping tool with pan and zoom.
- **Dark & Light Mode**: Flawless parity across canvas, cards, modals, and drawers.
- **Native Google OAuth**: HttpOnly session-backed authentication stored directly in Cloudflare D1.

---

## Documentation

For architectural rules, RBAC specifications, and security invariants, see [AGENTS.md](./AGENTS.md).

---

## Local Development

```bash
# Install dependencies
pnpm install

# Typecheck
pnpm tsc --noEmit

# Run local dev server
pnpm dev

# Build production bundle
pnpm build

# Deploy to Cloudflare Workers
pnpm exec wrangler deploy
```
