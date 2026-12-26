import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openUrl } from "@tauri-apps/plugin-opener";
import "../../lib/i18n";
import { legalUrl, LegalLinks } from "./LegalLinks";

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}));

describe("LegalLinks", () => {
  beforeEach(() => {
    vi.mocked(openUrl).mockClear();
  });

  it("ouvre les quatre pages légales dans le navigateur du système", async () => {
    render(<LegalLinks />);

    for (const label of [
      "Politique de confidentialité",
      "Conditions d'utilisation",
      "Mentions légales",
      "Licences",
    ]) {
      await userEvent.click(screen.getByRole("button", { name: label }));
    }

    expect(vi.mocked(openUrl).mock.calls.map(([url]) => url)).toEqual([
      legalUrl("/legal/privacy"),
      legalUrl("/legal/terms"),
      legalUrl("/legal/notice"),
      legalUrl("/legal/licenses"),
    ]);
  });
});
