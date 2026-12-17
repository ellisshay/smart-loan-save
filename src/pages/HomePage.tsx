import { motion } from "framer-motion";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ArrowLeft, Check, ChevronLeft, Home, RefreshCw } from "lucide-react";
import StatsSection from "@/components/home/StatsSection";
import BankLogosSection from "@/components/home/BankLogosSection";
import heroLifestyle from "@/assets/home-modern-couple.jpg";
import ctaLight from "@/assets/cta-light.jpg";
import founderImage from "@/assets/shay-ellis-founder.png";
import { MORTGAGE_STARTS, FREE_VS_PAID } from "@/lib/mortgageStarts";

const HERO_BENEFITS = [
  ["3,450 ₪", "מחיר קבוע לתהליך המלא"],
  ["עד 3 בנקים", "השוואת הצעות"],
  ["100% דיגיטלי", "ללא פגישות מיותרות"],
] as const;

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: "easeOut" as const },
};

// ─── The value journey: who does what, and what the client gets ───
const steps = [
  { owner: "אתם מתחילים", title: "מספרים לנו מה צריך", desc: "שאלון קצר, פרטים ומסמכים במקום אחד." },
  { owner: "אנחנו בודקים", title: "בונים כיוון שמתאים לכם", desc: "מנתחים את הנתונים ובונים חלופות לתיק שלכם." },
  { owner: "אנחנו מנהלים", title: "פונים לבנקים הרלוונטיים", desc: "מרכזים את ההתקדמות ואת ההצעות שהתקבלו." },
  { owner: "אתם מחליטים", title: "רואים את ההבדלים ובוחרים", desc: "משווים את ההצעות ומבינים מה הצעד הבא." },
];

const faqItems = [
  { q: "כמה זמן זה לוקח?", a: "פתיחת התיק והעלאת המסמכים לוקחות בערך 10 דקות. מרגע שהתיק מלא ושולם, אנחנו מטפלים בו בחלון של עד 72 שעות. זמני האישור והמענה של הבנקים אינם בשליטת EASY MORTE." },
  { q: "האם צריך להגיע לפגישה?", a: "לא. הכל מתנהל אונליין — פרטים, מסמכים והצעות — בלי פגישות מיותרות." },
  { q: "מתי משלמים?", a: "הבדיקה הראשונית חינם. תשלום אחד של ₪3,450 משלמים כשפותחים תיק מלא, לפני שאנחנו נכנסים לעבודה." },
  { q: "האם אתם מבטיחים אישור?", a: "לא, ואף אחד לא יכול. את המשכנתא מאשרים הבנקים. אנחנו מבטיחים תהליך מסודר, שקוף ומקצועי — ושתדעו בדיוק איפה הדברים עומדים." },
  { q: "מה כולל המחיר?", a: "ניתוח הנתונים, בניית חלופות, טיפול מול בנקים רלוונטיים, השוואת הצעות וסטטוס דיגיטלי לאורך כל הדרך." },
  { q: "מה אם עדיין חסרים לי מסמכים?", a: "פותחים תיק וממשיכים. אפשר להשלים מסמכים בהמשך — המערכת מסמנת בדיוק מה חסר, ואנחנו עוזרים לסדר את זה." },
  { q: "האם ניתן לקבל מענה מיועץ משכנתא אנושי?", a: "כן. הצוות מלווה את התיק מקצה לקצה — בטלפון, ב-WhatsApp 055-996-1997 ובמייל. המענה הראשוני באתר הוא אוטומטי, וכל המלצה נבדקת על ידי אדם." },
];

