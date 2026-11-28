"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Crown, GripVertical, Loader2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface Row {
  id: string;
  title: string;
  order: number;
  pointsReward: number;
  thumbnailUrl: string | null;
  planName: string | null;
  scheduled: boolean;
  expired: boolean;
}

const TYPE_LABEL: Record<string, string> = {
  VIDEO: "Video",
  ARTICLE: "Article",
  QUIZ: "Quiz",
  SURVEY: "Survey",
  SOCIAL: "Social",
  PROXY: "Proxy",
  OFFERWALL: "Offerwall",
  CUSTOM: "Custom",
  APPINSTALL: "App install",
  VISIT: "Visit",
};

/**
 * Drag tasks into the order members get them, one category at a time
 * (api/admin/tasks/order). The handle works with a mouse and with a finger;
 * the arrows are there for small moves and keyboards.
 */
export function TaskOrderEditor({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const dirty = rows.map((r) => r.id).join() !== saved.join();

  const load = useCallback(async (t: string | null) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/tasks/order${t ? `?type=${t}` : ""}`, { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
      setType(d.type);
      setCounts(d.counts ?? {});
      setRows(d.tasks ?? []);
      setSaved((d.tasks ?? []).map((r: Row) => r.id));
    } catch (e) {
      toast.error("Couldn't load the tasks", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  // Lock the page behind the panel.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return;
    setRows((r) => {
      const next = [...r];
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  };

  // Pointer drag: the row under the finger follows it; the others make room.
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId || !listRef.current) return;
    const y = e.clientY;
    const els = [...listRef.current.querySelectorAll<HTMLElement>("[data-row]")];
    const from = els.findIndex((el) => el.dataset.row === dragId);
    let to = 0;
    els.forEach((el, i) => {
      if (i === from) return;
      const b = el.getBoundingClientRect();
      if (y > b.top + b.height / 2) to++;
    });
    if (to !== from) move(from, to);
    // Scroll the list when the finger nears its top or bottom edge.
    const sc = scrollRef.current;
    if (sc) {
      const box = sc.getBoundingClientRect();
      if (y < box.top + 48) sc.scrollBy({ top: -12 });
      else if (y > box.bottom - 48) sc.scrollBy({ top: 12 });
    }
  };

  const save = async () => {
    if (!type) return;
    setSaving(true);
    try {
      const ids = rows.map((r) => r.id);
      const res = await fetch("/api/admin/tasks/order", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, ids }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
      setSaved(ids);
      toast.success("Order saved", { description: "Members get these tasks in this order." });
    } catch (e) {
      toast.error("Not saved", { description: e instanceof Error ? e.message : "Try again" });
    } finally {
      setSaving(false);
    }
  };

  const types = Object.keys(TYPE_LABEL).filter((t) => counts[t]);
  let freeStep = 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-800 bg-slate-900 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 p-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Arrange task order</h2>
            <p className="text-sm text-slate-400">
              Drag the handle to move a task. Members get each category top to bottom; with one-by-one unlock on, the
              next opens only after the one above it is done.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {types.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-slate-800 px-4 py-3">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                disabled={loading || saving || (dirty && t !== type)}
                title={dirty && t !== type ? "Save or undo this category first" : undefined}
                onClick={() => t !== type && load(t)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-40",
                  t === type ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                )}
              >
                {TYPE_LABEL[t]} <span className="opacity-70">{counts[t]}</span>
              </button>
            ))}
          </div>
        )}

        <div ref={scrollRef} className="min-h-40 flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No live tasks to arrange.</p>
          ) : (
            <ol
              ref={listRef}
              onPointerMove={onPointerMove}
              onPointerUp={() => setDragId(null)}
              onPointerCancel={() => setDragId(null)}
              className="space-y-2"
            >
              {rows.map((r, i) => {
                const step = r.planName ? null : ++freeStep;
                return (
                  <li
                    key={r.id}
                    data-row={r.id}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border bg-slate-950/60 p-2 transition-shadow",
                      dragId === r.id ? "border-indigo-500 shadow-lg shadow-indigo-500/20" : "border-slate-800"
                    )}
                  >
                    <button
                      type="button"
                      aria-label={`Drag ${r.title}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        (e.currentTarget.parentElement?.parentElement as HTMLElement | null)?.setPointerCapture(
                          e.pointerId
                        );
                        setDragId(r.id);
                      }}
                      className="cursor-grab touch-none rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-white active:cursor-grabbing"
                    >
                      <GripVertical className="h-5 w-5" />
                    </button>
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                        r.planName ? "bg-amber-500/15 text-amber-300" : "bg-indigo-500/15 text-indigo-200"
                      )}
                    >
                      {step ?? <Crown className="h-3.5 w-3.5" />}
                    </span>
                    {r.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumbnailUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{r.title}</p>
                      <p className="flex flex-wrap gap-x-2 text-xs text-slate-400">
                        <span>{r.pointsReward} pts</span>
                        {r.planName && (
                          <span className="text-amber-300">{r.planName} plan · never holds up free tasks</span>
                        )}
                        {r.scheduled && <span className="text-sky-300">Starts later</span>}
                        {r.expired && <span className="text-rose-300">Ended</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col">
                      <button
                        type="button"
                        aria-label="Move up"
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                        className="rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move down"
                        disabled={i === rows.length - 1}
                        onClick={() => move(i, i + 1)}
                        className="rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 p-4">
          <p className="text-xs text-slate-400">
            {dirty ? "Unsaved changes" : "Numbers = unlock order for a free member. Crown = plan task."}
          </p>
          <div className="flex gap-2">
            {dirty && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setRows((r) => saved.map((id) => r.find((x) => x.id === id)!).filter(Boolean))}
                className="rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={save}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save order
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
