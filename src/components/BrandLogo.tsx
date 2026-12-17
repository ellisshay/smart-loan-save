import logo from "@/assets/easy-morte-logo-concept-a.png";

/** The same identity is used in every site header and workspace. */
export default function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0 max-w-full" dir="rtl">
      <img
        src={logo}
        alt=""
        width={40}
        height={40}
        className="h-8 w-8 sm:h-10 sm:w-10 shrink-0 object-contain"
      />
      <span className="flex min-w-0 flex-col items-start leading-tight">
        <span className="font-display font-extrabold text-sm sm:text-lg truncate max-w-full" dir="ltr">EASY MORTE</span>
        {!compact && <span className="font-body text-[10px] font-medium opacity-70 truncate max-w-full">לוקחים משכנתא בקלות</span>}
      </span>
    </span>
  );
}