// ─── Product mockup: the case command center (illustrative) ───
function CommandCenterMockup() {
  const stages = ["פתיחת תיק", "מסמכים", "בנקים", "חתימה"];
  const activeStage = 2;
  const kpis = [
    { label: "החזר חודשי", value: "₪4,980" },
    { label: "סכום המשכנתא", value: "₪980,000" },
    { label: "ריבית ממוצעת", value: "4.62%" },
  ];
  const offers = [
    { bank: "בנק א'", rate: "4.62%", best: true },
    { bank: "בנק ב'", rate: "4.85%", best: false },
    { bank: "בנק ג'", rate: "5.11%", best: false },
  ];
  return (
    <div className="relative rounded-2xl border border-border bg-card shadow-card-hover overflow-hidden text-right">
      {/* window bar */}
      <div className="flex items-center gap-1.5 border-b border-border px-4 py-2.5">
        <span className="w-2.5 h-2.5 rounded-full bg-border" aria-hidden />
        <span className="w-2.5 h-2.5 rounded-full bg-border/70" aria-hidden />
        <span className="w-2.5 h-2.5 rounded-full bg-border/40" aria-hidden />
        <span className="mx-auto font-ticker text-[11px] text-muted-foreground" dir="ltr">easymorte.co.il/dashboard</span>
      </div>
      <div className="grid grid-cols-[auto_1fr]">
        {/* sidebar */}
        <div className="hidden sm:flex flex-col gap-3.5 border-l border-border p-4" aria-hidden>
          <span className="w-20 h-2 rounded-full bg-primary/40" />
          <span className="w-16 h-2 rounded-full bg-muted" />
          <span className="w-24 h-2 rounded-full bg-muted" />
          <span className="w-14 h-2 rounded-full bg-muted" />
          <span className="w-20 h-2 rounded-full bg-muted" />
        </div>
        {/* main panel */}
        <div className="p-4 md:p-6 space-y-5">
          {/* case status */}
          <div>
            <p className="text-xs text-muted-foreground">מצב התיק</p>
            <div className="mt-2.5 flex items-center gap-2 sm:gap-3 flex-wrap">
              {stages.map((stage, i) => (
                <span key={stage} className="flex items-center gap-2">
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center ${i < activeStage ? "bg-primary/20" : i === activeStage ? "bg-primary" : "bg-border/60"}`}>
                    {i < activeStage ? <Check size={10} strokeWidth={3} className="text-primary" /> : null}
                  </span>
                  <span className={`text-[11px] ${i === activeStage ? "font-bold text-foreground" : "text-muted-foreground"}`}>{stage}</span>
                  {i < stages.length - 1 && <span className="hidden sm:block w-4 h-px bg-border" aria-hidden />}
                </span>
              ))}
            </div>
          </div>
          {/* KPI row */}
          <div className="grid grid-cols-3 gap-2.5">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="rounded-xl border border-border bg-background/60 p-3">
                <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
                <p className="font-ticker font-bold text-sm md:text-base text-foreground tabular-nums leading-tight mt-0.5 whitespace-nowrap" dir="ltr">{kpi.value}</p>
              </div>
            ))}
          </div>
          {/* structure bar */}
          <div>
            <p className="text-xs text-muted-foreground">תמהיל המשכנתא</p>
            <div className="mt-2 flex h-2.5 gap-1 rounded-full overflow-hidden" aria-hidden>
              <span className="bg-primary" style={{ width: "38%" }} />
              <span className="bg-primary/50" style={{ width: "26%" }} />
              <span className="bg-gold-gradient" style={{ width: "18%" }} />
              <span className="bg-border flex-1" />
            </div>
          </div>
          {/* offers */}
          <div className="grid sm:grid-cols-3 gap-2.5">
            {offers.map((offer) => (
              <div key={offer.bank} className={`rounded-xl border p-3 ${offer.best ? "border-primary/40 bg-primary/5" : "border-border"}`}>
                <p className="text-[11px] text-muted-foreground">{offer.bank}</p>
                <p className="font-ticker font-bold text-foreground tabular-nums" dir="ltr">{offer.rate}</p>
                <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden" aria-hidden>
                  <div className={`h-full rounded-full ${offer.best ? "bg-gold-gradient" : "bg-primary/35"}`} style={{ width: offer.best ? "100%" : offer.bank === "בנק ב'" ? "82%" : "60%" }} />
                </div>
              </div>
            ))}
          </div>
          {/* next action */}
          <div className="flex items-center justify-between gap-3 rounded-xl bg-primary/10 border border-primary/20 px-4 py-3">
            <p className="text-xs font-medium text-foreground">הפעולה הבאה: אישור ההצעה של בנק א'</p>
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" aria-hidden />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const handleCTAClick = () => navigate(MORTGAGE_STARTS.new.href);
  const handleBalanceClick = () => navigate("/balance-check");

  return (
    <div dir="rtl">

      {/* ═══════ A · Hero — one composition: image + editorial type ═══════ */}
      <section className="home-editorial-hero bg-background" aria-labelledby="home-headline">
        <div className="container lg:px-8 home-editorial-grid">
          <div className="home-editorial-copy">
            <p className="text-base md:text-lg font-bold text-primary">
              משכנתא בלי לעצור את החיים.
            </p>
            <h1 id="home-headline" className="font-display mt-3 text-[2.75rem] sm:text-6xl xl:text-7xl font-black leading-[1.08] tracking-tight text-foreground">
              המשכנתא שלכם.<br />
              הבחירה שלכם.
            </h1>
            <p className="mt-5 max-w-xl text-lg md:text-xl font-medium leading-relaxed text-foreground">
              בודקים את האפשרויות, משווים הצעות מהבנקים ועוזרים לכם לקבל החלטה כלכלית טובה יותר.
            </p>
            <div className="mt-7" role="group" aria-labelledby="home-start-title">
              <h2 id="home-start-title" className="font-display text-xl md:text-2xl font-extrabold text-foreground">איזו משכנתא אתם צריכים?</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {([[MORTGAGE_STARTS.new, Home], [MORTGAGE_STARTS.refi, RefreshCw]] as const).map(([start, Icon]) => (
                  <Link
                    key={start.href}
                    to={start.href}
                    className="group flex min-h-[92px] items-center gap-4 xl:flex-wrap xl:gap-x-4 xl:gap-y-3 rounded-2xl border-2 border-primary/60 bg-card p-4 xl:p-5 text-right transition-[border-color,background-color,box-shadow,transform] duration-200 hover:border-primary hover:bg-primary/5 hover:shadow-sm hover:-translate-y-0.5 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground" aria-hidden="true">
                      <Icon size={24} strokeWidth={2.2} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1 xl:order-3 xl:basis-full">
                      <span className="font-display text-lg md:text-xl font-extrabold leading-snug text-foreground">{start.choice}</span>
                      <span className="text-sm lg:text-base xl:text-[15px] leading-snug text-muted-foreground">{start.sub}</span>
                    </span>
                    <ArrowLeft size={20} className="shrink-0 text-primary xl:mr-auto transition-transform duration-200 group-hover:-translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
                  </Link>
                ))}
              </div>
              <p className="mt-4 flex items-center gap-2 text-base font-semibold text-foreground">
                <Check size={18} className="shrink-0 text-primary" aria-hidden="true" />בדיקה ראשונית בחינם וללא התחייבות
              </p>
            </div>
          </div>
          <div className="home-editorial-frame">
            <img
              src={heroLifestyle}
              alt="הדמיה: זוג צעיר בסלון של דירה חדשה ומודרנית, מול מרפסת עם פינת ישיבה ועציצים, באור יום טבעי"
              width={1920} height={1376}
              fetchPriority="high"
              className="home-editorial-photo dark:brightness-75"
            />
          </div>
        </div>
        <div className="container lg:px-8 pb-7 md:pb-8">
          <dl className="grid grid-cols-3 divide-x divide-x-reverse divide-border border-t border-border pt-5 text-center">
            {HERO_BENEFITS.map(([value, label]) => (
              <div key={value} className="flex flex-col-reverse gap-1 px-2">
                <dt className="text-xs sm:text-sm md:text-base leading-snug text-muted-foreground">{label}</dt>
                <dd className="font-display text-lg sm:text-2xl font-black text-primary whitespace-nowrap">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-center text-sm md:text-base text-foreground/80">
            משלמים רק אם בוחרים להתקדם לשירות המלא. צוות אנושי מלווה כל תיק.
          </p>
        </div>
      </section>

      {/* ═══════ KPI strip — approved, unchanged ═══════ */}
      <StatsSection />

      {/* Financial pain points: editorial rows, not alarmist cards */}
      <section className="py-16 md:py-24 bg-background" aria-labelledby="home-decision-heading">
        <div className="container max-w-6xl grid lg:grid-cols-[0.85fr_1.15fr] gap-10 lg:gap-20">
          <motion.div {...fadeUp}>
            <p className="text-sm font-bold text-primary mb-3">לפני שמתחייבים לשנים</p>
            <h2 id="home-decision-heading" className="text-3xl md:text-4xl font-extrabold leading-tight text-foreground">
              החזר שנוח היום.<br />מה עם המחיר לאורך השנים?
            </h2>
            <p className="text-lg text-muted-foreground leading-relaxed mt-5">
              לא צריך להפוך למומחי משכנתא. צריך להבין על מה חותמים, מה יכול להשתנות ואילו חלופות עומדות מולכם.
            </p>
            <Link to="/knowledge" className="inline-flex items-center gap-2 text-primary font-bold mt-6 underline underline-offset-4">
              להבין את המשכנתא לפני שמחליטים <ArrowLeft size={16} aria-hidden />
            </Link>
          </motion.div>
          <div className="divide-y divide-border border-y border-border">
            {[
              { title: "ריבית נמוכה אינה כל הסיפור.", text: "משך ההלוואה, הצמדה ועמלות משפיעים גם הם על העלות. אנחנו בוחנים את התמונה המלאה, לא רק את המספר שבכותרת." },
              { title: "הצעה אחת אינה השוואה.", text: "בלי חלופות קשה לדעת מה מתאים לכם. אנחנו מרכזים את הצעות הבנקים שהתקבלו ומציגים את ההבדלים כדי שתוכלו לבחור מתוך הבנה." },
              { title: "לא צריך לחתום רק כדי לסיים עם זה.", text: "מסמכים, שיחות ומועדים יכולים להעמיס. אנחנו מרכזים את התהליך, מסמנים מה חסר ומבהירים מה הצעד הבא." },
            ].map((point, i) => (
              <motion.article key={point.title} {...fadeUp} className="py-6 md:py-7 flex gap-5">
                <span className="font-ticker text-sm text-primary pt-1 tabular-nums" dir="ltr" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3 className="text-xl md:text-2xl font-bold text-foreground">{point.title}</h3>
                  <p className="text-muted-foreground leading-relaxed mt-2">{point.text}</p>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════ Founder — personal, editorial ═══════ */}
      <section className="py-20 md:py-28 bg-secondary/40">
        <div className="container max-w-5xl grid lg:grid-cols-[0.8fr_1.2fr] gap-10 lg:gap-16 items-center">
          <motion.div {...fadeUp} className="order-2 lg:order-1">
            <div className="max-w-xs mx-auto lg:mx-0">
              <div className="rounded-tr-[3rem] rounded-bl-[3rem] rounded-tl-2xl rounded-br-2xl overflow-hidden shadow-card border border-border">
                <img
                  src={founderImage}
                  alt="שי אליס, מייסד EASY MORTE, יושב ליד שולחן עבודה, ולצדו לוגו האתר, כרטיסי מסלולי המשכנתא ודגם של בית"
                  loading="lazy"
                  className="w-full object-cover aspect-[4/5]"
                />
              </div>
              <p className="text-sm text-muted-foreground mt-4 text-center lg:text-right">שי אליס, מייסד EASY MORTE</p>
            </div>
          </motion.div>
          <motion.div {...fadeUp} className="order-1 lg:order-2">
            <h2 className="text-3xl md:text-4xl font-extrabold text-foreground">
              לא נשארים לבד <span className="text-gradient-gold">מול ההצעה של הבנק.</span>
            </h2>
            <p className="text-muted-foreground leading-relaxed mt-5 max-w-lg">
              EASY MORTE הוקמה על ידי שי אליס כדי להפוך את תהליך המשכנתא לברור ומסודר. הצוות מלווה את התיק מקצה לקצה, והמלצות מקצועיות נבדקות על ידי אדם.
            </p>
            <p className="text-foreground font-medium leading-relaxed mt-4 max-w-lg">
              הפרטים וההצעות מרוכזים באזור האישי, עם אפשרות לקבל מענה אנושי כשצריך להבין מה המשמעות עבורכם.
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-6">
              <Button asChild className="rounded-lg h-12 px-6">
                <a href="tel:0559961997">לדבר עם הצוות <ChevronLeft size={18} aria-hidden /></a>
              </Button>
              <Link to="/about" className="text-primary font-semibold underline underline-offset-4">להכיר את שי ואת EASY MORTE</Link>
            </div>
            <p className="text-sm text-muted-foreground mt-3" dir="ltr">055-996-1997</p>
          </motion.div>
        </div>
      </section>

      {/* ═══════ C · The value journey — clear roles, clear outcomes ═══════ */}
      <section className="py-20 md:py-28 bg-background" aria-labelledby="home-value-heading">
        <div className="container max-w-6xl">
          <motion.div {...fadeUp} className="grid lg:grid-cols-[1.05fr_0.95fr] gap-6 lg:gap-16 items-end">
            <div>
              <p className="text-sm font-bold text-primary mb-3">מה מקבלים ב־EASY MORTE</p>
              <h2 id="home-value-heading" className="text-3xl md:text-5xl font-extrabold leading-tight text-foreground max-w-2xl">
                אתם לא צריכים לנהל את המשכנתא לבד.
              </h2>
            </div>
            <p className="text-lg text-muted-foreground leading-relaxed max-w-xl lg:pb-1">
              אנחנו מרכזים עבורכם את בדיקת הנתונים, בניית החלופות, הפנייה לבנקים והשוואת ההצעות בתהליך אחד מסודר.
            </p>
          </motion.div>

          <div className="mt-10 md:mt-14 grid md:grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-3xl border border-border bg-border shadow-card">
            {steps.map((step, i) => (
              <motion.article
                key={step.title}
                {...fadeUp}
                transition={{ ...fadeUp.transition, delay: i * 0.05 }}
                className="relative bg-card p-6 md:p-8 md:min-h-64 flex flex-col"
              >
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-bold text-primary">{step.owner}</p>
                  <span className="font-ticker text-5xl leading-none font-bold text-primary/20 tabular-nums" dir="ltr" aria-hidden>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="text-xl md:text-2xl font-extrabold text-foreground leading-snug mt-5 md:mt-8">{step.title}</h3>
                <p className="text-muted-foreground leading-relaxed mt-3">{step.desc}</p>
              </motion.article>
            ))}
          </div>

          <motion.div {...fadeUp} className="mt-6 rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
            <div>
              <h3 className="text-xl md:text-2xl font-extrabold text-foreground">לפני ההצעה הבאה, מבינים את נקודת הפתיחה.</h3>
              <p className="text-muted-foreground mt-1.5">בחרו בדיקה חינם למשכנתא חדשה או למחזור. ממשיכים לשירות בתשלום רק אם בוחרים בכך.</p>
            </div>
            <div className="flex flex-col gap-3 shrink-0">
              <Button size="lg" className="rounded-lg px-5" onClick={handleCTAClick}>
                {MORTGAGE_STARTS.new.label}<ChevronLeft size={20} />
              </Button>
              <Button asChild variant="outline" size="lg" className="rounded-lg px-5">
                <Link to={MORTGAGE_STARTS.refi.href}>{MORTGAGE_STARTS.refi.label}</Link>
              </Button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ D · Product reveal — "סוף סוף אני מבין מה קורה" ═══════ */}
      <section className="py-20 md:py-28 bg-secondary/40">
        <div className="container max-w-6xl">
          <motion.div {...fadeUp} className="mb-10 md:mb-14 max-w-xl">
            <h2 className="text-3xl md:text-4xl font-extrabold text-foreground">
              כל המשכנתא שלכם <span className="text-gradient-gold">במקום אחד.</span>
            </h2>
            <p className="text-muted-foreground mt-3">
              מרכז השליטה שלכם — בלי לחכות לטלפון, בלי לנחש.
            </p>
          </motion.div>

          <div className="grid lg:grid-cols-[2fr_1fr] gap-10 lg:gap-14 items-center">
            {/* the product, large and off-center */}
            <motion.div {...fadeUp} className="min-w-0">
              <CommandCenterMockup />
              <p className="text-xs text-muted-foreground mt-4">* הנתונים בתמונה להמחשה בלבד.</p>
            </motion.div>

            {/* only 3 annotations */}
            <motion.div {...fadeUp} className="flex flex-col gap-10">
              {[
                { n: "01", t: "איפה התיק עומד", d: "סטטוס חי בכל רגע." },
                { n: "02", t: "מה קורה עם ההחזר", d: "המספרים שלכם, תמיד מול העיניים." },
                { n: "03", t: "מה הפעולה הבאה", d: "צעד אחד ברור, בלי סימני שאלה." },
              ].map((a) => (
                <div key={a.n} className="border-r-2 border-primary/30 pr-5">
                  <p className="font-ticker text-xs text-primary/70 tabular-nums" dir="ltr">{a.n}</p>
                  <p className="font-bold text-lg text-foreground mt-1">{a.t}</p>
                  <p className="text-sm text-muted-foreground mt-1">{a.d}</p>
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ═══════ Bank logos — real trust ═══════ */}
      <BankLogosSection />

      {/* ═══════ E · Free tools — split, interactive ═══════ */}
      <section className="py-20 md:py-28 bg-background">
        <div className="container max-w-5xl">
          <motion.div {...fadeUp} className="mb-12 max-w-xl">
            <h2 className="text-3xl md:text-4xl font-extrabold text-foreground">
              רוצים להתחיל <span className="text-gradient-gold">בלי להתחייב?</span>
            </h2>
            <p className="text-muted-foreground mt-3">שתי דרכים להתחיל — שתיהן חינם, ושתיהן לוקחות דקות.</p>
          </motion.div>

          <div className="grid md:grid-cols-2 gap-5">
            {/* tool 1: existing mortgage */}
            <motion.button
              {...fadeUp}
              onClick={handleBalanceClick}
              className="group text-right rounded-3xl border border-border bg-card p-7 md:p-9 shadow-card hover:shadow-card-hover hover:-translate-y-1 transition-all duration-300 cursor-pointer"
            >
              <span className="inline-flex rounded-full bg-muted px-3.5 py-1 text-xs font-medium text-muted-foreground">למשכנתא קיימת או מיחזור</span>
              <h3 className="text-2xl font-extrabold text-foreground mt-4">בדיקת המשכנתא שלי</h3>
              <p className="text-muted-foreground text-sm mt-2">מה המשכנתא הנוכחית עולה לכם — והאם כדאי לבחון מחזור.</p>
              <p className="mt-6 border-t border-border pt-4 text-sm text-foreground leading-relaxed">בדקו את דוח היתרות שלכם כדי להבין את המשכנתא הקיימת ולבחון אפשרות למחזור.</p>
              <span className="mt-6 inline-flex items-center gap-2 text-primary font-bold text-sm">
                לבדיקה חינם
                <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              </span>
            </motion.button>

            {/* tool 2: new purchase */}
            <motion.button
              {...fadeUp}
              transition={{ ...fadeUp.transition, delay: 0.08 }}
              onClick={handleCTAClick}
              className="group text-right rounded-3xl border border-primary/25 bg-primary/5 p-7 md:p-9 shadow-card hover:shadow-card-hover hover:-translate-y-1 transition-all duration-300 cursor-pointer"
            >
              <span className="inline-flex rounded-full bg-card px-3.5 py-1 text-xs font-medium text-primary border border-primary/20">לרכישה חדשה</span>
              <h3 className="text-2xl font-extrabold text-foreground mt-4">כמה משכנתא אני יכול לקחת?</h3>
              <p className="text-muted-foreground text-sm mt-2">תמונת מצב מהירה לפי ההכנסות וההון העצמי שלכם.</p>
              <p className="mt-6 border-t border-primary/20 pt-4 text-sm text-foreground leading-relaxed">מזינים את הנתונים שלכם ומקבלים אומדן ראשוני. הבדיקה אינה אישור משכנתא ואינה פותחת תיק.</p>
              <span className="mt-6 inline-flex items-center gap-2 text-primary font-bold text-sm">
                לבדיקה חינם
                <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              </span>
            </motion.button>
          </div>
        </div>
      </section>

      {/* ═══════ F · Pricing — large typography, no card ═══════ */}
      <section className="py-20 md:py-28 bg-secondary/40">
        <div className="container max-w-3xl text-center">
          <motion.div {...fadeUp}>
            <h2 className="text-2xl md:text-3xl font-extrabold text-foreground">מחיר אחד. יודעים מראש.</h2>
            <p className="font-ticker text-6xl md:text-8xl font-black text-foreground tabular-nums mt-6" dir="ltr">₪3,450</p>
            <p className="text-muted-foreground mt-3">שירות מקצועי במחיר קבוע. תשלום אחד, בלי הפתעות.</p>
          </motion.div>

          <motion.ul {...fadeUp} className="grid sm:grid-cols-2 gap-x-12 gap-y-3 mt-10 text-right max-w-xl mx-auto">
            {["ניתוח הנתונים", "בניית חלופות", "טיפול מול בנקים רלוונטיים", "השוואת הצעות", "סטטוס דיגיטלי לאורך הדרך"].map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                <span className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Check size={12} strokeWidth={3} className="text-primary" />
                </span>
                {item}
              </li>
            ))}
          </motion.ul>

          <motion.p {...fadeUp} className="text-xs text-muted-foreground mt-8">
            חלון טיפול של עד 72 שעות מרגע שהתיק מלא ושולם. זמני האישור של הבנקים אינם בשליטתנו.
          </motion.p>
          <motion.div {...fadeUp} className="mt-8">
            <p className="text-sm font-medium text-foreground mb-4">מתחילים בבדיקה חינם. משלמים רק אם בוחרים לפתוח תיק.</p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
              <Button variant="hero" size="xl" className="shadow-gold rounded-full min-h-14 px-9 text-base" onClick={handleCTAClick}>
                {MORTGAGE_STARTS.new.label}
                <ChevronLeft size={20} />
              </Button>
              <Button asChild variant="outline" size="xl" className="rounded-full border-primary text-primary hover:bg-primary/10 min-h-14 px-7 bg-card/60">
                <Link to={MORTGAGE_STARTS.refi.href}>{MORTGAGE_STARTS.refi.label}</Link>
              </Button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════ Trust without badges ═══════ */}
      <section className="py-20 md:py-28 bg-secondary/40">
        <div className="container max-w-3xl">
          <motion.h2 {...fadeUp} className="text-2xl md:text-3xl font-extrabold text-foreground mb-6">בלי אותיות קטנות.</motion.h2>
          <div>
            {["EASY MORTE אינה בנק.", "הבנקים הם שמאשרים את המשכנתא.", "EASY MORTE אינה מקבלת עמלות מהבנקים."].map((line, i) => (
              <motion.p
                key={line}
                {...fadeUp}
                transition={{ ...fadeUp.transition, delay: i * 0.06 }}
                className="text-xl md:text-2xl font-semibold text-foreground py-6 border-b border-border/60 last:border-0"
              >
                {line}
              </motion.p>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════ FAQ — light ═══════ */}
      <section className="py-20 md:py-28 bg-background">
        <div className="container max-w-2xl">
          <motion.h2 {...fadeUp} className="text-2xl md:text-3xl font-extrabold text-center text-foreground mb-10">שאלות נפוצות</motion.h2>
          <motion.div {...fadeUp}>
            <Accordion type="single" collapsible className="divide-y divide-border/60">
              {faqItems.map((item, i) => (
                <AccordionItem key={i} value={`faq-${i}`} className="border-0 px-0">
                  <AccordionTrigger className="text-sm font-semibold text-right hover:no-underline">{item.q}</AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground leading-relaxed">{item.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </motion.div>
        </div>
      </section>

      {/* ═══════ Final CTA — the home is the reward ═══════ */}
      <section className="relative overflow-hidden">
        <img
          src={ctaLight}
          alt=""
          aria-hidden
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-l from-background/95 via-background/80 to-background/20" />
        <div className="container relative py-24 md:py-36">
          <motion.div {...fadeUp} className="max-w-xl">
            <h2 className="text-3xl md:text-5xl font-extrabold leading-tight text-foreground">
              לפני שמתחייבים.<br />
              <span className="text-gradient-gold">מבינים ומשווים.</span>
            </h2>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-8">
              <Button variant="hero" size="xl" className="shadow-gold rounded-full min-h-14 px-9 text-base" onClick={handleCTAClick}>
                {MORTGAGE_STARTS.new.label}
                <ChevronLeft size={20} />
              </Button>
              <Button asChild variant="outline" size="xl" className="rounded-full border-primary text-primary hover:bg-primary/10 min-h-14 px-7 bg-card/60">
                <Link to={MORTGAGE_STARTS.refi.href}>{MORTGAGE_STARTS.refi.label}</Link>
              </Button>
            </div>
            <p className="text-sm text-foreground/80 leading-relaxed mt-4">{FREE_VS_PAID}</p>
          </motion.div>
        </div>
      </section>

    </div>
  );
}
