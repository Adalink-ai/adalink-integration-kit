import { Button } from "./ui";

/** Navegação completa, e não `next/link`: a rota responde com redirecionamento para o Adaflow. */
export function LoginLink({ label = "Entrar com o Adaflow", returnTo = "/" }: { label?: string; returnTo?: string }) {
  return (
    <Button
      as="a"
      href={`/api/adaflow-auth/login?returnTo=${encodeURIComponent(returnTo)}`}
      label={label}
      variant="primary"
    />
  );
}
