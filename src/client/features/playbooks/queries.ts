import { useQuery, useQueryClient } from "@tanstack/react-query";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";

const root = ["sky-canvas", "playbooks"];
export function usePlaybooks(query: string, page: number, enabled: boolean) {
  return useQuery({
    queryKey: [...root, "list", query, page],
    enabled,
    queryFn: async () => {
      const res = await api["sky-canvas"].api.playbooks.$get({
        query: { ...(query.trim() ? { query: query.trim() } : {}), page: String(page) },
      });
      if (!res.ok) throw new Error(translate("pb.loadFailed", { status: res.status }));
      return res.json();
    },
  });
}
export function usePlaybook(id: string | undefined) {
  return useQuery({
    queryKey: [...root, "item", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api["sky-canvas"].api.playbooks[":id"].$get({ param: { id: id ?? "" } });
      if (!res.ok) throw new Error(translate("pb.notFound"));
      return (await res.json()).item;
    },
  });
}
export type PlaybookDraft = {
  name?: string;
  description?: string;
  whenToUse?: string;
  keywords?: string;
  body?: string;
};
export function usePlaybookActions() {
  const queries = useQueryClient();
  const reload = () => queries.invalidateQueries({ queryKey: root });
  const edit = async (
    op: "create" | "update" | "delete",
    id?: string,
    draft: PlaybookDraft = {},
  ) => {
    const res = await api["sky-canvas"].api.playbooks.$post({
      json: { op, ...(id ? { id } : {}), ...draft },
    });
    const body = (await res.json()) as { error?: string; id?: string };
    if (!res.ok) throw new Error(body.error ?? translate("pb.saveFailed", { status: res.status }));
    await reload();
    return body;
  };
  return {
    create: (draft: PlaybookDraft) => edit("create", undefined, draft),
    update: (id: string, draft: PlaybookDraft) => edit("update", id, draft),
    remove: (id: string) => edit("delete", id),
    async import(items: PlaybookDraft[]) {
      const res = await api["sky-canvas"].api.playbooks.import.$post({ json: { items } });
      if (!res.ok) throw new Error(translate("pb.importFailed", { status: res.status }));
      await reload();
      return res.json();
    },
    async sync() {
      const res = await api["sky-canvas"].api.playbooks.sync.$post();
      await reload();
      return res.json();
    },
  };
}
export type PlaybookItem = NonNullable<ReturnType<typeof usePlaybooks>["data"]>["items"][number];
