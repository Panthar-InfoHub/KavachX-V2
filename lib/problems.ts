// Camera and AI problems in plain words: where the problem is, why it happens, what to do.
// One list for the health check, the Cameras cards, the Overview and Search, so they always say the same.
// Shown to users, so never name the AI or cloud provider here.

type Severity = "warning" | "failed";

export interface ProblemText {
  severity: Severity;
  title: string;
  where: string;
  why: string;
  fix: string;
}

export const PROBLEMS = {
  // ----- reported by the watcher (codes in watcher/src/problem.ts, keep in step) -----
  billing: {
    severity: "failed",
    title: "The AI is blocked because of a billing problem",
    where: "The cloud account that pays for Kavach AI. The cameras are not the problem.",
    why: "There is an unpaid bill, or a payment did not go through.",
    fix: "Pay the balance on the cloud billing page and check the payment method. The AI then starts again by itself.",
  },
  access: {
    severity: "failed",
    title: "The AI refused our login",
    where: "The connection between the video server and Kavach AI.",
    why: "The video server's permission to use the AI was removed, changed or has expired.",
    fix: "Check the video server's AI permission in the cloud account.",
  },
  model: {
    severity: "failed",
    title: "The AI model is not available",
    where: "Kavach AI's settings on the video server.",
    why: "The chosen AI model was switched off or its name changed.",
    fix: "Choose a current AI model in the watcher settings and restart the watcher.",
  },
  busy: {
    severity: "warning",
    title: "The AI is refusing some pictures",
    where: "The AI service.",
    why: "Too many pictures were sent in a short time, or a usage limit was reached.",
    fix: "Wait a few minutes. If it continues, raise the AI usage limit in the cloud account.",
  },
  service: {
    severity: "warning",
    title: "The AI service is having trouble",
    where: "The AI service. The cameras are not the problem.",
    why: "The service answers with errors on its own side.",
    fix: "Nothing to do for now: we try again with every new picture.",
  },
  no_answer: {
    severity: "warning",
    title: "The AI is not answering",
    where: "The connection between the video server and the AI service.",
    why: "The AI service is slow, or the video server's internet connection has a problem.",
    fix: "Wait a few minutes. If it continues, check the video server's internet connection.",
  },
  bad_answer: {
    severity: "warning",
    title: "The AI's answers cannot be read",
    where: "Kavach AI.",
    why: "The AI answered several times in a row in a form we cannot use.",
    fix: "Wait a few minutes. If it continues, the watcher log on the video server shows the details.",
  },
  daily_limit: {
    severity: "warning",
    title: "Today's AI limit is used up",
    where: "Our own safety limit for this camera.",
    why: "The camera sent the highest number of pictures allowed per day, which keeps the cost under control.",
    fix: "The AI continues after midnight. Raise the daily limit in the watcher settings if you need it sooner.",
  },
  no_pictures: {
    severity: "failed",
    title: "The AI gets no pictures from this camera",
    where: "Between the camera's video and the watcher on the video server.",
    why: "The video stopped, or the watcher cannot open it.",
    fix: "Check that the camera is live. If it is, restart the watcher on the video server.",
  },
  // ----- found by the app -----
  video_server: {
    severity: "failed",
    title: "The video server cannot be reached",
    where: "The video server in the cloud. This affects all cameras.",
    why: "The server is switched off, lost its connection, or was stopped because of an unpaid cloud bill.",
    fix: "Check in the cloud account that the server is running and the bill is paid.",
  },
  camera_offline: {
    severity: "failed",
    title: "This camera is not connected",
    where: "At the site: the camera, the recorder (NVR) or the internet there.",
    why: "The recorder is not sending this camera's video to us.",
    fix: "Check that the recorder has power and internet, and that this camera shows a picture on it.",
  },
  video_stopped: {
    severity: "failed",
    title: "This camera's video has stopped",
    where: "At the site: the camera, the recorder (NVR) or the internet there.",
    why: "The camera is connected, but no new video is arriving.",
    fix: "Check the camera's cable and picture on the recorder, and the internet at the site.",
  },
  watcher_silent: {
    severity: "failed",
    title: "The watcher is not running",
    where: "The program on the video server that sends pictures to the AI.",
    why: "It has stopped reporting: the program stopped, or the video server is off.",
    fix: "Restart kavach-watcher on the video server.",
  },
  no_description: {
    severity: "warning",
    title: "The AI has not described anything for a while",
    where: "Kavach AI on this camera.",
    why: "Video is arriving and the watcher is running, but no description was saved. The exact reason is not known yet.",
    fix: "Wait a few minutes, then press Check now. If it stays, look at the watcher log on the video server.",
  },
} satisfies Record<string, ProblemText>;

