import { parseArgs } from "node:util";
import { z } from "zod";
import { closeDatabase } from "@/kernel/db";
import { EnvError } from "@/kernel/env";
import { enableOrganization } from "@/modules/identity/infrastructure/organization-settings";

const USAGE = `Uso: pnpm org:enable --id <uuid da organização> --name <nome> --admin <e-mail>

O segredo do webhook (whsec_...) entra pela variável WEBHOOK_SECRET, para não ficar no histórico do terminal.`;

const input = z.object({ id: z.uuid(), name: z.string().min(1), admin: z.email() });

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { id: { type: "string" }, name: { type: "string" }, admin: { type: "string" } },
  });
  const parsed = input.safeParse(values);
  if (!parsed.success) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const { id, name, admin } = parsed.data;
  const webhookSecret = process.env.WEBHOOK_SECRET || undefined;
  await enableOrganization({ organizationId: id, name, firstAdminEmail: admin, webhookSecret });
  console.log(`Organização habilitada. Webhook: ${webhookSecret ? "segredo gravado" : "segredo não informado"}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof EnvError ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
