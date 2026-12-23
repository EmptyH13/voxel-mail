import { describe, expect, it } from "vitest";
import { parseAddress } from "@/lib/address";
import { MAX_TOTAL_BYTES, planAttachments } from "@/lib/attachments";
import { signRequest, verifyRequest } from "@/lib/hmac";

const secret = "s".repeat(32);
const now = 1_800_000_000_000;
const base = { secret, path: "/api/inbound", body: "{}", now };
const at = (seconds: number) => String(now / 1000 + seconds);
const signed = (seconds: number) => ({
  ...base,
  timestamp: at(seconds),
  signature: signRequest(secret, at(seconds), base.path, base.body),
});

describe("hmac", () => {
  it("accepts inside the window and rejects outside", () => {
    expect(verifyRequest(signed(-299))).toBe(true);
    expect(verifyRequest(signed(-301))).toBe(false);
    expect(verifyRequest(signed(301))).toBe(false);
  });
  it("rejects a changed body, path, secret or signature", () => {
    expect(verifyRequest({ ...signed(0), body: "{ }" })).toBe(false);
    expect(verifyRequest({ ...signed(0), path: "/api/inbound/check" })).toBe(false);
    expect(verifyRequest({ ...signed(0), secret: "x".repeat(32) })).toBe(false);
    expect(verifyRequest({ ...signed(0), signature: null })).toBe(false);
    expect(verifyRequest({ ...signed(0), signature: "zz" })).toBe(false);
  });
});

describe("addresses", () => {
  it("normalizes and validates", () => {
    expect(parseAddress("Hola.Mundo@X.com")).toEqual({ localPart: "hola.mundo", domain: "x.com" });
    for (const bad of ["@x.com", "a..b@x.com", ".a@x.com", "a b@x.com", "no-at-sign"]) {
      expect(parseAddress(bad)).toBeNull();
    }
  });
});

describe("attachments", () => {
  const pdf = (size: number) => {
    const content = new Uint8Array(size);
    content.set([0x25, 0x50, 0x44, 0x46]);
    return content;
  };
  const file = (filename: string | null, content: Uint8Array<ArrayBuffer>, mimeType = "application/pdf") => ({
    filename,
    content,
    mimeType,
  });

  it("blocks by extension and by fake content", () => {
    const plan = planAttachments(
      [
        file("ok.pdf", pdf(10)),
        file("virus.exe", pdf(10)),
        file("fake.pdf", new Uint8Array([0x4d, 0x5a, 0, 0])),
        file("page.html", new TextEncoder().encode("<script>")),
        file(null, pdf(10)),
      ],
      1e9,
    );
    expect(plan.map((a) => a.status)).toEqual([
      "STORED", "BLOCKED_TYPE", "BLOCKED_TYPE", "BLOCKED_TYPE", "STORED",
    ]);
    expect(plan[4]?.filename).toBe("attachment.pdf");
  });
  it("applies the total size, count and storage limits", () => {
    expect(
      planAttachments([file("a.pdf", pdf(MAX_TOTAL_BYTES - 5)), file("b.pdf", pdf(6)), file("c.pdf", pdf(5))], 1e9)
        .map((a) => a.status),
    ).toEqual(["STORED", "TOO_LARGE", "STORED"]);
    const many = planAttachments(Array.from({ length: 26 }, () => file("a.pdf", pdf(5))), 1e9);
    expect(many[25]?.status).toBe("TOO_MANY");
    expect(planAttachments([file("a.pdf", pdf(50))], 10)[0]?.status).toBe("STORAGE_FULL");
  });
  it("cleans names with paths and bidirectional characters", () => {
    const [a] = planAttachments([file("../../et\u202Ec/x.pdf", pdf(5))], 1e9);
    expect(a?.filename).toBe(".._.._etc_x.pdf");
  });
});
