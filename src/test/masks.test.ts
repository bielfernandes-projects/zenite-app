import { describe, expect, it } from "vitest";
import { maskRG } from "@/lib/masks";

describe("maskRG", () => {
  it.each(["2007001234567 SSP-CE", "01376T CNTR CE", "12.345.678-9 SSP/SP", "MG-12.345.678"])(
    "mantém %s completo, com o órgão emissor",
    (rg) => expect(maskRG(rg)).toBe(rg)
  );

  it("permite digitar espaço antes do órgão emissor", () => {
    expect(maskRG("2007001234567 ")).toBe("2007001234567 ");
  });

  it("remove símbolos inválidos e limita a 30 caracteres", () => {
    expect(maskRG("123#$_456")).toBe("123456");
    expect(maskRG("1".repeat(40))).toHaveLength(30);
  });
});
