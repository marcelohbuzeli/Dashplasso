// Verificação em 2 etapas nas Edge Functions.
// Se a conta tem app autenticador ativado, o token precisa ser de uma sessão que passou
// pela 2ª etapa (aal2). Só a senha não basta. Sem fator ativado, nada muda.
// `user` é o que /auth/v1/user (ou auth.getUser) devolve: já vem com `factors`.
export function faltaSegundaEtapa(user: { factors?: { status?: string }[] } | null | undefined, jwt: string): boolean {
  const temFator = (user?.factors || []).some((f) => f.status === "verified");
  if (!temFator) return false;
  try {
    let b = (jwt.replace(/^Bearer\s+/i, "").split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    return JSON.parse(atob(b)).aal !== "aal2";
  } catch {
    return true;
  }
}

export const ERRO_2_ETAPAS = "Confirme a verificação em 2 etapas: saia e entre de novo no Dashplasso.";
