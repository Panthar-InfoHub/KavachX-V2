// Reports: two ready-made PDF reports for Sneh Automobiles (files in public/reports,
// built by scripts/reports/build-reports.mts). Static page — no database, no AI calls.
import { CalendarDays, Download, FileText } from "lucide-react";
import { button, card, PageHeader, tag } from "../ui";

export const metadata = { title: "Reports · Kavach X" };

const reports = [
  {
    id: "daily",
    title: "Last day",
    period: "Sunday, 13 December 2026",
    summary:
      "What the cameras saw at the workshop reception: the evening rush, desk staffing, the night check, rule alerts and camera health — with Kavach AI's advice.",
    pages: 5,
    href: "/reports/sneh-automobiles-daily-2026-12-13.pdf",
    file: "Sneh-Automobiles-daily-report-13-Dec-2026.pdf",
    primary: true,
  },
  {
    id: "monthly",
    title: "Last 30 days",
    period: "14 November – 13 December 2026",
    summary:
      "Footfall trends, busy hours, showroom vs workshop, service-desk waits and staffing, security and rule performance — with a 30-day plan from Kavach AI.",
    pages: 7,
    href: "/reports/sneh-automobiles-30-days-2026-11-14-to-2026-12-13.pdf",
    file: "Sneh-Automobiles-30-day-report-14-Nov-to-13-Dec-2026.pdf",
    primary: false,
    note: "Illustrative figures based on a sample period.",
  },
];

export default function ReportsPage() {
  return (
    <div>
      <PageHeader
        title="Reports"
        intro="Business insights for Sneh Automobiles, written by Kavach AI from your cameras. Download a report as a PDF to read, print or share."
      />
      <ul className="grid gap-6 md:grid-cols-2">
        {reports.map((r) => (
          <li key={r.id} className={`${card} flex flex-col p-4 sm:p-6`}>
            <div className="flex items-start justify-between gap-4">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-button bg-sunken text-muted">
                <FileText size={16} aria-hidden />
              </span>
              <span className={tag.neutral}>PDF · {r.pages} pages</span>
            </div>
            <h2 className="mt-4 text-lg text-fg">{r.title}</h2>
            <p className="mt-1 flex items-center gap-2 text-sm text-subtle">
              <CalendarDays size={16} aria-hidden /> {r.period}
            </p>
            <p className="mt-4 text-sm text-muted">{r.summary}</p>
            {r.note && <p className="mt-2 text-xs text-subtle">{r.note}</p>}
            <div className="mt-auto pt-6">
              <a href={r.href} download={r.file} className={`${r.primary ? button.primary : button.secondary} w-full sm:w-auto`}>
                <Download size={16} aria-hidden /> Download report
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
