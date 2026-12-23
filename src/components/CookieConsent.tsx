import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { analyticsConfigured, loadAnalytics, OPEN_COOKIE_SETTINGS, readCookieChoice, saveCookieChoice, trackPageView, trackingAllowedOn } from "@/lib/analytics";

/**
 * Asks before any measurement cookie. Shown only when a GA4 or Google Ads ID is configured.
 * Both choices are equally easy; nothing is ticked or loaded in advance.
 */
export default function CookieConsent() {
  const { pathname } = useLocation();
  const configured = analyticsConfigured();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!configured) return;
    if (readCookieChoice() === null && trackingAllowedOn(pathname)) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_COOKIE_SETTINGS, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS, reopen);
    // Only on first mount; route changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  useEffect(() => {
    if (configured && loadAnalytics()) trackPageView(pathname);
  }, [configured, pathname]);

  if (!configured || !open) return null;

  const choose = (choice: "granted" | "denied") => {
    saveCookieChoice(choice);
    setOpen(false);
    if (choice === "granted" && loadAnalytics()) trackPageView(pathname);
    if (choice === "denied" && readCookieChoice() === "denied" && (window as { gtag?: unknown }).gtag) window.location.reload();
  };

  return (
    <div role="dialog" aria-modal="false" aria-labelledby="cookie-title" dir="rtl"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card p-4 shadow-lg md:inset-x-auto md:bottom-4 md:left-4 md:max-w-md md:rounded-2xl md:border">
      <h2 id="cookie-title" className="font-bold text-foreground">עוגיות מדידה</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        נשמח להשתמש ב-Google Analytics וב-Google Ads כדי להבין איך משתמשים באתר ואילו מודעות עובדות.
        לא נשלחים שם, טלפון, מייל, מספר זהות, סכומים מהשאלון או מספר תיק. בלי אישור לא נטען דבר.{" "}
        <Link to="/cookies" className="text-primary underline">מדיניות עוגיות</Link>
      </p>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={() => choose("denied")}>לא מאשר/ת</Button>
        <Button variant="outline" className="flex-1" onClick={() => choose("granted")}>מאשר/ת</Button>
      </div>
    </div>
  );
}
