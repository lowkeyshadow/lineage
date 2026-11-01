import { useCallback, useEffect, useState } from 'react';
import {
  Crown,
  Loader2,
  MailPlus,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Admin, Lineage } from '../../lib/types';
import { cn, initials } from '../../lib/utils';
import { Modal, ModalButton } from '../ui/Modal';

interface ManageAdminsModalProps {
  open: boolean;
  onClose: () => void;
  lineage: Lineage | null;
  currentUserId: string | null;
  isOwner: boolean;
  canInvite: boolean;
  demoMode: boolean;
}

type PermissionKey = 'canApprove' | 'canEdit' | 'canDelete' | 'canAddAdmin';

const PERMISSIONS: Array<{
  key: PermissionKey;
  label: string;
  hint: string;
  icon: typeof ShieldCheck;
}> = [
  { key: 'canApprove', label: 'Approve', hint: 'Review proposals', icon: ShieldCheck },
  { key: 'canEdit', label: 'Edit', hint: 'Edit tree & invite', icon: Pencil },
  { key: 'canDelete', label: 'Delete', hint: 'Remove people', icon: Trash2 },
  {
    key: 'canAddAdmin',
    label: 'Add admin',
    hint: 'Invite other admins & members',
    icon: UserPlus,
  },
];

export function ManageAdminsModal({
  open,
  onClose,
  lineage,
  currentUserId,
  isOwner,
  canInvite,
  demoMode,
}: ManageAdminsModalProps) {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('admin');
  const [invitePermissions, setInvitePermissions] = useState({
    canApprove: true,
    canEdit: true,
    canDelete: false,
    canAddAdmin: false,
  });
  const [inviting, setInviting] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!lineage || demoMode) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listAdmins(lineage.id);
      setAdmins(result.admins);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load admins');
    } finally {
      setLoading(false);
    }
  }, [lineage, demoMode]);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setRole('admin');
    setInvitePermissions({
      canApprove: true,
      canEdit: true,
      canDelete: false,
      canAddAdmin: false,
    });
    void load();
  }, [open, load]);

  const invite = async () => {
    if (!lineage) return;
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setInviting(true);
    setError(null);
    try {
      const result = await api.inviteAdmin(lineage.id, {
        email: email.trim().toLowerCase(),
        role,
        ...(role === 'admin' ? invitePermissions : {}),
      });
      setAdmins((current) => [...current, result.admin]);
      setEmail('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to invite admin');
    } finally {
      setInviting(false);
    }
  };

  const togglePermission = async (
    admin: Admin,
    key: PermissionKey,
  ) => {
    if (!lineage || !isOwner || admin.userId === lineage.createdBy) return;
    const nextValue = !admin[key];
    setSaving(admin.userId);
    setError(null);
    try {
      const result = await api.updateAdmin(lineage.id, admin.userId, {
        [key]: nextValue,
      });
      setAdmins((current) =>
        current.map((item) =>
          item.userId === admin.userId ? { ...item, ...result.admin } : item,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to update permissions',
      );
    } finally {
      setSaving(null);
    }
  };

  const changeRole = async (
    admin: Admin,
    nextRole: 'admin' | 'member',
  ) => {
    if (!lineage || !isOwner) return;
    const isCreator = admin.userId === lineage.createdBy;
    if (isCreator || admin.role === nextRole) return;

    setSaving(admin.userId);
    setError(null);
    try {
      const result = await api.updateAdmin(lineage.id, admin.userId, {
        role: nextRole,
      });
      setAdmins((current) =>
        current.map((item) =>
          item.userId === admin.userId ? { ...item, ...result.admin } : item,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to update role',
      );
    } finally {
      setSaving(null);
    }
  };

  const revoke = async (admin: Admin) => {
    if (!lineage) return;
    const isCreator = admin.userId === lineage.createdBy;
    if (!isOwner || isCreator) return;
    if (!window.confirm(`Remove ${admin.name} from this lineage?`)) return;
    setSaving(admin.userId);
    setError(null);
    try {
      await api.removeAdmin(lineage.id, admin.userId);
      setAdmins((current) => current.filter((item) => item.userId !== admin.userId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to remove member');
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage members & roles"
      description={
        lineage
          ? `Admins and invited members who can view and contribute to ${lineage.name}.`
          : 'Lineage membership and roles.'
      }
      size="lg"
      footer={
        <ModalButton variant="secondary" onClick={onClose}>
          Done
        </ModalButton>
      }
    >
      <div className="space-y-5">
        {demoMode && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            Member management is disabled in the demo tree. Sign in and create a
            lineage to invite collaborators.
          </p>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        {!demoMode && (
          <div className="space-y-3 rounded-2xl border border-ink/10 bg-white/60 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink dark:text-zinc-100">
              <MailPlus className="h-4 w-4 text-sepia" />
              Invite a user or admin
            </div>
            {!canInvite ? (
              <p className="text-xs text-ink/50 dark:text-zinc-400">
                You need permission to invite collaborators on this lineage.
              </p>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-[1fr_240px]">
                  <input
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="relative@example.com"
                    className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-sepia focus:ring-2 focus:ring-sepia/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <select
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as 'admin' | 'member')
                    }
                    className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm outline-none focus:border-sepia dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <option value="admin">Admin (Custom permissions)</option>
                    <option value="member">Member (View & Propose)</option>
                  </select>
                </div>
                {role === 'member' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-ink/60 dark:text-zinc-400">
                      Members can view this lineage (even when private) and submit proposals for admin review.
                    </p>
                    <ModalButton
                      onClick={invite}
                      disabled={inviting}
                      className="!px-3 !py-1.5 !text-xs"
                    >
                      {inviting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Add member
                    </ModalButton>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {(isOwner
                        ? PERMISSIONS
                        : PERMISSIONS.filter(
                            (permission) =>
                              permission.key === 'canApprove' ||
                              permission.key === 'canEdit',
                          )
                      ).map((permission) => {
                        const Icon = permission.icon;
                        const active = invitePermissions[permission.key];
                        return (
                          <button
                            key={permission.key}
                            type="button"
                            title={permission.hint}
                            onClick={() =>
                              setInvitePermissions((current) => ({
                                ...current,
                                [permission.key]: !current[permission.key],
                              }))
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                              active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'border-ink/10 bg-ink/[0.02] text-ink/45 hover:border-ink/20 hover:text-ink/70 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-500 dark:hover:text-zinc-300',
                            )}
                          >
                            <Icon
                              className={cn(
                                'h-3.5 w-3.5',
                                active
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'opacity-60',
                              )}
                            />
                            {permission.label}
                          </button>
                        );
                      })}
                      <ModalButton
                        onClick={invite}
                        disabled={inviting}
                        className="ml-auto !px-3 !py-1.5 !text-xs"
                      >
                        {inviting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Send invite
                      </ModalButton>
                    </div>
                    {!isOwner && (
                      <p className="text-[10px] text-ink/40 dark:text-zinc-500">
                        Only the lineage owner can grant Delete and Add admin
                        permissions.
                      </p>
                    )}
                  </div>
                )}
                <p className="text-[10px] text-ink/40 dark:text-zinc-500">
                  The person must have signed in to Lineage at least once. Invites
                  are matched by email.
                </p>
              </>
            )}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Admins
            </p>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-ink/40 dark:text-zinc-500" />}
          </div>

          {demoMode ? (
            <div className="flex items-center gap-3 rounded-xl border border-ink/10 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-800/60">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sepia/15 text-xs font-semibold text-sepia dark:bg-sepia/25 dark:text-sepia/90">
                YOU
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-ink dark:text-zinc-100">Demo curator</p>
                <p className="text-[10px] text-ink/45 dark:text-zinc-500">Full demo permissions</p>
              </div>
              <Crown className="h-4 w-4 text-amber-600" />
            </div>
          ) : (
            admins.map((admin) => {
              const isBusy = saving === admin.userId;
              const isCreator = admin.userId === lineage?.createdBy;
              const canModify = isOwner && !isCreator;
              const canRevoke = canModify;

              return (
                <div
                  key={admin.userId}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-ink/10 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800/60"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[11px] font-semibold text-sepia dark:bg-sepia/25 dark:text-sepia/90">
                    {admin.avatarUrl ? (
                      <img
                        src={admin.avatarUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      initials(admin.name)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink dark:text-zinc-100">
                      {admin.name}
                      {isCreator && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      {admin.userId === currentUserId && (
                        <span className="rounded-full bg-ink/5 px-1.5 py-0.5 text-[9px] text-ink/50 dark:bg-zinc-700 dark:text-zinc-400">
                          you
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[10px] text-ink/45 dark:text-zinc-500">
                      {admin.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isCreator ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                        <Crown className="h-3 w-3" />
                        Owner (Creator)
                      </span>
                    ) : canModify ? (
                      <select
                        value={admin.role === 'member' ? 'member' : 'admin'}
                        disabled={isBusy}
                        onChange={(e) =>
                          changeRole(
                            admin,
                            e.target.value as 'admin' | 'member',
                          )
                        }
                        title="Change role"
                        aria-label="Change role"
                        className="rounded-lg border border-ink/15 bg-white px-2 py-1 text-[11px] font-medium text-ink outline-none transition focus:border-sepia focus:ring-1 focus:ring-sepia/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-1 text-[10px] font-medium text-ink/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {admin.role === 'member' ? 'Member' : 'Admin'}
                      </span>
                    )}

                    {isCreator ? (
                      PERMISSIONS.map((permission) => {
                        const Icon = permission.icon;
                        return (
                          <span
                            key={permission.key}
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            <Icon className="h-3 w-3" />
                            {permission.label}
                          </span>
                        );
                      })
                    ) : admin.role === 'member' ? (
                      <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                        View &amp; Propose
                      </span>
                    ) : (
                      PERMISSIONS.map((permission) => {
                          const active = Boolean(admin[permission.key]);
                          const Icon = permission.icon;

                          if (!isOwner) {
                            return (
                              <span
                                key={permission.key}
                                title={permission.hint}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium',
                                  active
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'border-ink/10 bg-ink/[0.02] text-ink/35 opacity-70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-500',
                                )}
                              >
                                <Icon
                                  className={cn('h-3 w-3', !active && 'opacity-40')}
                                />
                                {permission.label}
                              </span>
                            );
                          }

                          const disabled = isBusy;
                          return (
                            <button
                              key={permission.key}
                              type="button"
                              title={
                                active
                                  ? `Click to revoke ${permission.label} permission`
                                  : `Click to grant ${permission.label} permission`
                              }
                              disabled={disabled}
                              onClick={() => togglePermission(admin, permission.key)}
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium transition',
                                active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'border-ink/10 bg-ink/[0.02] text-ink/35 line-through opacity-70 hover:opacity-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-500',
                                disabled
                                  ? 'cursor-default opacity-80'
                                  : 'hover:border-emerald-300 dark:hover:border-emerald-700',
                              )}
                            >
                              <Icon
                                className={cn('h-3 w-3', !active && 'opacity-40')}
                              />
                              {permission.label}
                            </button>
                          );
                        })
                    )}

                    {isBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-ink/40 dark:text-zinc-500" />
                    )}

                    {canRevoke && (
                      <button
                        type="button"
                        onClick={() => revoke(admin)}
                        disabled={isBusy}
                        className="rounded-full p-1.5 text-ink/35 transition hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        title="Remove from lineage"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
