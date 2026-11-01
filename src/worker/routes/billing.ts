import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { eq } from 'drizzle-orm';
import { lineages, users } from '../db/schema';
import { PLAN_LIMITS, getPlanLimits } from '../lib/plans';
import { requireUser } from '../lib/auth';
import type { PlanTier } from '../lib/plans';
import type { AppEnv } from '../types';

const billing = new Hono<AppEnv>();

billing.get('/plans', (c) => {
  return c.json({
    plans: {
      free: PLAN_LIMITS.free,
      pro: PLAN_LIMITS.pro,
      patron: PLAN_LIMITS.patron,
    },
  });
});

billing.post('/user/plan', async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

  const body = await c.req.json<{ plan?: unknown }>();
  const plan = body.plan;

  if (plan !== 'free' && plan !== 'pro' && plan !== 'patron') {
    throw new HTTPException(400, {
      message: 'Invalid plan tier (available: free, pro, patron)',
    });
  }

  // Gating invariant: self-service direct upgrades without payment gateway are disabled
  if (plan === 'pro' || plan === 'patron') {
    throw new HTTPException(403, {
      message: 'Direct paid upgrades are disabled. Payment checkout integration is in progress.',
    });
  }

  const planLimits = getPlanLimits(plan);

  const now = Date.now();
  let planExpiresAt: Date | null = null;
  const targetPlan = plan as string;
  if (targetPlan === 'patron') {
    const base =
      user.planExpiresAt && user.planExpiresAt.getTime() > now
        ? user.planExpiresAt.getTime()
        : now;
    planExpiresAt = new Date(base + 10 * 365.25 * 24 * 60 * 60 * 1000);
  } else if (targetPlan === 'pro') {
    const base =
      user.planExpiresAt && user.planExpiresAt.getTime() > now
        ? user.planExpiresAt.getTime()
        : now;
    planExpiresAt = new Date(base + 365.25 * 24 * 60 * 60 * 1000);
  }

  const updated = await db
    .update(users)
    .set({
      plan: plan as PlanTier,
      planExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning()
    .get();

  await db
    .update(lineages)
    .set({
      tier: plan as PlanTier,
      storageLimitBytes: planLimits.storageLimitBytes,
      maxPersons: planLimits.maxPersonsPerLineage,
      maxCollaborators: planLimits.maxCollaboratorsPerLineage,
      updatedAt: new Date(),
    })
    .where(eq(lineages.createdBy, user.id));

  return c.json({
    ok: true,
    plan: updated?.plan ?? plan,
    user: {
      id: updated?.id ?? user.id,
      email: updated?.email ?? user.email,
      name: updated?.name ?? user.name,
      avatarUrl: updated?.avatarUrl ?? user.avatarUrl,
      role: updated?.role ?? user.role,
      plan: updated?.plan ?? plan,
      planExpiresAt: updated?.planExpiresAt ?? null,
    },
  });
});

export default billing;
