import { CenteredPage } from "@/components/centered-page";
import { Button } from "@/components/ui";

export default function NotFoundPage() {
  return (
    <CenteredPage title="Página não encontrada" text="O endereço mudou ou não existe.">
      <Button as="a" href="/" label="Ir para o início" variant="primary" />
    </CenteredPage>
  );
}
