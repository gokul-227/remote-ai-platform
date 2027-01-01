import { HUB } from "@/lib/homeoffice";
import { HomeofficePage, themaMetadata, type Search } from "./Homeoffice";

type Props = { searchParams: Search };
export const generateMetadata = ({ searchParams }: Props) => themaMetadata(HUB, searchParams);
export default function Page({ searchParams }: Props) {
  return <HomeofficePage thema={HUB} searchParams={searchParams} />;
}
