"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import AdminPanel from "./AdminPanel";
import { createAdminClient } from "../../lib/supabase/client";

export default function AdminGate() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const supabase = createAdminClient();
    if (!supabase) {
      setError("Admin sign-in is not configured. Check the public Supabase URL and publishable key.");
      setCheckingSession(false);
      return;
    }
    supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (!active) return;
      if (authError) {
        setError("Your admin session could not be checked. Please sign in again.");
      } else if (data.user?.app_metadata?.role === "admin") {
        setAdminEmail(data.user.email ?? "Administrator");
      } else if (data.user) {
        await supabase.auth.signOut({ scope: "local" });
      }
      if (active) setCheckingSession(false);
    }).catch(() => {
      if (active) {
        setError("Your admin session could not be checked. Please sign in again.");
        setCheckingSession(false);
      }
    });
    return () => { active = false; };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const supabase = createAdminClient();
    if (!supabase) {
      setError("Admin sign-in is not configured. Check the public Supabase URL and publishable key.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      if (data.user?.app_metadata?.role !== "admin") {
        await supabase.auth.signOut({ scope: "local" });
        throw new Error("This account does not have admin access. Ask your project administrator to grant it, then try again.");
      }
      setAdminEmail(data.user.email ?? email.trim());
      setPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Check your email and password.");
    } finally {
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    const supabase = createAdminClient();
    if (!supabase) return;
    setSubmitting(true);
    const { error: authError } = await supabase.auth.signOut({ scope: "local" });
    setAdminEmail("");
    setPassword("");
    setError(authError ? "You were signed out locally, but Supabase reported an error while clearing the session." : "");
    setSubmitting(false);
  };

  if (checkingSession) {
    return <main className="flex min-h-screen items-center justify-center bg-[#f7f7f7] px-5 text-[#625d55]"><p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={17} /> Checking admin session…</p></main>;
  }

  if (adminEmail) return <AdminPanel adminEmail={adminEmail} onSignOut={() => void signOut()} signingOut={submitting} />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f7f7] px-5 py-10 [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
      <section className="w-full max-w-md rounded-2xl border border-[#e9e4dc] bg-white p-7 shadow-[0_20px_60px_rgba(70,54,29,0.08)] sm:p-9" aria-labelledby="admin-login-title">
        <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-xl bg-[#252723] text-[#d6b17a]"><LockKeyhole size={21} /></div>
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#a77b47]">Cloud Lamps &amp; Mirrors</p>
        <h1 id="admin-login-title" className="text-3xl font-light text-[#201e1a]" style={{ fontFamily: "'Fraunces', Georgia, serif" }}>Admin sign in</h1>
        <p className="mt-2 text-sm leading-6 text-[#777168]">Sign in with your administrator email and password.</p>
        <form onSubmit={signIn} className="mt-7 space-y-4">
          <label className="block text-xs font-medium text-[#514a40]">Email address<input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 h-12 w-full rounded-lg border border-[#ded8ce] bg-white px-3.5 text-sm text-[#25231f] outline-none transition focus:border-[#a67c3d] focus:ring-2 focus:ring-[#a67c3d]/15" /></label>
          <label className="block text-xs font-medium text-[#514a40]">Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 h-12 w-full rounded-lg border border-[#ded8ce] bg-white px-3.5 text-sm text-[#25231f] outline-none transition focus:border-[#a67c3d] focus:ring-2 focus:ring-[#a67c3d]/15" /></label>
          {error && <p role="alert" className="rounded-lg border border-[#ead4ca] bg-[#fff5f0] p-3 text-xs leading-5 text-[#8f493b]">{error}</p>}
          <button type="submit" disabled={submitting} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#252723] px-4 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-[#3a3b34] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a67c3d] focus-visible:ring-offset-2">{submitting ? <><LoaderCircle size={15} className="animate-spin" /> Signing in…</> : <>Sign in <ArrowRight size={15} /></>}</button>
        </form>
        <p className="mt-6 flex items-center gap-2 text-[10px] leading-5 text-[#91897d]"><ShieldCheck size={14} className="shrink-0 text-[#829679]" /> Admin access is restricted to approved Supabase accounts.</p>
      </section>
    </main>
  );
}
