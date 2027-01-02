import { useEffect, useState } from "react";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The id in "#<route>/<id>" for one of `routes`, or null. */
export function hashId(routes: string[], hash = typeof window === "undefined" ? "" : window.location.hash): string | null {
  const [head, id] = hash.replace(/^#/, "").split("?")[0].split("/");
  return routes.includes(head.toLowerCase()) && id && UUID.test(id) ? id : null;
}

/** Follows "#<route>/<id>" as it changes, so a link opened while the screen is showing still lands on the item. */
export function useHashId(routes: string[]): string | null {
  const [id, setId] = useState(() => hashId(routes));
  useEffect(() => {
    const read = () => setId(hashId(routes));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [routes.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return id;
}
