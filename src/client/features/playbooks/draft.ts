import type { PlaybookRecord } from "../../../shared/playbooks/types.ts";
import type { PlaybookDraft } from "./queries.ts";

export const blank: Required<PlaybookDraft> = {
  name: "",
  description: "",
  whenToUse: "",
  keywords: "",
  body: "",
};

export const draftOf = (item: PlaybookRecord): Required<PlaybookDraft> => ({
  name: item.name,
  description: item.description,
  whenToUse: item.whenToUse,
  keywords: item.keywords.join(", "),
  body: item.body,
});
