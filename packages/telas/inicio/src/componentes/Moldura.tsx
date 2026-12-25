import { ir } from "@adaflow/telas/prototipo";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Avatar } from "@astryxdesign/core/Avatar";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import type { ReactNode } from "react";
import { marca } from "../marca";

const DESTINOS = [
  { id: "semana", nome: "Semana" },
  { id: "ordens", nome: "Ordens" },
  { id: "oficina", nome: "Oficina" },
];

/** A mesma moldura em toda tela. Barra no topo até sete destinos; passou disso, use SideNav. */
export function Moldura({ atual, children }: { atual: string; children: ReactNode }) {
  return (
    <AppShell
      variant="wash"
      topNav={
        <TopNav
          label="Navegação principal"
          heading={<TopNavHeading heading={marca.nome} />}
          startContent={DESTINOS.map((d) => (
            <TopNavItem
              key={d.id}
              label={d.nome}
              href={`#${d.id}`}
              isSelected={d.id === atual}
              onClick={(e) => {
                e.preventDefault();
                ir(d.id);
              }}
            />
          ))}
          endContent={<Avatar name="Rosângela Teles" size="sm" />}
        />
      }
    >
      <div className="pagina">{children}</div>
    </AppShell>
  );
}
