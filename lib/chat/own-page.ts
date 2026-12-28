/** Only our own page may use the chat routes (other sites can't use a visitor's browser to read or run up the bill). */
export function refuseOthers(req: Request): Response | null {
  const site = req.headers.get("sec-fetch-site");
  return site && site !== "same-origin" && site !== "none" ? Response.json({ error: "Not allowed." }, { status: 403 }) : null;
}

export const NO_STORE = { headers: { "Cache-Control": "no-store" } };
