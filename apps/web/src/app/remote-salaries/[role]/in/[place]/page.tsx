import { SalaryPlace, salaryPlaceMetadata } from "../../../SalaryPlace";
export const revalidate = 900;
type Props = { params: Promise<{ role: string; place: string }> };
export async function generateMetadata({ params }: Props) {
  const { role, place } = await params;
  return salaryPlaceMetadata(role, place);
}
export default async function Page({ params }: Props) {
  const { role, place } = await params;
  return <SalaryPlace role={role} place={place} />;
}
