import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canAny } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { deletePostCascade } from "@/lib/content-delete";
import { cancelBoostsForPost } from "@/lib/boost/core";
import { firstUrl } from "@/lib/link-preview";
import { writeAudit } from "@/lib/audit";

/**
 * Admin "All Posts" actions on any member's feed post.
 *
 *   PATCH  — edit the text and/or drop images
 *   DELETE — remove the post for good
 *
 * Same permission pair as the older /api/admin/feed/[id] delete that the feed
 * card uses, so an admin who can delete there can act here too. This route is
 * owned by the /admin/posts module, so switching that page off for an admin
 * switches these actions off with it.
 */
const PERMS = ["social.moderate", "social.post"] as const;
const MAX_CONTENT = 2000;

async function guard() {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!(await canAny(session.user.id, [...PERMS]))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { actorId: session.user.id };
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard();
  if ("error" in g) return g.error;

  const { id } = await params;
  const body = (await req.json().catch(() => null)) as
    | { content?: unknown; images?: unknown }
    | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const post = await prisma.post.findUnique({
    where: { id },
    select: { id: true, userId: true, content: true, images: true },
  });
  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  const data: Prisma.PostUpdateInput = {};

  if (body.content !== undefined) {
    if (typeof body.content !== "string") {
      return NextResponse.json({ error: "Invalid content" }, { status: 400 });
    }
    const content = body.content.trim();
    if (content.length === 0) {
      return NextResponse.json({ error: "Post text can't be empty" }, { status: 400 });
    }
    if (content.length > MAX_CONTENT) {
      return NextResponse.json(
        { error: `Post text can't be longer than ${MAX_CONTENT} characters` },
        { status: 400 }
      );
    }
    if (content !== post.content) {
      data.content = content;
      // The link card is built from the first URL at posting time. When an
      // edit changes or removes that URL (the usual reason to edit someone's
      // post is a bad link), the old card would keep showing it — drop it.
      if (firstUrl(content) !== firstUrl(post.content ?? "")) {
        data.linkPreview = Prisma.JsonNull;
      }
    }
  }

  if (body.images !== undefined) {
    // Admins can only REMOVE images here, never add or swap one in — so every
    // kept image must already be on the post.
    if (
      !Array.isArray(body.images) ||
      !body.images.every((u) => typeof u === "string" && post.images.includes(u))
    ) {
      return NextResponse.json({ error: "Invalid images" }, { status: 400 });
    }
    const images = [...new Set(body.images as string[])];
    if (images.length !== post.images.length) data.images = images;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  await prisma.post.update({ where: { id }, data });

  const removedImages =
    data.images !== undefined ? post.images.length - (data.images as string[]).length : 0;
  const parts = [
    data.content !== undefined && "edited the text",
    removedImages > 0 && `removed ${removedImages} image${removedImages === 1 ? "" : "s"}`,
  ].filter(Boolean);

  await writeAudit({
    actorId: g.actorId,
    action: "POST_ADMIN_EDITED",
    entity: "Post",
    entityId: id,
    targetUserId: post.userId,
    summary: `Admin ${parts.join(" and ")} on a feed post`,
    meta: {
      before: {
        content: post.content,
        images: post.images,
      },
      after: {
        content: data.content ?? post.content,
        images: data.images ?? post.images,
      },
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const g = await guard();
  if ("error" in g) return g.error;

  const { id } = await params;
  const post = await prisma.post.findUnique({
    where: { id },
    select: { id: true, userId: true, content: true, images: true },
  });
  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  // Close its boosts with a refund BEFORE the row goes, exactly as the
  // member's own delete does (BoostCampaign.postId is SetNull, so afterwards
  // nothing would tie the held budget to a post).
  await cancelBoostsForPost(id);

  const outcome = await deletePostCascade(id);
  if (!outcome.ok) {
    return NextResponse.json(
      { error: "Couldn't delete the post" },
      { status: outcome.reason === "not_found" ? 404 : 500 }
    );
  }

  await writeAudit({
    actorId: g.actorId,
    action: "POST_FORCE_DELETED",
    entity: "Post",
    entityId: id,
    targetUserId: post.userId,
    summary: "Admin deleted a feed post",
    // Kept so the deleted text can still be read in Admin Activity.
    meta: { content: post.content, images: post.images },
  });

  return NextResponse.json({ ok: true });
}
