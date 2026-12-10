import type { BoardCommands } from "./commands.ts";

/** Window paste: files and text become imports unless the internal clipboard has nodes. */
export function listenPaste(
  commands: BoardCommands,
  importFiles: (files: File[]) => Promise<unknown>,
) {
  const onPaste = (event: ClipboardEvent) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.closest("input,textarea") || target.isContentEditable)
    )
      return;
    const files = Array.from(event.clipboardData?.files ?? []);
    const text = event.clipboardData?.getData("text/plain")?.trim();
    if (files.length) void importFiles(files);
    else if (commands.canPaste()) void commands.paste();
    else if (text) void importFiles([new File([text], "pasted.md", { type: "text/markdown" })]);
    else return;
    event.preventDefault();
  };
  window.addEventListener("paste", onPaste);
  return () => window.removeEventListener("paste", onPaste);
}
