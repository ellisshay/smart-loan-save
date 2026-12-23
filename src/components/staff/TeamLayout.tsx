import { Link, Outlet } from "react-router-dom";
import { Briefcase, LogOut } from "lucide-react";
import Layout from "@/components/Layout";
import BrandLogo from "@/components/BrandLogo";
import StaffGate from "./StaffGate";

/** Advisor area: only the cases assigned to the signed-in mortgage_advisor. No settings, roles or payments. */
export default function TeamLayout() {
  return (
    <Layout>
      <StaffGate area="advisor">
        <div dir="rtl" className="min-h-screen bg-background">
          <header className="border-b border-border bg-card">
            <div className="container flex h-14 items-center justify-between gap-3">
              <Link to="/team" className="flex items-center gap-2"><BrandLogo compact /></Link>
              <nav className="flex items-center gap-1 text-sm">
                <Link to="/team" className="flex items-center gap-2 rounded-lg px-3 py-2 text-foreground hover:bg-muted"><Briefcase size={16} /> התיקים שלי</Link>
                <Link to="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-muted-foreground hover:bg-muted"><LogOut size={16} /> לאתר</Link>
              </nav>
            </div>
          </header>
          <main className="container py-6"><Outlet /></main>
        </div>
      </StaffGate>
    </Layout>
  );
}
