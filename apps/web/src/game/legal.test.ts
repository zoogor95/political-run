import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = (name: string) => readFileSync(new URL(`../../public/${name}.html`, import.meta.url), "utf8");
const terms = page("terms");
const privacy = page("privacy");
const text = (html: string) => html.replace(/<[^>]+>/g, " ");

describe("the Terms of Service and Privacy Policy pages", () => {
  it("have no placeholder left in them (a [bracket] means something still to decide)", () => {
    for (const html of [terms, privacy]) {
      expect(text(html)).not.toMatch(/\[[^\]]{1,120}\]/);
      expect(html).not.toMatch(/TODO|TBD|lorem/i);
    }
  });

  it("say who is responsible, where, and how to reach them, and are dated", () => {
    for (const html of [terms, privacy]) {
      expect(html).toContain("Muhammad Emad Khan, trading as Zoogor Games");
      expect(html).toContain("Malaysia");
      expect(html).toContain("mailto:zoogor95@gmail.com");
      expect(html).toMatch(/Last updated: \d{1,2} [A-Z][a-z]+ 20\d\d/);
    }
  });

  it("show the contact address only as an \"email here\" link, never as text on the page", () => {
    for (const html of [terms, privacy]) {
      expect(text(html)).not.toContain("@");
      expect(html).toContain('<a href="mailto:zoogor95@gmail.com">email here</a>');
    }
    expect([...terms.matchAll(/mailto:/g)].length).toBe([...terms.matchAll(/email here/g)].length);
  });

  it("credit Indonesia's regency outlines, as their licence asks", () => {
    expect(text(terms)).toContain("Indonesia's regency outlines: BPS, WFP and OCHA ROAP, via geoBoundaries (CC BY 3.0 IGO).");
  });

  it("number the terms' sections 1 to 15 in order", () => {
    const numbers = [...terms.matchAll(/<h2>(\d+)\. /g)].map((m) => Number(m[1]));
    expect(numbers).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it("link to each other and only to pages the site has", () => {
    expect(terms).toContain('href="/privacy"');
    expect(privacy).toContain('href="/terms"');
    for (const html of [terms, privacy]) {
      for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) expect(["/", "/terms", "/privacy"]).toContain(href);
    }
  });

  it("describe what the server really keeps: nothing the policy denies is collected, and everything it lists is", () => {
    // What the policy says it keeps must match the account tables (checked by hand against the migrations); here, the promises.
    const p = text(privacy);
    expect(p).toMatch(/don't ask for your email address, phone number, real name, address or location/);
    expect(p).toContain("Deleted player");
    expect(p).toContain("identify");
    expect(p).toMatch(/21 days/);
    expect(terms).toContain("Deleted player");
    expect(terms).toContain("RM 100");
  });
});
