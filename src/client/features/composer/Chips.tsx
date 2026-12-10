import {
  AudioLines,
  Box,
  File,
  FileText,
  Image,
  ScrollText,
  Square,
  Type,
  Video,
  X,
} from "lucide-react";
import { useT } from "../../i18n/index.ts";
import type { SelectedNode } from "../canvases/state.ts";
import type { Attached } from "./useComposer.ts";

const ICONS: Record<string, typeof Image> = {
  audio: AudioLines,
  image: Image,
  video: Video,
  model: Box,
  text: Type,
  rect: Square,
  markdown: FileText,
  "text-file": FileText,
  html: FileText,
};
const MAX_SHOWN = 12;
const remove =
  "sky:absolute sky:-top-1 sky:-right-1 sky:grid sky:size-3.5 sky:place-items-center sky:rounded-full sky:border-0 sky:bg-foreground sky:text-background sky:cursor-pointer sky:p-0";

/** Playbooks to follow first, then the selected nodes as small type tiles (Cindy's chip row). */
export function Chips({
  nodes,
  attached,
  onRemoveNode,
  onDetach,
}: {
  nodes: SelectedNode[];
  attached: Attached[];
  onRemoveNode: (id: string) => void;
  onDetach: (id: string) => void;
}) {
  const t = useT();
  if (!nodes.length && !attached.length) return null;
  const shown = nodes.slice(0, nodes.length > MAX_SHOWN ? MAX_SHOWN - 1 : MAX_SHOWN);
  return (
    <div className="sky:flex sky:flex-wrap sky:items-center sky:gap-1 sky:px-2 sky:pt-2">
      {attached.map((p) => (
        <span
          key={p.id}
          title={p.name}
          className="sky:relative sky:flex sky:h-8 sky:max-w-40 sky:items-center sky:gap-1.5 sky:rounded-md sky:bg-muted sky:px-2 sky:text-xs sky:text-foreground"
        >
          <ScrollText size={12} className="sky:shrink-0 sky:text-secondary" />
          <span className="sky:truncate">{p.name}</span>
          <button
            type="button"
            className={remove}
            aria-label={t("composer.removePlaybook", { name: p.name })}
            onClick={() => onDetach(p.id)}
          >
            <X size={9} strokeWidth={2.8} />
          </button>
        </span>
      ))}
      {shown.map((node) => {
        const Icon = ICONS[node.type] ?? File;
        return (
          <span
            key={node.id}
            role="img"
            title={node.name}
            aria-label={node.name}
            className="sky:relative sky:grid sky:size-8 sky:place-items-center sky:rounded-md sky:bg-muted sky:text-secondary"
          >
            <Icon size={14} strokeWidth={1.7} />
            <button
              type="button"
              className={remove}
              aria-label={t("composer.removeNode")}
              onClick={() => onRemoveNode(node.id)}
            >
              <X size={9} strokeWidth={2.8} />
            </button>
          </span>
        );
      })}
      {nodes.length > shown.length && (
        <span
          title={t("composer.moreNodes", { count: nodes.length - shown.length })}
          className="sky:grid sky:size-8 sky:place-items-center sky:rounded-md sky:bg-muted sky:text-xs sky:text-secondary"
        >
          +{nodes.length - shown.length}
        </span>
      )}
    </div>
  );
}
