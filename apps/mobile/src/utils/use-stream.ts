import type { StreamState } from "@prism/client";
import { useEffect, useState } from "react";
import { useServices } from "@/app-context";

/** Follows one answer's live stream while it is being written. */
export function useStream(runId: string | null, live: boolean): StreamState | null {
  const { streams } = useServices();
  const [state, setState] = useState<StreamState | null>(null);
  useEffect(() => {
    if (!live || !runId) return;
    return streams.get(runId).subscribe(setState);
  }, [runId, live, streams]);
  return state;
}
