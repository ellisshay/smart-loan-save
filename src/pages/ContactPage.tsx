import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Phone, Mail, MapPin } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { submitContactMessage, type ContactForm } from "@/lib/contactForm";

const FIELD = "w-full h-11 px-4 rounded-lg border border-input bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function ContactPage() {
  const [form, setForm] = useState<ContactForm>({ name: "", phone: "", email: "", message: "", website: "" });
  // One id per message: a retry or a double click reuses it, so the server keeps one row.
  const [requestId] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "too_many">("idle");
  const inFlight = useRef(false);
  const set = (k: keyof ContactForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus("sending");
    const r = await submitContactMessage(requestId, form);
    // "Sent" only after the server confirmed the message is saved. Otherwise the form keeps what was typed.
    setStatus(r === "saved" ? "sent" : r);
    inFlight.current = false;
  };

  return (
    <section className="py-16 md:py-24 bg-background">
      <div className="container max-w-4xl">
        <motion.div
          className="text-center mb-14"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1 className="font-display text-4xl md:text-5xl font-black text-foreground mb-4">
            צור קשר
          </h1>
          <p className="text-lg text-muted-foreground">יש שאלות? נשמח לעזור.</p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <motion.div
            className="space-y-6"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gold/10 flex items-center justify-center">
                <Phone className="text-gold" size={20} />
              </div>
              <div>
                <div className="font-semibold text-foreground">טלפון</div>
                <div className="text-sm text-muted-foreground" dir="ltr">055-996-1997</div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gold/10 flex items-center justify-center">
                <Mail className="text-gold" size={20} />
              </div>
              <div>
                <div className="font-semibold text-foreground">אימייל</div>
                <div className="text-sm text-muted-foreground">info@easymorte.co.il</div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gold/10 flex items-center justify-center">
                <MapPin className="text-gold" size={20} />
              </div>
              <div>
                <div className="font-semibold text-foreground">כתובת</div>
                <div className="text-sm text-muted-foreground">טרומפלדור 11, כפר סבא</div>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
          >
            {status === "sent" ? (
              <div className="bg-success/10 rounded-2xl p-8 text-center">
                <h3 className="font-display font-bold text-xl text-foreground mb-2" role="status">הפנייה התקבלה</h3>
                <p className="text-muted-foreground text-sm">ניצור איתך קשר בהקדם.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 bg-card rounded-2xl p-6 shadow-card">
                <div>
                  <label htmlFor="contact-name" className="block text-sm font-medium text-foreground mb-2">שם מלא</label>
                  <input id="contact-name" name="name" autoComplete="name" required minLength={2} maxLength={100} value={form.name} onChange={set("name")} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="contact-phone" className="block text-sm font-medium text-foreground mb-2">טלפון</label>
                  <input id="contact-phone" name="phone" autoComplete="tel" required type="tel" dir="ltr" maxLength={20} value={form.phone} onChange={set("phone")} className={FIELD + " text-right"} />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-sm font-medium text-foreground mb-2">אימייל</label>
                  <input id="contact-email" name="email" autoComplete="email" required type="email" dir="ltr" maxLength={160} value={form.email} onChange={set("email")} className={FIELD + " text-right"} />
                </div>
                <div>
                  <label htmlFor="contact-message" className="block text-sm font-medium text-foreground mb-2">הודעה</label>
                  <textarea id="contact-message" name="message" required minLength={2} maxLength={2000} rows={4} value={form.message} onChange={set("message")} className="w-full px-4 py-3 rounded-lg border border-input bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none" />
                </div>
                {/* Not shown to people. Bots that fill it are answered normally and nothing is saved. */}
                <div aria-hidden="true" className="hidden">
                  <label htmlFor="contact-website">אתר</label>
                  <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
                </div>
                {status === "error" && (
                  <p role="alert" className="text-sm text-destructive">
                    לא הצלחנו לשמור את הפנייה. הפרטים נשארו בטופס, ואפשר לנסות שוב, או להתקשר ל <a href="tel:+972559961997" dir="ltr" className="underline whitespace-nowrap">055-996-1997</a>.
                  </p>
                )}
                {status === "too_many" && (
                  <p role="alert" className="text-sm text-destructive">
                    כבר התקבלו כמה פניות מהמספר הזה בשעה האחרונה. אפשר להתקשר ל <a href="tel:+972559961997" dir="ltr" className="underline whitespace-nowrap">055-996-1997</a> או לכתוב ל <a href="mailto:info@easymorte.co.il" className="underline">info@easymorte.co.il</a>.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  הפרטים נשמרים כדי לחזור אליכם לגבי הפנייה, לפי <Link to="/privacy" className="underline">מדיניות הפרטיות</Link>.
                </p>
                <Button variant="cta" size="lg" className="w-full" type="submit" disabled={status === "sending"} aria-busy={status === "sending"}>
                  {status === "sending" ? "שולחים..." : status === "error" ? "לנסות שוב" : "שלח הודעה"}
                </Button>
              </form>
            )}
          </motion.div>
        </div>
        <section className="mt-12 space-y-4 text-foreground" aria-labelledby="contact-help-title">
          <h2 id="contact-help-title" className="font-display text-2xl font-bold">במה אפשר לעזור?</h2>
          <p className="text-muted-foreground leading-relaxed">אפשר לפנות אלינו כשמתלבטים לקראת רכישת דירה, כשבוחנים את המשכנתא הקיימת או כשיש שאלה במהלך הכנת התיק. כדי למקד את הפנייה, כדאי לציין באיזה שלב אתם נמצאים ומה הנושא שתרצו לברר. בעמודים הבאים תמצאו מידע שיכול לעזור לעשות סדר לפני השיחה:</p>
          <ul className="list-disc ps-5 space-y-2 text-muted-foreground leading-relaxed">
            <li><Link to="/mortgage" className="text-primary underline">משכנתא חדשה</Link> — שאלות על ההון העצמי, ההחזר החודשי והנתונים הנדרשים לקראת רכישת נכס.</li>
            <li><Link to="/mortgage-refinance" className="text-primary underline">מחזור משכנתא</Link> — בירור לגבי המשכנתא הקיימת, מסלולים, יתרות ועלויות שיש להביא בחשבון.</li>
            <li><Link to="/mortgage-tender" className="text-primary underline">מכרז בנקים</Link> — שאלות על הכנת תיק אחיד ועל השוואת הצעות שהתקבלו מהבנקים.</li>
            <li><Link to="/balance-check" className="text-primary underline">בדיקת המשכנתא שלי</Link> — מידע על דוח יתרות לסילוק ועל הנתונים המשמשים לבדיקה הראשונית.</li>
            <li><Link to="/faq" className="text-primary underline">שאלות על התיק</Link> — פרטים חסרים, מסמכים והמשך התהליך; אפשר לעיין גם בשאלות הנפוצות.</li>
          </ul>
        </section>
      </div>
    </section>
  );
}
