import Link from "next/link";
import { loginAction } from "../actions";
import { AuthForm } from "../AuthForm";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="auth">
      <h1>Sign in</h1>
      <AuthForm action={loginAction} mode="login" next={next} />
      <p className="small muted">
        No account? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create one</Link>
      </p>
    </div>
  );
}
