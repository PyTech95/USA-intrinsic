// Keyboard rules for dialogs: the focus moves in, Tab stays inside, Escape closes, and the focus goes back to
// where it was. Both kinds are covered: the shared dialog (Modal) and a dialog drawn by hand (useDialogKeys).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Modal, Tabs, useDialogKeys } from "../components/ui";

function HandBuilt() {
  const [open, setOpen] = useState(false);
  const ref = useDialogKeys(open, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open the menu</button>
      <a href="#behind">A link behind the dialog</a>
      {open && (
        <div ref={ref} role="dialog" aria-modal aria-label="Menu">
          <a href="#one">Home</a>
          <a href="#two">Requests</a>
          <button type="button" onClick={() => setOpen(false)}>Close the menu</button>
        </div>
      )}
    </>
  );
}

function Shared({ withField }: { withField: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Add a user</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a user">
        {withField && <label>Work email <input type="email" /></label>}
        <button type="button" onClick={() => setOpen(false)}>Cancel</button>
      </Modal>
    </>
  );
}

describe("a dialog drawn by hand", () => {
  it("takes the focus, keeps Tab inside in both directions, closes on Escape and gives the focus back", async () => {
    const user = userEvent.setup();
    render(<HandBuilt />);
    const opener = screen.getByRole("button", { name: "Open the menu" });
    opener.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("link", { name: "Home" })).toHaveFocus());

    await user.tab(); expect(screen.getByRole("link", { name: "Requests" })).toHaveFocus();
    await user.tab(); expect(screen.getByRole("button", { name: "Close the menu" })).toHaveFocus();
    await user.tab(); expect(screen.getByRole("link", { name: "Home" })).toHaveFocus();                 // round again, not out to the page behind
    await user.tab({ shift: true }); expect(screen.getByRole("button", { name: "Close the menu" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("gives the focus back when it is closed with its own button too", async () => {
    const user = userEvent.setup();
    render(<HandBuilt />);
    const opener = screen.getByRole("button", { name: "Open the menu" });
    opener.focus();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Close the menu" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });
});

describe("the shared dialog", () => {
  it("starts in its first field and gives the focus back to the button that opened it", async () => {
    const user = userEvent.setup();
    render(<Shared withField />);
    const opener = screen.getByRole("button", { name: "Add a user" });
    opener.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByLabelText("Work email")).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("starts on a button when it has no field, and still gives the focus back", async () => {
    const user = userEvent.setup();
    render(<Shared withField={false} />);
    const opener = screen.getByRole("button", { name: "Add a user" });
    opener.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

function Three() {
  const [tab, setTab] = useState<"notices" | "events" | "articles">("notices");
  return (
    <>
      <button type="button">Before</button>
      <Tabs label="News" value={tab} onChange={setTab} items={[{ value: "notices", label: "Notices" }, { value: "events", label: "Events" }, { value: "articles", label: "Articles" }]} />
      <button type="button">After</button>
    </>
  );
}

describe("tabs", () => {
  it("are one stop for the Tab key, and the arrow keys, Home and End move between them", async () => {
    const user = userEvent.setup();
    render(<Three />);
    const tab = (name: string) => screen.getByRole("tab", { name });
    screen.getByRole("button", { name: "Before" }).focus();
    await user.tab(); expect(tab("Notices")).toHaveFocus();
    await user.keyboard("{ArrowRight}"); expect(tab("Events")).toHaveFocus(); expect(tab("Events")).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}{ArrowRight}"); expect(tab("Notices")).toHaveFocus();          // round to the first
    await user.keyboard("{ArrowLeft}"); expect(tab("Articles")).toHaveFocus();
    await user.keyboard("{Home}"); expect(tab("Notices")).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}"); expect(tab("Articles")).toHaveAttribute("aria-selected", "true");
    await user.tab(); expect(screen.getByRole("button", { name: "After" })).toHaveFocus();          // not through every tab
  });
});
