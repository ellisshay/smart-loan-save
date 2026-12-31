import { SERVICE_DISCLOSURE } from "@/data/serviceDisclosure";

/** The approved service disclosure. Renders nothing until the approved text is filled in. */
export default function ServiceDisclosure({ className = "", text = SERVICE_DISCLOSURE }: { className?: string; text?: string }) {
  const body = text.trim();
  if (!body) return null;
  return (
    <aside aria-label="גילוי נאות" data-testid="service-disclosure" className={`whitespace-pre-line text-xs leading-relaxed ${className}`}>
      {body}
    </aside>
  );
}
