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
  return c.json({ plans: { free: PLAN_LIMITS.free, pro: PLAN_LIMITS.pro } });
});

billing.post('/user/plan', async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

  const body = await c.req.json<{ plan?: unknown }>();
  const plan = body.plan;

  if (plan !== 'free' && plan !== 'pro') {
    throw new HTTPException(400, { message: 'Invalid plan tier (available: free, pro)' });
  }

  const planLimits = getPlanLimits(plan);

  const updated = await db
    .update(users)
    .set({
      plan: plan as PlanTier,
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
