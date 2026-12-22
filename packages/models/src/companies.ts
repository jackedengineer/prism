export type CompanyId = "anthropic";

export interface Company {
  id: CompanyId;
  name: string;
  /** What people know it for. */
  makes: string;
  /**
   * The date of the wording in `facts`. A person's yes is recorded with it. Change it whenever
   * a change to `facts` matters to them, and everyone is asked again.
   */
  consentVersion: string;
  /** What the permission screen says (brief A7). Each line's source is in ADR 0003. */
  facts: readonly { label: string; text: string }[];
  termsUrl: string;
  privacyUrl: string;
}

/** Companies that can receive people's messages. */
export const COMPANIES: Readonly<Record<CompanyId, Company>> = {
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    makes: "Makes Claude",
    consentVersion: "2026-12-22",
    facts: [
      { label: "Sent", text: "Your question and the rest of its thread." },
      { label: "Never sent", text: "Your account details or your other threads." },
      {
        label: "Training",
        text: "Anthropic’s terms rule out training its models on what you send.",
      },
      {
        label: "Kept",
        text: "Deleted within 30 days, unless the law requires longer. If its safety systems flag a message, a reviewer can read it, and it can be kept for up to 2 years.",
      },
    ],
    termsUrl: "https://www.anthropic.com/legal/commercial-terms",
    privacyUrl: "https://privacy.claude.com/",
  },
};

/** `consent.<company id>` is the setting that records a person's yes. */
export const CONSENT_PREFIX = "consent.";

export function isCompanyId(id: string): id is CompanyId {
  return Object.hasOwn(COMPANIES, id);
}
