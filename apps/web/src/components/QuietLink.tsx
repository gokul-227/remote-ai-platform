import type { ComponentProps } from "react";
import NextLink from "next/link";

/**
 * Every link on the public pages. Next preloads each link that scrolls into view; these pages are built per request,
 * so a preload returns nothing useful yet costs the server 12 to 170 ms, and the start page shows about fifty links.
 * Here a page is fetched when someone opens it.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
