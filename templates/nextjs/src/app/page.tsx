import { CenteredPage } from "@/components/centered-page";
import { NoteForm } from "@/components/note-form";
import { SignOutButton } from "@/components/sign-out-button";
import { Button, EmptyState, Heading, Text, TopNav, TopNavHeading } from "@/components/ui";
import { can } from "@/kernel/access";
import { listNotes } from "@/modules/notes/application/list-notes";
import { notesUnitOfWork } from "@/modules/notes/infrastructure/notes-unit-of-work";
import { requirePageAccess } from "@/server/page-access";
import { APP_NAME } from "./app-info";

export default async function HomePage() {
  const access = await requirePageAccess("/");
  if (!access) {
    return (
      <CenteredPage title="O Adaflow não respondeu" text="Sua sessão continua ativa. Tente de novo em instantes.">
        <Button as="a" href="/" label="Tentar de novo" variant="primary" />
      </CenteredPage>
    );
  }
  const notes = await listNotes(notesUnitOfWork, access.principal);
  const canWrite = can(access.principal, "note.write");

  return (
    <>
      <TopNav label="Principal" heading={<TopNavHeading heading={APP_NAME} />} endContent={<SignOutButton />} />
      <main id="conteudo" className="page">
        <Heading level={1}>Notas</Heading>
        {canWrite && <NoteForm />}
        {notes.length === 0 ? (
          <EmptyState
            title="Nenhuma nota ainda"
            description={canWrite ? "Escreva a primeira no campo acima." : "Quando alguém escrever, ela aparece aqui."}
            headingLevel={2}
          />
        ) : (
          <ul className="note-list">
            {notes.map((note) => (
              <li key={note.id}>
                <Text>{note.text}</Text>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
