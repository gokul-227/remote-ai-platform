"use client";

import { useEffect, useState } from "react";
import qrcode from "qrcode-generator";
import api, { extractErrorMessage } from "@/lib/api";
import { useApi } from "./live";
import { Btn, Card, Field, Ic, Modal, Tag, inputCls } from "./rap_kit";

type Status = { enabled: boolean; session_verified: boolean; available: boolean };

function qrDataUrl(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createDataURL(5, 2);
}

/** Security settings: turn optional two-step sign-in on or off. */
export function TwoStepCard() {
  const status = useApi<Status>("/auth/mfa/status");
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [backups, setBackups] = useState<string[] | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const s = status.data;
  if (!s) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const start = () =>
    run(async () => {
      setSetup((await api.post("/auth/mfa/setup")).data);
      setCode("");
    });
  const enable = () =>
    run(async () => {
      setBackups((await api.post("/auth/mfa/enable", { code })).data.backup_codes);
      setSetup(null);
      status.reload();
    });
  const disable = () =>
    run(async () => {
      await api.post("/auth/mfa/disable", { code });
      setDisabling(false);
      setCode("");
      status.reload();
    });

  return (
    <Card p="p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-[17px] font-bold">Two-step sign-in</h2>
        <Tag v={s.enabled ? "green" : undefined}>{s.enabled ? "On" : "Off"}</Tag>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        After you sign in, also enter a 6-digit code from an authenticator app (Google Authenticator, Microsoft
        Authenticator, 1Password…). Optional, and recommended if you manage contracts or a company page.
      </p>
      {msg && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {msg}
        </p>
      )}
      {!s.available && !s.enabled && (
        <p className="mt-3 text-sm text-slate-500">Two-step sign-in isn’t available right now.</p>
      )}
      {s.available && !s.enabled && !setup && (
        <Btn c="mt-3" icon="shield" onClick={start} disabled={busy}>
          Turn on two-step sign-in
        </Btn>
      )}
      {setup && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]">
          <img
            src={qrDataUrl(setup.otpauth_uri)}
            alt="QR code to add Remote AI Platform to your authenticator app"
            width={180}
            height={180}
            className="rounded-lg border border-slate-200 bg-white p-1"
          />
          <div className="space-y-3 text-sm">
            <p>1. Scan the code with your authenticator app, or enter this key:</p>
            <code className="block break-all rounded bg-slate-100 px-2 py-1">{setup.secret}</code>
            <p>2. Enter the 6-digit code the app shows:</p>
            <Field label="Code">
              <input
                className={inputCls}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <div className="flex gap-2">
              <Btn onClick={enable} disabled={busy || code.length !== 6}>
                Turn on
              </Btn>
              <Btn v="ghost" onClick={() => setSetup(null)}>
                Cancel
              </Btn>
            </div>
          </div>
        </div>
      )}
      {backups && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm" role="status">
          <p className="font-semibold">Save your backup codes</p>
          <p>Each works once if you lose your phone. They won’t be shown again.</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono">
            {backups.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <Btn
            v="outline"
            sm
            c="mt-2"
            icon="download"
            onClick={() => {
              const blob = new Blob([`Remote AI Platform backup codes\n\n${backups.join("\n")}\n`], {
                type: "text/plain",
              });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "remote-ai-platform-backup-codes.txt";
              a.click();
              URL.revokeObjectURL(a.href);
            }}
          >
            Download
          </Btn>
        </div>
      )}
      {s.enabled && !disabling && (
        <Btn v="outline" c="mt-3" onClick={() => setDisabling(true)}>
          Turn off
        </Btn>
      )}
      {s.enabled && disabling && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Code or backup code">
            <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value.trim())} />
          </Field>
          <Btn v="danger" onClick={disable} disabled={busy || code.length < 6}>
            Turn off
          </Btn>
          <Btn v="ghost" onClick={() => setDisabling(false)}>
            Cancel
          </Btn>
        </div>
      )}
    </Card>
  );
}

/**
 * Asks for the code when the API says this sign-in session still needs the two-step check
 * (lib/api.ts dispatches "rap:mfa"). On success the page reloads so every screen refetches.
 */
export function TwoStepPrompt() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("rap:mfa", show);
    return () => window.removeEventListener("rap:mfa", show);
  }, []);
  if (!open) return null;
  const submit = async () => {
    setBusy(true);
    setMsg("");
    try {
      await api.post("/auth/mfa/verify", { code });
      window.location.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "That code didn't match."));
      setBusy(false);
    }
  };
  return (
    <Modal open title="Two-step sign-in" onClose={() => {}}>
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <Ic n="shield" s={18} />
          Enter the 6-digit code from your authenticator app, or one of your backup codes.
        </p>
        {msg && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {msg}
          </p>
        )}
        <Field label="Code">
          <input
            className={inputCls}
            autoFocus
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.trim())}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.length >= 6 && !busy) submit();
            }}
          />
        </Field>
        <div className="flex gap-2">
          <Btn onClick={submit} disabled={busy || code.length < 6}>
            Continue
          </Btn>
          <Btn
            v="ghost"
            onClick={() => {
              try {
                localStorage.removeItem("remote_ai_platform_token");
                localStorage.removeItem("remote_ai_platform_refresh_token");
                localStorage.removeItem("remote_ai_platform_user");
              } catch {}
              window.location.hash = "login";
              window.location.reload();
            }}
          >
            Sign out
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
