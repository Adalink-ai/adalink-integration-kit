import { CenteredPage } from "@/components/centered-page";
import { LoginLink } from "@/components/login-link";
import { APP_NAME } from "../app-info";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const { returnTo } = await searchParams;
  return (
    <CenteredPage title={APP_NAME} text="Use a mesma conta da sua organização no Adaflow.">
      {/* O SDK descarta destino fora deste app. */}
      <LoginLink returnTo={typeof returnTo === "string" ? returnTo : "/"} />
    </CenteredPage>
  );
}
