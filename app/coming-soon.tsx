export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-white">
        {title}
      </h1>
      <p className="mt-1 text-sm text-slate-400">{text}</p>

      <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-20 text-center">
        <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          Coming soon
        </span>
        <p className="mt-3 max-w-sm text-sm text-slate-500">
          This page is being built and will appear here in a later update.
        </p>
      </div>
    </div>
  );
}
