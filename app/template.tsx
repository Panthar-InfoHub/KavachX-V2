/** Wraps every page: a new page settles into place (globals.css, .enter). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="enter">{children}</div>;
}
