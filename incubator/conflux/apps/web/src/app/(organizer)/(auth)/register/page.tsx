import Link from "next/link";
import { registerAction } from "../actions";
import { AuthForm } from "../AuthForm";

export const metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="auth">
      <h1>Create your organizer account</h1>
      <AuthForm action={registerAction} mode="register" next={next} />
      <p className="small muted">
        Already registered? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link>
      </p>
    </div>
  );
}
