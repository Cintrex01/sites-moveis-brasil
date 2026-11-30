// Tela de abertura: cobre o painel ate os dados chegarem e o mapa terminar o primeiro desenho.

export default function Carregamento({ progresso, saindo = false, erro = "" }: {
  progresso: number; // 0 a 1
  saindo?: boolean;
  erro?: string;
}) {
  const percentual = Math.round(progresso * 100);
  return (
    <div className={saindo ? "carregamento saindo" : "carregamento"}>
      <svg className="antena" viewBox="0 0 64 64" aria-hidden="true">
        <path className="onda onda-2" d="M17 8a22 22 0 0 0 0 28M47 8a22 22 0 0 1 0 28" />
        <path className="onda onda-1" d="M24 14a13 13 0 0 0 0 16M40 14a13 13 0 0 1 0 16" />
        <circle cx="32" cy="22" r="4" />
        <path className="torre" d="M32 26 22 58M32 26l10 32M26 46h12M24 52h16" />
      </svg>
      <p className="titulo">Sites de telefonia móvel no Brasil</p>
      {erro ? (
        <p role="alert">
          Não foi possível carregar os dados ({erro}). Rode <code>python pipeline/export_web.py</code> e recarregue.
        </p>
      ) : (
        <>
          <div className="progresso" role="progressbar" aria-label="Carregando"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentual}>
            <span style={{ transform: `scaleX(${Math.max(0.04, progresso)})` }} />
          </div>
          <p className="etapa" role="status">{progresso < 0.8 ? "Carregando dados…" : "Desenhando o mapa…"}</p>
        </>
      )}
    </div>
  );
}
