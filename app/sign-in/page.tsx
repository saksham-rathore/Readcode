import type { Metadata } from "next";
import AccountScreen from "@/components/auth/AccountScreen";

export const metadata: Metadata = { title: "Sign in | Readcode" };
export const instant = false;

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { oauth } = await searchParams;
  return <AccountScreen mode="sign-in" oauthError={Array.isArray(oauth) ? oauth[0] : oauth} />;
}
