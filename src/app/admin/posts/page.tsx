import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { canAny } from "@/lib/permissions";
import { parsePage } from "@/lib/paginate";
import { StatCard } from "@/components/admin/stat-card";
import { Newspaper, CalendarDays, EyeOff, Search } from "lucide-react";
import { PostsList, type AdminPostRow } from "./posts-client";

const PAGE_SIZE = 25;

const STATUS = ["visible", "hidden"] as const;
const KINDS = ["public", "members", "group", "announcement", "promoted", "boosted"] as const;
const SORTS = ["newest", "oldest", "likes", "comments"] as const;

const STATUS_LABEL: Record<(typeof STATUS)[number], string> = {
  visible: "Visible",
  hidden: "Hidden by moderator",
};
const KIND_LABEL: Record<(typeof KINDS)[number], string> = {
  public: "Public",
  members: "Members only",
  group: "In a group",
  announcement: "Official",
  promoted: "Promoted",
  boosted: "Boosted",
};
const SORT_LABEL: Record<(typeof SORTS)[number], string> = {
  newest: "Newest",
  oldest: "Oldest",
  likes: "Most liked",
  comments: "Most comments",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    author?: string;
    status?: string;
    kind?: string;
    sort?: string;
    page?: string;
  }>;
}

function pick<T extends readonly string[]>(list: T, v: string | undefined): T[number] | undefined {
  return list.includes(v as never) ? (v as T[number]) : undefined;
}

