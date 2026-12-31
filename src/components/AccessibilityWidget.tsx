import { useState, useEffect, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Accessibility, X, Type, Moon, Contrast, MousePointer, Link2, ZoomIn, RotateCcw, Palette, PauseCircle, AlignJustify, Focus } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { isCrowdedFormRoute } from "@/lib/formRoutes";

interface A11ySettings {
  fontSize: number; // index into FONT_SIZES
  highContrast: boolean;
  grayscale: boolean;
  darkMode: boolean;
  highlightLinks: boolean;
  focusOutline: boolean;
  textSpacing: boolean;
  readableFont: boolean;
  bigCursor: boolean;
  stopAnimations: boolean;
}

const defaultSettings: A11ySettings = {
  fontSize: 0,
  highContrast: false,
  grayscale: false,
  darkMode: false,
  highlightLinks: false,
  focusOutline: false,
  textSpacing: false,
  readableFont: false,
  bigCursor: false,
  stopAnimations: false,
};

const FONT_SIZES = ["100%", "115%", "130%", "150%"];
const FONT_LABELS = ["רגיל", "גדול", "גדול מאוד", "הגדול ביותר"];

/** Setting -> class on <html>. On the root element a filter does not displace fixed controls. */
const CLASSES: Partial<Record<keyof A11ySettings, string>> = {
  highContrast: "a11y-high-contrast",
  grayscale: "a11y-grayscale",
  highlightLinks: "a11y-highlight-links",
  focusOutline: "a11y-focus",
  textSpacing: "a11y-text-spacing",
  readableFont: "a11y-readable-font",
  bigCursor: "a11y-big-cursor",
  stopAnimations: "a11y-stop-animations",
};

function fieldIsFocused() {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  return !!el.closest("input, textarea, select, iframe");
}

function loadSettings(): A11ySettings {
  try {
    const saved = JSON.parse(localStorage.getItem("a11y-settings") || "null");
    return saved && typeof saved === "object" ? { ...defaultSettings, ...saved } : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

export default function AccessibilityWidget() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [hideOnMobile, setHideOnMobile] = useState(false);
  const [settings, setSettings] = useState<A11ySettings>(loadSettings);
  const darkByWidget = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = settings.fontSize > 0 ? FONT_SIZES[settings.fontSize] ?? "" : "";
    for (const [key, cls] of Object.entries(CLASSES)) {
      root.classList.toggle(cls, settings[key as keyof A11ySettings] === true);
    }
    // The site's own light/dark switch owns the theme; the widget only undoes what it turned on.
    if (settings.darkMode) {
      root.classList.add("dark");
      darkByWidget.current = true;
    } else if (darkByWidget.current) {
      root.classList.remove("dark");
      darkByWidget.current = false;
    }
    try { localStorage.setItem("a11y-settings", JSON.stringify(settings)); } catch { /* storage blocked */ }
  }, [settings]);

  useEffect(() => {
    const sync = () => {
      const narrow = window.matchMedia("(max-width: 767px)").matches;
      setHideOnMobile(narrow && fieldIsFocused());
    };
    const onBlur = () => window.setTimeout(sync, 0);
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", onBlur);
    };
  }, []);

  const toggle = (key: keyof A11ySettings) => {
    setSettings((prev) =>
      key === "fontSize" ? { ...prev, fontSize: (prev.fontSize + 1) % FONT_SIZES.length } : { ...prev, [key]: !prev[key] },
    );
  };

  const buttons: { key: keyof A11ySettings; label: string; icon: typeof Type; desc?: string }[] = [
    { key: "fontSize", label: "הגדלת טקסט", icon: Type, desc: FONT_LABELS[settings.fontSize] },
    { key: "highContrast", label: "ניגודיות גבוהה", icon: Contrast },
    { key: "grayscale", label: "גווני אפור", icon: Palette },
    { key: "darkMode", label: "מצב כהה", icon: Moon },
    { key: "highlightLinks", label: "הדגשת קישורים", icon: Link2 },
    { key: "focusOutline", label: "הדגשת מיקוד המקלדת", icon: Focus },
    { key: "textSpacing", label: "ריווח טקסט", icon: AlignJustify },
    { key: "readableFont", label: "גופן קריא", icon: ZoomIn },
    { key: "bigCursor", label: "סמן גדול", icon: MousePointer },
    { key: "stopAnimations", label: "עצירת אנימציות ותוכן נע", icon: PauseCircle },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="תפריט נגישות"
          className={`fixed z-[60] rounded-full bg-primary text-primary-foreground items-center justify-center shadow-lg hover:scale-110 transition-transform duration-200 hover:shadow-xl md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:left-3 md:flex md:h-11 md:w-11 ${
            hideOnMobile ? "hidden md:flex" : "flex"
          } ${isCrowdedFormRoute(pathname) ? "top-[4.25rem] left-[4.5rem] h-8 w-8" : "left-2 h-8 w-8"}`}
          style={isCrowdedFormRoute(pathname) ? undefined : { bottom: "calc(6rem + var(--cookie-banner-offset, 0px))" }}
        >
          <Accessibility size={16} className="md:hidden" aria-hidden="true" />
          <Accessibility size={22} className="hidden md:block" aria-hidden="true" />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40 z-[70]" />
        <Dialog.Content
          dir="rtl"
          aria-describedby={undefined}
          data-floating-cta-blocker
          className="fixed bottom-0 left-0 right-0 md:bottom-auto md:left-6 md:right-auto md:top-1/2 md:-translate-y-1/2 md:w-80 z-[70] bg-card rounded-t-2xl md:rounded-2xl shadow-2xl border border-border max-h-[80vh] overflow-y-auto"
        >
          <div className="p-5">
            <div className="flex items-center justify-between mb-5">
              <Dialog.Title className="font-display font-bold text-lg text-foreground flex items-center gap-2">
                <Accessibility size={20} className="text-primary" aria-hidden="true" />
                הגדרות נגישות
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="סגור תפריט נגישות" className="p-2 rounded-lg hover:bg-muted transition-colors">
                  <X size={20} className="text-muted-foreground" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="space-y-2">
              {buttons.map((btn) => {
                const active = btn.key === "fontSize" ? settings.fontSize > 0 : settings[btn.key] === true;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => toggle(btn.key)}
                    aria-pressed={btn.key === "fontSize" ? undefined : active}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl text-right transition-colors ${
                      active
                        ? "bg-primary/10 border border-primary/20 text-primary"
                        : "bg-muted/50 border border-transparent text-foreground hover:bg-muted"
                    }`}
                  >
                    <btn.icon size={20} aria-hidden="true" />
                    <div className="flex-1">
                      <div className="font-medium text-sm">{btn.label}</div>
                      {btn.desc && <div className="text-xs text-muted-foreground" aria-live="polite">{btn.desc}</div>}
                    </div>
                    <div
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        active ? "border-primary bg-primary" : "border-muted-foreground/30"
                      }`}
                    >
                      {active && <div className="w-2 h-2 rounded-full bg-primary-foreground" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSettings(defaultSettings)}
              className="w-full mt-4 flex items-center justify-center gap-2 p-3 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors text-sm"
            >
              <RotateCcw size={16} aria-hidden="true" />
              איפוס הגדרות
            </button>

            <div className="mt-4 pt-4 border-t border-border">
              <Link to="/accessibility" onClick={() => setOpen(false)} className="text-sm text-primary hover:underline">
                הצהרת נגישות מלאה ←
              </Link>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
