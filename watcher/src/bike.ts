// Does a description say that someone touches, sits on or checks a bike? The reports and the search trust
// that only when two pictures within 25 seconds say it, so the smart guard then takes a second look at once.
// Same test as the app (lib/report/figures.ts → bikeInterestIn): keep the two in step (scripts/test-smart.ts checks it).
const BIKE =
  /\b(?:touch(?:es|ing)?|sit(?:s|ting)? on|seated on|lean(?:s|ing)? (?:on|over|against)|inspect(?:s|ing)?|examin(?:es|ing)|push(?:es|ing)?|hold(?:s|ing)?(?: on to| onto)?|check(?:s|ing)?|crouch(?:es|ing)?[^.]{0,20})\b[^.]{0,35}\b(?:motorcycles?|scooters?|bikes?)\b/i;
const DENIED = /\b(?:no|not|none|nobody|without|neither)\b/i;

export const bikeContact = (text: string) =>
  text.split(/(?<=[.;])\s+|,\s+|\s+while\s+/).some((part) => BIKE.test(part) && !DENIED.test(part));
