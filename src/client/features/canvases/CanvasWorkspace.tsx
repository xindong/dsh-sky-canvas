import { Library, Plus, ScrollText, Settings2 } from "lucide-react";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { AssetPanel } from "../assets/AssetPanel.tsx";
import { useAssetPanel } from "../assets/state.ts";
import { useProviders } from "../generation/common.ts";
import { ensureStepDrafts } from "../generation/default-draft.ts";
import { NodeEditor } from "../generation/NodeEditor.tsx";
import { PlaybookPanel } from "../playbooks/PlaybookPanel.tsx";
import { usePlaybookPanel } from "../playbooks/state.ts";
import { MediaActions } from "../previews/controls/MediaActions.tsx";
import { SettingsDialog } from "../settings/SettingsDialog.tsx";
import { installReducedMotion, useSettings, useSettingsSync } from "../settings/store.ts";
import { FlowPanel, type StepPreview } from "../workflows/FlowPanel.tsx";
import { Library as FlowLibrary } from "../workflows/Library.tsx";
import { placeInFrame } from "../workflows/placement.ts";
import { isNodeFlowBusy, useActiveRuns } from "../workflows/useActiveRuns.ts";
import { BoardSurface, type ReadyBoard } from "./BoardSurface.tsx";
import { CanvasMenu } from "./CanvasMenu.tsx";
import { ContextMenu } from "./ContextMenu.tsx";
import { Feedback } from "./Feedback.tsx";
import { NoteActions } from "./NoteActions.tsx";
import { useCanvases } from "./queries.ts";
import { useCanvasState } from "./state.ts";
import { useAssetJump } from "./useAssetJump.ts";
import { ViewportActions } from "./ViewportActions.tsx";

const button =
  "sky:flex sky:items-center sky:justify-center sky:gap-[5px] sky:h-7 sky:px-2 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-foreground sky:text-xs sky:font-medium sky:cursor-pointer sky:transition-colors sky:duration-160 sky:enabled:hover:bg-muted sky:disabled:text-secondary sky:disabled:cursor-default";
