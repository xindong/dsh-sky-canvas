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
  if (!response.ok) throw Error(value.error ?? "invalid");
  return value;
}
