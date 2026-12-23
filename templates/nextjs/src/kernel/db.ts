import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "./env";
import { isUuid } from "./ids";

export type TenantTransaction = Prisma.TransactionClient;

/** Os padrões do Prisma (2 s de espera e 5 s de trabalho) derrubam pedido num pico curto do banco. */
const TRANSACTION = { maxWait: 5_000, timeout: 15_000 };

// O recarregamento do `next dev` reavalia o módulo; sem o global, cada volta abriria outro pool.
const holder = globalThis as typeof globalThis & { appPrisma?: PrismaClient };

function database(): PrismaClient {
  holder.appPrisma ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: getEnv().DATABASE_URL }) });
  return holder.appPrisma;
}

/**
 * Único acesso a dado de organização. O terceiro argumento de set_config prende o valor à transação:
 * a conexão volta ao pool sem organização definida, e a RLS não devolve nenhuma linha.
 */
export async function withTenant<T>(organizationId: string, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
  if (!isUuid(organizationId)) throw new Error("Expected organizationId to be a UUID");
  return database().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
    return work(tx);
  }, TRANSACTION);
}

/** Só ids: o worker entra em `withTenant` de uma organização por vez. */
export async function listOrganizationsWithWork(): Promise<string[]> {
  const rows = await database().$queryRaw<{ id: string }[]>`SELECT id FROM organizations_with_work() AS id`;
  return rows.map((row) => row.id);
}

/** Falha também quando o usuário do banco ignora a RLS: nesse caso o isolamento não existe. */
export async function assertDatabaseReady(): Promise<void> {
  const [role] = await database().$queryRaw<{ unsafe: boolean }[]>`
    SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = current_user`;
  if (!role || role.unsafe) throw new Error("Expected a database role subject to RLS, got a privileged role");
}

export async function closeDatabase(): Promise<void> {
  await holder.appPrisma?.$disconnect();
  holder.appPrisma = undefined;
}
