import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { playbookFromMarkdown, playbookToMarkdown } from "../../../shared/playbooks/markdown.ts";
import { notify } from "../canvases/feedback.ts";
import { pop, quick } from "../canvases/motion.ts";
import { download } from "./download.ts";
import { collectPlaybookSources } from "./files.ts";
import { PlaybookDetail } from "./PlaybookDetail.tsx";
import { PlaybookEditor } from "./PlaybookEditor.tsx";
import { PlaybookHeader } from "./PlaybookHeader.tsx";
import { PlaybookList } from "./PlaybookList.tsx";
import { type PlaybookDraft, usePlaybook, usePlaybookActions, usePlaybooks } from "./queries.ts";
import { usePlaybookPanel } from "./state.ts";

const blank: Required<PlaybookDraft> = {
  name: "",
  description: "",
  whenToUse: "",
  keywords: "",
  body: "",
};
export function PlaybookPanel() {
  const open = usePlaybookPanel((state) => state.open);
  const close = () => usePlaybookPanel.getState().setOpen(false);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="playbooks"
          role="dialog"
          aria-modal="true"
          aria-label="秘籍"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: quick }}
          exit={{ opacity: 0, transition: quick }}
          className="sky:absolute sky:inset-0 sky:z-50 sky:grid sky:place-items-center sky:bg-platform/55"
          onPointerDown={(event) => event.target === event.currentTarget && close()}
        >
          <motion.div
            {...pop(6)}
            className="sky:flex sky:flex-col sky:w-[min(860px,calc(100%-32px))] sky:h-[min(620px,calc(100%-48px))] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
          >
            <Panel onClose={close} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
function Panel({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string>();
  const [editing, setEditing] = useState<{ id?: string; draft: Required<PlaybookDraft> }>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = usePlaybooks(query, page, true);
  const items = list.data?.items ?? [];
  const selectedId = picked && items.some((i) => i.id === picked) ? picked : items[0]?.id;
  const detail = usePlaybook(selectedId);
  const actions = usePlaybookActions();
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (editing) setEditing(undefined);
      else onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [editing, onClose]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      notify((cause as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const draftOf = (item: NonNullable<typeof detail.data>): Required<PlaybookDraft> => ({
    name: item.name,
    description: item.description,
    whenToUse: item.whenToUse,
    keywords: item.keywords.join(", "),
    body: item.body,
  });
  const save = (draft: Required<PlaybookDraft>) =>
    run(async () => {
      const result = editing?.id
        ? await actions.update(editing.id, draft)
        : await actions.create(draft);
      setPicked(result.id ?? editing?.id);
      setEditing(undefined);
    });
  const importFiles = (files: File[]) =>
    run(async () => {
      const sources = await collectPlaybookSources(files);
      const items = sources.map((source) => {
        const parsed = playbookFromMarkdown(source.text, source.name);
        return { ...parsed, keywords: parsed.keywords.join(", ") };
      });
      const result = await actions.import(items);
      if (result.lastId) setPicked(result.lastId);
      notify(
        result.skipped
          ? `已导入 ${result.imported} 条，跳过 ${result.skipped} 条同名秘籍`
          : `已导入 ${result.imported} 条秘籍`,
      );
    });
  const item = detail.data;
  return (
    <>
      <PlaybookHeader
        mine={list.data?.mineTotal ?? 0}
        official={list.data?.builtinTotal ?? 0}
        cloud={list.data?.catalogSource === "cloud"}
        busy={busy}
        onNew={() => setEditing({ draft: blank })}
        onImport={() => input.current?.click()}
        onRefresh={() =>
          void run(async () => {
            const r = (await actions.sync()) as { status: string; message?: string };
            notify(
              r.status === "error" ? (r.message ?? "刷新失败") : "官方秘籍已是最新",
              r.status === "error",
            );
          })
        }
        onClose={onClose}
      />
      <div className="sky:flex sky:min-h-0 sky:flex-1">
        <PlaybookList
          items={items}
          selectedId={selectedId}
          query={query}
          page={list.data?.page ?? 1}
          pages={list.data?.pages ?? 1}
          onQuery={(q) => {
            setQuery(q);
            setPage(1);
          }}
          onPage={setPage}
          onSelect={(id) => {
            setPicked(id);
            setEditing(undefined);
          }}
        />
        <section className="sky:flex sky:min-w-0 sky:flex-1 sky:flex-col">
          {editing ? (
            <PlaybookEditor
              key={editing.id ?? "new"}
              initial={editing.draft}
              saving={busy}
              onSave={(d) => void save(d)}
              onCancel={() => setEditing(undefined)}
            />
          ) : item ? (
            <PlaybookDetail
              key={item.id}
              item={item}
              onEdit={() => setEditing({ id: item.id, draft: draftOf(item) })}
              onCopy={() =>
                void run(async () => {
                  setPicked(
                    (await actions.create({ ...draftOf(item), name: `${item.name} 副本` })).id,
                  );
                })
              }
              onExport={() => download(item.name, playbookToMarkdown(item))}
              onDelete={() =>
                void run(async () => {
                  await actions.remove(item.id);
                  setPicked(undefined);
                })
              }
            />
          ) : (
            <p className="sky:m-auto sky:text-xs sky:text-secondary">
              {list.error?.message ?? "选择左侧的秘籍查看"}
            </p>
          )}
        </section>
      </div>
      <input
        ref={input}
        type="file"
        accept=".md,.markdown,.zip,text/markdown,application/zip"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void importFiles(files);
        }}
      />
    </>
  );
}
