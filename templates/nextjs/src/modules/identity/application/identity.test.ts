import { describe, expect, it } from "vitest";
import { newId } from "@/kernel/ids";
import type { Member, Organization } from "../domain/membership";
import { applyMembershipEvent } from "./apply-membership-event";
import { enterOrganization } from "./enter-organization";
import type { InOrganization, MembershipEvent, VerifiedIdentity } from "./ports";

const ORGANIZATION: Organization = { status: "ACTIVE", firstAdminEmail: "ana@empresa.com" };
const JOINED_AT = new Date("2026-01-10T12:00:00Z");

/** Organizações em memória, separadas pelo id, como a RLS faz no banco. */
function fakeOrganizations(organizations: Record<string, Organization>) {
  const members = new Map<string, Member>();
  const events = new Set<string>();
  const inOrganization: InOrganization = (organizationId, work) => {
    const keyOf = (id: string) => `${organizationId}:${id}`;
    return work({
      findOrganization: () => Promise.resolve(organizations[organizationId] ?? null),
      findMember: (userId) => Promise.resolve(members.get(keyOf(userId)) ?? null),
      hasAdmin: () =>
        Promise.resolve([...members].some(([key, { role }]) => key.startsWith(organizationId) && role === "ADMIN")),
      addMember({ identity, role }) {
        members.set(keyOf(identity.userId), { id: newId(), role, status: "ACTIVE", statusChangedAt: JOINED_AT });
        return Promise.resolve();
      },
      revokeMember({ member, userId, occurredAt }) {
        members.set(keyOf(userId), { ...member, status: "REMOVED", statusChangedAt: occurredAt });
        return Promise.resolve();
      },
      registerEvent({ id }) {
        const isNew = !events.has(keyOf(id));
        events.add(keyOf(id));
        return Promise.resolve(isNew);
      },
    });
  };
  return { inOrganization, members };
}

const identityOf = (organizationId: string, email: string): VerifiedIdentity => ({
  userId: newId(),
  organizationId,
  email,
  name: "Pessoa",
});

const removalOf = (identity: VerifiedIdentity, occurredAt: string, id = newId()): MembershipEvent => ({
  id,
  type: "organization.member.removed",
  organizationId: identity.organizationId,
  userId: identity.userId,
  occurredAt: new Date(occurredAt),
});

describe("entrar na organização", () => {
  it("dá o papel de administrador só à pessoa indicada, e só enquanto não há outro", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const ana = identityOf(id, "Ana@empresa.com");
    expect(await enterOrganization(inOrganization, identityOf(id, "bruno@empresa.com"))).toMatchObject({
      role: "VIEWER",
    });
    expect(await enterOrganization(inOrganization, ana)).toMatchObject({ role: "ADMIN", organizationId: id });
    expect(await enterOrganization(inOrganization, identityOf(id, "ana@empresa.com"))).toMatchObject({
      role: "VIEWER",
    });
  });

  it("devolve o mesmo vínculo no segundo acesso", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const identity = identityOf(id, "bruno@empresa.com");
    const first = await enterOrganization(inOrganization, identity);
    expect(await enterOrganization(inOrganization, identity)).toEqual(first);
  });

  it("recusa organização não habilitada ou desligada", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: { ...ORGANIZATION, status: "DISABLED" } });
    const refused = { code: "ORGANIZATION_NOT_ENABLED" };
    await expect(enterOrganization(inOrganization, identityOf(newId(), "a@b.c"))).rejects.toMatchObject(refused);
    await expect(enterOrganization(inOrganization, identityOf(id, "a@b.c"))).rejects.toMatchObject(refused);
  });

  it("recusa quando o vínculo não pôde ser criado", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const withoutInsert: InOrganization = (organizationId, work) =>
      inOrganization(organizationId, (store) => work({ ...store, addMember: () => Promise.resolve() }));
    await expect(enterOrganization(withoutInsert, identityOf(id, "a@b.c"))).rejects.toMatchObject({
      code: "ACCESS_REVOKED",
    });
  });
});

describe("aviso de saída da organização", () => {
  it("encerra o acesso, e a pessoa não volta só por entrar de novo", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const identity = identityOf(id, "bruno@empresa.com");
    await enterOrganization(inOrganization, identity);
    expect(await applyMembershipEvent(inOrganization, removalOf(identity, "2026-02-01T00:00:00Z"))).toBe("revoked");
    await expect(enterOrganization(inOrganization, identity)).rejects.toMatchObject({ code: "ACCESS_REVOKED" });
  });

  it("não mexe no acesso da mesma pessoa em outra organização", async () => {
    const [a, b] = [newId(), newId()];
    const { inOrganization } = fakeOrganizations({ [a]: ORGANIZATION, [b]: ORGANIZATION });
    const inA = identityOf(a, "bruno@empresa.com");
    const inB = { ...inA, organizationId: b };
    await enterOrganization(inOrganization, inA);
    await enterOrganization(inOrganization, inB);
    await applyMembershipEvent(inOrganization, removalOf(inA, "2026-02-01T00:00:00Z"));
    await expect(enterOrganization(inOrganization, inB)).resolves.toMatchObject({ organizationId: b });
  });

  it("descarta entrega repetida", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const identity = identityOf(id, "bruno@empresa.com");
    await enterOrganization(inOrganization, identity);
    const event = removalOf(identity, "2026-02-01T00:00:00Z");
    await applyMembershipEvent(inOrganization, event);
    expect(await applyMembershipEvent(inOrganization, event)).toBe("repeated");
  });

  it("ignora aviso mais antigo que o vínculo atual e pessoa desconhecida", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const identity = identityOf(id, "bruno@empresa.com");
    expect(await applyMembershipEvent(inOrganization, removalOf(identity, "2026-02-01T00:00:00Z"))).toBe("ignored");
    await enterOrganization(inOrganization, identity);
    expect(await applyMembershipEvent(inOrganization, removalOf(identity, "2026-01-01T00:00:00Z"))).toBe("ignored");
    await expect(enterOrganization(inOrganization, identity)).resolves.toBeDefined();
  });

  it("não muda o papel do app quando o papel do Adaflow muda", async () => {
    const id = newId();
    const { inOrganization } = fakeOrganizations({ [id]: ORGANIZATION });
    const identity = identityOf(id, "bruno@empresa.com");
    const before = await enterOrganization(inOrganization, identity);
    const event: MembershipEvent = {
      ...removalOf(identity, "2026-02-01T00:00:00Z"),
      type: "organization.member.role.changed",
    };
    expect(await applyMembershipEvent(inOrganization, event)).toBe("ignored");
    expect(await enterOrganization(inOrganization, identity)).toEqual(before);
  });
});
