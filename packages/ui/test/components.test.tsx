import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, ConnectionStatus, QuantityStepper, StatusBadge } from "../src/index.js";

afterEach(cleanup);

describe("ui components", () => {
  it("button defaults to type=button and forwards clicks", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Incassa</Button>);
    const btn = screen.getByRole("button", { name: "Incassa" });
    expect(btn.getAttribute("type")).toBe("button");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("quantity stepper respects min and max", () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={1} min={1} max={2} onChange={onChange} label="Lasagne" />);
    expect((screen.getByLabelText("Togli uno: Lasagne") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Aggiungi uno: Lasagne"));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("connection status always uses words, not only colour", () => {
    render(<ConnectionStatus state={{ hub: false, internet: false, pending: 3 }} />);
    expect(screen.getByRole("status").textContent).toContain("Hub assente");
    expect(screen.getByRole("status").textContent).toContain("Senza Internet");
    expect(screen.getByRole("status").textContent).toContain("3 in attesa");
  });

  it("status badge renders its label", () => {
    render(<StatusBadge tone="danger">Esaurito</StatusBadge>);
    expect(screen.getByText("Esaurito")).toBeTruthy();
  });
});
