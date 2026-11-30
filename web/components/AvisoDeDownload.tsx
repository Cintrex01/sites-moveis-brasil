// Cartao que acompanha a exportacao ate o arquivo ser entregue.
import { fracaoDoAndamento, textoDoAndamento, type Andamento } from "../lib/download.ts";
import Icone from "./Icone.tsx";

export default function AvisoDeDownload({ andamento, saindo, aoFechar, aoTentarDeNovo }: {
  andamento: Andamento;
  saindo: boolean;
  aoFechar: () => void;
  aoTentarDeNovo: () => void;
}) {
  const { titulo, detalhe } = textoDoAndamento(andamento);
  const emCurso = andamento.fase === "baixando" || andamento.fase === "montando";

  return (
    <div className={`aviso-download ${andamento.fase}${saindo ? " saindo" : ""}`}>
      <span className="simbolo" aria-hidden="true">
        {emCurso ? <i className="giro" /> : <Icone nome={andamento.fase === "pronto" ? "certo" : "info"} />}
      </span>
      <div className="texto">
        {/* o leitor de tela anuncia cada fase, sem repetir a cada parte recebida */}
        <strong role="status">{titulo}</strong>
        <p>{detalhe}</p>
        {andamento.fase !== "erro" && (
          <div className="progresso" role="progressbar" aria-label="Progresso da exportação" aria-valuemin={0}
            aria-valuemax={100} aria-valuenow={Math.round(fracaoDoAndamento(andamento) * 100)}>
            <span style={{ transform: `scaleX(${fracaoDoAndamento(andamento)})` }} />
          </div>
        )}
        {andamento.fase === "erro" && <button type="button" onClick={aoTentarDeNovo}>Tentar de novo</button>}
      </div>
      {!emCurso && (
        <button type="button" className="fechar" onClick={aoFechar} aria-label="Fechar o aviso">×</button>
      )}
    </div>
  );
}
