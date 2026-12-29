import { describe, expect, it } from "vitest";
import { POST as webhook } from "@/app/hooks/adaflow/[organizationId]/route";
import type { Principal } from "@/kernel/access";
import { withTenant } from "@/kernel/db";
import { lendCredential, readCredential } from "@/kernel/delivery-credentials";
import { newId } from "@/kernel/ids";
import { setMemberRole } from "@/modules/identity/infrastructure/organization-settings";
import { webhookOf } from "../support/adaflow";
import { inMinutes, join, newOrganization } from "./helpers";

const SECRET = "segredo-de-webhook-de-teste";
const EMAIL = "bruno@empresa.com";

function sendRemoval({ organizationId, userId }: Principal, id = newId()): Promise<Response> {
  const type = "organization.member.removed";
  const event = { id, type, occurredAt: inMinutes(1).toISOString(), data: { organizationId, userId } };
  const { body, signature } = webhookOf(event, SECRET);
  const headers = { "x-adalink-signature": signature };
  const request = new Request("https://app.test/hooks", { method: "POST", headers, body });
  return webhook(request, { params: Promise.resolve({ organizationId }) });
}

describe("vínculo com a organização", () => {
  it("cria um vínculo só quando dois primeiros acessos chegam juntos", async () => {
    const { organizationId } = await newOrganization();
    const userId = newId();
    const [first, second] = await Promise.all([
      join(organizationId, EMAIL, userId),
      join(organizationId, EMAIL, userId),
    ]);
    expect(first).toEqual(second);
    expect(first.role).toBe("VIEWER");
  });

  it("o webhook encerra o acesso, apaga a credencial e grava a trilha uma vez só", async () => {
    const { organizationId } = await newOrganization({ webhookSecret: SECRET });
    const bruno = await join(organizationId, EMAIL);
    await lendCredential(bruno, { token: "jwt", expiresAt: inMinutes(15) });
    const eventId = newId();
    expect((await sendRemoval(bruno, eventId)).status).toBe(204);
    expect((await sendRemoval(bruno, eventId)).status).toBe(204);
    await expect(join(organizationId, EMAIL, bruno.userId)).rejects.toMatchObject({ code: "ACCESS_REVOKED" });
    expect(await readCredential(organizationId, bruno.userId)).toBeNull();
    const trail = await withTenant(organizationId, (tx) => tx.auditLog.findMany());
    expect(trail).toMatchObject([{ action: "app.acesso.encerrado", subjectId: bruno.memberId, actorUserId: null }]);
  });

  it("recusa aviso para organização sem segredo gravado", async () => {
    expect((await sendRemoval(await newOrganization())).status).toBe(401);
  });

  it("member:set muda o papel e devolve o acesso a quem saiu", async () => {
    const { organizationId } = await newOrganization({ webhookSecret: SECRET });
    const bruno = await join(organizationId, EMAIL);
    await sendRemoval(bruno);
    expect(await setMemberRole(organizationId, EMAIL, "EDITOR")).toBe(true);
    expect(await join(organizationId, EMAIL, bruno.userId)).toMatchObject({ role: "EDITOR", memberId: bruno.memberId });
    expect(await setMemberRole(organizationId, "ninguem@empresa.com", "EDITOR")).toBe(false);
  });
});
