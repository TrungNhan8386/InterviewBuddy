// UC-17 Delete personal data (Nhân, SCRUM-279): DELETE /api/settings/data with
// { confirmation: "DELETE" }. Same-origin request: the sign-in cookie is sent by the browser.

export type DeleteResult = { sessionsDeleted: number; analysesDeleted: number };

export class DeleteDataError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "DeleteDataError";
    this.status = status;
  }
}

const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);

/** The counts of a successful deletion, or null when the body is not one. */
export function parseDeleteResult(body: unknown): DeleteResult | null {
  if (!body || typeof body !== "object") return null;
  const { sessionsDeleted, analysesDeleted } = body as Record<string, unknown>;
  const sessions = count(sessionsDeleted);
  const analyses = count(analysesDeleted);
  return sessions === null || analyses === null ? null : { sessionsDeleted: sessions, analysesDeleted: analyses };
}

export async function deleteMyData(confirmation: string): Promise<DeleteResult> {
  let response: Response;
  try {
    response = await fetch("/api/settings/data", {
      method: "DELETE",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation }),
    });
  } catch {
    throw new DeleteDataError("", 0);
  }
  const body: unknown = await response.json().catch(() => null);
  const result = response.ok ? parseDeleteResult(body) : null;
  if (result) return result;
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  throw new DeleteDataError(typeof message === "string" ? message : "", response.status);
}
