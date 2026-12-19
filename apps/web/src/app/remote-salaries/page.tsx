import { Salary, salaryMetadata } from "./Salary";
export const revalidate = 900;
export const generateMetadata = () => salaryMetadata();
export default function Page() {
  return <Salary />;
}
