/** Número de habitación grande en el panel que se abre al tocarla, con lo que se está haciendo encima. */
export function TituloHabitacion({
  numero,
  antes,
}: {
  numero: string;
  antes: string;
}) {
  return (
    <span className="flex flex-col gap-1">
      <span className="text-sm font-medium text-muted-foreground">{antes}</span>
      <span className="text-4xl font-bold leading-none">{numero}</span>
    </span>
  );
}
