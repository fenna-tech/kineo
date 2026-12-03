import { sectionCountLabel, type NoteTemplate } from "@kineo/shared";
import { BottomSheet, Button } from "heroui-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/icons";
import { GroupLabel, ListCard, rowBorder } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { FormSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { useToast } from "@/components/toast";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

/** "4 sections · default". */
function templateCaption(template: NoteTemplate): string {
  const sections = sectionCountLabel(template.sections.length);
  return template.isDefault ? `${sections} · default` : sections;
}

/**
 * Settings › Note templates, the phone's part of the desktop page: see each template's
 * sections, choose the default for new notes, and archive (with Undo) or restore one.
 * Sections are written and reordered on the desktop app.
 */
function NoteTemplatesScreen() {
  const { noteTemplates } = usePracticeData();
  const writer = usePracticeWriter();
  const { toast } = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"default" | "archive" | null>(null);
  const active = noteTemplates.filter((template) => template.archivedAt === null);
  const archived = noteTemplates.filter((template) => template.archivedAt !== null);
  const open = noteTemplates.find((template) => template.id === openId) ?? null;

  function failed(caught: unknown, fallback: string) {
    // A rule's own message is safe to show; anything else may hold details.
    toast.show({ variant: "danger", label: userMessage(caught) ?? fallback });
  }

  async function makeDefault(template: NoteTemplate) {
    setBusy("default");
    try {
      await writer.saveNoteTemplate({
        id: template.id,
        name: template.name,
        description: template.description,
        sections: template.sections,
        isDefault: true,
      });
      toast.show(`${template.name} is now the default`);
      setOpenId(null);
    } catch (caught) {
      failed(caught, "The default couldn't be changed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function archive(template: NoteTemplate) {
    setBusy("archive");
    try {
      await writer.archiveNoteTemplate(template.id);
      setOpenId(null);
      // Stays until used or dismissed: it's the quickest way back (design brief).
      toast.show({
        label: "Template archived",
        duration: "persistent",
        actionLabel: "Undo",
        onActionPress: ({ hide }) => {
          hide();
          void putBack(template);
        },
      });
    } catch (caught) {
      failed(caught, "The template couldn't be archived. Try again.");
    } finally {
      setBusy(null);
    }
  }

  /** Undo for Archive: restores the template, and makes it the default again if it was. */
  async function putBack(template: NoteTemplate) {
    try {
      await writer.restoreNoteTemplate(template.id);
      if (template.isDefault) {
        await writer.saveNoteTemplate({
          id: template.id,
          name: template.name,
          description: template.description,
          sections: template.sections,
          isDefault: true,
        });
      }
    } catch (caught) {
      failed(caught, "The template couldn't be put back. Try again.");
    }
  }

  async function restore(template: NoteTemplate) {
    try {
      await writer.restoreNoteTemplate(template.id);
      toast.show("Template restored");
    } catch (caught) {
      failed(caught, "The template couldn't be restored. Try again.");
    }
  }

  return (
    <Screen
      backText="Settings"
      title="Note templates"
      subtitle="Choose the template new notes start from. Edit sections on the desktop app."
    >
      {active.length === 0 ? (
        <Text className="text-sm text-muted">
          No templates yet. Add one on the desktop app, or write plain notes.
        </Text>
      ) : (
        <ListCard label="Templates">
          {active.map((template, index) => (
            <Pressable
              key={template.id}
              accessibilityRole="button"
              accessibilityLabel={template.name}
              accessibilityHint={templateCaption(template)}
              onPress={() => setOpenId(template.id)}
              className={`min-h-[60px] flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${rowBorder(index === 0)}`}
            >
              <Icon name="note" />
              <View className="flex-1">
                <Text className="text-sm text-foreground">{template.name}</Text>
                <Text className="text-xs text-muted">{templateCaption(template)}</Text>
              </View>
              <Icon name="chevronRight" size={16} />
            </Pressable>
          ))}
        </ListCard>
      )}
      {archived.length > 0 ? (
        <View className="gap-2">
          <GroupLabel>Archived</GroupLabel>
          <ListCard label="Archived">
            {archived.map((template, index) => (
              <View
                key={template.id}
                className={`min-h-12 flex-row items-center gap-3 py-1 pr-1 pl-4 ${rowBorder(index === 0)}`}
              >
                <View className="flex-1">
                  <Text className="text-sm text-muted">{template.name}</Text>
                  <Text className="text-xs text-muted">
                    {sectionCountLabel(template.sections.length)}
                  </Text>
                </View>
                <Button
                  variant="ghost"
                  className="min-h-11"
                  accessibilityLabel={`Restore ${template.name}`}
                  onPress={() => void restore(template)}
                >
                  Restore
                </Button>
              </View>
            ))}
          </ListCard>
        </View>
      ) : null}
      <TemplateSheet
        template={open}
        busy={busy}
        onClose={() => setOpenId(null)}
        onMakeDefault={(template) => void makeDefault(template)}
        onArchive={(template) => void archive(template)}
      />
    </Screen>
  );
}

/** One template's sections, with Make default and Archive. */
function TemplateSheet({
  template,
  busy,
  onClose,
  onMakeDefault,
  onArchive,
}: {
  template: NoteTemplate | null;
  busy: "default" | "archive" | null;
  onClose: () => void;
  onMakeDefault: (template: NoteTemplate) => void;
  onArchive: (template: NoteTemplate) => void;
}) {
  return (
    <BottomSheet isOpen={template !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content>
          {template ? (
            <View className="gap-4 pb-6">
              <View className="gap-1">
                <BottomSheet.Title>{template.name}</BottomSheet.Title>
                {template.description ? (
                  <Text className="text-sm text-muted">{template.description}</Text>
                ) : null}
              </View>
              {template.sections.length === 0 ? (
                <Text className="text-sm text-muted">No sections: notes are plain text.</Text>
              ) : (
                <ListCard label="Sections">
                  {template.sections.map((section, index) => (
                    <View key={section.id} className={`px-4 py-2.5 ${rowBorder(index === 0)}`}>
                      <Text className="text-sm text-foreground">{section.label}</Text>
                      {section.options ? (
                        <Text className="text-xs text-muted">{section.options.join(" · ")}</Text>
                      ) : null}
                    </View>
                  ))}
                </ListCard>
              )}
              {template.isDefault ? (
                <Text className="text-sm text-muted">New notes start from this template.</Text>
              ) : (
                <PendingButton
                  className="min-h-12 w-full"
                  pending={busy === "default"}
                  pendingLabel="Saving…"
                  label="Make default"
                  onPress={() => onMakeDefault(template)}
                />
              )}
              <PendingButton
                variant="ghost"
                className="min-h-11 self-center"
                pending={busy === "archive"}
                pendingLabel="Archiving…"
                label="Archive template"
                onPress={() => onArchive(template)}
              />
            </View>
          ) : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

/** Note templates, behind a skeleton in its shape until the practice has been read. */
export function NoteTemplates() {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <FormSkeleton title="Note templates" backText="Settings" showBlocks={showBlocks} />
      )}
    >
      <NoteTemplatesScreen />
    </PracticeGate>
  );
}
