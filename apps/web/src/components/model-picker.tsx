import { companiesOf, isAllowed, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, modelInfo, typicalCostMicros } from "@prism/models";
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { Icon } from "./icon";

/** Room the list needs above the message box; with less, it opens below. */
const ROOM_ABOVE = 380;

/**
 * Which model answers next (brief A5). Opens in place beside the message box. Arrow keys move
 * between models, Enter or Space chooses one and closes the list, Esc closes it.
 */
export function ModelPicker() {
  const { log } = useApp();
  const { options, chooseModel, disallowCompany } = useAnswering();
  const [open, setOpen] = useState<"up" | "down" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useLayoutEffect(() => {
    if (open) root.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
  }, [open]);

  const close = () => {
    setOpen(null);
    button.current?.focus();
  };
  const save = (work: Promise<void>) =>
    void work.catch((err: unknown) => log.error("models.save_failed", { err }));

  const models = options?.models ?? [];
  const none = options?.models?.length === 0;
  const current = options ? modelInfo(options.modelId)?.label : undefined;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // the thread behind also listens for Esc
      close();
      return;
    }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    rows[(at + step + rows.length) % rows.length]?.focus();
  };

  return (
    <div className="picker" ref={root}>
      <button
        type="button"
        ref={button}
        className="picker-button"
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        disabled={models.length === 0}
        onClick={() => {
          const top = button.current?.getBoundingClientRect().top ?? 0;
          setOpen((o) => (o ? null : top > ROOM_ABOVE ? "up" : "down"));
        }}
      >
        <span className="sr-only">Model: </span>
        <span className="picker-name">{none ? "No model available" : current}</span>
        {models.length > 0 && <Icon name="down" small />}
      </button>
      {open && options && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a dialog; its keys move between its own buttons.
        <div
          role="dialog"
          aria-labelledby={`${id}-title`}
          className="pop"
          data-side={open}
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            // Tabbing past the end leaves the list, so it closes; focus is already elsewhere.
            if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(null);
          }}
        >
          <h2 id={`${id}-title`}>Model</h2>
          <p className="pop-note">Prices are for a typical answer.</p>
          <div role="radiogroup" aria-labelledby={`${id}-title`}>
            {models.map((m) => {
              const on = m.id === options.modelId;
              const asks = mustAllow(options, m.id);
              return (
                // biome-ignore lint/a11y/useSemanticElements: moving between rows must not choose one, as native radio buttons would.
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  className="pick"
                  onClick={() => {
                    if (!on) save(chooseModel(m.id));
                    close();
                  }}
                >
                  <span className="pick-top">
                    <strong>
                      {on && <Icon name="check" small />}
                      {m.label}
                    </strong>
                    {m.provider !== "sim" && (
                      <em>{formatCost(typicalCostMicros(m.id), { estimated: true })}</em>
                    )}
                  </span>
                  <small>{m.bestFor}</small>
                  {asks && (
                    <small className="pick-status">
                      Asks you first, before anything goes to {asks.name}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
          {companiesOf(models)
            .filter((c) => isAllowed(options, c))
            .map((c) => (
              <div key={c.id} className="pop-foot">
                <p>{c.name} can receive your messages.</p>
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => {
                    save(disallowCompany(c.id));
                    close();
                  }}
                >
                  Stop sending to {c.name}
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
