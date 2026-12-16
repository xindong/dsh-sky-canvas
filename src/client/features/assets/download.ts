/** Saves an asset under a readable name. The server adds the suffix that matches its type. */
export function downloadAsset(assetId: string, name?: string) {
  const link = document.createElement("a");
  const query = name ? "?download=" + encodeURIComponent(name) : "";
  link.href = `/sky-canvas/api/assets/${encodeURIComponent(assetId)}/content${query}`;
  // The response header carries the name; an empty value only asks for a download.
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
