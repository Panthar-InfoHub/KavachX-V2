// A problem in plain words: where it is, why, and what to do (texts in lib/problems.ts).
import { TriangleAlert } from "lucide-react";
import { PROBLEMS, type ProblemCode } from "@/lib/problems";
import { clock, dayLabel } from "@/lib/when";

export function Problem(props: {
  code: ProblemCode;
  /** Named when shown away from the camera's own card. */
  cameras?: string[];
  lastDescriptionAt?: Date | null;
  now: Date;
  className?: string;
}) {
  const p = PROBLEMS[props.code];
  const failed = p.severity === "failed";
  const last = props.lastDescriptionAt;
  return (
    <section
      aria-label="Problem"
      className={`rounded-button p-4 ${failed ? "bg-danger-soft" : "bg-warning-soft"} ${props.className ?? ""}`}
    >
      <p className={`flex items-start gap-2 text-sm font-semibold ${failed ? "text-danger" : "text-warning"}`}>
        <TriangleAlert size={16} aria-hidden className="mt-1 shrink-0" />
        {p.title}
      </p>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm text-fg sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-2">
        {props.cameras && (
          <Row name={props.cameras.length === 1 ? "Camera" : "Cameras"}>
            <span className="capitalize">{props.cameras.join(", ")}</span>
          </Row>
        )}
        <Row name="Where">{p.where}</Row>
        <Row name="Why">{p.why}</Row>
        <Row name="What to do">{p.fix}</Row>
        {last && (
          <Row name="Last description">
            <span className="tabular">
              {dayLabel(last, props.now)} at {clock(last)}
            </span>
          </Row>
        )}
      </dl>
    </section>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="mt-2 font-medium text-muted sm:mt-0">{name}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}
