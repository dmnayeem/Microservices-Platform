"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import {
  ExternalLink,
  Heart,
  MessageCircle,
  Share2,
  Eye,
  Pencil,
  Trash2,
  Loader2,
  X,
  Newspaper,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { SmartImage } from "@/components/user/primitives/smart-image";

const MAX_CONTENT = 2000;

export interface AdminPostRow {
  id: string;
  content: string;
  images: string[];
  hasBackground: boolean;
  isPublic: boolean;
  isHidden: boolean;
  isAnnouncement: boolean;
  isPromoted: boolean;
  isBoosted: boolean;
  hasPoll: boolean;
  likes: number;
  comments: number;
  shares: number;
  views: number;
  createdAt: string;
  author: { id: string; name: string; username: string | null; avatar: string | null };
  group: { id: string; name: string } | null;
}

export function PostsList({ items }: { items: AdminPostRow[] }) {
  const [editing, setEditing] = useState<AdminPostRow | null>(null);

  if (items.length === 0) {
    return (
      <div className="card p-10 text-center">
        <Newspaper className="w-8 h-8 text-slate-600 mx-auto mb-3" />
        <p className="text-slate-300 font-medium">No posts found</p>
        <p className="text-slate-500 text-sm mt-1">
          Try a different search or clear the filters.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {items.map((p) => (
          <PostCard key={p.id} post={p} onEdit={() => setEditing(p)} />
        ))}
      </div>
      {editing && <EditPostModal post={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: string }) {
  return (
    <span className={cn("px-2 py-0.5 rounded-full text-[11px] font-medium", tone)}>
      {children}
    </span>
  );
}

function PostCard({ post, onEdit }: { post: AdminPostRow; onEdit: () => void }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    const ok = await confirmDialog({
      title: "Delete this post?",
      description: `${post.author.name}'s post, with its comments and likes, will be removed for good. This can't be undone.`,
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/posts/${post.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Couldn't delete the post");
      toast.success("Post deleted");
      router.refresh();
    } catch (err) {
      toast.error("Post not deleted", {
        description: err instanceof Error ? err.message : String(err),
      });
      setDeleting(false);
    }
  };

  return (
    <div className={cn("card p-4", post.isHidden && "border-amber-500/30")}>
      <div className="flex items-start gap-3">
        <div className="relative w-9 h-9 rounded-full overflow-hidden bg-slate-800 shrink-0">
          {post.author.avatar ? (
            <SmartImage
              src={post.author.avatar}
              alt={post.author.name}
              fill
              sizes="36px"
              className="object-cover"
            />
          ) : (
            <span className="w-full h-full flex items-center justify-center text-sm font-semibold text-slate-400">
              {post.author.name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={`/admin/users/${post.author.id}?tab=posts`}
              className="text-sm font-medium text-white hover:text-blue-300"
            >
              {post.author.name}
            </Link>
            {post.author.username && (
              <span className="text-xs text-slate-500">@{post.author.username}</span>
            )}
            <span className="text-xs text-slate-500">
              · {format(new Date(post.createdAt), "d MMM yyyy, h:mm a")}
            </span>
          </div>

          <div className="flex flex-wrap gap-1 mt-1.5">
            {post.isHidden && <Badge tone="bg-amber-500/15 text-amber-300">Hidden</Badge>}
            {post.isAnnouncement && <Badge tone="bg-blue-500/15 text-blue-300">Official</Badge>}
            {post.isPromoted && <Badge tone="bg-purple-500/15 text-purple-300">Promoted</Badge>}
            {post.isBoosted && <Badge tone="bg-green-500/15 text-green-300">Boosted</Badge>}
            {post.group ? (
              <Badge tone="bg-slate-800 text-slate-300">Group: {post.group.name}</Badge>
            ) : (
              <Badge tone="bg-slate-800 text-slate-400">
                {post.isPublic ? "Public" : "Members only"}
              </Badge>
            )}
            {post.hasPoll && <Badge tone="bg-slate-800 text-slate-400">Poll</Badge>}
          </div>

          <p className="text-sm text-slate-200 mt-2 whitespace-pre-wrap break-words line-clamp-6">
            {post.content}
          </p>

          {post.images.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {post.images.map((src) => (
                <div
                  key={src}
                  className="relative w-20 h-20 rounded-lg overflow-hidden bg-slate-800 border border-slate-700"
                >
                  <SmartImage src={src} alt="" fill sizes="80px" className="object-cover" />
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Heart className="w-3.5 h-3.5" /> {post.likes.toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5" /> {post.comments.toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1">
                <Share2 className="w-3.5 h-3.5" /> {post.shares.toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> {post.views.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <a
                href={`/post/${post.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open
              </a>
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-blue-300 hover:bg-blue-500/10"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                type="button"
                onClick={remove}
                disabled={deleting}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditPostModal({ post, onClose }: { post: AdminPostRow; onClose: () => void }) {
  const router = useRouter();
  const [content, setContent] = useState(post.content);
  const [images, setImages] = useState<string[]>(post.images);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const trimmed = content.trim();
  const changed = trimmed !== post.content.trim() || images.length !== post.images.length;
  const tooLong = trimmed.length > MAX_CONTENT;
  const canSave = changed && trimmed.length > 0 && !tooLong && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed, images }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Couldn't save the post");
      toast.success("Post updated");
      onClose();
      router.refresh();
    } catch (err) {
      toast.error("Post not saved", {
        description: err instanceof Error ? err.message : String(err),
      });
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 id="edit-post-title" className="text-base font-semibold text-white">
              Edit post
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">By {post.author.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="edit-post-content" className="text-xs font-medium text-slate-300">
              Text
            </label>
            <textarea
              id="edit-post-content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={8}
              className="mt-1.5 w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500 resize-y"
            />
            <p className={cn("text-xs mt-1 text-right", tooLong ? "text-red-400" : "text-slate-500")}>
              {trimmed.length.toLocaleString()} / {MAX_CONTENT.toLocaleString()}
            </p>
          </div>

          {post.images.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-300">
                Images{" "}
                <span className="text-slate-500 font-normal">(tap × to remove)</span>
              </p>
              {images.length === 0 ? (
                <p className="text-xs text-slate-500 mt-1.5">All images will be removed.</p>
              ) : (
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {images.map((src) => (
                    <div
                      key={src}
                      className="relative w-20 h-20 rounded-lg overflow-hidden bg-slate-800 border border-slate-700"
                    >
                      <SmartImage src={src} alt="" fill sizes="80px" className="object-cover" />
                      <button
                        type="button"
                        onClick={() => setImages((list) => list.filter((u) => u !== src))}
                        aria-label="Remove image"
                        className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {images.length !== post.images.length && (
                <button
                  type="button"
                  onClick={() => setImages(post.images)}
                  className="text-xs text-blue-400 hover:text-blue-300 mt-2"
                >
                  Put the images back
                </button>
              )}
            </div>
          )}

          <p className="text-xs text-slate-500">
            The author isn&apos;t notified. The change is saved in Admin Activity
            with the old text.
          </p>
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
