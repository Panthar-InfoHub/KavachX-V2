import { redirect } from "next/navigation";

/** Computers start with Today. Phones and tablets start with Ask Kairos: see redirects in next.config.ts. */
export default function Home() {
  redirect("/overview");
}
