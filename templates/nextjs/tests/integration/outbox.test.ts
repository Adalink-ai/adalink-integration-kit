import { describe, expect, it } from "vitest";
import type { Principal } from "@/kernel/access";
import { auditTrail } from "@/kernel/audit";
import { listOrganizationsWithWork, withTenant } from "@/kernel/db";
import { dropExpiredCredentials, lendCredential, readCredential } from "@/kernel/delivery-credentials";
import { newId } from "@/kernel/ids";
import { claimDue, listDead, MAX_ATTEMPTS, retryDead, settle } from "@/kernel/outbox";
import { inMinutes, join, newOrganization, writeNote } from "./helpers";

const lend = (principal: Principal, token = "jwt", expiresAt = inMinutes(15)) =>
  lendCredential(principal, { token, expiresAt });

const makeDue = (organizationId: string, data: { attempts?: number; createdAt?: Date } = {}) =>
  withTenant(organizationId, (tx) => tx.outboxMessage.updateMany({ data: { nextAttemptAt: new Date(0), ...data } }));

describe("fila de saída", () => {
  it("grava mudança, trilha e entrega juntas, ou nenhuma", async () => {
    const ana = await newOrganization();
    const failing = withTenant(ana.organizationId, async (tx) => {
      const entry = { kind: "noteCreated", subjectId: newId(), occurredAt: new Date() } as const;
      await auditTrail(tx, ana).record(entry);
      throw new Error("falhou depois de gravar");
    });
    await expect(failing).rejects.toThrow("falhou depois");
    const counts = await withTenant(ana.organizationId, async (tx) => [
      await tx.auditLog.count(),
      await tx.outboxMessage.count(),
    ]);
    expect(counts).toEqual([0, 0]);
  });

  it("só libera a mensagem com a credencial do próprio autor", async () => {
    const ana = await newOrganization();
    const bruno = await join(ana.organizationId, "bruno@empresa.com");
    await writeNote(ana);
    await lend(bruno, "jwt-do-bruno");
    expect(await listOrganizationsWithWork()).not.toContain(ana.organizationId);
    expect(await claimDue(ana.organizationId)).toEqual([]);

    await lend(ana, "jwt-da-ana");
    expect(await listOrganizationsWithWork()).toContain(ana.organizationId);
    const [message] = await claimDue(ana.organizationId);
    expect(message).toMatchObject({ authorUserId: ana.userId, attempts: 1 });
    expect(await readCredential(ana.organizationId, ana.userId)).toBe("jwt-da-ana");
  });

  it("não entrega com credencial vencida, e a apaga", async () => {
    const ana = await newOrganization();
    await writeNote(ana);
    await lend(ana, "jwt", inMinutes(-1));
    expect(await claimDue(ana.organizationId)).toEqual([]);
    expect(await readCredential(ana.organizationId, ana.userId)).toBeNull();
    expect(await listOrganizationsWithWork()).toContain(ana.organizationId);
    await dropExpiredCredentials(ana.organizationId);
    expect(await listOrganizationsWithWork()).not.toContain(ana.organizationId);
  });

  it("guarda a credencial cifrada", async () => {
    const ana = await newOrganization();
    await lend(ana, "jwt-em-claro");
    const row = await withTenant(ana.organizationId, (tx) => tx.deliveryCredential.findFirst());
    expect(row?.sealedToken).not.toContain("jwt-em-claro");
  });

  it("dois workers ao mesmo tempo nunca tomam a mesma mensagem", async () => {
    const ana = await newOrganization();
    for (let index = 0; index < 30; index += 1) await writeNote(ana);
    await lend(ana);
    const rounds = await Promise.all([claimDue(ana.organizationId), claimDue(ana.organizationId)]);
    const ids = rounds.flat().map((message) => message.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("devolve a mensagem de um worker que morreu, e ignora o resultado atrasado dele", async () => {
    const ana = await newOrganization();
    await writeNote(ana);
    await lend(ana);
    const [first] = await claimDue(ana.organizationId);
    expect(await claimDue(ana.organizationId)).toEqual([]);
    await makeDue(ana.organizationId);
    const [second] = await claimDue(ana.organizationId);
    expect(second).toMatchObject({ id: first?.id, attempts: 2 });
    await settle(first!, { status: "DEAD", reason: "atrasado" });
    expect(await listDead(ana.organizationId)).toEqual([]);
    await settle(second!, { status: "DONE" });
    await makeDue(ana.organizationId);
    expect(await claimDue(ana.organizationId)).toEqual([]);
  });

  it("credencial recusada não gasta tentativa", async () => {
    const ana = await newOrganization();
    await writeNote(ana);
    await lend(ana);
    const [message] = await claimDue(ana.organizationId);
    await settle(message!, { status: "RELEASED" });
    expect(await claimDue(ana.organizationId)).toMatchObject([{ attempts: 1 }]);
  });

  it.each([
    ["muitas tentativas", { attempts: MAX_ATTEMPTS }],
    ["mais de 7 dias", { createdAt: inMinutes(-8 * 24 * 60) }],
  ])("para de tentar com %s e permite devolver à fila à mão", async (_label, state) => {
    const ana = await newOrganization();
    await writeNote(ana);
    await lend(ana);
    await makeDue(ana.organizationId, state);
    expect(await claimDue(ana.organizationId)).toEqual([]);
    const [dead] = await listDead(ana.organizationId);
    expect(dead).toMatchObject({ lastError: "expired" });
    expect(await retryDead(ana.organizationId, dead!.id)).toBe(true);
    expect(await retryDead(ana.organizationId, dead!.id)).toBe(false);
  });
});
