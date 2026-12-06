import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { landingContent } from "@/seo/landingContent";
import { FaqList, RelatedLinks } from "@/components/seo/SeoBlocks";

/** Public service landing page (first mortgage, refinance, tender, ...). Uses existing tokens only. */
export default function ServiceLandingPage() {
  const { pathname } = useLocation();
  const c = landingContent[pathname];
  if (!c) return null;
  return (
    <div dir="rtl" className="pb-16">
      <section className="bg-hero border-b border-border">
        <div className="container max-w-4xl py-12 md:py-16 text-right">
          <h1 className="font-display text-3xl md:text-5xl font-extrabold text-foreground leading-tight mb-4">{c.h1}</h1>
          <p className="text-base md:text-lg text-muted-foreground leading-relaxed mb-6">{c.intro}</p>
          <div className="flex flex-wrap gap-3">
            <Link to={c.cta?.href ?? "/mortgage-check"} className="block w-full sm:inline-block sm:w-auto"><Button variant="cta" size="lg" className="w-full sm:w-auto min-h-12 h-auto py-3 whitespace-normal text-center leading-snug">{c.cta?.label ?? "הגש בקשה עכשיו"}</Button></Link>
            <Link to="/how-it-works"><Button variant="outline" size="lg">איך זה עובד</Button></Link>
          </div>
        </div>
      </section>

      <div className="container max-w-4xl pt-10 space-y-10 text-right">
        {c.sections.map((s) => (
          <section key={s.h2}>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-foreground mb-4">{s.h2}</h2>
            {s.paragraphs?.map((p, i) => (
              <p key={i} className="text-foreground/90 leading-[1.9] mb-4">{p}</p>
            ))}
            {s.list && (
              <ul className="space-y-2 mb-4">
                {s.list.map((li) => (
                  <li key={li} className="flex items-start gap-2 text-foreground/90">
                    <span className="text-primary mt-0.5">•</span>
                    <span>{li}</span>
                  </li>
                ))}
              </ul>
            )}
            {s.steps && (
              <div className="grid gap-4 md:grid-cols-2">
                {s.steps.map((st) => (
                  <div key={st.h3} className="bg-card border border-border rounded-xl p-5">
                    <h3 className="font-display font-bold text-lg text-foreground mb-2">{st.h3}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{st.text}</p>
                  </div>
                ))}
              </div>
            )}
            {s.sources && (
              <p className="mt-4 text-sm text-muted-foreground">
                מקור:{" "}
                {s.sources.map((src, i) => (
                  <span key={src.url}>{i > 0 && ", "}<a href={src.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-primary">{src.label}</a></span>
                ))}
              </p>
            )}
            {s.figure && (
              <figure className="mt-6">
                <img src={s.figure.src} width={s.figure.width} height={s.figure.height} alt={s.figure.alt} loading="lazy" decoding="async" className="w-full h-auto rounded-xl border border-border" />
                <figcaption className="mt-2 text-sm text-muted-foreground leading-relaxed">{s.figure.caption}</figcaption>
              </figure>
            )}
          </section>
        ))}

        <FaqList faqs={c.faqs} />
        <RelatedLinks links={c.links} />
        {c.guides && <RelatedLinks links={c.guides} title="מדריכים רלוונטיים" />}

        <section className="bg-card border border-border rounded-2xl p-6 md:p-8 text-center">
          <h2 className="font-display text-2xl font-bold text-foreground mb-3">מוכנים להתחיל?</h2>
          <p className="text-muted-foreground mb-5">{c.cta?.closing ?? "ממלאים שאלון קצר, מעלים מסמכים ומקבלים בדיקת תיק מקצועית במחיר קבוע של 3,450 ₪."}</p>
          <Link to={c.cta?.href ?? "/mortgage-check"} className="block w-full sm:inline-block sm:w-auto"><Button variant="cta" size="lg" className="w-full sm:w-auto min-h-12 h-auto py-3 whitespace-normal text-center leading-snug">{c.cta?.label ?? "הגש בקשה עכשיו"}</Button></Link>
        </section>
      </div>
    </div>
  );
}
