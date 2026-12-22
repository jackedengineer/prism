import type { PermissionRequest } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { CompanyFacts, CompanyLinks } from "./company-facts";
import { Dialog } from "./dialog";

/**
 * Asks once for each AI company, at the moment something would be sent to it (brief A7). The
 * buttons come after what is sent, so nobody can agree before passing it. Closing it in any
 * way means no.
 */
export function PermissionDialog(props: { request: PermissionRequest }) {
  const { company, modelId, answer } = props.request;
  const model = modelInfo(modelId)?.label ?? "This model";

  return (
    <Dialog title={`Send your messages to ${company.name}?`} onClose={() => answer(false)}>
      <p>
        {model} comes from {company.name}. You haven’t allowed this company to receive your messages
        yet.
      </p>
      <CompanyFacts company={company} />
      <CompanyLinks company={company} />
      <div className="ask-yes">
        <button type="button" className="btn btn-main" onClick={() => answer(true)}>
          Allow {company.name}
        </button>
        <button type="button" className="btn" onClick={() => answer(false)}>
          Not now
        </button>
      </div>
      <p className="ask-note">You can take this back any time, in Settings.</p>
    </Dialog>
  );
}