export default async function AdminPostsPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  if (!(await canAny(session.user.id, ["social.moderate", "social.post"]))) {
    redirect("/admin");
  }

  const params = await searchParams;
  const q = params.q?.trim().slice(0, 200) || undefined;
  const author = params.author?.trim().slice(0, 100) || undefined;
  const status = pick(STATUS, params.status);
  const kind = pick(KINDS, params.kind);
  const sort = pick(SORTS, params.sort) ?? "newest";
  const page = parsePage(params.page);
  const now = new Date();

  const and: Prisma.PostWhereInput[] = [];
  if (q) and.push({ content: { contains: q, mode: "insensitive" } });
  if (author) {
    and.push({
      user: {
        is: {
          OR: [
            { id: author },
            { name: { contains: author, mode: "insensitive" } },
            { username: { contains: author, mode: "insensitive" } },
            { email: { contains: author, mode: "insensitive" } },
          ],
        },
      },
    });
  }
  if (status === "visible") and.push({ isHidden: false });
  if (status === "hidden") and.push({ isHidden: true });
  if (kind === "public") and.push({ isPublic: true, groupId: null });
  if (kind === "members") and.push({ isPublic: false, groupId: null });
  if (kind === "group") and.push({ groupId: { not: null } });
  if (kind === "announcement") and.push({ isAnnouncement: true });
  if (kind === "promoted") and.push({ isPromoted: true });
  if (kind === "boosted") and.push({ boostedUntil: { gt: now } });
  const where: Prisma.PostWhereInput = and.length ? { AND: and } : {};

  const orderBy: Prisma.PostOrderByWithRelationInput[] =
    sort === "oldest"
      ? [{ createdAt: "asc" }]
      : sort === "likes"
        ? [{ likesCount: "desc" }, { createdAt: "desc" }]
        : sort === "comments"
          ? [{ commentsCount: "desc" }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }];

  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [rows, total, allPosts, today, hidden] = await Promise.all([
    prisma.post.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        content: true,
        images: true,
        backgroundStyle: true,
        isPublic: true,
        isHidden: true,
        isAnnouncement: true,
        isPromoted: true,
        promotedUntil: true,
        boostedUntil: true,
        pollOptions: true,
        likesCount: true,
        commentsCount: true,
        sharesCount: true,
        viewsCount: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: { id: true, name: true, username: true, email: true, avatar: true },
        },
        group: { select: { id: true, name: true } },
      },
    }),
    prisma.post.count({ where }),
    prisma.post.count(),
    prisma.post.count({ where: { createdAt: { gte: dayAgo } } }),
    prisma.post.count({ where: { isHidden: true } }),
  ]);

  const items: AdminPostRow[] = rows.map((p) => ({
    id: p.id,
    content: p.content,
    images: p.images,
    hasBackground: !!p.backgroundStyle,
    isPublic: p.isPublic,
    isHidden: p.isHidden,
    isAnnouncement: p.isAnnouncement,
    isPromoted: p.isPromoted && (!p.promotedUntil || p.promotedUntil > now),
    isBoosted: !!p.boostedUntil && p.boostedUntil > now,
    hasPoll: Array.isArray(p.pollOptions) && p.pollOptions.length > 0,
    likes: p.likesCount,
    comments: p.commentsCount,
    shares: p.sharesCount,
    views: p.viewsCount,
    createdAt: p.createdAt.toISOString(),
    author: {
      id: p.user.id,
      name: p.user.name ?? p.user.username ?? p.user.email ?? "Unknown",
      username: p.user.username,
      avatar: p.user.avatar,
    },
    group: p.group ? { id: p.group.id, name: p.group.name } : null,
  }));

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (patch: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const merged = {
      q,
      author,
      status,
      kind,
      sort: sort === "newest" ? undefined : sort,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/admin/posts?${s}` : "/admin/posts";
  };
  const filtered = !!(q || author || status || kind);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white inline-flex items-center gap-2">
          <Newspaper className="w-6 h-6 text-blue-400" />
          All posts
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Every post members have made on the feed. Edit the text, remove
          images, or delete a post.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          title="All posts"
          value={allPosts}
          subtext="on the feed"
          icon={Newspaper}
          tone="blue"
        />
        <StatCard
          title="Last 24 hours"
          value={today}
          subtext="new posts"
          icon={CalendarDays}
          tone="green"
        />
        <StatCard
          title="Hidden"
          value={hidden}
          subtext="by a moderator"
          icon={EyeOff}
          tone={hidden > 0 ? "amber" : "slate"}
        />
      </div>

      {/* A plain GET form, so the page stays a server component. */}
      <form action="/admin/posts" className="flex flex-col sm:flex-row gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        {kind && <input type="hidden" name="kind" value={kind} />}
        {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
        <label className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search post text"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </label>
        <input
          name="author"
          defaultValue={author}
          placeholder="Author name, username or email"
          className="sm:w-72 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white"
        >
          Search
        </button>
      </form>

      <div className="space-y-2">
        <FilterLinks
          label="Any status"
          value={status}
          options={STATUS.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
          hrefFor={(v) => qs({ status: v, page: undefined })}
        />
        <FilterLinks
          label="Any kind"
          value={kind}
          options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          hrefFor={(v) => qs({ kind: v, page: undefined })}
        />
        <FilterLinks
          value={sort}
          options={SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))}
          hrefFor={(v) => qs({ sort: v === "newest" ? undefined : v, page: undefined })}
        />
      </div>

      <div className="flex items-center justify-between text-sm">
        <p className="text-slate-400">
          {total.toLocaleString()} post{total === 1 ? "" : "s"}
          {filtered ? " match" : ""}
        </p>
        {filtered && (
          <Link href="/admin/posts" className="text-blue-400 hover:text-blue-300">
            Clear filters
          </Link>
        )}
      </div>

      <PostsList items={items} />

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-slate-500">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={qs({ page: String(page - 1) })}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={qs({ page: String(page + 1) })}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FilterLinks({
  label,
  value,
  options,
  hrefFor,
}: {
  label?: string;
  value: string | undefined;
  options: { value: string; label: string }[];
  hrefFor: (v: string | undefined) => string;
}) {
  const pill = (active: boolean) =>
    `px-2.5 py-1 rounded-full text-xs ${
      active ? "bg-blue-500/15 text-blue-300" : "bg-slate-800 text-slate-400 hover:text-white"
    }`;
  return (
    <div className="flex flex-wrap gap-1">
      {label && (
        <Link href={hrefFor(undefined)} className={pill(!value)}>
          {label}
        </Link>
      )}
      {options.map((o) => (
        <Link key={o.value} href={hrefFor(o.value)} className={pill(value === o.value)}>
          {o.label}
        </Link>
      ))}
    </div>
  );
}
