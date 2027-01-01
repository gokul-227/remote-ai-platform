"use client";

// Domain verification for the organization page (RAP-F-047): prove control of the website's domain with
// a DNS TXT record or a link emailed to an address at the domain. The page then shows "Domain verified"
// with the domain; it says nothing else about the organization.
import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn, Card, Field, Tag, inputCls } from "./rap_kit";

type Status = {
  website_domain: string | null;
  verified_domain: string | null;
  domain_method?: string | null;
  domain_verified_at: string | null;
  pending: {
    method: "dns" | "email" | "file" | "join";
    domain: string;
    record_name: string | null;
    record_value: string | null;
    email: string | null;
    expires_at: string;
  } | null;
  email_available: boolean;
};

const URL = "/companies/me/verify-domain";

/** The emailed link opens #coprofile?verify_domain=<token>. */
function linkToken(): string | null {
  if (typeof window === "undefined") return null;
  const query = window.location.hash.split("?")[1] ?? "";
  return new URLSearchParams(query).get("verify_domain");
}

export function DomainVerificationCard() {
  const q = useApi<Status>(URL);
  const [status, setStatus] = useState<Status | null>(null);
  const [emailName, setEmailName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const s = status ?? q.data ?? null;

  useEffect(() => {
    const token = linkToken();
    if (!token) return;
    api
      .post<Status>("/companies/verify-domain/confirm", { token })
      .then((r) => {
        setStatus(r.data);
        if (r.data.pending?.method !== "join") setMsg({ ok: true, text: `Company email confirmed for ${r.data.verified_domain ?? "your domain"}.` });
      })
      .catch((e) => setMsg({ ok: false, text: extractErrorMessage(e, "We couldn’t confirm this link.") }))
      .finally(() => {
        try {
          window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#coprofile`);
        } catch {
          // History unavailable: the link stays in the address bar, which is harmless (single use).
        }
      });
  }, []);

  const run = async (fn: () => Promise<{ data: Status }>, ok: string, fallback: string) => {
    setBusy(true);
    setMsg(null);
    try {
      setStatus((await fn()).data);
      if (ok) setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: extractErrorMessage(e, fallback) });
    }
    setBusy(false);
  };

  if (q.error && !s) return null; // only the owner or an admin manages this
  if (!s) return null;
  const pending = s.pending;
  return (
    <Card c="rounded-xl mt-4">
      <h3>Domain verification</h3>
      {s.verified_domain ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Tag v="green">{s.domain_method === "email" ? "Company email confirmed" : "Domain confirmed"}</Tag>{" "}
          <b>{s.verified_domain}</b> {s.domain_verified_at && new Date(s.domain_verified_at).toLocaleDateString()}. {s.domain_method === "email" ? "Lasts one year." : "We check it again every month; keep it in place."}
        </p>
      ) : !s.website_domain ? (
        <p className="mt-2 text-sm text-slate-600">Add your website above, then verify its domain.</p>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          Confirm a mailbox or prove domain control for <b>{s.website_domain}</b>. It takes a few minutes and nobody has to review it.
        </p>
      )}
      {pending?.method === "dns" && !s.verified_domain && (
        <div className="mt-3 space-y-1 text-sm">
          <p>Add this TXT record at your DNS provider, then select Check now:</p>
          <p>
            Name: <code className="break-all">{pending.record_name}</code>
          </p>
          <p>
            Value: <code className="break-all">{pending.record_value}</code>
          </p>
          <p className="text-slate-500">Open until {new Date(pending.expires_at).toLocaleDateString()}.</p>
        </div>
      )}
      {pending?.method === "join" && (
        <div className="mt-3 text-sm">
          <p>Request an invitation within 15 minutes. The organisation owner will see your account email.</p>
          <Btn type="button" sm disabled={busy}
            onClick={() => run(() => api.post<Status>(URL + "/join"), "Invitation requested.", "Try a new check.")}>
            Ask to join
          </Btn>
        </div>
      )}
      {pending?.method === "file" && !s.verified_domain && (
        <p className="mt-3 break-all text-sm">
          Publish <code>{pending.record_value}</code> as plain text at{" "}
          <code>https://{pending.domain}/.well-known/rap-verify.txt</code> without redirects, then select Check now.
        </p>
      )}
      {pending?.method === "email" && !s.verified_domain && (
        <p className="mt-3 text-sm">
          We emailed a link to <b>{pending.email}</b>. Open it within 15 minutes while signed in here.
        </p>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>
          {msg.text}
        </p>
      )}
      {s.website_domain && !s.verified_domain && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {pending?.method === "dns" || pending?.method === "file" ? (
            <Btn
              type="button"
              sm
              disabled={busy}
              onClick={() =>
                run(() => api.post<Status>(`${URL}/check`), "", "We couldn’t check the record. Try again.")
              }
            >
              Check now
            </Btn>
          ) : (
            <Btn
              type="button"
              sm
              disabled={busy}
              onClick={() => run(() => api.post<Status>(URL, { method: "dns" }), "", "We couldn’t start the check.")}
            >
              Verify with a DNS record
            </Btn>
          )}
          <Btn type="button" sm disabled={busy}
            onClick={() => run(() => api.post<Status>(URL, { method: "file" }), "", "We couldn’t start the check.")}>
            Verify with a website file
          </Btn>
          {s.email_available && (
            <>
              <Field label={`Or email an address at ${s.website_domain}`}>
                <span className="flex items-center gap-1">
                  <input
                    className={inputCls + " w-40"}
                    value={emailName}
                    onChange={(e) => setEmailName(e.target.value)}
                    placeholder="admin"
                  />
                  <span className="text-sm">@{s.website_domain}</span>
                </span>
              </Field>
              <Btn
                type="button"
                sm
                v="outline"
                disabled={busy || !emailName.trim()}
                onClick={() =>
                  run(
                    () => api.post<Status>(URL, { method: "email", email_name: emailName.trim() }),
                    "Email sent.",
                    "We couldn’t send the email.",
                  )
                }
              >
                Email a link
              </Btn>
            </>
          )}
        </div>
      )}
      {s.verified_domain && (
        <Btn
          type="button"
          sm
          v="outline"
          c="mt-3"
          disabled={busy}
          onClick={() => run(() => api.delete<Status>(URL), "Verification removed.", "We couldn’t remove it.")}
        >
          Remove verification
        </Btn>
      )}
    </Card>
  );
}
