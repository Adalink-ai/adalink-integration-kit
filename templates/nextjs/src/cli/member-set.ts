import { parseArgs } from "node:util";
import { z } from "zod";
import { ROLES } from "@/kernel/access";
import { closeDatabase } from "@/kernel/db";
import { EnvError } from "@/kernel/env";
import { setMemberRole } from "@/modules/identity/infrastructure/organization-settings";

const USAGE = `Uso: pnpm member:set --org <uuid da organização> --email <e-mail> --role <${ROLES.join(" | ")}>

A pessoa precisa ter entrado no app uma vez. Também devolve o acesso a quem saiu e voltou à organização.`;

const input = z.object({ org: z.uuid(), email: z.email(), role: z.enum(ROLES) });

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { org: { type: "string" }, email: { type: "string" }, role: { type: "string" } },
  });
  const parsed = input.safeParse(values);
  if (!parsed.success) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const { org, email, role } = parsed.data;
  if (await setMemberRole(org, email, role)) {
    console.log(`Papel definido: ${role}.`);
  } else {
    console.error("Pessoa não encontrada nesta organização. Ela precisa entrar no app uma vez.");
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof EnvError ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
