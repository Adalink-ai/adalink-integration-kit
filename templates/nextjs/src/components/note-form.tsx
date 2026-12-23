"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useState } from "react";
import { addNoteInput } from "@/modules/notes/contracts";
import { NOTE_MAX_LENGTH } from "@/modules/notes/domain/note";
import { type ApiFailure, postJson } from "./api-client";
import { Banner, Button, TextInput } from "./ui";

export function NoteForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<ApiFailure>();

  async function save(): Promise<void> {
    const input = addNoteInput.safeParse({ text });
    setIsInvalid(!input.success);
    if (!input.success) return;
    setIsSaving(true);
    const result = await postJson("/api/notes", input.data);
    setIsSaving(false);
    setFailure(result.ok ? undefined : result.error);
    if (result.ok) {
      setText("");
      router.refresh();
    }
  }

  return (
    <form
      className="stack"
      onSubmit={(event: SubmitEvent) => {
        event.preventDefault();
        void save();
      }}
    >
      <TextInput
        label="Nova nota"
        size="lg"
        value={text}
        onChange={setText}
        status={isInvalid ? { type: "error", message: `Escreva de 1 a ${NOTE_MAX_LENGTH} caracteres.` } : undefined}
      />
      {failure && (
        <Banner
          status="error"
          title={failure.message}
          description={failure.supportId && `Código para o suporte: ${failure.supportId}`}
        />
      )}
      <Button type="submit" label="Salvar nota" variant="primary" isLoading={isSaving} />
    </form>
  );
}
