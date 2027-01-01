import { ReferralCard } from "../ReferralCard";
import { ProfileHistory } from "../ProfileHistory";
import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { resumeParseMessage, waitForResumeParse } from "@/lib/resumeParse";
import { takeReturnTo, statusOf } from "../live";
import { useAuth } from "@/lib/auth";
import { Ic, Btn, Card, cx, Field, inputCls } from "../rap_kit";
import { visit, Page } from "./shared";

export function Onboarding({ resume = false }: { resume?: boolean } = {}) {
  /* Live: loads/saves the real engineer profile; resume import uses the real upload + AI parse. */ const [
    step,
    setStep,
  ] = useState(resume ? 1 : 0);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>({
    headline: "",
    role: "",
    location: "",
    skills: "",
    rate: "",
    availability: "Not available",
    isPublic: false,
    timezone: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return "";
      }
    })(),
    bio: "",
  });
  const [error, setError] = useState("");
  const [imported, setImported] = useState("");
  const [exists, setExists] = useState(false);
  const { user, updateUser } = useAuth();
  const [knownNoProfile] = useState(user?.has_professional_profile === false);
  // A stale account flag or another setup tab must never trigger the legacy replacement POST.
  const createProfile = async (fields: object) => {
    try {
      await api.post("/engineers/me", fields, { headers: { "If-None-Match": "*" } });
      return true;
    } catch (e) {
      if (statusOf(e) !== 412) throw e;
      updateUser({ has_professional_profile: true });
      setError("A profile already exists. Reload this page to review it before continuing. Nothing was overwritten.");
      return false;
    }
  };
  const [load, setLoad] = useState(knownNoProfile ? "ready" : "loading");
  const [retry, setRetry] = useState(0);
  const [availabilityChanged, setAvailabilityChanged] = useState(false);
  const rateInput = useRef<HTMLInputElement>(null);
  const [manual, setManual] = useState(false);
  const steps = manual
    ? ["Start", "Profile", "Preferences", "Ready"]
    : ["Start", "Resume", "Profile", "Preferences", "Ready"];
  const position = manual && step >= 2 ? step - 1 : step;
  const progress = Math.round((position / (steps.length - 1)) * 100);
  const update = (k: string, v: string) => setData({ ...data, [k]: v });
  const fill = (p: any) =>
    setData((d: any) => ({
      ...d,
      headline: p.headline || d.headline,
      role: p.primary_role || d.role,
      experience: p.experience,
      education: p.education,
      location: p.location || d.location,
      skills: (p.skills || []).length ? p.skills.join(", ") : d.skills,
      bio: p.bio || d.bio,
      rate: p.hourly_rate != null ? String(p.hourly_rate) : d.rate,
      availability: p.availability || d.availability,
      timezone: p.timezone || d.timezone,
    }));
  useEffect(() => {
    // No profile yet (from /auth/me): nothing to prefill, and no 404 to provoke (A-13).
    if (knownNoProfile) return;
    let active = true;
    api
      .get("/engineers/me")
      .then((r) => {
        if (!active) return;
        setExists(true);
        fill(r.data);
        setData((d: any) => ({ ...d, timezone: r.data.timezone ?? "", isPublic: !!r.data.is_public }));
        setLoad("ready");
      })
      .catch((e) => {
        if (active) setLoad(statusOf(e) === 404 ? "ready" : "error");
      });
    return () => {
      active = false;
    };
  }, [knownNoProfile, retry]);
  const importResume = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (!exists) {
        if (!(await createProfile({ is_public: false, is_open_to_work: false }))) return;
        setExists(true);
        updateUser({ has_professional_profile: true });
      }
      const form = new FormData();
      form.append("file", file);
      /* The upload stores the file; the AI reading runs on the worker ("processing") and the
         profile fills in when it's done, so poll it (A-07). Inline parsing (older servers) answers
         with the final status straight away. */
      const up = await api.post("/engineers/me/resume", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 90_000,
      });
      if (up.data?.ai_parse_status === "processing") {
        setImported(resumeParseMessage("processing"));
        const { status, profile } = await waitForResumeParse();
        fill(profile);
        setImported(resumeParseMessage(status));
      } else {
        const r = await api.get("/engineers/me");
        fill(r.data);
        setImported(up.data?.message || "Resume uploaded.");
      }
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't read that file. You can still build your profile by hand."));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      // An omitted property leaves the previous value in place on PUT.
      const blank = exists ? null : undefined;
      const rate = data.rate === "" ? blank : Number(data.rate);
      if (rateInput.current?.validity.badInput || (rate != null && (!Number.isFinite(rate) || rate < 0))) {
        setError("Enter a nonnegative hourly rate or leave it blank.");
        return;
      }
      const fields = {
        headline: data.headline.trim() || blank,
        primary_role: data.role.trim() || blank,
        location: data.location.trim() || blank,
        bio: data.bio.trim() || blank,
        skills: data.skills
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean),
        hourly_rate: rate,
        timezone: data.timezone.trim() || blank,
        ...(availabilityChanged || !exists
          ? {
              availability: data.availability,
              is_open_to_work: data.availability !== "Not available",
            }
          : {}),
        is_public: data.isPublic,
      };
      if (exists) await api.put("/engineers/me", fields);
      else if (!(await createProfile(fields))) return;
      updateUser({ has_professional_profile: true });
      setStep(4);
    } catch (e) {
      setError(extractErrorMessage(e, "We couldn't save your profile. Check your entries and try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page
      art="home"
      title="Build your professional profile"
      sub="A few details help the right opportunities find you"
      w="max-w-[900px]"
    >
      {step === 4 && <ReferralCard />}
      {step < 4 && (
        <div className="rap-page-note mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Profile setup is optional. You can return from Settings.</p>
          <Btn v="outline" disabled={busy} onClick={() => visit("home")}>
            Set up later
          </Btn>
        </div>
      )}
      {load === "loading" ? (
        <p role="status">Loading your profile…</p>
      ) : load === "error" ? (
        <Card>
          <p role="alert">We couldn’t load your profile. Retry before making changes.</p>
          <Btn
            onClick={() => {
              setLoad("loading");
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </Btn>
        </Card>
      ) : (
        <Card>
          <div className="rap-steps">
            <div className="rap-steps-head">
              <span>
                Step {position + 1} of {steps.length}: <b>{steps[position]}</b>
              </span>
              <span>{progress}%</span>
            </div>
            <div
              className="rap-steps-bar"
              role="progressbar"
              aria-label="Profile setup progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <ol className="rap-steps-list">
              {steps.map((label, i) => (
                <li
                  key={label}
                  aria-current={i === position ? "step" : undefined}
                  className={cx(i < position && "done", i === position && "current")}
                >
                  <span className="rap-steps-dot">{i < position ? <Ic n="check" s={14} /> : i + 1}</span>
                  <span>{label}</span>
                </li>
              ))}
            </ol>
          </div>
          {step === 0 ? (
            <>
              <h2>Let’s get to know your work</h2>
              <p className="my-4 text-slate-500">
                Import a resume or build your profile by hand. You can edit these details later.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <button
                  onClick={() => setStep(1)}
                  className="rounded-xl border border-brand-soft bg-brand-soft p-6 text-left"
                >
                  <Ic n="file" c="text-link" />
                  <h3 className="mt-3">Start with your resume</h3>
                  <p className="mt-2 text-sm text-slate-500">PDF or DOCX, with a review step.</p>
                </button>
                <button
                  onClick={() => {
                    setManual(true);
                    setStep(2);
                  }}
                  className="rounded-xl border border-slate-200 p-6 text-left"
                >
                  <Ic n="edit" />
                  <h3 className="mt-3">Build it myself</h3>
                  <p className="mt-2 text-sm text-slate-500">Add your skills and experience.</p>
                </button>
              </div>
            </>
          ) : step === 1 ? (
            <>
              <h2>Import your resume</h2>
              <p className="my-3 text-sm text-slate-500">
                AI imports details into your saved profile. New profiles start private. Existing public profiles may
                show changes immediately.
              </p>
              <label className="mt-4 block rounded-xl border-2 border-dashed border-slate-300 p-8 text-center">
                <Ic n="file" s={32} c="mx-auto mb-3 text-link" />
                <span className="block">Choose a PDF or DOCX</span>
                <input
                  aria-label="Resume file"
                  type="file"
                  accept=".pdf,.docx"
                  className="mt-4 max-w-full text-sm"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setImported("");
                  }}
                />
              </label>
              {file && <p className="mt-3 text-sm">Selected: {file.name}</p>}
              {imported && (
                <p role="status" className="mt-3 text-sm text-green-700">
                  {imported}
                </p>
              )}
              <p className="mt-3 text-sm">Resume import doesn’t use your weekly AI allowance.</p>
            </>
          ) : step === 2 ? (
            <>
              <h2>Review your profile</h2>
              {!!data.experience?.length && <ProfileHistory section="experience" rows={data.experience} />}
              {!!data.education?.length && <ProfileHistory section="education" rows={data.education} />}
              <p className="my-3 text-sm text-slate-500">All fields are optional. Add what you want to share now.</p>
              <div className="space-y-4">
                {[
                  ["headline", "Professional headline"],
                  ["role", "Primary role"],
                  ["location", "Location"],
                  ["skills", "Skills, separated by commas"],
                ].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input
                      className={inputCls}
                      maxLength={key === "skills" ? undefined : 255}
                      value={data[key]}
                      onChange={(e) => update(key, e.target.value)}
                    />
                  </Field>
                ))}
                <Field label="About you">
                  <textarea
                    className={inputCls + " !h-24 py-2"}
                    maxLength={10000}
                    value={data.bio}
                    onChange={(e) => update("bio", e.target.value)}
                  />
                </Field>
              </div>
            </>
          ) : step === 3 ? (
            <>
              <h2>Your work preferences</h2>
              <div className="mt-4 space-y-4">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={data.isPublic}
                    onChange={(e) => setData({ ...data, isPublic: e.target.checked })}
                  />
                  Show my profile in the public directory
                </label>
                <Field label="Hourly rate (USD)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    ref={rateInput}
                    className={inputCls}
                    value={data.rate}
                    onChange={(e) => update("rate", e.target.value)}
                  />
                </Field>
                <Field label="Timezone">
                  <input
                    className={inputCls}
                    maxLength={50}
                    value={data.timezone}
                    onChange={(e) => update("timezone", e.target.value)}
                  />
                </Field>
                <Field label="Availability">
                  <select
                    className={inputCls}
                    value={data.availability}
                    onChange={(e) => {
                      setAvailabilityChanged(true);
                      update("availability", e.target.value);
                    }}
                  >
                    {["Available now", "In 2 weeks", "In 1 month", "Not available"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>
            </>
          ) : (
            <div className="py-8 text-center">
              <Ic n="check" s={40} c="mx-auto text-green-600" />
              <h2 className="mt-4">You’re ready to explore</h2>
              <p className="my-3 text-slate-500">
                Your profile is saved. Discover roles and refine your profile at any time.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Btn onClick={() => visit(takeReturnTo("dash"))}>Go to my dashboard</Btn>
                {/* The first useful result: jobs ranked against the profile just saved. */}
                <Btn v="outline" onClick={() => visit("recs")}>
                  See recommended jobs
                </Btn>
                <Btn v="soft" onClick={() => visit("explore")}>
                  Explore everything
                </Btn>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-600">
              {error}
            </p>
          )}
          {step > 0 && step < 4 && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
              <Btn
                disabled={busy}
                v="gray"
                onClick={() => {
                  setError("");
                  if (manual && step === 2) {
                    setManual(false);
                    setStep(0);
                  } else {
                    setStep(step - 1);
                  }
                }}
              >
                Back
              </Btn>
              <span className="flex-1" />
              {step === 1 && !imported && (
                <Btn
                  disabled={busy}
                  v="gray"
                  onClick={() => {
                    setError("");
                    setStep(2);
                  }}
                >
                  Skip for now
                </Btn>
              )}
              <Btn
                disabled={busy || (step === 1 && !file && !imported)}
                onClick={() => {
                  setError("");
                  if (step === 1 && !imported) {
                    void importResume();
                    return;
                  }
                  if (step === 3) {
                    save();
                    return;
                  }
                  setStep(step + 1);
                }}
              >
                {step === 1
                  ? busy
                    ? "Reading your resume…"
                    : imported
                      ? "Review profile"
                      : "Import with AI"
                  : step === 3
                    ? busy
                      ? "Saving…"
                      : "Save profile"
                    : "Continue"}
              </Btn>
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}
