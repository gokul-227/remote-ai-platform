"use client";
import { rememberInvite } from "@/lib/referral";
import { useAuth } from "@/lib/auth";
export function Join() {
  const { user, loading } = useAuth();
  if (loading) return <p role="status">Checking your account…</p>;
  return (
    <>
      {!user && (
        <p className="my-4">
          If you followed an invitation, creating an account here lets your inviter see that you joined. They can see
          your name if you’re listed in the directory. Use Create account above to sign up independently.
        </p>
      )}
      <a
        href={user ? "/#network" : "/#register/invite"}
        onClick={() => rememberInvite(user ? "" : window.location.search)}
        className="mt-4 inline-block rounded-md bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-hover"
      >
        {user ? "Open my network" : "Create a free account"}
      </a>
    </>
  );
}
