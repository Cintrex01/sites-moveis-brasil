// Icones em traco, desenhados aqui para nao depender de biblioteca.
const TRACOS = {
  menu: "M4 6h16M4 12h16M4 18h16",
  filtro: "M4 5h16l-6 7v6l-4 2v-8L4 5z",
  mapa: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  barras: "M5 20V11M12 20V4M19 20v-6M3 20h18",
  lacunas: "M12 3a9 9 0 1 0 9 9M12 3v5M12 12h9M12 12l-6 6",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.01",
  sol: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19",
  lua: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  automatico: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v18M12 7h5M12 11h8M12 15h7",
  busca: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  recolher: "M15 5l-7 7 7 7",
  link: "M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5",
  baixar: "M12 4v11M7 11l5 5 5-5M5 20h14",
  certo: "M5 12.5l4.5 4.5L19 7",
  casa: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6",
  local: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  copiar: "M9 9h11v11H9zM15 9V4H4v11h5",
} as const;

export type NomeDoIcone = keyof typeof TRACOS;

export default function Icone({ nome }: { nome: NomeDoIcone }) {
  return (
    <svg className="icone" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
