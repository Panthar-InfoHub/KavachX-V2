// Running Cost: what the AI cost on each camera, one day at a time, for both AIs or one of them.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AI_NAMES, type Ai, cameraCosts, COST_DAYS, type CostDay } from "@/lib/costs";
import { dayKey, shortDay } from "@/lib/when";
import { card, EmptyState, PageHeader, Shimmer, tag } from "../ui";
import { tabTitle } from "../menu";

export const metadata = { title: tabTitle("/costs") };

const TABS: { ai?: Ai; label: string; href: string }[] = [
  { label: "Both", href: "/costs" },
  { ai: 1, label: AI_NAMES[1], href: "/costs?ai=1" },
  { ai: 2, label: AI_NAMES[2], href: "/costs?ai=2" },
];

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CostsPage(props: PageProps<"/costs">) {
  return (
    <div>
      <PageHeader href="/costs" />
      <Suspense fallback={<Shimmer className="h-96" />}>
        <Costs searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Costs({ searchParams }: { searchParams: PageProps<"/costs">["searchParams"] }) {
  const asked = (await searchParams).ai;
  await connection();
  const ai: Ai | undefined = asked === "1" ? 1 : asked === "2" ? 2 : undefined;
  const now = new Date();
  const cameras = (await cameraCosts(now, ai)).filter((c) => c.days.length);
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));

  return (
    <>
      <nav aria-label="Which AI" className="mb-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} scroll={false} aria-current={t.ai === ai ? "page" : undefined} className={`${t.ai === ai ? tag.accent : tag.neutral} pointer-coarse:h-11`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {cameras.length === 0 ? (
        <EmptyState title={ai ? `${AI_NAMES[ai]} has not watched a camera yet` : "No costs yet"}>
          The cost appears here about a minute after it starts.
        </EmptyState>
      ) : (
        <ul className="grid items-start gap-6 md:grid-cols-2">
          {cameras.map((c) => (
            <li key={c.id} className={`${card} p-5 sm:p-6`}>
              <h2 className="text-lg capitalize text-fg">{c.name}</h2>
              <dl className="mt-4 grid grid-cols-2 gap-4">
                <Figure name="Today so far" day={c.days.find((d) => d.day === today)} />
                <Figure name="Yesterday" day={c.days.find((d) => d.day === yesterday)} />
              </dl>
              <table className="mt-6 w-full text-sm tabular">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="pb-2 font-medium">Day</th>
                    <th scope="col" className="pb-2 text-right font-medium">Watched</th>
                    <th scope="col" className="pb-2 text-right font-medium">Pictures read</th>
                    <th scope="col" className="pb-2 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {c.days.map((d) => (
                    <tr key={d.day}>
                      <th scope="row" className="py-2.5 text-left font-normal text-fg">
                        {shortDay(new Date(`${d.day}T12:00:00+05:30`))}
                        {!ai && <span className="block text-xs text-subtle">{d.ais.map((a) => AI_NAMES[a]).join(" and ")}</span>}
                      </th>
                      <td className="py-2.5 text-right text-muted">{Math.round(d.hours)} h</td>
                      <td className="py-2.5 text-right text-muted">{d.pictures.toLocaleString("en-IN")}</td>
                      <td className="py-2.5 text-right font-medium text-fg">
                        {d.part && <span className="font-normal text-muted">about </span>}
                        {rupees(d.rupees)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 max-w-2xl text-xs text-muted">
        The last {COST_DAYS} days, each from midnight to midnight. Only the AI that watches the cameras: chat, reports, search and the server are not included. Before tax.
      </p>
    </>
  );
}

function Figure({ name, day }: { name: string; day?: CostDay }) {
  return (
    <div>
      <dt className="text-xs text-muted">{name}</dt>
      <dd className="mt-1 text-2xl text-fg tabular">{day ? rupees(day.rupees) : "–"}</dd>
    </div>
  );
}
