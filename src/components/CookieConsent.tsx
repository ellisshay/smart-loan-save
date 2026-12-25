import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { needsAnswer, readChoice, saveChoices, type Choice, type Purpose } from "@/lib/consent";
import { analyticsConfig, consentPurposes } from "@/lib/analytics";

const OPEN_EVENT = "open-cookie-settings";
/** Pages the banner links to: there it must not block reading. */
const POLICY_ROUTES = ["/cookies", "/privacy"];

/** Opens the cookie settings from any page (footer link, cookie policy page). */
export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function browserRefuses() {
  return typeof navigator !== "undefined" && (navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

export default function CookieConsent() {
  const { pathname } = useLocation();
  const [required, setRequired] = useState(false);
  const [view, setView] = useState<"banner" | "settings" | null>(null);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const gpc = browserRefuses();
  // Google's tools are named, and advertising is asked about, only when the Tag Manager container is configured.
  const config = analyticsConfig();
  const purposes: Purpose[] = consentPurposes(config);
  const asksAds = purposes.includes("advertising");
  const purposesKey = purposes.join(",");

  useEffect(() => {
    let live = true;
    void needsAnswer(purposesKey.split(",") as Purpose[]).then((needed) => {
      if (!live || !needed) return;
      setRequired(true);
      setView((v) => v ?? "banner");
    });
    const open = () => {
      setAnalytics(readChoice("analytics") === "granted");
      setAdvertising(readChoice("advertising") === "granted");
      setView("settings");
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => { live = false; window.removeEventListener(OPEN_EVENT, open); };
  }, [purposesKey]);

  const plain = required && view !== null && POLICY_ROUTES.includes(pathname);

  // The plain panel never covers the end of the policy: the page is padded by the panel's height.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!plain || !el) return;
    const pad = () => { document.body.style.paddingBottom = `${el.offsetHeight}px`; };
    pad();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(pad);
    observer?.observe(el);
    return () => { observer?.disconnect(); document.body.style.paddingBottom = ""; };
  }, [plain, view]);

  if (view === null) return null;

  const close = (choices: Partial<Record<Purpose, Choice>>) => {
    saveChoices(choices);
    setRequired(false);
    setView(null);
  };
  /** "Accept all" / "Reject all": the same answer for every purpose asked about. */
  const finish = (choice: Choice) => close(Object.fromEntries(purposes.map((p) => [p, choice])));
  const saveSettings = () => {
    const pick = (on: boolean): Choice => (!gpc && on ? "granted" : "denied");
    close(asksAds ? { analytics: pick(analytics), advertising: pick(advertising) } : { analytics: pick(analytics) });
  };
  const openSettings = () => {
    setAnalytics(readChoice("analytics") === "granted");
    setAdvertising(readChoice("advertising") === "granted");
    setView("settings");
  };
  const google = config.gtmId ? "את כלי המדידה והפרסום של Google (Google Analytics ו-Google Ads, דרך Google Tag Manager)" : "";

  const Title = plain ? "h2" : AlertDialog.Title;
  const titleId = plain ? { id: "cookie-consent-title" } : {};
  const Description = plain ? "p" : AlertDialog.Description;

  const body = view === "banner" ? (
    <>
      <Title {...titleId} className="font-display text-xl font-bold text-foreground">עוגיות ופרטיות באתר</Title>
      <Description className="mt-2 text-sm leading-relaxed text-foreground">
        אנחנו סופרים ביקורים בלי לזהות אתכם. אם תאשרו, נמדוד גם לחיצות ונשמור בדפדפן מאיזה עמוד הגעתם אלינו. זה עוזר לנו לשפר את האתר.
        {google && ` עם אישור נפעיל גם ${google}, בלי לשלוח אליהם שם, טלפון, מייל, מספר זהות, סכומים או מספר תיק.`}
      </Description>
      <p className="mt-2 text-sm text-muted-foreground">
        פירוט מלא: <Link to="/cookies" className="text-primary underline">מדיניות עוגיות</Link>
        {" · "}
        <Link to="/privacy" className="text-primary underline">מדיניות פרטיות</Link>
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button type="button" variant="outline" className="w-full border-primary font-bold text-foreground" onClick={() => finish("denied")}>דחיית הכול</Button>
        <Button type="button" variant="outline" className="w-full border-primary font-bold text-foreground" onClick={() => finish("granted")}>אישור הכול</Button>
      </div>
      <div className="mt-2 text-center">
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={openSettings}>הגדרות עוגיות</Button>
      </div>
    </>
  ) : (
    <>
      <Title {...titleId} className="font-display text-xl font-bold text-foreground">הגדרות עוגיות</Title>
      <Description className="mt-2 text-sm leading-relaxed text-muted-foreground">
        בחרו מה לאפשר. אפשר לשנות את הבחירה בכל עת מהקישור „הגדרות עוגיות” בתחתית כל עמוד.
      </Description>
      <ul className="mt-4 space-y-3">
        <li className="rounded-xl border border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-bold text-foreground">הכרחיות</span>
            <span className="text-xs font-medium text-muted-foreground">פעילות תמיד</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">נדרשות לתפעול האתר, להתחברות ולשמירת ההתקדמות שלכם.</p>
        </li>
        <li className="rounded-xl border border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="cookie-analytics" className="font-bold text-foreground">
              {config.gtmId ? "מדידה, באמצעות Lovable, מערכת האתר ו-Google Analytics" : "מדידה, באמצעות Lovable ומערכת האתר"}
            </label>
            <Switch id="cookie-analytics" dir="ltr" checked={!gpc && analytics} disabled={gpc} onCheckedChange={setAnalytics} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            מדידת לחיצות ושמירת עמוד הכניסה לאתר. גם ללא אישור אנחנו סופרים ביקורים בלי לזהות אתכם.
            {config.gtmId && " Google Analytics נטען רק עם אישור, דרך Google Tag Manager, ושומר עוגיות מדידה של Google."}
          </p>
          {gpc && (
            <p className="mt-2 text-sm text-foreground">הדפדפן שלכם שולח אות פרטיות (Global Privacy Control), ולכן המדידה כבויה.</p>
          )}
        </li>
        {asksAds && (
          <li className="rounded-xl border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="cookie-advertising" className="font-bold text-foreground">פרסום, באמצעות Google Ads</label>
              <Switch id="cookie-advertising" dir="ltr" checked={!gpc && advertising} disabled={gpc} onCheckedChange={setAdvertising} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              מדידה אם הגעתם מפרסומת שלנו והשארתם פרטים או שילמתם. לא משמש להתאמת פרסומות אישית.
            </p>
          </li>
        )}
      </ul>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="button" className="flex-1" onClick={saveSettings}>שמירת הבחירה</Button>
        {required ? (
          <Button type="button" variant="outline" onClick={() => setView("banner")}>חזרה</Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => setView(null)}>ביטול</Button>
        )}
      </div>
    </>
  );

  if (plain) {
    return (
      <div
        ref={panel}
        role="region"
        aria-labelledby="cookie-consent-title"
        dir="rtl"
        data-floating-cta-blocker
        className="fixed inset-x-0 bottom-0 z-[90] max-h-[70vh] overflow-y-auto border-t border-border bg-card p-5 shadow-2xl"
      >
        <div className="mx-auto max-w-2xl">{body}</div>
      </div>
    );
  }

  return (
    <AlertDialog.Root open onOpenChange={(open) => { if (!open && !required) setView(null); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[90] bg-black/60" />
        <AlertDialog.Content
          dir="rtl"
          data-floating-cta-blocker
          onEscapeKeyDown={(event) => { if (required) event.preventDefault(); }}
          className="fixed left-1/2 top-1/2 z-[90] max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-6 text-right shadow-2xl"
        >
          {body}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
