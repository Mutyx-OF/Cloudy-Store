import { Fingerprint, ShieldCheck, UserRound } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Button } from "../components/ui";

/** Optional account page. The first release needs no account. */
export function SignIn() {
  const { navigate } = useStore();
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Sign in</h1>
        <p className="mt-1 text-xs text-muted">Accounts are optional in Cloudy Store.</p>
      </div>

      <section className="glass rounded-card p-6">
        <div className="grid h-12 w-12 place-items-center rounded-xl border border-line bg-elevated text-cloud-soft">
          <UserRound size={22} strokeWidth={1.8} aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-extrabold text-white">No account is needed</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          You can browse, download, install, launch and update every Cloudy application without signing in. Your
          installed applications are saved in a local database on this PC.
        </p>
        <ul className="mt-4 space-y-2 text-[13px] text-faint">
          <li className="flex items-center gap-2">
            <ShieldCheck size={15} className="text-success" aria-hidden="true" /> Downloads are checked with SHA-256 and
            publisher signatures.
          </li>
          <li className="flex items-center gap-2">
            <Fingerprint size={15} className="text-sky" aria-hidden="true" /> Sign-in stays off until Cloudy accounts
            exist.
          </li>
        </ul>
        <div className="mt-5">
          <Button variant="primary" onClick={() => navigate("home")}>
            Continue without an account
          </Button>
        </div>
      </section>
    </div>
  );
}
