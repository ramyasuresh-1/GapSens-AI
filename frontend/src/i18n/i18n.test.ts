import { describe, expect, it } from "vitest";
import { translateDisplay } from "./index";

describe("frontend localization", () => {
  it("provides English, Tamil, and Hindi display values", () => {
    expect(translateDisplay("Dashboard", "en")).toBe("Dashboard");
    expect(translateDisplay("Dashboard", "ta")).toBe("முகப்பு");
    expect(translateDisplay("Dashboard", "hi")).toBe("डैशबोर्ड");
  });

  it("falls back to English or original text when a translation is missing", () => {
    expect(translateDisplay("Available materials", "ta")).toBe("கிடைக்கும் கற்றல் பொருட்கள்");
    expect(translateDisplay("Not yet localized page copy", "hi")).toBe("Not yet localized page copy");
  });

  it("does not translate dynamic data", () => {
    expect(translateDisplay("Nithya Devi", "ta")).toBe("Nithya Devi");
    expect(translateDisplay("70.24%", "hi")).toBe("70.24%");
  });
});