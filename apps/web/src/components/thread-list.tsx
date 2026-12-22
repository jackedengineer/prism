import { THREAD_STATE_LABEL, type ThreadSummary } from "@prism/client";
import { Link, useParams } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type Ref, useRef } from "react";
import { threadWhen } from "../data/when";

/** Row heights: one line in the sidebar, two in the tray's sheet, where a thumb picks them. */
const ROW_PX = { side: 44, sheet: 60 } as const;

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
  const v = useVirtualizer({
    count: props.threads.length,
    getScrollElement: () => parent.current,
    estimateSize: () => ROW_PX[variant],
    overscan: 12,
  });
  const now = Date.now();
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
          const t = props.threads[item.index] as ThreadSummary;
          const label = note(t);
          return (
            <li
              key={t.id}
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
