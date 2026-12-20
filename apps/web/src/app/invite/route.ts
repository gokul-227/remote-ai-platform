/** Accept direct invitation links without forwarding unrelated query parameters. */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = params.get("token") || params.get("invite");
  const ref = params.get("ref");
  let location = "/join";
  if (token && /^[A-Za-z0-9_-]{1,200}$/.test(token)) location = "/#network?invite=" + token;
  else if (ref && /^[A-Za-z0-9_-]{24}$/.test(ref)) location += "?ref=" + ref;
  return new Response(null, {
    status: 307,
    headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
