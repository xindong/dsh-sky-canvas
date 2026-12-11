import type { InputActions } from "@deepseek-ai/dsh-client-ui-conversation/client";

/** Distinguish canvas playbooks from transcript quotes in DSH's persisted quote summary. */
const playbookLabel = "\u2063\u2062\u2063";

export function insertPlaybookQuote(
  input: InputActions,
  playbook: { name: string; description: string },
  instruction: string,
) {
  // DSH inserts quotes at its retained selection. Move that selection without changing the draft.
  const { draftRev } = input.captureInsertion();
  if (!input.insertText("", { start: 0, end: 0, draftRev })) return false;
  const inserted = input.insertQuote(instruction, {
    label: playbookLabel,
    title: playbook.name,
    body: playbook.name,
    detail: playbook.description || undefined,
  });
  if (inserted) {
    // Quotes occupy one editor position. The host's trailing separator is unnecessary in the dock.
    input.insertText("", { start: 1, end: 2, draftRev: input.captureInsertion().draftRev });
  }
  return inserted;
}

export function readPlaybookQuotes(seat: Element) {
  const quotes = seat.querySelectorAll<HTMLElement>("[data-composer-input] [data-composer-quote]");
  return Array.from(quotes).flatMap((quote) => {
    const text = quote.querySelector("[data-quote-preview-text]");
    const name = text?.lastElementChild?.textContent;
    const remove = quote.querySelector<HTMLButtonElement>("[data-quote-preview] button");
    return text?.firstElementChild?.textContent === playbookLabel && name && remove
      ? [{ quote, name, remove }]
      : [];
  });
}
