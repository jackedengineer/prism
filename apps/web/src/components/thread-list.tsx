import { THREAD_STATE_LABEL, type ThreadSummary } from "@prism/client";
import { Link, useParams } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type Ref, useMemo, useRef } from "react";
import { threadGroup, threadWhen } from "../data/when";

/** Row heights: one line in the sidebar, two in the tray's sheet, where a thumb picks them. */
const ROW_PX = { side: 44, sheet: 60 } as const;
/** A heading over each group in the sidebar: shorter than a row, with room above it. */
const HEAD_PX = 36;

type Row = { head: string } | { thread: ThreadSummary };

/**
 * The sidebar's rows: pinned threads first, then the rest under the day they were last active.
 * The list is already in that order, so a heading goes wherever the group changes. The sheet
 * has no headings: each of its rows says when.
 */
function rows(threads: ThreadSummary[], variant: "side" | "sheet", now: number): Row[] {
  if (variant === "sheet") return threads.map((thread) => ({ thread }));
  const out: Row[] = [];
  let last: string | undefined;
  for (const thread of threads) {
    const head = thread.pinned ? "Pinned" : threadGroup(thread.lastActivityAt, now);
    if (head !== last) out.push({ head });
    last = head;
    out.push({ thread });
  }
  return out;
}

const STATE_LABEL = THREAD_STATE_LABEL;

function note(t: ThreadSummary): string | null {
  return STATE_LABEL[t.state] ?? (t.hasDraft ? "Draft" : t.pinned ? "Pinned" : null);
}

/** All threads, newest first. Virtualised so 5,000 threads cost the same as 50 (§4). */
export function ThreadList(props: {
  threads: ThreadSummary[];
  /** Where it is shown. The sheet's rows are taller and say when the thread was last active. */
  variant?: "side" | "sheet";
  /** The scrolling element, for whoever needs to know where the list is scrolled to. */
  scrollRef?: Ref<HTMLElement>;
  onPick?: () => void;
}) {
  const variant = props.variant ?? "side";
  const parent = useRef<HTMLElement | null>(null);
  const params = useParams({ strict: false }) as { threadId?: string };
  const now = Date.now();
  // Regrouped when the list changes, and when the day does.
  const today = new Date(now).toDateString();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `today` stands in for `now`
  const list = useMemo(() => rows(props.threads, variant, now), [props.threads, variant, today]);
  const v = useVirtualizer({
    count: list.length,
    getScrollElement: () => parent.current,
    estimateSize: (i) => (list[i] && "head" in list[i] ? HEAD_PX : ROW_PX[variant]),
    getItemKey: (i) => {
      const row = list[i];
      return row && "thread" in row ? row.thread.id : `head:${row?.head}`;
    },
    overscan: 12,
  });
  return (
    <nav
      aria-label="Threads"
      className="thread-list"
      data-variant={variant}
      ref={(el) => {
        parent.current = el;
        const { scrollRef } = props;
        if (typeof scrollRef === "function") scrollRef(el);
        else if (scrollRef) scrollRef.current = el;
      }}
    >
      <ul style={{ height: v.getTotalSize() }} className="relative">
        {v.getVirtualItems().map((item) => {
          const row = list[item.index] as Row;
          if ("head" in row) {
            return (
              <li
                key={item.key}
                className="absolute inset-x-0 thread-group"
                style={{ transform: `translateY(${item.start}px)`, height: HEAD_PX }}
              >
                <h2>{row.head}</h2>
              </li>
            );
          }
          const t = row.thread;
          const label = note(t);
          return (
            <li
              key={item.key}
              className="absolute inset-x-0"
              style={{ transform: `translateY(${item.start}px)`, height: ROW_PX[variant] }}
            >
              <Link
                to="/t/$threadId"
                params={{ threadId: t.id }}
                className="thread-row"
                data-state={t.state}
                aria-current={params.threadId === t.id ? "page" : undefined}
                onClick={props.onPick}
              >
                <span className="thread-title">{t.title}</span>
                {variant === "sheet" ? (
                  <span className="thread-meta">
                    {label && (
                      <span className="thread-state">
                        {STATE_LABEL[t.state] && <span className="state-mark" aria-hidden="true" />}
                        {label}
                      </span>
                    )}
                    <span>{threadWhen(t.lastActivityAt, now)}</span>
                  </span>
                ) : (
                  label && (
                    <span className="thread-state">
                      {STATE_LABEL[t.state] && <span className="state-mark" aria-hidden="true" />}
                      {label}
                    </span>
                  )
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
