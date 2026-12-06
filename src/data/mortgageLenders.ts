// Banks and non-bank lenders shown on the home page (issue 91).
// Every entry links to an official mortgage page that was opened on the date in `checked`.
// Logos are the lenders' own files, downloaded from their official sites (source in `logoSource`).
// Showing a lender is information only. It does not mean a partnership or that the lender will make an offer.
// Entries without a logo show the name as text. An entry with `pageVerified: false` links to the
// official home page because the mortgage page could not be read (the site blocked automated access).

export type LenderProduct = "mortgage" | "anyPurpose" | "reverse";

export const PRODUCT_LABEL: Record<LenderProduct, string> = {
  mortgage: "משכנתא",
  anyPurpose: "משכנתא לכל מטרה",
  reverse: "משכנתא הפוכה",
};

export type MortgageLender = {
  id: string;
  name: string;
  kind: "bank" | "nonbank";
  /** Same corporate group as another listed lender, so the two are not counted as one. */
  group?: string;
  products: LenderProduct[];
  url: string;
  pageVerified: boolean;
  logo?: string;
  logoSource?: string;
  /** The lender's file is drawn for a dark background (white lettering). */
  logoOnDark?: boolean;
  checked: string;
};

const CHECKED = "2026-12-06";

export const MORTGAGE_LENDERS: MortgageLender[] = [
  {
    id: "leumi",
    name: "בנק לאומי",
    kind: "bank",
    products: ["mortgage"],
    url: "https://mortgage.leumi.co.il/",
    pageVerified: true,
    logo: "/lenders/leumi.png",
    logoSource: "https://www.leumi.co.il/leumi-hebrew/s3fs-public/logo/logoLeumi.png",
    checked: CHECKED,
  },
  {
    id: "hapoalim",
    name: "בנק הפועלים",
    kind: "bank",
    products: ["mortgage"],
    url: "https://www.bankhapoalim.co.il/",
    pageVerified: false,
    checked: CHECKED,
  },
  {
    id: "mizrahi",
    name: "בנק מזרחי טפחות",
    kind: "bank",
    products: ["mortgage"],
    url: "https://www.mizrahi-tefahot.co.il/mortgages/",
    pageVerified: true,
    logo: "/lenders/mizrahi.svg",
    logoSource: "https://www.mizrahi-tefahot.co.il/media/vlwlbdf2/logo.svg",
    checked: CHECKED,
  },
  {
    id: "discount",
    name: "בנק דיסקונט",
    kind: "bank",
    products: ["mortgage"],
    url: "https://www.discountbank.co.il/private/mortgage/",
    pageVerified: true,
    logo: "/lenders/discount.svg",
    logoSource: "https://www.discountbank.co.il/media/npmnath4/wide.svg",
    checked: CHECKED,
  },
  {
    id: "mercantile",
    name: "בנק מרכנתיל",
    kind: "bank",
    group: "קבוצת דיסקונט",
    products: ["mortgage"],
    url: "https://www.mercantile.co.il/private/mortage/",
    pageVerified: true,
    logo: "/lenders/mercantile.png",
    logoSource: "https://www.mercantile.co.il/media/p04f5c4w/33197_18_mer_logo_new_320x40_e.png",
    checked: CHECKED,
  },
  {
    id: "fibi",
    name: "הבנק הבינלאומי",
    kind: "bank",
    products: ["mortgage"],
    url: "https://www.fibi.co.il/",
    pageVerified: false,
    checked: CHECKED,
  },
  {
    id: "jerusalem",
    name: "בנק ירושלים",
    kind: "bank",
    products: ["mortgage"],
    url: "https://www.bankjerusalem.co.il/mortgage",
    pageVerified: true,
    logo: "/lenders/jerusalem.svg",
    logoSource: "https://www.bankjerusalem.co.il/media/5799/logo-heb.svg",
    checked: CHECKED,
  },
  {
    id: "harel",
    name: "הראל",
    kind: "nonbank",
    products: ["mortgage", "anyPurpose", "reverse"],
    url: "https://www.harel-group.co.il/mortgages/mortgage",
    pageVerified: true,
    logo: "/lenders/harel.svg",
    logoSource: "https://media.harel-group.co.il/media/4jmkigev/harel_logo.svg",
    checked: CHECKED,
  },
  {
    id: "clal",
    name: "כלל ביטוח ופיננסים",
    kind: "nonbank",
    products: ["mortgage"],
    url: "https://www.clalbit.co.il/loansandmortgage/mortgagenew/",
    pageVerified: true,
    checked: CHECKED,
  },
  {
    id: "menora",
    name: "מנורה מבטחים",
    kind: "nonbank",
    products: ["anyPurpose", "reverse"],
    url: "https://www.menoramivt.co.il/product/mortgage-loan",
    pageVerified: true,
    logo: "/lenders/menora.png",
    logoSource: "https://cdn.menoramivt.co.il/public/images/20260113/3ggtc2mkccjb39-menora-logo-ido.png",
    checked: CHECKED,
  },
  {
    id: "phoenix",
    name: "הפניקס",
    kind: "nonbank",
    products: ["reverse"],
    url: "https://www.fnx.co.il/pension_retirement/reverse-mortgage/",
    pageVerified: true,
    logo: "/lenders/fnx.png",
    logoSource: "https://www.fnx.co.il/_nuxt/img/header-logo.564c209.png",
    logoOnDark: true,
    checked: CHECKED,
  },
];
