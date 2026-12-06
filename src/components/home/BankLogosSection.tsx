import { Link } from "react-router-dom";
import { MORTGAGE_LENDERS, PRODUCT_LABEL, type MortgageLender } from "@/data/mortgageLenders";

// Lenders and logos come from src/data/mortgageLenders.ts (issue 91): the lenders' own logo files
// and official mortgage pages. The earlier generated logo images with misspelled names are not used.
// The section names lenders as facts. It does not claim a partnership or offers from all of them.

function LenderItem({ l }: { l: MortgageLender }) {
  return (
    <li>
      <a
        href={l.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-full flex-col items-center gap-2 rounded-xl border border-border bg-background p-4 text-center transition-colors hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span className={`flex h-12 w-full items-center justify-center ${l.logoOnDark ? "rounded-md bg-slate-900 px-2" : ""}`}>
          {l.logo ? (
            <img src={l.logo} alt="" loading="lazy" className="h-12 w-full max-w-[160px] object-contain" />
          ) : (
            <span className="text-base font-bold text-foreground">{l.name}</span>
          )}
        </span>
        <span className={l.logo ? "text-sm font-semibold text-foreground" : "sr-only"}>{l.name}</span>
        <span className="text-xs text-muted-foreground">
          {l.products.map((p) => PRODUCT_LABEL[p]).join(" · ")}
          {l.group ? ` · ${l.group}` : ""}
        </span>
        <span className="sr-only">(נפתח בלשונית חדשה)</span>
      </a>
    </li>
  );
}

function LenderGroup({ title, kind }: { title: string; kind: MortgageLender["kind"] }) {
  const list = MORTGAGE_LENDERS.filter((l) => l.kind === kind);
  return (
    <div>
      <h3 className="mb-4 text-lg font-bold text-foreground">{title}</h3>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {list.map((l) => (
          <LenderItem key={l.id} l={l} />
        ))}
      </ul>
    </div>
  );
}

export default function BankLogosSection() {
  return (
    <section className="py-12 md:py-16 bg-muted/30 border-b border-border" aria-labelledby="lenders-title">
      <div className="container max-w-5xl">
        <h2 id="lenders-title" className="text-center text-2xl md:text-3xl font-extrabold text-foreground">
          בנקים וגופי מימון למשכנתאות בישראל
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted-foreground">
          לכל גוף תנאי אשראי ומוצרים משלו. הבחירה בגופים שאליהם פונים נעשית לפי מאפייני התיק והאפשרויות הרלוונטיות.
        </p>

        <div className="mt-10 space-y-10">
          <LenderGroup title="בנקים" kind="bank" />
          <LenderGroup title="גופים חוץ בנקאיים" kind="nonbank" />
        </div>

        <p className="mx-auto mt-8 max-w-2xl text-center text-xs text-muted-foreground">
          הצגת הגופים והלוגואים היא לצורכי מידע ואינה מעידה כשלעצמה על שותפות או על קבלת הצעות מכל הגופים. הקישורים מובילים לאתרים הרשמיים של הגופים.
        </p>

        <div className="mt-6 text-center">
          <Link to="/balance-check" className="inline-block font-semibold text-primary underline underline-offset-4">
            בדיקה חינמית של התיק שלכם
          </Link>
        </div>
      </div>
    </section>
  );
}