export function CanvasWorkspace() {
  const t = useT();
  const motionMode = useSettings((state) => state.general.motion);
  const canvases = useCanvases();
  const providers = useProviders();
  useSettingsSync();
  useEffect(installReducedMotion, []);
  const { selectedId, select } = useCanvasState();
  const [engine, setEngine] = useState<ReadyBoard>();
  const [stepPreview, setStepPreview] = useState<StepPreview>();
  const onReady = useCallback((engine: ReadyBoard | undefined) => setEngine(engine), []);
  const toolbar = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const jump = useAssetJump(engine, selectedId, select);
  const items = canvases.data?.items ?? [];
  const current = items.find((item) => item.id === selectedId) ?? items[0];
  const flowState = useActiveRuns(current?.id, engine);
  const previewStep = (nodeId: string, mode: "only" | "downstream" = "only") => {
    if (!engine || !current || engine.host.dataset.canvasId !== current.id) return;
    ensureStepDrafts(engine.board, nodeId, mode, providers.data);
    engine.board.selection.set([nodeId]);
    setStepPreview({ canvasId: current.id, nodeId, mode });
  };
  useEffect(() => {
    if (canvases.data && current?.id !== selectedId) select(current?.id);
  }, [canvases.data, current?.id, selectedId, select]);
  return (
    <MotionConfig
      reducedMotion={motionMode === "reduce" ? "always" : motionMode === "full" ? "never" : "user"}
    >
      <div
        data-sky-workbench
        className="sky:absolute sky:inset-0 sky:overflow-hidden sky:[&_button]:[font:inherit] sky:[&_button:focus-visible]:outline-2 sky:[&_button:focus-visible]:outline-primary sky:[&_button:focus-visible]:outline-offset-[3px]"
      >
        <BoardSurface
          key={current?.id ?? "empty"}
          canvasId={current?.id}
          inputRef={input}
          onReady={onReady}
        />
        <div className="sky:pointer-events-none sky:absolute sky:left-0 sky:right-[var(--chat-width)] sky:top-0 sky:z-10 sky:flex sky:justify-center sky:@container sky:pr-0 sky:pl-0 sky:max-[1000px]:pr-[88px] sky:max-[1000px]:pl-[88px] sky:max-[650px]:pr-0">
          <nav
            ref={toolbar}
            aria-label={t("toolbar.label")}
            className="sky:pointer-events-auto sky:relative sky:mt-[var(--panel-inset)] sky:flex sky:h-[var(--panel-header-height)] sky:items-center sky:gap-[2px] sky:p-1 sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface/90 sky:shadow-md sky:backdrop-blur-xl sky:max-w-[calc(100%-24px)]"
          >
            <CanvasMenu save={engine?.save} exportPng={engine?.exportPng} />
            <span className="sky:w-px sky:h-4 sky:mx-1 sky:bg-border" />
            <button
              type="button"
              className={button}
              disabled={!engine}
              title={t("toolbar.import")}
              aria-label={t("toolbar.import")}
              onClick={() => input.current?.click()}
            >
              <Plus size={14} strokeWidth={1.75} />
              <span className="sky:@max-[440px]:hidden">{t("toolbar.import")}</span>
            </button>
            <button
              type="button"
              className={button}
              title={t("toolbar.assets")}
              aria-label={t("toolbar.assets")}
              onClick={() => useAssetPanel.getState().setOpen(true)}
            >
              <Library size={14} strokeWidth={1.75} />
              <span className="sky:@max-[440px]:hidden">{t("toolbar.assets")}</span>
            </button>
            {engine && current && engine.host.dataset.canvasId === current.id && (
              <FlowLibrary key={current.id} engine={engine} canvasId={current.id} button={button} />
            )}
            <button
              type="button"
              className={button}
              title={t("toolbar.playbooks")}
              aria-label={t("toolbar.playbooks")}
              onClick={() => usePlaybookPanel.getState().setOpen(true)}
            >
              <ScrollText size={14} strokeWidth={1.75} />
              <span className="sky:@max-[440px]:hidden">{t("toolbar.playbooks")}</span>
            </button>
            <button
              type="button"
              className={`${button} sky:w-7 sky:p-0`}
              title={t("toolbar.settings")}
              aria-label={t("toolbar.settings")}
              onClick={() => useSettings.getState().setOpen(true)}
            >
              <Settings2 size={14} strokeWidth={1.75} />
            </button>
          </nav>
        </div>
        <ViewportActions engine={engine} toolbar={toolbar} button={button} />
        <ContextMenu
          engine={engine}
          busy={{ frames: flowState.busyFrames, nodes: flowState.busyNodes }}
          previewStep={previewStep}
        />
        {engine && (
          <NoteActions
            board={engine.board}
            host={engine.host}
            edit={(id) =>
              !isNodeFlowBusy(engine.board, id, flowState.busyFrames, flowState.busyNodes) &&
              engine.editor.open(id)
            }
          />
        )}
        {engine && (
          <MediaActions
            board={engine.board}
            host={engine.host}
            playback={engine.playback}
            service={engine.service}
            isBusy={(id) =>
              isNodeFlowBusy(engine.board, id, flowState.busyFrames, flowState.busyNodes)
            }
          />
        )}
        <AssetPanel
          canvasId={current?.id}
          beforePlace={async () => engine?.save()}
          afterPlace={async (ids, frameId) => engine && placeInFrame(engine, ids, frameId)}
          onJump={jump}
        />
        <PlaybookPanel />
        {engine && current && (
          <NodeEditor engine={engine} busyNodes={flowState.busyNodes} previewStep={previewStep} />
        )}
        {engine && current && engine.host.dataset.canvasId === current.id && (
          <FlowPanel
            key={`flow:${current.id}`}
            engine={engine}
            canvasId={current.id}
            stepPreview={stepPreview}
            previewStep={previewStep}
            flowState={flowState}
            consumePreview={(trigger) =>
              setStepPreview((value) => (value === trigger ? undefined : value))
            }
          />
        )}
        <SettingsDialog />
        <Feedback />
        {canvases.error && (
          <p role="alert" className="sky:absolute sky:top-14 sky:left-3 sky:z-10 sky:text-xs">
            {canvases.error.message}
          </p>
        )}
      </div>
    </MotionConfig>
  );
}
