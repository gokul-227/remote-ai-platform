import { CONTACT_EMAIL } from "@/figma/legal_content";

/** Keep the address copyable without JavaScript when the CDN rewrites email links. */
export function PublicContact() {
  const [name, domain] = CONTACT_EMAIL.split("@");
  return (
    <a className="text-brand underline" href={`mailto:${CONTACT_EMAIL}`}>
      <span>{name}</span>@<span>{domain}</span>
    </a>
  );
}
