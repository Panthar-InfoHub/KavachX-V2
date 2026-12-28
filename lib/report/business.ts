// Who the reports are for and how their areas are named. The report never names cameras or
// anything technical: only these area names.

/** desk = a staffed desk (customers, desk cover, papers). floor = open floor (people only: staff
 *  and customers can't be told apart reliably there, so no customer numbers; decided 28 Dec 2026). */
export type AreaKind = "desk" | "floor";
export type Area = { path: string; name: string; short: string; kind: AreaKind };

export const BUSINESS = {
  name: "Sneh Automobiles",
  line: "TVS sales & service",
  /** The working hours the figures cover (India time, 24 h). */
  openHour: 9,
  closeHour: 19,
};

export const AREAS: Area[] = [
  { path: "kavach-site2/ch3", name: "Showroom", short: "showroom", kind: "floor" },
  { path: "kavach-site2/ch8", name: "Workshop reception", short: "reception", kind: "desk" },
];
