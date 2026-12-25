import { EXTERNAL_ADVISORS_ENABLED } from "@/lib/features";
import { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Eye, EyeOff, LogIn, UserPlus, Chrome } from "lucide-react";
import { hebrewAuthError } from "@/lib/authErrors";
import { israeliMobileError, toLocalIsraeliMobile } from "@/lib/quickCheckContact";
import { RESET_REQUESTED_MESSAGE, resetRequestError } from "@/lib/passwordReset";

type UserType = "client" | "advisor";

export default function AuthPage() {
  const navigate = useNavigate();
  const nextPath = (() => { const n = new URLSearchParams(window.location.search).get("next"); return n && n.startsWith("/") && !n.startsWith("//") ? n : null; })();
  const [searchParams] = useSearchParams();
  const [isLogin, setIsLogin] = useState(true);
  // "Forgot password": ask for the address only, then show the same message for every address.
  const [forgot, setForgot] = useState(() => searchParams.get("forgot") === "1");
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState("");
  const [userType, setUserType] = useState<UserType>(() => {
    const role = searchParams.get("role");
    if (EXTERNAL_ADVISORS_ENABLED && role === "advisor") return "advisor";
    return "client";
  });

  // Auto-switch to signup when coming from advisor CTA
  useEffect(() => {
    if (EXTERNAL_ADVISORS_ENABLED && searchParams.get("role") === "advisor") {
      setIsLogin(false);
    }
  }, [searchParams]);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [form, setForm] = useState({
    email: "",
    password: "",
    firstName: "",
    lastName: "",
    phone: "",
    company: "",
    licenseNumber: "",
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) navigate(nextPath || "/dashboard");
    });
  }, [navigate]);

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setResetError("");
    const { error } = await supabase.auth.resetPasswordForEmail(form.email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) { setResetError(resetRequestError(error.message)); return; }
    setResetSent(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password,
        });
        if (error) throw error;

        // Check if advisor
        const { data: roles } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", (await supabase.auth.getUser()).data.user?.id || "");

        const isAdvisor = EXTERNAL_ADVISORS_ENABLED && roles?.some((r) => r.role === "advisor");
        const isTeamAdvisor = roles?.some((r) => r.role === "mortgage_advisor");
        toast({ title: "התחברת בהצלחה! " });
        navigate(nextPath || (isAdvisor ? "/advisor" : isTeamAdvisor ? "/team" : "/dashboard"));
      } else {
        const invalidPhone = israeliMobileError(form.phone);
        if (invalidPhone) {
          setPhoneError(invalidPhone);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: {
              first_name: form.firstName,
              last_name: form.lastName,
              phone: toLocalIsraeliMobile(form.phone) || "",
            },
          },
        });
        if (error) throw error;

        const userId = data.user?.id;
        const localPhone = toLocalIsraeliMobile(form.phone);
        if (userId && localPhone) {
          supabase.from("profiles").update({ phone: localPhone }).eq("user_id", userId).then(() => undefined, () => undefined);
        }
        if (userId && userType === "advisor") {
          // Assign advisor role
          await supabase.from("user_roles").insert({ user_id: userId, role: "advisor" as any });
          // Create advisor profile
          await supabase.from("advisor_profiles" as any).insert({
            user_id: userId,
            company: form.company,
            license_number: form.licenseNumber,
          });
        }

        if (!data.session) {
          toast({ title: "נרשמת בהצלחה!", description: `שלחנו מייל אימות אל ${form.email}. יש ללחוץ על הקישור במייל ואז להתחבר (בדוק גם בספאם).` });
          setIsLogin(true);
          return;
        }
        toast({ title: "נרשמת בהצלחה! " });
        navigate(userType === "advisor" ? "/advisor" : nextPath || "/dashboard");
      }
    } catch (error: any) {
      toast({
        title: "שגיאה",
        description: hebrewAuthError(error.message),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div
        className="w-full max-w-md pb-24 md:pb-0"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="text-center mb-8">
          <Link to="/" className="inline-block">
            <div className="w-14 h-14 rounded-xl bg-gold-gradient flex items-center justify-center mx-auto mb-3">
              <span className="font-display font-black text-accent-foreground text-xl">EM</span>
            </div>
          </Link>
          <h1 className="font-display text-2xl font-black text-foreground">
            {forgot ? "שחזור סיסמה" : isLogin ? "התחברות" : "הרשמה"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {forgot ? "נשלח קישור לבחירת סיסמה חדשה" : isLogin ? "היכנס לחשבון שלך" : "צור חשבון חדש"}
          </p>
        </div>

        {forgot && (
          <form onSubmit={requestReset} className="bg-card rounded-2xl p-6 shadow-card border border-border space-y-4" noValidate={resetSent}>
            {resetSent ? (
              <div role="status" className="space-y-3">
                <h2 className="font-display text-lg font-bold text-foreground">בדקו את תיבת המייל</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">{RESET_REQUESTED_MESSAGE}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">נרשמתם עם Google? אין לחשבון סיסמה נפרדת, והכניסה היא בכפתור „התחבר עם Google”.</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground leading-relaxed">הזינו את כתובת המייל של החשבון. התיק והפרטים שמילאתם נשארים שמורים.</p>
                <div>
                  <Label htmlFor="reset-email">אימייל</Label>
                  <Input id="reset-email" type="email" autoComplete="email" value={form.email} onChange={(e) => { updateField("email", e.target.value); setResetError(""); }} required placeholder="example@email.com" dir="ltr" />
                </div>
                {resetError && <p role="alert" className="text-sm text-destructive">{resetError}</p>}
                <Button type="submit" variant="cta" className="w-full" size="lg" disabled={loading}>
                  {loading ? "שולחים..." : "שליחת קישור לשחזור"}
                </Button>
              </>
            )}
            <div className="text-center pt-1">
              <button type="button" onClick={() => { setForgot(false); setResetSent(false); setResetError(""); setIsLogin(true); }} className="text-sm text-gold font-semibold hover:underline">
                חזרה להתחברות
              </button>
            </div>
          </form>
        )}

        {!forgot && <form onSubmit={handleSubmit} className="bg-card rounded-2xl p-6 shadow-card border border-border space-y-4">
          {/* Tab switcher for signup */}
          {!isLogin && EXTERNAL_ADVISORS_ENABLED && (
            <div className="flex rounded-xl bg-muted p-1 mb-2">
              <button
                type="button"
                onClick={() => setUserType("client")}
                className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                  userType === "client"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                לקוח
              </button>
              <button
                type="button"
                onClick={() => setUserType("advisor")}
                className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                  userType === "advisor"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                יועץ משכנתאות
              </button>
            </div>
          )}

          {!isLogin && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="firstName">שם פרטי</Label>
                  <Input id="firstName" value={form.firstName} onChange={(e) => updateField("firstName", e.target.value)} required placeholder="דני" />
                </div>
                <div>
                  <Label htmlFor="lastName">שם משפחה</Label>
                  <Input id="lastName" value={form.lastName} onChange={(e) => updateField("lastName", e.target.value)} required placeholder="כהן" />
                </div>
              </div>
              <div>
                <Label htmlFor="phone">טלפון</Label>
                <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={(e) => { updateField("phone", e.target.value); setPhoneError(""); }} placeholder="0501234567" dir="ltr" aria-invalid={!!phoneError} />
                {phoneError && <p className="text-xs text-destructive mt-1" role="alert">{phoneError}</p>}
              </div>
              {userType === "advisor" && (
                <>
                  <div>
                    <Label htmlFor="company">שם חברה</Label>
                    <Input id="company" value={form.company} onChange={(e) => updateField("company", e.target.value)} placeholder="שם החברה שלך" />
                  </div>
                  <div>
                    <Label htmlFor="licenseNumber">מספר רישיון</Label>
                    <Input id="licenseNumber" value={form.licenseNumber} onChange={(e) => updateField("licenseNumber", e.target.value)} required placeholder="מספר רישיון בנק ישראל" dir="ltr" />
                  </div>
                </>
              )}
            </>
          )}

          <div>
            <Label htmlFor="email">אימייל</Label>
            <Input id="email" type="email" value={form.email} onChange={(e) => updateField("email", e.target.value)} required placeholder="example@email.com" dir="ltr" />
          </div>

          <div>
            <Label htmlFor="password">סיסמה</Label>
            <div className="relative">
              <Input id="password" type={showPassword ? "text" : "password"} value={form.password} onChange={(e) => updateField("password", e.target.value)} required minLength={6} placeholder="לפחות 6 תווים" dir="ltr" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {isLogin && (
              <div className="mt-2 text-left">
                <button type="button" onClick={() => setForgot(true)} className="text-sm text-gold font-semibold hover:underline">שכחתי סיסמה</button>
              </div>
            )}
          </div>

          <Button type="submit" variant="cta" className="w-full" size="lg" disabled={loading}>
            {loading ? <span className="animate-pulse">מעבד...</span> : isLogin ? (<><LogIn size={18} />התחבר</>) : (<><UserPlus size={18} />הירשם {userType === "advisor" ? "כיועץ" : ""}</>)}
          </Button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs"><span className="bg-card px-3 text-muted-foreground">או</span></div>
          </div>

          <Button
            type="button" variant="outline" className="w-full" size="lg" disabled={googleLoading}
            onClick={async () => {
              setGoogleLoading(true);
              const { error } = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + (nextPath ? "/auth?next=" + encodeURIComponent(nextPath) : "") });
              if (error) { toast({ title: "שגיאה בהתחברות Google", variant: "destructive" }); setGoogleLoading(false); }
            }}
          >
            <Chrome size={18} />
            {googleLoading ? "מתחבר..." : "התחבר עם Google"}
          </Button>

          <div className="text-center pt-2">
            <button type="button" onClick={() => setIsLogin(!isLogin)} className="text-sm text-gold font-semibold hover:underline">
              {isLogin ? "אין לך חשבון? הירשם כאן" : "כבר יש לך חשבון? התחבר"}
            </button>
          </div>
        </form>}
      </motion.div>
    </div>
  );
}
