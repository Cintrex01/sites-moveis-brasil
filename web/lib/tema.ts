// Tema claro ou escuro: por padrao segue o aparelho, e a pessoa pode escolher.

export type Tema = "claro" | "escuro";
export type Preferencia = "auto" | Tema;

export const PREFERENCIAS: Record<Preferencia, string> = {
  auto: "Automático",
  claro: "Claro",
  escuro: "Escuro",
};
export const CHAVE_DO_TEMA = "tema";
export const CONSULTA_ESCURO = "(prefers-color-scheme: dark)";

export function lerPreferencia(valor: string | null): Preferencia {
  return valor === "claro" || valor === "escuro" ? valor : "auto";
}

export function resolverTema(preferencia: Preferencia, aparelhoEscuro: boolean): Tema {
  if (preferencia === "auto") return aparelhoEscuro ? "escuro" : "claro";
  return preferencia;
}

/** Roda no cabecalho da pagina, antes do primeiro desenho, para a tela nao piscar clara. */
export const SCRIPT_DO_TEMA = `(function () {
  var p = null;
  try { p = localStorage.getItem("${CHAVE_DO_TEMA}"); } catch (e) {}
  var escuro = p === "escuro" || (p !== "claro" && matchMedia("${CONSULTA_ESCURO}").matches);
  document.documentElement.setAttribute("data-tema", escuro ? "escuro" : "claro");
})();`;
