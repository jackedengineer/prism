import { AllowanceNote } from "./allowance";

/** Says who is answering, wherever a question can be asked (Anthropic's usage policy; brief §16). */
export function AiNote() {
  return (
    <>
      <AllowanceNote />
      <p className="ai-note">AI answers can be wrong. Check what matters.</p>
    </>
  );
}
