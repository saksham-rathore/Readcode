import type { Metadata } from "next";
import AccountScreen from "@/components/auth/AccountScreen";

export const metadata: Metadata = { title: "Sign up | Readcode" };
export const instant = false;

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { oauth } = await searchParams;
  return <AccountScreen mode="sign-up" oauthError={Array.isArray(oauth) ? oauth[0] : oauth} />;
}
