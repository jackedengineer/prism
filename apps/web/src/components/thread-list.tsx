import { Link, useParams } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";
import type { ThreadState, ThreadSummary } from "../data/queries";

const ROW_PX = 44;

const STATE_LABEL: Record<ThreadState, string | null> = {
  answering: "Answering",
  failed: "Failed",
  unread: "New answer",
  waiting: "Waiting to send",
  idle: null,
};

/** All threads, newest first. Virtualised so 5,000 threads cost the same as 50 (§4). */
export function ThreadList(props: { threads: ThreadSummary[] }) {
  const parent = useRef<HTMLDivElement>(null);
  const params = useParams({ strict: false }) as { threadId?: string };
  const v = useVirtualizer({
    count: props.threads.length,
    getScrollElement: () => parent.current,
    estimateSize: () => ROW_PX,
    overscan: 12,
  });
  return (
    <nav aria-label="Threads" ref={parent} className="thread-list">
      <ul style={{ height: v.getTotalSize() }} className="relative">
        {v.getVirtualItems().map((item) => {
          const t = props.threads[item.index] as ThreadSummary;
          const label = STATE_LABEL[t.state];
          return (
            <li
              key={t.id}
              className="absolute inset-x-0"
              style={{ transform: `translateY(${item.start}px)`, height: ROW_PX }}
            >
              <Link
                to="/t/$threadId"
                params={{ threadId: t.id }}
                className="thread-row"
                data-state={t.state}
                aria-current={params.threadId === t.id ? "page" : undefined}
              >
                <span className="thread-title">{t.title}</span>
                {label && (
                  <span className="thread-state">
                    <span className="state-mark" aria-hidden="true" />
                    {label}
                  </span>
                )}
                {!label && t.hasDraft && <span className="thread-state">Draft</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