export type ProblemCode = keyof typeof PROBLEMS;

export function isProblemCode(v: unknown): v is ProblemCode {
  return typeof v === "string" && Object.hasOwn(PROBLEMS, v);
}

/** One line for the health check's note and the system alert. */
export function problemLine(code: ProblemCode): string {
  const p = PROBLEMS[code];
  return `${p.title}. Where: ${p.where} Why: ${p.why} What to do: ${p.fix}`;
}

// The watcher's reason is kept in Camera.aiError as "watcher:<code>" (the classic engine writes plain text there).
const PREFIX = "watcher:";
export const toAiError = (code: ProblemCode | null) => (code ? PREFIX + code : null);
export const isWatcherError = (aiError: string | null) => !!aiError?.startsWith(PREFIX);
export function fromAiError(aiError: string | null): ProblemCode | null {
  const code = isWatcherError(aiError) ? aiError!.slice(PREFIX.length) : null;
  return isProblemCode(code) ? code : null;
}

/** The AI service's own error text → our code (used when a search question fails). */
export function codeFromAiText(text: string): ProblemCode | null {
  if (/billing|outstanding balance|payment required|prepa(y|id)/i.test(text)) return "billing";
  if (/RESOURCE_EXHAUSTED|"code":\s*429/i.test(text)) return "busy";
  if (/PERMISSION_DENIED|UNAUTHENTICATED/i.test(text)) return "access";
  return null;
}

/** The watcher reports every minute; silent for longer than this = not running. */
export const WATCHER_SILENT_MS = 2 * 60_000;
/** Even an unchanged scene is described at least every 10 min; allow some slack. */
const DESCRIPTION_MS = 15 * 60_000;
/** Right after switching on, give the watcher this long before calling it silent. */
export const START_GRACE_MS = 3 * 60_000;

interface CameraFacts {
  isOn: boolean;
  lastOnAt: Date | null;
  watcherLastSeenAt: Date | null;
  aiError: string | null;
}

/** New engine, video is live: what is wrong with the AI on this camera (null = nothing). */
export function aiProblem(cam: CameraFacts, lastDescriptionAt: Date | null, now = Date.now()): ProblemCode | null {
  if (!cam.isOn) return null;
  const onAt = cam.lastOnAt?.getTime() ?? 0;
  const seen = cam.watcherLastSeenAt?.getTime() ?? 0;
  if (now - onAt < START_GRACE_MS && seen < onAt) return null; // just switched on
  if (now - seen > WATCHER_SILENT_MS) return "watcher_silent";
  const reported = fromAiError(cam.aiError);
  if (reported) return reported;
  if (now - Math.max(lastDescriptionAt?.getTime() ?? 0, onAt) > DESCRIPTION_MS) return "no_description";
  return null;
}

/** The same, including the video result of the last health check (for pages that don't check video themselves). */
export function cameraProblem(
  cam: CameraFacts,
  lastDescriptionAt: Date | null,
  health: { checkedAt: Date; videoLive: boolean; note: string | null } | null,
  now = Date.now()
): ProblemCode | null {
  if (!cam.isOn) return null;
  // A description newer than the check proves that the video is back.
  if (health && !health.videoLive && (lastDescriptionAt?.getTime() ?? 0) < health.checkedAt.getTime()) {
    const known = (["video_server", "camera_offline", "video_stopped"] as const).find((c) =>
      health.note?.startsWith(PROBLEMS[c].title)
    );
    if (known) return known;
  }
  return aiProblem(cam, lastDescriptionAt, now);
}
