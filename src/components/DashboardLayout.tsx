import { Gavel, Check, ListChecks, type LucideIcon } from "lucide-react";
import { EXTERNAL_ADVISORS_ENABLED } from "@/lib/features";
import { DashboardCaseProvider, useDashboardCase } from "@/hooks/useDashboardCase";
import { completedIntakeSteps } from "@/lib/intakeCompletion";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard, User, Home as HomeIcon, DollarSign, FileText,
  CreditCard, Shield, Upload, LogOut, ArrowLeft, CreditCard as PayIcon, Gift
} from "lucide-react";
import Layout from "@/components/Layout";
import AuthGuard from "@/components/AuthGuard";
import ExitIntentModal from "@/components/ExitIntentModal";
import AIMortgageChat from "@/components/AIMortgageChat";
import ConsentGate from "@/components/privacy/ConsentGate";

type SideLink = { label: string; href: string; icon: LucideIcon };

/** Client-area sidebar. Advisor-marketplace entries stay behind EXTERNAL_ADVISORS_ENABLED. */
export const sideLinks: SideLink[] = [
  { label: "סקירה כללית", href: "/dashboard", icon: LayoutDashboard },
  { label: "פרטים אישיים", href: "/dashboard/personal", icon: User },
  { label: "נכס ועסקה", href: "/dashboard/property", icon: HomeIcon },
  { label: "הכנסות", href: "/dashboard/income", icon: DollarSign },
  { label: "התחייבויות", href: "/dashboard/liabilities", icon: CreditCard },
  { label: "משכנתא מבוקשת", href: "/dashboard/mortgage", icon: FileText },
  { label: "הצהרות", href: "/dashboard/declarations", icon: Shield },
  { label: "מסמכים", href: "/dashboard/documents", icon: Upload },
  { label: "תשלום", href: "/dashboard/payment", icon: PayIcon },
  ...(EXTERNAL_ADVISORS_ENABLED ? [{ label: "הצעות", href: "/dashboard/offers", icon: Gift }] : []),
  { label: "מכרז המשכנתא שלי", href: "/dashboard/tender", icon: Gavel },
  { label: "התקדמות התיק", href: "/dashboard/status", icon: ListChecks },
  { label: "הפרטיות שלי", href: "/dashboard/privacy", icon: Shield },
];

export default function DashboardLayout() {
  return <AuthGuard><DashboardCaseProvider><DashboardWorkspace /></DashboardCaseProvider></AuthGuard>;
}

function DashboardWorkspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const [userName, setUserName] = useState("");
  const [lastLogin, setLastLogin] = useState("");
  const { caseId, caseType, intakeData, paymentSucceeded, settledDocTypes, staffMode } = useDashboardCase();
  const completed = completedIntakeSteps(intakeData, caseType, settledDocTypes);
  const progress = Math.round(completed.length / 10 * 100);
  const stepKeys: Record<string, string> = {
    personal: "personal", property: caseType === "refi" ? "refi_property" : "property",
    income: "income", liabilities: "liabilities", mortgage: caseType === "refi" ? "current_mortgage" : "mortgage_request",
    declarations: "declarations", documents: "documents",
  };
  const isDone = (href: string) => href.endsWith("/payment") ? paymentSucceeded : completed.includes(stepKeys[href.split("/").pop() || ""]);
  const caseLink = (href: string) => caseId ? `${href}${href.includes("?") ? "&" : "?"}caseId=${caseId}` : href;

  const links = [...sideLinks];
  links[2] = { ...links[2], label: caseType === "refi" ? "נכס נוכחי" : "נכס ועסקה" };
  links[5] = { ...links[5], label: caseType === "refi" ? "משכנתא קיימת" : "משכנתא מבוקשת" };
  const extra = caseType === "refi"
    ? [{ label: "מטרת מיחזור", href: "/intake?step=refi_goal", icon: FileText }, { label: "העדפות תמהיל", href: "/intake?step=refi_preferences", icon: Shield }]
    : [{ label: "הון עצמי", href: "/intake?step=equity", icon: DollarSign }, { label: "העדפות תמהיל", href: "/intake?step=preferences", icon: Shield }];
  links.splice(6, 0, ...extra, { label: "אישורים", href: "/intake?step=consent", icon: Shield });
  const linkDone = (href: string) => href.startsWith("/intake?") ? completed.includes(new URLSearchParams(href.split("?")[1]).get("step") || "") : isDone(href);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const meta = (user.user_metadata ?? {}) as Record<string, any>;
        supabase.from("profiles").select("first_name, last_name").eq("user_id", user.id).maybeSingle()
          .then(({ data }) => {
            const first =
              data?.first_name?.trim() ||
              meta.first_name ||
              (typeof meta.full_name === "string" ? meta.full_name.split(" ")[0] : "") ||
              (user.email ? user.email.split("@")[0] : "");
            setUserName(first || "");
          });
        if (user.last_sign_in_at) {
          setLastLogin(new Date(user.last_sign_in_at).toLocaleString("he-IL", {
            day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
          }));
        }
      }
    });
  }, [location.pathname]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  // Only short form steps get the "90 seconds" banner (not tender, progress, documents or privacy screens).
  const isDashboardStep = ["personal", "property", "income", "liabilities", "mortgage", "declarations"].some((k) => location.pathname === `/dashboard/${k}`);

  return (
    <AuthGuard>
      <Layout>
      <div className="bg-background flex flex-col">
        <div className="border-b border-border bg-card/60">
          <div className="container flex items-center justify-between gap-3 min-h-11 py-1.5">
            <div className="min-w-0">
              <span className="text-sm font-medium text-foreground block truncate">{userName ? `שלום ${userName}` : "האזור האישי"}</span>
              {lastLogin && <span className="text-[11px] text-muted-foreground block truncate">כניסה אחרונה: {lastLogin}</span>}
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="h-8 text-xs gap-1 shrink-0"><LogOut className="h-3.5 w-3.5" />התנתקות</Button>
          </div>
        </div>
        <div className="flex flex-col md:flex-row flex-1">
          {/* Sidebar */}
          <aside className="hidden md:flex flex-col w-52 border-l border-border bg-card/50 py-4 px-2 gap-0.5">
            {links.map((link) => {
              const active = location.pathname === link.href;
              return (
                <Link key={link.href} to={caseLink(link.href)} aria-current={active ? "step" : undefined}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}>
                  <link.icon size={14} />
                  <span className="flex-1">{link.label}</span>
                  {linkDone(link.href) && <span className="flex items-center gap-0.5 text-success text-[10px] shrink-0"><Check size={13} />הושלם</span>}
                  {active && !linkDone(link.href) && <span className="text-primary text-[10px] shrink-0">כאן</span>}
                </Link>
              );
            })}
          </aside>

          {/* Mobile nav */}
          <div className="md:hidden bg-card/80 backdrop-blur-xl border-b border-border overflow-x-auto scrollbar-hide">
            <div className="flex gap-0.5 p-1.5">
              {links.map((link) => {
                const active = location.pathname === link.href;
                return (
                  <Link key={link.href} to={caseLink(link.href)} aria-current={active ? "step" : undefined}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-medium whitespace-nowrap transition-colors ${
                      active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
                    }`}>
                    <link.icon size={12} />
                    {link.label}
                    {linkDone(link.href) && <span className="flex items-center gap-0.5 text-success"><Check size={12} />הושלם</span>}
                    {active && !linkDone(link.href) && <span className="text-primary">כאן</span>}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Content */}
          <main className="flex-1 py-6 px-4 md:px-8 max-w-4xl mx-auto w-full min-w-0 pb-28 md:pb-6">
            {/* Micro-commitment banner on step pages */}
            {isDashboardStep && location.pathname !== "/dashboard/payment" && (
              <div className="mb-4 text-xs text-muted-foreground flex items-center gap-1.5 bg-muted/30 rounded-lg px-3 py-2">
                תוך 90 שניות מסיימים את השלב הזה
              </div>
            )}
            {staffMode && (
              <div role="status" className="mb-4 rounded-lg border border-primary/40 bg-primary/10 px-4 py-2 text-sm text-foreground">
                מצב מנהל: אתה ממלא את התיק של הלקוח. כל שינוי נשמר אוטומטית בתיק שלו.
              </div>
            )}
            {staffMode || location.pathname === "/dashboard/privacy" ? <Outlet /> : <ConsentGate><Outlet /></ConsentGate>}
          </main>
        </div>

        {/* Exit intent modal */}
        <ExitIntentModal progress={progress} enabled={progress > 0 && progress < 85} />
        <AIMortgageChat />
      </div>
      </Layout>
    </AuthGuard>
  );
}
