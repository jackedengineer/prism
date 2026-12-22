import type { Company } from "@prism/models";

/** What an AI company gets and what it may do with it, in the words people agree to. */
export function CompanyFacts(props: { company: Company }) {
  return (
    <dl className="facts">
      {props.company.facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CompanyLinks(props: { company: Company }) {
  const { company } = props;
  return (
    <p className="ask-links">
      <a href={company.termsUrl} target="_blank" rel="noreferrer">
        {company.name}’s terms
      </a>
      <a href={company.privacyUrl} target="_blank" rel="noreferrer">
        {company.name}’s privacy pages
      </a>
    </p>
  );
}
