// Business Reports: two PDFs made from the real figures (lib/report). Made on the first download of a day.
import { connection } from "next/server";
import { Suspense } from "react";
import { dayLong, period } from "@/lib/report/format";
import { periods } from "@/lib/report/report";
import { Check } from "lucide-react";
import { BUSINESS } from "@/lib/report/business";
import { card, PageHeader } from "../ui";
import { DownloadButton } from "./download-button";
import { tabTitle } from "../menu";

export const metadata = { title: tabTitle("/reports") };

const INSIDE = {
  daily: ["Opening and closing times", "Busy and quiet hours", "Desk cover and the longest gaps", "After hours and alerts", "Five changes to make this week"],
  monthly: ["How the days compare", "Usual busy and quiet hours", "Average opening and closing times", "After hours and alerts", "Plans for the week and the next months"],
};

export default function ReportsPage() {
  return (
    <div>
      <PageHeader href="/reports" intro="Sneh Automobiles in plain words, with advice on what to do next. Read it, print it or share it." />
      <Suspense fallback={<ReportsLoading />}>
        <Reports />
      </Suspense>
    </div>
  );
}

function ReportsLoading() {
  return (
    <div className="grid gap-6 lg:grid-cols-2" aria-hidden>
      <div className={`${card} h-96 animate-pulse motion-reduce:animate-none`} />
      <div className={`${card} h-96 animate-pulse motion-reduce:animate-none`} />
    </div>
  );
}

async function Reports() {
  await connection();
  const p = await periods(new Date());
  if (!p.daily || !p.monthly) {
    return <p className={`${card} p-6 text-sm text-muted`}>There are no figures yet. Your first report will be ready the day after a camera has been on during working hours.</p>;
  }
  const days = Math.round((Date.parse(p.monthly.to) - Date.parse(p.monthly.from)) / 86_400_000) + 1;
  return (
    <ul className="grid gap-6 lg:grid-cols-2">
      <Report
        kind="daily"
        title="Day report"
        when={dayLong(p.daily.to)}
        note={p.daily.to === p.daily.yesterday ? undefined : "There are no figures for yesterday, so this is the last day that has them."}
      />
      <Report
        kind="monthly"
        title="Month report"
        when={period(p.monthly.from, p.monthly.to)}
        note={days < 30 ? `Figures start on ${dayLong(p.monthly.from)}, so this covers ${days} ${days === 1 ? "day" : "days"} for now.` : undefined}
      />
    </ul>
  );
}

function Report({ kind, title, when, note }: { kind: "daily" | "monthly"; title: string; when: string; note?: string }) {
  return (
    <li className={`${card} flex flex-col p-2`}>
      {/* The front page of the report. */}
      <div className="flex min-h-48 flex-col rounded-inner bg-sunken p-5 sm:p-6">
        <p className="text-sm text-muted">{BUSINESS.name}</p>
        <h2 className="mt-2 max-w-72 text-xl sm:text-2xl">{title}</h2>
        <p className="mt-auto pt-6 text-base font-medium">{when}</p>
      </div>
      <div className="flex flex-1 flex-col p-3 pt-6 sm:p-6">
        {note && <p className="mb-5 text-sm text-muted">{note}</p>}
        <ul className="mb-8 space-y-3">
          {INSIDE[kind].map((x) => (
            <li key={x} className="flex gap-3 text-sm text-fg">
              <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-subtle" />
              {x}
            </li>
          ))}
        </ul>
        <div className="mt-auto">
          <DownloadButton kind={kind} primary={kind === "daily"} name={title.toLowerCase()} />
        </div>
      </div>
    </li>
  );
}
