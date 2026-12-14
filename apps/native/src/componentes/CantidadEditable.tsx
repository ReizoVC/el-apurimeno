import { useState } from "react";
import { Input } from "@apurimeno/ui/components/input";
import { aTextoCantidad, leerCantidad } from "@apurimeno/formato";

/**
 * Cantidad escrita a mano para un producto por metro, kilo o litro ("2.5", "0,75"). Se aplica al salir del campo o
 * con Enter; un texto que no es una cantidad vuelve a la que había.
 */
export function CantidadEditable({
  milesimas,
  etiqueta,
  onCambio,
}: {
  milesimas: number;
  etiqueta: string;
  onCambio: (milesimas: number) => void;
}) {
  const [texto, setTexto] = useState(aTextoCantidad(milesimas));
  const aplicar = () => {
    const leida = leerCantidad(texto, true);
    if (leida === null) setTexto(aTextoCantidad(milesimas));
    else if (leida !== milesimas) onCambio(leida);
  };
  return (
    <Input
      aria-label={etiqueta}
      className="h-9 w-20 text-center"
      inputMode="decimal"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={aplicar}
      onKeyDown={(e) => {
        if (e.key === "Enter") aplicar();
      }}
    />
  );
}
