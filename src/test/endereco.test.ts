import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarCep, separarEndereco } from "@/lib/endereco";

describe("separarEndereco", () => {
  it.each([
    ["TRAVESSA SÃO VICENTE, 36, PAPICU - FORTALEZA-CE", { logradouro: "TRAVESSA SÃO VICENTE", numero: "36", bairro: "Papicu", cidade: "Fortaleza", estado: "CE" }],
    ["AL DAS ANGELICAS,136, ALTOS, CIDADE 2000 - FORTALEZA-CE", { logradouro: "AL DAS ANGELICAS", numero: "136", complemento: "ALTOS", bairro: "Cidade 2000", cidade: "Fortaleza", estado: "CE" }],
    ["ALAMEDA DAS CAMELIAS, 60, CIDADE 2000 – FORTALEZA CE (AVÓ PATERNA)", { logradouro: "ALAMEDA DAS CAMELIAS", numero: "60", complemento: "AVÓ PATERNA", bairro: "Cidade 2000", cidade: "Fortaleza", estado: "CE" }],
    ["Alameda Maria Doralice, 342, Q. 4, Cidade 2000 – Fortaleza/CE", { logradouro: "Alameda Maria Doralice", numero: "342", complemento: "Q. 4", bairro: "Cidade 2000", cidade: "Fortaleza", estado: "CE" }],
    ["Alameda das Beneditas, ST-012, 334, altos, Cidade 2000 – Fortaleza/CE", { logradouro: "Alameda das Beneditas", numero: "334", complemento: "ST-012, altos", bairro: "Cidade 2000", cidade: "Fortaleza", estado: "CE" }],
    ["Tr. Terra do Sol, 37, 20, Papicu - Fortaleza", { logradouro: "Tr. Terra do Sol", numero: "37", complemento: "20", bairro: "Papicu", cidade: "Fortaleza" }],
    ["Rua A, 10 - Papicu", { logradouro: "Rua A", numero: "10", bairro: "Papicu" }],
    ["Rua A, 10, apto 3 - Papicu", { logradouro: "Rua A", numero: "10", complemento: "apto 3", bairro: "Papicu" }],
    ["Rua A, 10, altos", { logradouro: "Rua A", numero: "10", complemento: "altos" }],
    ["Rua A, S/N, Centro", { logradouro: "Rua A", numero: "S/N", bairro: "Centro" }],
    ["RUA EXEMPLO, 123", { logradouro: "RUA EXEMPLO", numero: "123" }],
    ["Rua A, 12 A, Centro", { logradouro: "Rua A", numero: "12 A", bairro: "Centro" }],
    ["Rua A, 15 altos, Papicu", { logradouro: "Rua A", numero: "15", complemento: "altos", bairro: "Papicu" }],
    ["Rua A, 25 Ap. 5 BL 3, Cocó – Fortaleza/CE", { logradouro: "Rua A", numero: "25", complemento: "Ap. 5 BL 3", bairro: "Cocó", cidade: "Fortaleza", estado: "CE" }],
    ["Rua B 63, apto 2, bl E, Papicu", { logradouro: "Rua B", numero: "63", complemento: "apto 2, bl E", bairro: "Papicu" }],
    ["Alameda A, 19 – Apartamento:1 _ Cidade 2000", { logradouro: "Alameda A", numero: "19", complemento: "Apartamento:1", bairro: "Cidade 2000" }],
    ["Rua das Flores", { logradouro: "Rua das Flores" }],
    ["Rua das Flores, perto da praça", { logradouro: "Rua das Flores, perto da praça" }],
  ])("%s", (texto, esperado) => {
    const semVazios = JSON.parse(JSON.stringify(separarEndereco(texto)));
    expect(semVazios).toEqual(esperado);
  });
});

describe("buscarCep", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const resposta = (body: unknown, ok = true) => vi.fn().mockResolvedValue({ ok, json: async () => body });

  it("retorna o endereço do CEP", async () => {
    const fetch = resposta({ logradouro: "Travessa São Vicente", bairro: "Papicu", localidade: "Fortaleza", uf: "CE" });
    vi.stubGlobal("fetch", fetch);
    expect(await buscarCep("60.175-100")).toEqual({ logradouro: "Travessa São Vicente", bairro: "Papicu", cidade: "Fortaleza", estado: "CE" });
    expect(fetch.mock.calls[0][0]).toBe("https://viacep.com.br/ws/60175100/json/");
  });

  it("retorna null para CEP inexistente e não consulta CEP incompleto", async () => {
    const fetch = resposta({ erro: "true" });
    vi.stubGlobal("fetch", fetch);
    expect(await buscarCep("99999-999")).toBeNull();
    expect(await buscarCep("60.")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("lança erro quando o serviço está fora do ar", async () => {
    vi.stubGlobal("fetch", resposta({}, false));
    await expect(buscarCep("60175-100")).rejects.toThrow();
  });
});
