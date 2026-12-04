import { screenClassFromPath, screenNameFromPath } from "./screens";

describe("Service/ScreenTracking", () => {
  it("maps the home route", () => {
    expect(screenNameFromPath("/")).toBe("home");
  });

  it("maps word routes by prefix", () => {
    expect(screenNameFromPath("/word/kuanza")).toBe("word");
    expect(screenNameFromPath("/word/[id]")).toBe("word");
  });

  it("maps the static routes", () => {
    expect(screenNameFromPath("/favorites")).toBe("favorites");
    expect(screenNameFromPath("/terms-of-use")).toBe("terms_of_use");
  });

  it("falls back to other for unknown routes", () => {
    expect(screenNameFromPath("/something-new")).toBe("other");
  });

  it("keeps the screen class bounded to route patterns", () => {
    expect(screenClassFromPath("/word/kuanza")).toBe("/word/[id]");
    expect(screenClassFromPath("/word/makamba")).toBe("/word/[id]");
    expect(screenClassFromPath("/favorites")).toBe("/favorites");
    expect(screenClassFromPath("/something-new")).toBe("/other");
    expect(screenClassFromPath("/")).toBe("/");
  });
});
