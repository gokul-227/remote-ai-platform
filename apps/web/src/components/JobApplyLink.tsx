"use client";

import Link from "@/components/QuietLink";
import { useAuth } from "@/lib/auth";
import { rememberReturnTo } from "@/lib/returnTo";

export function JobApplyLink({ id }: { id: string }) {
  const { user } = useAuth();
  const route = `jobdetail/${id}`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-4">
      <a
        href={user ? `/#${route}` : "/#register"}
        onClick={() => {
          if (!user) rememberReturnTo(route);
        }}
        className="inline-flex rounded-full bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-hover"
      >
        {user ? "View and apply" : "Sign up to apply"}
      </a>
      {!user && (
        <Link href="/#login" onClick={() => rememberReturnTo(route)} className="font-semibold text-link underline">
          Sign in
        </Link>
      )}
    </div>
  );
}
