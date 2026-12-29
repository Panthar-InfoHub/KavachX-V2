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

/** Best guesses for the rough customer estimate in the chat (29 Dec 2026, not yet confirmed by the client):
 *  staff usually in view who are not customers (the reception's notes already tell customers apart), and how
 *  long one customer usually stays, in minutes. */
export const CUSTOMER_GUESS: Record<AreaKind, { staff: number; stay: number }> = {
  floor: { staff: 5, stay: 30 },
  desk: { staff: 0, stay: 15 },
};
