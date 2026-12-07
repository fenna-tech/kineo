import { invoke } from "@tauri-apps/api/core";
import {
  buildRatingPrompt,
  buildSuggestionPrompt,
  filterSuggestion,
  MAX_SUGGESTION_EXAMPLES,
  ratingPasses,
  SUGGESTION_TRIES,
  type NoteTemplate,
  type Visit,
} from "@kineo/shared";
import { SuggestionUnavailableError, type SuggestionSource } from "../components/NoteSuggestion";

/** What the source needs to know about the note being written, read at request time. */
export interface SuggestionNote {
  /** The template in use; null for a plain note. */
  template: NoteTemplate | null;
  /** The practitioner's visits, from this device's local database. */
  visits: readonly Visit[];
  /** The visit being edited or added to, left out of the examples. */
  visitId: string | null;
  /** Everything written in this note so far, all sections. */
  noteText: string;
}

/**
 * The writer's own earlier text for one section, newest first: the same template
 * section, or earlier plain notes for a plain note. Section text only, nothing else
 * about the visit or patient.
 */
export function examplesFor(note: SuggestionNote, sectionLabel: string): string[] {
  const sectionId = note.template?.sections.find((s) => s.label === sectionLabel)?.id ?? null;
  const texts: string[] = [];
  const newestFirst = note.visits.toSorted(
    (a, b) =>
      b.visitDate.localeCompare(a.visitDate) || b.noteEditedAt.localeCompare(a.noteEditedAt),
  );
  for (const visit of newestFirst) {
    if (texts.length === MAX_SUGGESTION_EXAMPLES) break;
    if (visit.id === note.visitId) continue;
    let text: unknown = null;
    if (note.template === null) {
      if (visit.templateId === null) text = visit.note;
    } else if (visit.templateId === note.template.id && sectionId !== null) {
      text = visit.sections?.[sectionId];
    }
    if (typeof text === "string" && text.trim() !== "") texts.push(text);
  }
  return texts;
}

let lastRequestId = 0;

/** Request ids only ever grow, across reloads too, as the desktop runtime requires. */
function nextRequestId(): number {
  lastRequestId = Math.max(Date.now(), lastRequestId + 1);
  return lastRequestId;
}

/**
 * Suggestions from the model on this computer (src-tauri/src/suggest.rs). The prompt
 * is built from the writer's own notes on this device; nothing leaves the computer.
 */
export function localSuggestionSource(note: () => SuggestionNote): SuggestionSource {
  return {
    warm() {
      // A failed warm-up is reported by the first suggestion instead.
      invoke("suggest_load").catch(() => undefined);
    },
    async suggest({ sectionLabel, text, signal }) {
      const current = note();
      const examples = examplesFor(current, sectionLabel);
      // One model call at a time; aborting cancels the one running.
      let requestId = 0;
      const cancel = () => {
        invoke("suggest_cancel", { requestId }).catch(() => undefined);
      };
      const ask = async (prompt: string) => {
        requestId = nextRequestId();
        const reply = await invoke<string | null>("suggest", { prompt, requestId });
        return signal.aborted ? null : reply;
      };
      signal.addEventListener("abort", cancel, { once: true });
      try {
        // Try a few suggestions; each must pass the filter and the model's own quick
        // check. One that fails is turned down quietly and the next try avoids it.
        const avoid: string[] = [];
        for (let attempt = 0; attempt < SUGGESTION_TRIES; attempt += 1) {
          const prompt = buildSuggestionPrompt({
            templateName: current.template?.name ?? "plain",
            sectionLabel,
            typed: text,
            examples,
            avoid,
          });
          const reply = await ask(prompt);
          if (reply === null) return null;
          const noteText = note().noteText;
          const shown = filterSuggestion(reply, { typed: text, noteText });
          if (shown !== null) {
            const rating = await ask(buildRatingPrompt(noteText, shown));
            if (rating === null) return null;
            if (ratingPasses(rating)) return shown;
          }
          const turnedDown = (shown ?? reply).trim();
          // Sampling is greedy: an empty reply would repeat with an unchanged prompt.
          if (turnedDown === "") return null;
          avoid.push(turnedDown);
        }
        return null;
      } catch (error) {
        if (error === "lowMemory" || error === "failed") {
          throw new SuggestionUnavailableError(error);
        }
        // notDownloaded: the model was removed; stay quiet.
        return null;
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    },
  };
}
