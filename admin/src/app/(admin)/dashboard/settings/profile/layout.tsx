import { currentUser } from "@/lib/builder/current-user";
export default async function ProfileLayout({ children }: { children: React.ReactNode }) {
  await currentUser();
  return children;
}
