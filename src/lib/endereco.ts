export interface Endereco {
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
}

const UFS = "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO";
const CIDADE_UF = new RegExp(`\\s*(?:,|\\s[–—-])\\s*([^,–—-]+?)\\s*[\\s/–—-]\\s*(${UFS})\\.?$`, "i");
const NUMERO = /^(?:n[º°.]*\s*)?(\d{1,6}(?:\s?[a-z])?|s\/?n)[º°.]?$/i;
const TIPOS_COMPLEMENTO =
  "altos|baixos|t[ée]rreo|fundos|casa|cs|ap|apt|apto|apartamento|bl|bloco|q|qd|quadra|lt|lote|torre|sala|andar|st";
const COMPLEMENTO = new RegExp(`^(?:\\d+|${TIPOS_COMPLEMENTO})(?![a-zà-ú])`, "i");
// "15 altos", "25 Ap. 5": número e complemento sem vírgula entre eles
const NUMERO_E_COMPLEMENTO = new RegExp(`^(\\d{1,6})\\s+((?:${TIPOS_COMPLEMENTO})(?![a-zà-ú]).*)$`, "i");

const titulo = (s: string) => s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

/**
 * Separa um endereço escrito numa linha só, como
 * "Rua X, 136, altos, Papicu - Fortaleza/CE". Sem um número reconhecível, mantém
 * o texto inteiro no logradouro em vez de arriscar uma divisão errada.
 */
export function separarEndereco(texto: string): Endereco {
  let resto = texto.trim();
  const endereco: Endereco = {};

  const observacao = resto.match(/\s*\(([^)]*)\)$/);
  if (observacao) resto = resto.slice(0, observacao.index);

  const cidadeUf = resto.match(CIDADE_UF);
  if (cidadeUf) {
    endereco.cidade = titulo(cidadeUf[1]);
    endereco.estado = cidadeUf[2].toUpperCase();
    resto = resto.slice(0, cidadeUf.index);
  }

  const partes = resto
    .split(/\s*,\s*|\s+[–—_-]\s+/)
    .filter(Boolean)
    .flatMap((p, i) => (i > 0 && p.match(NUMERO_E_COMPLEMENTO)?.slice(1)) || [p]);
  let posNumero = partes.findIndex((p, i) => i > 0 && NUMERO.test(p));
  // "Rua X 63, apto 2": número junto do nome da rua
  const ruaComNumero = partes[0]?.match(/^(.*\D)\s+(\d{1,6})$/);
  if (posNumero < 0 && ruaComNumero && COMPLEMENTO.test(partes[1] ?? "")) {
    partes.splice(0, 1, ruaComNumero[1], ruaComNumero[2]);
    posNumero = 1;
  }
  if (posNumero < 0) return { logradouro: texto.trim() };

  endereco.logradouro = partes[0];
  endereco.numero = partes[posNumero].match(NUMERO)![1];

  const depois = partes.slice(posNumero + 1);
  const locais = depois.filter((p) => !COMPLEMENTO.test(p));
  // "..., Papicu - Fortaleza": a cidade pode vir sem a UF
  if (!endereco.cidade && locais.length >= 2) endereco.cidade = titulo(locais.pop()!);
  const bairro = locais.pop();
  if (bairro) endereco.bairro = titulo(bairro);

  const complemento = [
    ...partes.slice(1, posNumero),
    ...depois.filter((p) => COMPLEMENTO.test(p)),
    ...locais,
    observacao?.[1],
  ].filter(Boolean);
  if (complemento.length > 0) endereco.complemento = complemento.join(", ");

  return endereco;
}

export type EnderecoCep = Pick<Endereco, "logradouro" | "bairro" | "cidade" | "estado">;

export const cepCompleto = (cep?: string | null) => (cep ?? "").replace(/\D/g, "").length === 8;

/** Consulta o ViaCEP. Retorna null se o CEP não existe; lança erro se a consulta falhar. */
export async function buscarCep(cep: string): Promise<EnderecoCep | null> {
  if (!cepCompleto(cep)) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, "")}/json/`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error("Falha ao consultar o CEP");
    const data = await res.json();
    if (data.erro) return null;
    return {
      logradouro: data.logradouro || undefined,
      bairro: data.bairro || undefined,
      cidade: data.localidade || undefined,
      estado: data.uf || undefined,
    };
  } finally {
    clearTimeout(timeout);
  }
}
