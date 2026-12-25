// What a page shows when the API says no: a fault can be tried again, "no access" and "not found" cannot.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "../components/ui";
import { ApiError } from "../lib/api";

describe("the error state", () => {
  it("offers Try again after a fault", async () => {
    const retry = vi.fn();
    render(<ErrorState error={new ApiError(500, "error", "Something went wrong on our side. Please try again.")} onRetry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again.");
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not offer Try again when the answer is 'no access' or 'not found'", () => {
    const { rerender } = render(<ErrorState error={new ApiError(403, "forbidden", "You do not have access to this.")} onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("You do not have access to this.");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    rerender(<ErrorState error={new ApiError(404, "not_found", "That request was not found.")} onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("That request was not found.");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});
