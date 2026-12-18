import { describe, expect, it } from "vitest";
import { pageImages } from "../../scripts/prerender.mjs";

describe("sitemap images", () => {
  it("keeps same-origin content images with ALT and drops decorative, logos, external and signed", () => {
    const html = `
      <img src="/assets/easy-morte-logo-a.png" alt="">
      <img src="/assets/home-modern-couple.jpg" alt="הדמיה: זוג צעיר בסלון">
      <img src="/lenders/leumi.png" alt="">
      <img src="/lenders/mizrahi.svg" alt="מזרחי">
      <img src="https://images.unsplash.com/x.jpg" alt="stock">
      <img src="/assets/doc.jpg?token=1" alt="private">
      <img src="/assets/home-modern-couple.jpg" alt="again">`;
    expect(pageImages(html, "https://easymorte.co.il/")).toEqual(["https://easymorte.co.il/assets/home-modern-couple.jpg"]);
  });
});
