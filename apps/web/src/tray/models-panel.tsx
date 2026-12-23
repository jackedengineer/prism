import { companiesOf, isAllowed, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, modelInfo, typicalCostMicros } from "@prism/models";
import type { KeyboardEvent, Ref } from "react";
import { useApp } from "../app-context";
import { Icon } from "../components/icon";
import { type AnswerHandle, useTray } from "./context";

/**
 * Which model answers (brief A5): the next message, or, from an answer's actions, that answer
 * again. Arrow keys move between models; Enter or Space chooses one; Esc steps back.
 */
export function ModelsPanel(props: {
  ref: Ref<HTMLDivElement>;
  on: boolean;
  /** Set when the list was opened to answer this again. */
  answer: AnswerHandle | null;
}) {
  const { log } = useApp();
  const { options, chooseModel, permittedModel, disallowCompany } = useAnswering();
  const { state, dispatch } = useTray();
  const again = state.modelsFor === "retry";
  const models = options?.models ?? [];
  const chosen = options ? modelInfo(options.modelId) : undefined;

  const save = (work: Promise<void>, event: string) =>
    void work.catch((err: unknown) => log.error(event, { err }));

  const pick = (modelId: string) => {
    if (again) {
      const retry = props.answer?.retry;
      dispatch({ type: "picked" });
      if (!retry) return;
      save(
        permittedModel(modelId).then((allowed) => (allowed ? retry(allowed) : undefined)),
        "models.retry_failed",
      );
      return;
    }
    if (modelId !== options?.modelId) save(chooseModel(modelId), "models.save_failed");
    dispatch({ type: "picked" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    rows[(at + step + rows.length) % rows.length]?.focus();
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of choices, not a form's fieldset.
    <div
      ref={props.ref}
      id="tray-models"
      role="group"
      aria-labelledby="tray-models-title"
      className="tray-panel tray-models"
      data-on={props.on || undefined}
      inert={!props.on}
    >
      <div className="tray-models-list">
        <div role="radiogroup" aria-labelledby="tray-models-title" onKeyDown={onKeyDown}>
          {options &&
            models.map((m) => {
              const on = !again && m.id === options.modelId;
              const tab = again ? m.id === models[0]?.id : m.id === options.modelId;
              const asks = mustAllow(options, m.id);
              return (
                // biome-ignore lint/a11y/useSemanticElements: moving between rows must not choose one, as native radio buttons would.
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={tab ? 0 : -1}
                  className="tray-model"
                  onClick={() => pick(m.id)}
                >
                  <span className="tray-model-name">{m.label}</span>
                  <span className="tray-model-for">
                    {m.bestFor}
                    {m.provider !== "sim" &&
                      ` · ${formatCost(typicalCostMicros(m.id), { estimated: true })}`}
                  </span>
                  {asks && (
                    <span className="tray-model-for">
                      Asks you first, before anything goes to {asks.name}
                    </span>
                  )}
                  <span className="tray-tick">
                    <Icon name="check" />
                  </span>
                </button>
              );
            })}
        </div>
        {!again && options && models.some((m) => m.provider !== "sim") && (
          <p className="tray-models-note">Prices are for a typical answer.</p>
        )}
        {!again &&
          options &&
          companiesOf(models)
            .filter((c) => isAllowed(options, c))
            .map((c) => (
              <div key={c.id} className="tray-models-foot">
                <p>{c.name} can receive your messages.</p>
                <button
                  type="button"
                  className="tray-quiet"
                  onClick={() => {
                    save(disallowCompany(c.id), "models.save_failed");
                    dispatch({ type: "close" });
                  }}
                >
                  Stop sending to {c.name}
                </button>
              </div>
            ))}
      </div>
      {/*
        The row the list grew from. The model's chip stays where it was pressed, so the same
        press that opened the list closes it (ADR 0006, decision 17). Opened from an answer's
        actions there was no chip, so a close button is in its place.
      */}
      <div className="tray-models-foot-row">
        <h2 id="tray-models-title">{again ? "Answer again with" : "Answer with"}</h2>
        {again || !chosen ? (
          <button
            type="button"
            className="tray-ic"
            title="Close"
            onClick={() => dispatch({ type: "close" })}
          >
            <Icon name="close" />
            <span className="sr-only">Close</span>
          </button>
        ) : (
          <button
            type="button"
            className="tray-chip"
            aria-expanded="true"
            aria-controls="tray-models"
            title="Close"
            onClick={() => dispatch({ type: "close" })}
          >
            <span className="sr-only">Model: {chosen.label}</span>
            <span aria-hidden="true">{chosen.short}</span>
            <Icon name="down" small />
          </button>
        )}
      </div>
    </div>
  );
}
