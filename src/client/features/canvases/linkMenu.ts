import { StickyNote, Upload } from "lucide-react";
import { useEffect } from "react";
import type { Translate } from "../../i18n/index.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";

export type LinkMenu = { x: number; y: number; at: { x: number; y: number }; linkFrom: string };

/** Releasing a connection drag over empty canvas opens the link menu at the release point. */
export function useLinkDrop(engine: ReadyBoard | undefined, open: (menu: LinkMenu) => void) {
  useEffect(() => {
    if (!engine) return;
    const off = engine.onLinkDrop(({ source, point, client }) =>
      open({
        x: Math.min(client.x, innerWidth - 220),
        y: Math.min(client.y, innerHeight - 100),
        at: point,
        linkFrom: source,
      }),
    );
    return () => {
      off();
    };
  }, [engine, open]);
}

function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.addEventListener("change", () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}

export function linkActions(engine: ReadyBoard, menu: LinkMenu, t: Translate) {
  return [
    {
      label: t("link.newNote"),
      icon: StickyNote,
      shortcut: "",
      run: () => engine.commands.addNote(menu.at, menu.linkFrom),
    },
    {
      label: t("link.import"),
      icon: Upload,
      shortcut: "",
      run: async () => {
        const files = await pickFiles();
        if (!files.length) return;
        const created = await engine.importFiles(files, menu.at);
        if (!engine.board.nodes.get(menu.linkFrom)) return;
        for (const id of created) engine.connections.create(menu.linkFrom, id);
        await engine.save();
      },
    },
  ];
}
