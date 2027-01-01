import { themaBySlug } from "@/lib/homeoffice";
import { HomeofficePage, themaMetadata, type Search } from "../Homeoffice";

type Props = { params: Promise<{ thema: string }>; searchParams: Search };
export async function generateMetadata({ params, searchParams }: Props) {
  return themaMetadata(themaBySlug((await params).thema), searchParams);
}
export default async function Page({ params, searchParams }: Props) {
  return <HomeofficePage thema={themaBySlug((await params).thema)} searchParams={searchParams} />;
}
