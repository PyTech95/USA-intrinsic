// Pages anyone can open without signing in.
import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, HeroBands, Logo } from "@/components/ui";
import { COMPANY } from "@/lib/strings";

/** How to have an account deleted. Both app stores ask for a public page that explains this. */
export function AccountDeletionPage() {
  return (
    <div className="min-h-dvh bg-ice">
      <header className="on-dark relative overflow-hidden bg-royal px-6 py-10 text-white">
        <HeroBands />
        <div className="relative mx-auto max-w-3xl">
          <Logo tone="white" className="h-11" />
          <p className="eyebrow eyebrow-light mt-8">Client app and client portal</p>
          <h1 className="mt-2 !text-white text-[34px] font-bold leading-tight">Delete your account</h1>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-8">
        <Card className="p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-xl bg-rose text-brick"><Trash2 className="size-6" aria-hidden /></span>
          <h2 className="mt-4 text-[22px] font-semibold">How to ask for it</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[16px]">
            <li>Sign in to the client app or to this portal.</li>
            <li>In the app, open <strong>More</strong>, then <strong>Profile</strong>. In the portal, open <strong>Settings</strong>.</li>
            <li>Choose <strong>Ask to delete my account</strong> and confirm.</li>
          </ol>
          <p className="mt-4 text-muted">{COMPANY} deletes the account and confirms by email. If you can no longer sign in, ask a manager of your organization or the service desk to remove your account for you.</p>

          <h2 className="mt-8 text-[22px] font-semibold">What is deleted</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>Your account: name, work email, phone number and job title.</li>
            <li>Your sign-in devices, your authenticator set-up and your notification settings.</li>
          </ul>

          <h2 className="mt-8 text-[22px] font-semibold">What is kept</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>The requests of your organization stay with the organization. Your name on them is replaced by "Former user".</li>
            <li>The record of who did what (the audit log) is kept for the period set in the Privacy Policy.</li>
          </ul>
          <p className="mt-8"><Link to="/sign-in" className="btn-amber no-underline">Sign in</Link></p>
        </Card>
        <p className="mt-6 text-center text-[13px] text-muted">© {new Date().getFullYear()} {COMPANY}</p>
      </main>
    </div>
  );
}
