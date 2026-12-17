import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Shield, FileText, Lock } from "lucide-react";
import SignaturePad from "./SignaturePad";
import { useDebouncedStepSave } from "./IntakeAutosave";

interface Props {
  onNext: (data: { fullName: string; date: string; signature: string; signedAt: string; termsAccepted: true; privacyAccepted: true; dataUsageAccepted: true }) => void;
  onBack: () => void;
  defaultValues?: { fullName?: string; date?: string; signature?: string; signedAt?: string; termsAccepted?: boolean; privacyAccepted?: boolean; dataUsageAccepted?: boolean };
}

export default function StepConsent({ onNext, onBack, defaultValues = {} }: Props) {
  const [termsAccepted, setTermsAccepted] = useState(defaultValues.termsAccepted === true);
  const [privacyAccepted, setPrivacyAccepted] = useState(defaultValues.privacyAccepted === true);
  const [dataUsageAccepted, setDataUsageAccepted] = useState(defaultValues.dataUsageAccepted === true);
  const [fullName, setFullName] = useState(defaultValues.fullName || "");
  const [signature, setSignature] = useState<string | null>(defaultValues.signature || null);
  const [date] = useState(defaultValues.date || new Date().toLocaleDateString("he-IL"));

  useDebouncedStepSave("consent", { fullName, date, signature, termsAccepted, privacyAccepted, dataUsageAccepted });

  const allAccepted = termsAccepted && privacyAccepted && dataUsageAccepted && fullName.length >= 2 && !!signature;

  return (
    <motion.div className="space-y-6" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
      <div>
        <h2 className="font-display text-xl font-bold text-foreground">הצהרות ואישורים</h2>
        <p className="text-sm text-muted-foreground">אנא אשר את התנאים הבאים לפני הגשת התיק</p>
      </div>

      <div className="space-y-4">
        <ConsentItem
          icon={FileText}
          checked={termsAccepted}
          onCheckedChange={setTermsAccepted}
          title="תקנון ותנאי שימוש"
          description="אני מאשר/ת שקראתי והבנתי את תקנון ותנאי השימוש של EASY MORTE."
          link="/terms"
        />
        <ConsentItem
          icon={Lock}
          checked={privacyAccepted}
          onCheckedChange={setPrivacyAccepted}
          title="מדיניות פרטיות"
          description="אני מאשר/ת שקראתי את מדיניות הפרטיות ומסכים/ה לתנאיה."
          link="/privacy"
        />
        <ConsentItem
          icon={Shield}
          checked={dataUsageAccepted}
          onCheckedChange={setDataUsageAccepted}
          title="שימוש בנתונים"
          description="אני מאשר/ת שימוש בנתוני לצורך הכנת תמהילים, הפקת דוח, והעברה לגורמי תפעול ולבנקים לפי צורך."
        />
      </div>

      {/* Digital signature */}
      <div className="bg-card rounded-xl p-6 border border-border space-y-4">
        <h3 className="font-display font-bold text-foreground flex items-center gap-2">
          <Shield size={18} className="text-gold" />
          חתימה דיגיטלית
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-sm font-medium text-foreground mb-1.5 block">שם מלא *</Label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="הקלד שם מלא"
            />
          </div>
          <div>
            <Label className="text-sm font-medium text-foreground mb-1.5 block">תאריך</Label>
            <Input value={date} disabled className="bg-muted" />
          </div>
        </div>
        <div>
          <Label className="text-sm font-medium text-foreground mb-1.5 block">חתימה *</Label>
          <SignaturePad initialValue={defaultValues.signature} onChange={setSignature} />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground bg-muted/50 rounded-lg p-3">
          בחתימתי לעיל אני מצהיר/ה כי כל הפרטים והמסמכים שמסרתי נכונים, מלאים ומעודכנים, וכי ידוע לי שהם ישמשו לבחינת תיק המשכנתא ולהגשתו לגופים מממנים. אני מסכים/ה שחתימה אלקטרונית זו תהווה חתימה מחייבת בהתאם לחוק חתימה אלקטרונית, התשס"א-2001, ותהיה בעלת תוקף זהה לחתימה בכתב יד. החתימה, התאריך והשעה יישמרו בתיק לצורך תיעוד.
        </p>
      </div>

      <div className="intake-actions flex gap-3 pt-4">
        <Button type="button" variant="outline" size="lg" onClick={onBack}>← חזרה</Button>
        <Button
          type="button"
          variant="cta"
          size="lg"
          disabled={!allAccepted}
          onClick={() => { if (!signature) return; onNext({
            fullName,
            date,
            signature,
            signedAt: signature === defaultValues.signature && defaultValues.signedAt ? defaultValues.signedAt : new Date().toISOString(),
            termsAccepted: true,
            privacyAccepted: true,
            dataUsageAccepted: true,
          }); }}
        >
          שמור והמשך ←
        </Button>
      </div>
    </motion.div>
  );
}

function ConsentItem({
  icon: Icon,
  checked,
  onCheckedChange,
  title,
  description,
  link,
}: {
  icon: React.ElementType;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  title: string;
  description: string;
  link?: string;
}) {
  return (
    <div className={`flex items-start gap-4 p-4 rounded-xl border transition-colors ${
      checked ? "bg-success/5 border-success/20" : "bg-card border-border"
    }`}>
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className="mt-1"
      />
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <Icon size={16} className="text-gold" />
          <span className="font-semibold text-sm text-foreground">{title}</span>
          {link && (
            <a href={link} target="_blank" rel="noopener" className="text-xs text-gold hover:underline">
              קרא עוד
            </a>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-1">{description}</p>
      </div>
    </div>
  );
}
