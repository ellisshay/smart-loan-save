import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
import ContactPage from "@/pages/ContactPage";

function fill() {
  fireEvent.change(screen.getByLabelText("שם מלא"), { target: { value: "בדיקה דמה" } });
  fireEvent.change(screen.getByLabelText("טלפון"), { target: { value: "0500000000" } });
  fireEvent.change(screen.getByLabelText("אימייל"), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByLabelText("הודעה"), { target: { value: "הודעת בדיקה" } });
}
const submit = () => fireEvent.submit(screen.getByRole("button", { name: /שלח הודעה|לנסות שוב/ }).closest("form")!);

describe("ContactPage", () => {
  beforeEach(() => invoke.mockReset());

  it("shows success only after the server says saved", async () => {
    let resolve!: (v: unknown) => void;
    invoke.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<MemoryRouter><ContactPage /></MemoryRouter>);
    fill();
    submit();
    expect(screen.queryByText("הפנייה התקבלה")).toBeNull();
    expect(screen.getByRole("button", { name: "שולחים..." })).toBeDisabled();
    resolve({ data: { saved: true, notified: false }, error: null });
    await screen.findByText("הפנייה התקבלה");
  });

  it("on failure keeps what was typed and allows a retry with the same request id", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { context: { status: 500 } } });
    render(<MemoryRouter><ContactPage /></MemoryRouter>);
    fill();
    submit();
    await screen.findByRole("alert");
    expect(screen.queryByText("הפנייה התקבלה")).toBeNull();
    expect((screen.getByLabelText("הודעה") as HTMLTextAreaElement).value).toBe("הודעת בדיקה");
    invoke.mockResolvedValueOnce({ data: { saved: true, notified: true }, error: null });
    submit();
    await screen.findByText("הפנייה התקבלה");
    const ids = invoke.mock.calls.map((c) => (c[1] as { body: { request_id: string } }).body.request_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("a double click sends one request", async () => {
    let resolve!: (v: unknown) => void;
    invoke.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<MemoryRouter><ContactPage /></MemoryRouter>);
    fill();
    const form = screen.getByRole("button", { name: "שלח הודעה" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.click(screen.getByRole("button", { name: "שולחים..." }));
    expect(invoke).toHaveBeenCalledTimes(1);
    resolve({ data: { saved: true }, error: null });
    await screen.findByText("הפנייה התקבלה");
  });

  it("429 shows the phone and email instead", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { context: { status: 429 } } });
    render(<MemoryRouter><ContactPage /></MemoryRouter>);
    fill();
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain("info@easymorte.co.il");
  });
});
