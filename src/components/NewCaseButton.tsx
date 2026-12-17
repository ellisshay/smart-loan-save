import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

/** A new case is created only after this confirmation. */
export default function NewCaseButton({
  children,
  variant = "cta",
  size = "sm",
  className,
}: {
  children: ReactNode;
  variant?: "cta" | "outline" | "default";
  size?: "sm" | "lg" | "default";
  className?: string;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent dir="rtl" className="max-w-[calc(100%-2rem)]">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>לפתוח תיק חדש?</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              הפרטים שתמלאו יישמרו בתיק חדש. תיקים קודמים נשארים כמו שהם.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction onClick={() => navigate("/intake?new=1")}>כן, תיק חדש</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
