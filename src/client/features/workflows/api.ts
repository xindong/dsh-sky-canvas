export async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    "/sky-canvas/api/workflows/" + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const value = await response.json();
  if (response.status >= 500) throw Error(value.error ?? "unavailable");
  if (!response.ok) throw new WorkflowRequestError(value.error ?? "invalid");
  return value;
}
export class WorkflowRequestError extends Error {}
