import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import CategoryPicker from "./CategoryPicker";

afterEach(cleanup);

function Harness({ initial = [] as string[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CategoryPicker label="Categories" value={value} options={["Fades", "Beards", "Design"]} onChange={setValue} />
      <output data-testid="value">{value.join("|")}</output>
    </>
  );
}

it("toggles existing categories and adds new ones, reusing existing spellings", () => {
  render(<Harness />);
  expect(screen.getByText("Choose at least one category.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fades" }));
  fireEvent.click(screen.getByRole("button", { name: "Design" }));
  expect(screen.getByRole("button", { name: "Fades" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Fades" }));
  expect(screen.getByTestId("value")).toHaveTextContent(/^Design$/);

  const input = screen.getByPlaceholderText("New category");
  fireEvent.change(input, { target: { value: "  Kids   Cuts " } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByTestId("value")).toHaveTextContent("Design|Kids Cuts");
  expect(screen.getByRole("button", { name: "Kids Cuts" })).toHaveAttribute("aria-pressed", "true");

  fireEvent.change(input, { target: { value: "beards" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByTestId("value")).toHaveTextContent("Design|Kids Cuts|Beards");

  fireEvent.change(input, { target: { value: "../secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByRole("alert")).toHaveTextContent("letters, numbers");
  expect(screen.getByTestId("value")).toHaveTextContent("Design|Kids Cuts|Beards");
});

it("allows at most five categories", () => {
  render(<Harness initial={["A", "B", "C", "D", "E"]} />);
  expect(screen.getByRole("button", { name: "Fades" })).toBeDisabled();
  fireEvent.change(screen.getByPlaceholderText("New category"), { target: { value: "Extra" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByRole("alert")).toHaveTextContent("at most 5");
  fireEvent.click(screen.getByRole("button", { name: "A" }));
  expect(screen.getByRole("button", { name: "Fades" })).toBeEnabled();
});
