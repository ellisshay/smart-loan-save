import { Link, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Calculator, FileText, Phone, Home, Info, Lightbulb, BookOpen, ShieldCheck, LogOut, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import FloatingApplyButton from "@/components/FloatingApplyButton";
import AccessibilityWidget from "@/components/AccessibilityWidget";
import ThemeToggle from "@/components/ThemeToggle";
import MarketTicker from "@/components/MarketTicker";
import speedMarketLogo from "@/assets/credits/speedmarket.png";
import aboutDigitalLogo from "@/assets/credits/aboutdigital.png";
import BrandLogo from "@/components/BrandLogo";
import { analyticsConfigured, OPEN_COOKIE_SETTINGS } from "@/lib/analytics";
import ServiceDisclosure from "@/components/ServiceDisclosure";
import { RouteSeoHead, RouteSeoFooterContent } from "@/components/seo/RouteSeo";
import { SUPABASE_BASE_URL } from "@/integrations/supabase/baseUrl";

const navLinks = [
  { label: "ראשי", href: "/", icon: Home },
  { label: "אודות", href: "/about", icon: Info },
  { label: "איך זה עובד", href: "/how-it-works", icon: Lightbulb },
  { label: "מחשבונים", href: "/calculators", icon: Calculator },
  { label: "משכנתאפדיה", href: "/knowledge", icon: BookOpen },
  { label: "מחירים", href: "/pricing", icon: FileText },
  { label: "צור קשר", href: "/contact", icon: Phone },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const location = useLocation();
  const isHome = location.pathname === "/";

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setLoggedIn(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setLoggedIn(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };


  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const raw = window.localStorage.getItem(
          `sb-${import.meta.env.VITE_SUPABASE_PROJECT_ID}-auth-token`
        );
        const token = raw ? JSON.parse(raw)?.access_token : null;
        if (!token) { if (active) setIsAdmin(false); return; }
        const res = await fetch(
          `${SUPABASE_BASE_URL}/rest/v1/rpc/is_admin`,
          {
            method: "POST",
            headers: {
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: "{}",
          }
        );
        const result = res.ok ? await res.json() : false;
        if (active) setIsAdmin(result === true);
      } catch {
        if (active) setIsAdmin(false);
      }
    };
    check();
    const { data: sub } = supabase.auth.onAuthStateChange(() => check());
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  return (
    <div className={`min-h-screen flex flex-col ${location.pathname === "/intake" ? "overflow-x-clip" : ""}`}>
      {/* Skip to content - accessibility */}
      <a href="#main-content" className="skip-to-content">דלג לתוכן הראשי</a>

      {/* Header */}
      <header className={`sticky top-0 z-50 border-b border-border ${isHome ? "bg-card/95 backdrop-blur-md" : "bg-background/85 backdrop-blur-xl"}`} role="banner">
        <MarketTicker />
        <div className="container flex items-center justify-between h-16 min-w-0 gap-2">
          <Link to="/" className="text-foreground min-w-0" aria-label="EASY MORTE, לוקחים משכנתא בקלות">
            <BrandLogo />
          </Link>

          {/* Desktop Nav */}
          <nav className={`hidden xl:flex items-center gap-1`}>
            {navLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className={`${isHome ? "px-2.5 py-2" : "px-3 py-2 rounded-lg"} whitespace-nowrap text-sm font-medium transition-colors ${
                  location.pathname === link.href
                    ? isHome ? "text-foreground underline decoration-primary underline-offset-8" : "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className={`hidden xl:flex items-center gap-2`}>
            <ThemeToggle />
            {isAdmin && (
              <Link to="/admin">
                <Button variant="outline" size="sm" className="gap-1.5 border-primary/40 text-primary">
                  <ShieldCheck size={15} />
                  אזור מנהל
                </Button>
              </Link>
            )}
            <Link to="/my-cases">
              <Button variant={isHome ? "ghost" : "outline"} size="sm">האזור שלי</Button>
            </Link>
            {loggedIn && (
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleLogout}>
                <LogOut size={15} />
                התנתקות
              </Button>
            )}
            <Link to="/calculators">
              <Button variant="cta" size="default">בדוק את המשכנתא שלך</Button>
            </Link>
          </div>

          {/* Mobile Toggle */}
          <Button
            variant="ghost" size="icon" aria-label={mobileOpen ? "סגירת תפריט" : "פתיחת תפריט"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(!mobileOpen)}
            className={`xl:hidden p-2 rounded-lg hover:bg-muted text-foreground`}
          >
            {mobileOpen ? <X size={24} /> : <Menu size={24} />}
          </Button>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`xl:hidden overflow-hidden bg-card border-b border-border`}
            >
              <div className="container py-4 space-y-2">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                      location.pathname === link.href
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    <link.icon size={18} />
                    {link.label}
                  </Link>
                ))}
                <div className="pt-2 space-y-2">
                  {isAdmin && (
                    <Link to="/admin" onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium bg-primary/10 text-primary">
                      <ShieldCheck size={18} />
                      אזור מנהל
                    </Link>
                  )}
                  <Link to="/my-cases" onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted">
                    <User size={18} />
                    האזור שלי
                  </Link>
                  {loggedIn && (
                    <button onClick={handleLogout}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted">
                      <LogOut size={18} />
                      התנתקות
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                    <ThemeToggle />
                    <Link to="/calculators" onClick={() => setMobileOpen(false)} className="flex-1">
                      <Button variant="cta" className="w-full">בדוק את המשכנתא שלך</Button>
                    </Link>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main */}
      <main id="main-content" className={`flex-1 min-w-0 ${location.pathname === "/intake" || location.pathname === "/mortgage-check" ? "overflow-x-clip pb-28 md:pb-0" : ""}`} role="main">
        <RouteSeoHead />
        {children}
        <RouteSeoFooterContent />
      </main>
      <FloatingApplyButton blocked={mobileOpen} />

      {/* Floating widgets */}
      <FloatingWhatsApp />
      <AccessibilityWidget />

      {/* Footer */}
      <footer className={`bg-navy text-primary-foreground ${isHome ? "home-cta-footer" : ""}`} role="contentinfo">
        <div className="container py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div>
              <div className="mb-4 inline-flex items-center rounded bg-card text-card-foreground px-2 py-1">
                <BrandLogo />
              </div>
              <p className="text-sm text-primary-foreground/70 leading-relaxed">
                חוסכים לישראלים אלפי שקלים במשכנתא. ניתוח מקצועי, תמהילים חכמים, תוצאות מיידיות.
              </p>
            </div>
            <div>
              <p className="font-display font-bold mb-3">מחשבונים</p>
              <div className="space-y-2 text-sm text-primary-foreground/70">
                <Link to="/calculators/waste" className="block hover:text-primary-foreground transition-colors">מדד בזבוז משכנתא</Link>
                <Link to="/refinance-calculator" className="block hover:text-primary-foreground transition-colors">סימולטור מיחזור</Link>
                <Link to="/calculators/mix" className="block hover:text-primary-foreground transition-colors">השוואת תמהילים</Link>
                <Link to="/mortgage-calculator" className="block hover:text-primary-foreground transition-colors">מחשבון משכנתא</Link>
                <Link to="/refinance-calculator" className="block hover:text-primary-foreground transition-colors">מחשבון מחזור משכנתא</Link>
                <Link to="/mortgage-refinance" className="block hover:text-primary-foreground transition-colors">מחזור משכנתא</Link>
                <Link to="/first-mortgage" className="block hover:text-primary-foreground transition-colors">משכנתא ראשונה</Link>
                <Link to="/mortgage-tender" className="block hover:text-primary-foreground transition-colors">מכרז בנקים</Link>
              </div>
            </div>
            <div>
              <p className="font-display font-bold mb-3">החברה</p>
              <div className="space-y-2 text-sm text-primary-foreground/70">
                <Link to="/about" className="block hover:text-primary-foreground transition-colors">אודות</Link>
                <Link to="/pricing" className="block hover:text-primary-foreground transition-colors">מחירים</Link>
                <Link to="/knowledge" className="block hover:text-primary-foreground transition-colors">מרכז ידע</Link>
                <Link to="/faq" className="block hover:text-primary-foreground transition-colors">שאלות נפוצות</Link>
                <Link to="/mortgage-advisor" className="block hover:text-primary-foreground transition-colors">יועץ משכנתאות</Link>
                <Link to="/contact" className="block hover:text-primary-foreground transition-colors">צור קשר</Link>
              </div>
            </div>
            <div>
              <p className="font-display font-bold mb-3">משפטי</p>
              <div className="space-y-2 text-sm text-primary-foreground/70">
                <Link to="/terms" className="block hover:text-primary-foreground transition-colors">תנאי שימוש</Link>
                <Link to="/privacy" className="block hover:text-primary-foreground transition-colors">מדיניות פרטיות</Link>
                <Link to="/cookies" className="block hover:text-primary-foreground transition-colors">מדיניות עוגיות</Link>
                {analyticsConfigured() && <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS))} className="block hover:text-primary-foreground transition-colors">הגדרות עוגיות</button>}
                <Link to="/accessibility" className="block hover:text-primary-foreground transition-colors">הצהרת נגישות</Link>
                <Link to="/cancel" className="block hover:text-primary-foreground transition-colors">ביטול עסקה</Link>
              </div>
            </div>
          </div>
          <div className="border-t border-primary-foreground/10 mt-8 pt-6 space-y-3 text-center">
            <ServiceDisclosure className="mx-auto max-w-3xl text-primary-foreground/70" />
            <p className="text-xs text-primary-foreground/50">
              © {new Date().getFullYear()} EASY MORTE. כל הזכויות שמורות.
            </p>
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <a
                href="https://www.speedmarket.co.il"
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-2 text-xs text-primary-foreground/60 hover:text-primary-foreground transition-colors duration-300"
              >
                <span className="inline-flex items-center justify-center h-6 px-1.5 rounded-md bg-black/40 group-hover:bg-black/60 transition-colors duration-300">
                  <img
                    src={speedMarketLogo}
                    alt=""
                    style={{ mixBlendMode: "screen" }}
                    className="h-4 w-auto transition-all duration-300"
                  />
                </span>
                <span className="group-hover:tracking-wide transition-all duration-300">האתר נבנה על ידי ספיד מרקט</span>
              </a>
              <a
                href="https://www.aboutdigital.co.il"
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-2 text-xs text-primary-foreground/60 hover:text-primary-foreground transition-colors duration-300"
              >
                <span className="inline-flex items-center justify-center h-6 px-1.5 rounded-md bg-black/40 group-hover:bg-black/60 transition-colors duration-300">
                  <img
                    src={aboutDigitalLogo}
                    alt=""
                    style={{ mixBlendMode: "screen" }}
                    className="h-4 w-auto transition-all duration-300"
                  />
                </span>
                <span className="group-hover:tracking-wide transition-all duration-300">האתר מקודם בגוגל ומנועי החיפוש על ידי About Digital</span>
              </a>
            </div>
          </div>
        </div>
        <p className="container pb-6 text-center text-xs text-primary-foreground/70">
          EASY MORTE · <a href="tel:+972559961997" dir="ltr">055-996-1997</a> · <a href="mailto:info@easymorte.co.il" dir="ltr">info@easymorte.co.il</a>
        </p>
      </footer>
    </div>
  );
}
