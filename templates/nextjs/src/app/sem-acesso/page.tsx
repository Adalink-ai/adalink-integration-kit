import { CenteredPage } from "@/components/centered-page";
import { LoginLink } from "@/components/login-link";
import { SignOutButton } from "@/components/sign-out-button";
import { isErrorCode, userMessageOf } from "@/kernel/errors";

export default async function NoAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ motivo?: string | string[] }>;
}) {
  const { motivo } = await searchParams;
  const reason = userMessageOf(isErrorCode(motivo) ? motivo : "FORBIDDEN");
  return (
    <CenteredPage title="Sem acesso" text={`${reason} Fale com quem administra o app na sua organização.`}>
      <LoginLink label="Entrar de novo" />
      <SignOutButton />
    </CenteredPage>
  );
}
