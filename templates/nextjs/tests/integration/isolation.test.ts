import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { assertDatabaseReady, withTenant } from "@/kernel/db";
import { newId } from "@/kernel/ids";
import { listNotes } from "@/modules/notes/application/list-notes";
import { notesUnitOfWork } from "@/modules/notes/infrastructure/notes-unit-of-work";
import { newOrganization, writeNote } from "./helpers";

// Fora de withTenant de propósito: prova o que o banco faz quando o código esquece da organização.
const connectionString = process.env.DATABASE_URL;
const raw = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
afterAll(() => raw.$disconnect());

describe("isolamento entre organizações", () => {
  it("cada organização só lê o que é dela", async () => {
    const [a, b] = [await newOrganization(), await newOrganization()];
    const [noteA, noteB] = [await writeNote(a), await writeNote(b)];
    expect((await listNotes(notesUnitOfWork, a)).map((note) => note.id)).toEqual([noteA]);
    expect((await listNotes(notesUnitOfWork, b)).map((note) => note.id)).toEqual([noteB]);
    expect(await withTenant(b.organizationId, (tx) => tx.note.findUnique({ where: { id: noteA } }))).toBeNull();
  });

  it("não altera, não grava e não aponta para linha de outra organização", async () => {
    const [a, b] = [await newOrganization(), await newOrganization()];
    const asB = { organizationId: b.organizationId };
    const changed = await withTenant(b.organizationId, (tx) =>
      tx.member.updateMany({ where: { id: a.memberId }, data: { role: "VIEWER" } }),
    );
    expect(changed.count).toBe(0);
    const note = { id: newId(), text: "Oi", createdAt: new Date() };
    const foreignRow = { ...note, organizationId: a.organizationId, authorMemberId: a.memberId };
    await expect(withTenant(b.organizationId, (tx) => tx.note.create({ data: foreignRow }))).rejects.toThrow();
    const foreignAuthor = { ...note, ...asB, authorMemberId: a.memberId };
    await expect(withTenant(b.organizationId, (tx) => tx.note.create({ data: foreignAuthor }))).rejects.toThrow();
  });

  it("sem organização definida o banco não devolve nada, nem depois de reaproveitar a conexão", async () => {
    const { organizationId } = await newOrganization();
    expect(await raw.member.count()).toBe(0);
    const inside = await raw.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
      return tx.member.count();
    });
    expect(inside).toBe(1);
    // Pool de uma conexão: é a mesma que acabou de atender a organização.
    expect(await raw.member.count()).toBe(0);
  });

  it("recusa organização que não é UUID antes de chegar ao banco", async () => {
    await expect(withTenant("' OR 1=1", () => Promise.resolve())).rejects.toThrow("UUID");
  });
});

describe("defesas do banco", () => {
  it("toda tabela tem RLS forçada e regra de organização", async () => {
    const unprotected = await raw.$queryRaw<{ name: string }[]>`
      SELECT c.relname AS name FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND c.relname <> '_prisma_migrations'
        AND NOT (c.relrowsecurity AND c.relforcerowsecurity
          AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'tenant'))`;
    expect(unprotected).toEqual([]);
  });

  it("a aplicação usa um usuário sujeito à RLS", async () => {
    await expect(assertDatabaseReady()).resolves.toBeUndefined();
  });

  it("nem a aplicação reescreve ou apaga a trilha", async () => {
    const { organizationId, ...ana } = await newOrganization();
    await writeNote({ organizationId, ...ana });
    const update = withTenant(organizationId, (tx) => tx.auditLog.updateMany({ data: { action: "app.outra.coisa" } }));
    await expect(update).rejects.toThrow();
    await expect(withTenant(organizationId, (tx) => tx.auditLog.deleteMany())).rejects.toThrow();
    expect(await withTenant(organizationId, (tx) => tx.auditLog.count())).toBe(1);
  });
});
