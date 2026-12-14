// What each camera's AI is told to describe (Sneh Automobiles, Site 2). Used by prisma/seed.ts and
// scripts/update-camera-instructions.mts. Rules can only match what these descriptions mention,
// so anything a rule should catch (e.g. touching a bike) must be asked for here.
//
// Changing these needs a NEW description job on the camera (a switched-on camera keeps its old
// instructions) — run scripts/update-camera-instructions.mts while the camera is off.

const SAFETY = [
  "Mention a person only if you are sure it is a person; never mistake bikes, mannequins, posters, boxes, reflections or shadows for people.",
  'If no people are visible, say exactly: "empty, no people".',
  "Do not guess or imagine details you cannot see.",
].join(" ");

export const CAMERA_INSTRUCTIONS: Record<string, string> = {
  // Sales 1 — showroom floor (CH 3)
  "kavach-site2/ch3": [
    "This is a CCTV camera on the sales floor of a TVS two-wheeler showroom, with motorcycles and scooters on display, a long sales desk on the right, a small round table at the lower left and a counter on the left.",
    "Describe only what is clearly visible: how many people you can clearly see; where each person or group is (sales desk, round table, counter, aisle, beside the displayed bikes, entrance); and what they are doing (talking, writing or reading papers, using a phone, walking, waiting).",
    "Always say clearly when a person touches, holds, sits on, leans on, pushes or inspects a motorcycle or scooter, and whether a staff member is nearby.",
    "Call someone staff or customer only when it is clear.",
    SAFETY,
  ].join(" "),

  // Ws Reception — workshop service reception (CH 8)
  "kavach-site2/ch8": [
    "This is a CCTV camera at the service reception of a TVS two-wheeler workshop: a reception desk on the left where staff sit, a counter where customers stand, glass walls behind, and stairs/ramp on the right leading to the workshop.",
    'Describe only what is clearly visible: how many people you can clearly see; whether a staff member is at the reception desk (if nobody is, say exactly "no one at the reception desk"); how many customers are standing or waiting at the counter; what people are doing (handing over or writing papers, paying, talking, using a phone, waiting); anyone walking on the stairs or ramp; and any motorcycle or scooter being pushed or moved.',
    SAFETY,
  ].join(" "),
};
