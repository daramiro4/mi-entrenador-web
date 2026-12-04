import { describe, expect, it } from "vitest";
import { parseThemePreference, themeAttribute, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "./theme";

describe("theme", () => {
  it("normaliza valores desconocidos a auto", () => {
    expect(parseThemePreference(null)).toBe("auto");
    expect(parseThemePreference("sepia")).toBe("auto");
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("light")).toBe("light");
  });
  it("auto no pone atributo; claro/oscuro sí", () => {
    expect(themeAttribute("auto")).toBeNull();
    expect(themeAttribute("dark")).toBe("dark");
  });
  it("el script lee la misma clave que el selector", () => {
    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
  });
});
