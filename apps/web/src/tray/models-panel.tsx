import { chipLabel, companiesOf, isAllowed, modelsToAsk, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, modelInfo, typicalCostMicros } from "@prism/models";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { useApp } from "../app-context";
import { Icon } from "../components/icon";
import { type AnswerHandle, useTray } from "./context";

/**
 * Which model answers (brief A5): the next message, or, from an answer's actions, the same
 * question again. The next message can go to several at once (brief A4): a switch turns the
 * list from one choice into ticks. Arrow keys move between models; Enter or Space chooses;
 * Esc steps back.
 */
export function ModelsPanel(props: {
  ref: Ref<HTMLDivElement>;
  on: boolean;
  /** Set when the list was opened to answer this again. */
  answer: AnswerHandle | null;
}) {
  const { log } = useApp();
  const { options, chooseModel, toggleCompare, permittedModel, disallowCompany } = useAnswering();
  const { state, dispatch } = useTray();
  const again = state.modelsFor === "retry";
  const models = options?.models ?? [];
  const asked = options ? modelsToAsk(options).flatMap((id) => modelInfo(id) ?? []) : [];
  const several = !again && (options?.compare.length ?? 0) > 1;
  const answered = props.answer?.models ?? [];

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
    if (several && options) {
      // Ticks: the list stays open. Fewer than two is one model again, the one left.
      save(toggleCompare(modelId), "models.save_failed");
      return;
    }
    if (modelId !== options?.modelId) save(chooseModel(modelId), "models.save_failed");
    dispatch({ type: "picked" });
  };
  const toggleSeveral = () => {
    if (options) save(toggleCompare(null), "models.save_failed");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(".tray-model")];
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
        <ModelRows several={several} onKeyDown={onKeyDown}>
          {options &&
            models.map((m) => {
              const on = several
                ? options.compare.includes(m.id)
                : !again && m.id === options.modelId;
              const tab = several || (again ? m.id === models[0]?.id : m.id === options.modelId);
              const asks = mustAllow(options, m.id);
              return (
                <ModelRow key={m.id} several={several} on={on} tab={tab} onPick={() => pick(m.id)}>
                  <span className="tray-model-name">{m.label}</span>
                  <span className="tray-model-for">
                    {again
                      ? answered.includes(m.id)
                        ? "Answers again, in place of its answer"
                        : "Its answer goes beside this one"
                      : m.bestFor}
                    {!again &&
                      m.provider !== "sim" &&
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
                </ModelRow>
              );
            })}
        </ModelRows>
        {!again && options && models.length > 1 && (
          <button
            type="button"
            role="switch"
            aria-checked={several}
            className="tray-model tray-switch"
            onClick={toggleSeveral}
          >
            <span className="tray-model-name">Ask several at once</span>
            <span className="tray-model-for">
              {several
                ? "Each answer counts toward today's allowance"
                : "The same message, answered side by side"}
            </span>
            <span className="tray-switch-track" aria-hidden="true">
              <span className="tray-switch-thumb" />
            </span>
          </button>
        )}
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
        <h2 id="tray-models-title">{again ? "Ask again with" : "Answer with"}</h2>
        {again || asked.length === 0 ? (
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
            <span className="sr-only">
              {asked.length > 1 ? "Models: " : "Model: "}
              {asked.map((m) => m.label).join(", ")}
            </span>
            <span aria-hidden="true">{chipLabel(asked)}</span>
            <Icon name="down" small />
          </button>
        )}
      </div>
    </div>
  );
}

/** The models: one choice among them, or, when several answer at once, a tick on each. */
function ModelRows(props: {
  several: boolean;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return props.several ? (
    // biome-ignore lint/a11y/useSemanticElements: a group of ticks, not a form's fieldset.
    <div role="group" aria-labelledby="tray-models-title" onKeyDown={props.onKeyDown}>
      {props.children}
    </div>
  ) : (
    <div role="radiogroup" aria-labelledby="tray-models-title" onKeyDown={props.onKeyDown}>
      {props.children}
    </div>
  );
}

function ModelRow(props: {
  several: boolean;
  on: boolean;
  tab: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return props.several ? (
    // biome-ignore lint/a11y/useSemanticElements: the whole row is the tick, with the model's name and what it is for.
    <button
      type="button"
      role="checkbox"
      aria-checked={props.on}
      className="tray-model"
      onClick={props.onPick}
    >
      {props.children}
    </button>
  ) : (
    // biome-ignore lint/a11y/useSemanticElements: moving between rows must not choose one, as native radio buttons would.
    <button
      type="button"
      role="radio"
      aria-checked={props.on}
      tabIndex={props.tab ? 0 : -1}
      className="tray-model"
      onClick={props.onPick}
    >
      {props.children}
    </button>
  );
}
