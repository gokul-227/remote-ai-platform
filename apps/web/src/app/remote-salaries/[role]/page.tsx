import { Salary, salaryMetadata } from "../Salary";
export const revalidate = 900;
type Props = { params: Promise<{ role: string }> };
export async function generateMetadata({ params }: Props) {
  return salaryMetadata((await params).role);
}
export default async function Page({ params }: Props) {
  return <Salary role={(await params).role} />;
}
