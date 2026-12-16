import { useEffect, useState } from "react";
import type { Cliente } from "@apurimeno/contracts";
import { Button } from "@apurimeno/ui/components/button";
import { Input } from "@apurimeno/ui/components/input";
import { servidor } from "../lib/servidor";
import { Campo } from "./Campo";

/** Cliente escrito que no coincide con ninguno elegido: el ingreso lo registra al cobrar. */
export interface BorradorCliente {
  nuevo: { documento: string | null; nombre: string | null } | null;
}

interface Props {
  cliente: Cliente | null;
  onCambio: (cliente: Cliente | null) => void;
  onBorrador: (borrador: BorradorCliente) => void;
}

const MINIMO_BUSQUEDA = 2;
const opcional = (v: string) => (v.trim() === "" ? null : v.trim());
const nombreDe = (c: { nombre: string | null; documento: string | null }) =>
  [c.nombre, c.documento].filter((v) => v !== null).join(" · ");

/** Busca mientras se escribe; un texto corto no busca. */
function useBusqueda(texto: string): Cliente[] {
  const [resultados, setResultados] = useState<Cliente[]>([]);
  useEffect(() => {
    const q = texto.trim();
    if (q.length < MINIMO_BUSQUEDA) return setResultados([]);
    let vigente = true;
    const id = window.setTimeout(() => {
      servidor.buscarClientes(q).then(
        (r) => vigente && setResultados(r),
        () => vigente && setResultados([]),
      );
    }, 250);
    return () => {
      vigente = false;
      window.clearTimeout(id);
    };
  }, [texto]);
  return resultados;
}

/**
 * Cliente del ingreso (CU-04 paso 3, CU-09), obligatorio con uno de los dos datos (decisión 43). DNI y nombre buscan mientras se escriben y la lista deja elegir
 * a cualquiera; un DNI igual al de un cliente lo elige solo. Si no se elige a nadie, lo escrito se registra al cobrar,
 * con los dos datos, y paga el precio de lista (RN-14).
 */
export function SelectorCliente({ cliente, onCambio, onBorrador }: Props) {
  const [documento, setDocumento] = useState("");
  const [nombre, setNombre] = useState("");
  const porDocumento = useBusqueda(cliente === null ? documento : "");
  const porNombre = useBusqueda(cliente === null ? nombre : "");

  const resultados = [
    ...porDocumento,
    ...porNombre.filter((c) => !porDocumento.some((d) => d.id === c.id)),
  ];

  // Un DNI completo igual al de un cliente registrado: ese cliente, sin tener que tocarlo.
  const exacto = porDocumento.find(
    (c) => c.documento !== null && c.documento === documento.trim(),
  );
  useEffect(() => {
    if (cliente === null && exacto !== undefined) onCambio(exacto);
    // onCambio es el setState del ingreso: estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exacto?.id, cliente]);

  useEffect(() => {
    const datos = { documento: opcional(documento), nombre: opcional(nombre) };
    onBorrador({
      nuevo: datos.documento !== null || datos.nombre !== null ? datos : null,
    });
    // onBorrador es el setState del ingreso: estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documento, nombre]);

  const quitar = () => {
    setDocumento("");
    setNombre("");
    onCambio(null);
  };

  if (cliente !== null) {
    const vetado = cliente.veto !== null;
    return (
      <div
        className={`flex flex-col gap-2 rounded-md border p-2 text-sm ${vetado ? "border-red-600 bg-red-50 text-red-800" : "bg-background"}`}
      >
        <div className="flex items-end gap-2">
          <Campo etiqueta="DNI">
            <Input readOnly className="w-28" value={cliente.documento ?? ""} />
          </Campo>
          <div className="flex-1">
            <Campo etiqueta="Nombre">
              <Input readOnly value={cliente.nombre ?? ""} />
            </Campo>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={quitar}>
            Quitar
          </Button>
        </div>
        {vetado && (
          <span className="font-medium">VETADO: {cliente.veto!.motivo}</span>
        )}
      </div>
    );
  }

  const nuevo = nombreDe({
    documento: opcional(documento),
    nombre: opcional(nombre),
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Campo etiqueta="DNI">
          <Input
            className="w-28"
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
          />
        </Campo>
        <div className="flex-1">
          <Campo etiqueta="Nombre">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Campo>
        </div>
      </div>
      {resultados.length > 0 && (
        <ul className="flex flex-col divide-y rounded-md border bg-background text-sm">
          {resultados.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`w-full px-3 py-2 text-left hover:bg-muted ${c.veto !== null ? "font-medium text-red-700" : ""}`}
                onClick={() => onCambio(c)}
              >
                {nombreDe(c)}
                {c.veto !== null && " · VETADO"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {porNombre.length > 0 && (
        <p className="rounded-md border border-amber-400 bg-amber-50 p-2 text-sm text-amber-900">
          Hay clientes con ese nombre
        </p>
      )}
      {resultados.length === 0 && nuevo !== "" && (
        <p className="rounded-md border border-sky-300 bg-sky-50 p-2 text-sm text-sky-900">
          Cliente nuevo: <span className="font-medium">{nuevo}</span>
        </p>
      )}
    </div>
  );
}
