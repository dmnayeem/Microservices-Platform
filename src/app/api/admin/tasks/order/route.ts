import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { adminTaskScope } from "@/lib/task-privacy";
import { freshRole } from "@/lib/task-privacy-server";
import { TaskStatus, TaskType } from "@/generated/prisma";

export const runtime = "nodejs";

/**
 * The order members get tasks in, per category (lib/task-sequence.ts walks one
 * chain per task type, by `order` then newest first). This lists exactly the
 * tasks that can be in a member's chain — live, not hidden, not on a board —
 * so the admin arranges what members actually see.
 *
 * GET  ?type=VIDEO  → that category's tasks in chain order, plus per-category counts
 * PUT  {type, ids}  → writes order 10, 20, 30… in the given sequence
 */
const chainBase = {
  status: TaskStatus.ACTIVE,
  hidden: false,
  isBoardOnly: false,
  boardId: null,
} as const;

const TYPES = Object.values(TaskType) as string[];

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !(await can(session.user.id, "tasks.view"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const scope = adminTaskScope(await freshRole(session.user.id));
  const where = { ...chainBase, ...scope };

  const groups = (await prisma.task.groupBy({
    by: ["type"],
    where,
    _count: { _all: true },
  })) as unknown as { type: string; _count: { _all: number } }[];
  const counts = Object.fromEntries(groups.map((g) => [g.type, g._count._all]));

  const asked = request.nextUrl.searchParams.get("type") ?? "";
  const type = TYPES.includes(asked) ? asked : (groups.sort((a, b) => b._count._all - a._count._all)[0]?.type ?? null);
  if (!type) return NextResponse.json({ type: null, counts, tasks: [] });

  const now = new Date();
  const [tasks, plans] = await Promise.all([
    prisma.task.findMany({
      where: { ...where, type: type as TaskType },
      orderBy: [{ order: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        title: true,
        order: true,
        pointsReward: true,
        thumbnailUrl: true,
        socialPlatform: true,
        requiredAccessLevel: true,
        startsAt: true,
        expiresAt: true,
      },
      take: 500,
    }),
    prisma.package.findMany({
      where: { isActive: true },
      select: { name: true, accessLevel: true },
      orderBy: { accessLevel: "asc" },
    }),
  ]);
  const planFor = (level: number) => plans.find((p) => p.accessLevel >= level)?.name ?? "a higher plan";

  return NextResponse.json({
    type,
    counts,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      order: t.order,
      pointsReward: t.pointsReward,
      thumbnailUrl: t.thumbnailUrl,
      socialPlatform: t.socialPlatform,
      // Above the free tier: shown to free members as an upgrade offer and
      // never part of their chain, so it can't hold up the free tasks.
      planName: t.requiredAccessLevel > 0 ? planFor(t.requiredAccessLevel) : null,
      scheduled: !!t.startsAt && t.startsAt > now,
      expired: !!t.expiresAt && t.expiresAt <= now,
    })),
  });
}

const putSchema = z.object({
  type: z.enum(TaskType),
  ids: z.array(z.string().min(1)).min(1).max(500),
});

export async function PUT(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !(await can(session.user.id, "tasks.edit"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid order" }, { status: 400 });
  const { type, ids } = parsed.data;
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: "A task is listed twice" }, { status: 400 });
  }

  const scope = adminTaskScope(await freshRole(session.user.id));
  const found = await prisma.task.findMany({
    where: { id: { in: ids }, type, ...scope },
    select: { id: true, order: true },
  });
  if (found.length !== ids.length) {
    return NextResponse.json(
      { error: "The list changed while you were arranging it. Reload and try again." },
      { status: 409 }
    );
  }

  // Steps of 10 leave room for the Sequence Order field on a single task.
  const before = new Map(found.map((t) => [t.id, t.order]));
  const changed = ids
    .map((id, i) => ({ id, order: (i + 1) * 10 }))
    .filter((x) => before.get(x.id) !== x.order);

  // Small batches: Accelerate refuses one interactive transaction past ~15s.
  for (let i = 0; i < changed.length; i += 50) {
    await prisma.$transaction(
      changed.slice(i, i + 50).map((x) => prisma.task.update({ where: { id: x.id }, data: { order: x.order } }))
    );
  }

  if (changed.length) {
    await writeAudit({
      actorId: session.user.id,
      action: "TASKS_REORDERED",
      entity: "Task",
      entityId: type,
      summary: `Rearranged ${type.toLowerCase()} tasks (${changed.length} moved)`,
      meta: { type, ids },
    });
  }

  return NextResponse.json({ ok: true, moved: changed.length });
}
