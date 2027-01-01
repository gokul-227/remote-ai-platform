"use client";
// Help: ask in your own words, tap a topic, or write to the team. Answers come from HELP_FAQ.
import { useState } from "react";
import { Art } from "@/components/Art";
import { useAuth } from "@/lib/auth";
import { HELP_FAQ } from "../legal_content";
import { goRoute } from "../live";
import { Btn, Ic } from "../rap_kit";
import { Tiles } from "./parts";

const STOP = new Set([
  "how",
  "do",
  "does",
  "can",
  "the",
  "what",
  "where",
  "my",
  "an",
  "and",
  "for",
  "is",
  "to",
  "in",
  "of",
  "with",
  "you",
]);

/** Articles that hold every word asked for, best title match first. Small words are ignored. */
export function findHelp(question: string, articles = HELP_FAQ as readonly (readonly string[])[]) {
  const words = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w));
  if (!words.length) return question.trim() ? [] : [...articles];
  const hits = (text: string) => words.filter((w) => text.toLowerCase().includes(w)).length;
  return articles.filter((a) => hits(a.join(" ")) === words.length).sort((a, b) => hits(b[0]) - hits(a[0]));
}

export function HelpCenter() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const results = findHelp(q);
  return (
    <div className="rap-gig rap-ac">
      <header className="rap-ac-hero rap-ac-ask" data-tone="green">
        <div>
          <h1>How can we help?</h1>
          <div className="rap-jobs-search-row" role="search" aria-label="Help">
            <div className="rap-search-field">
              <Ic n="search" s={20} />
              <input
                type="search"
                aria-label="Search help articles"
                placeholder="Contract, CV, sign in…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </div>
        </div>
        <Art name="help" className="rap-ac-art" />
      </header>
      <section aria-labelledby="help-answers">
        <h2 id="help-answers" aria-live="polite">
          {q.trim() ? `${results.length} ${results.length === 1 ? "answer" : "answers"}` : "Answers"}
        </h2>
        {results.length > 0 ? (
          <div className="rap-ac-faq">
            {results.map(([title, body], i) => (
              <details key={title} open={!!q.trim() && i === 0}>
                <summary>{title}</summary>
                <p>{body}</p>
              </details>
            ))}
          </div>
        ) : (
          <div className="rap-ci-note">
            <span>No answer for that yet. Ask our team.</span>
            <Btn v="gray" onClick={() => setQ("")}>
              Show all answers
            </Btn>
          </div>
        )}
      </section>
      <section aria-labelledby="help-more">
        <h2 id="help-more">Still stuck?</h2>
        <Tiles
          items={[
            [user ? "support" : "login", "chat", user ? "Ask our team" : "Sign in to ask us", "We reply in the app"],
            ["explore", "compass", "See everything", "Every feature in one place"],
            ["security", "lock", "Sign-in and security", "Devices and checks"],
            ["settings", "settings", "Settings", "Name, look, notifications"],
          ]}
        />
      </section>
      {!user && (
        <Btn v="gray" onClick={() => goRoute("login")}>
          Sign in
        </Btn>
      )}
    </div>
  );
}
