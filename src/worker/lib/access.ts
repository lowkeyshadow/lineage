import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, eq, or } from 'drizzle-orm';
import { lineageAdmins, lineages } from '../db/schema';
import type { Db } from '../db';
import type { AppEnv } from '../types';

export type LineageRole = 'owner' | 'admin' | 'member';

export interface AdminPermissions {
  canApprove: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface LineageAccess {
  lineage: typeof lineages.$inferSelect;
  role: LineageRole | null;
  permissions: AdminPermissions;
}

const NO_PERMISSIONS: AdminPermissions = {
  canApprove: false,
  canEdit: false,
  canDelete: false,
};

export async function getLineageAccess(
  db: Db,
  lineageId: string,
  userId: string | null,
): Promise<LineageAccess | null> {
  const lineage = await db
    .select()
    .from(lineages)
    .where(or(eq(lineages.id, lineageId), eq(lineages.slug, lineageId)))
    .get();

  if (!lineage) return null;

  let role: LineageRole | null = null;
  let permissions = NO_PERMISSIONS;
  if (userId) {
    const membership = await db
      .select({
        role: lineageAdmins.role,
        canApprove: lineageAdmins.canApprove,
        canEdit: lineageAdmins.canEdit,
        canDelete: lineageAdmins.canDelete,
      })
      .from(lineageAdmins)
      .where(
        and(
          eq(lineageAdmins.lineageId, lineageId),
          eq(lineageAdmins.userId, userId),
        ),
      )
      .get();

    if (membership) {
      role = membership.role as LineageRole;
      permissions =
        role === 'owner'
          ? { canApprove: true, canEdit: true, canDelete: true }
          : role === 'member'
            ? NO_PERMISSIONS
            : {
                canApprove: membership.canApprove,
                canEdit: membership.canEdit,
                canDelete: membership.canDelete,
              };
    }
  }

  return { lineage, role, permissions };
}

export function canViewLineage(access: LineageAccess): boolean {
  return access.role !== null || access.lineage.visibility !== 'private';
}

export function requireLineageAdmin(access: LineageAccess | null): LineageAccess {
  if (!access) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }
  if (!access.role || access.role === 'member') {
    throw new HTTPException(403, { message: 'Lineage admin access required' });
  }
  return access;
}

export function requireLineageOwner(access: LineageAccess | null): LineageAccess {
  const admin = requireLineageAdmin(access);
  if (admin.role !== 'owner') {
    throw new HTTPException(403, { message: 'Lineage owner access required' });
  }
  return admin;
}

export function requireLineagePermission(
  access: LineageAccess | null,
  permission: keyof AdminPermissions,
): LineageAccess {
  const admin = requireLineageAdmin(access);
  if (!admin.permissions[permission]) {
    throw new HTTPException(403, {
      message: `You do not have the "${permission}" permission on this lineage`,
    });
  }
  return admin;
}

export function requireLineageView(
  c: Context<AppEnv>,
  access: LineageAccess | null,
): LineageAccess {
  if (!access) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }
  if (!canViewLineage(access)) {
    throw new HTTPException(403, { message: 'This lineage is private' });
  }
  return access;
}
