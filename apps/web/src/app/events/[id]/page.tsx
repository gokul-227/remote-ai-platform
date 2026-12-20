import { CommunityPage, communityMetadata } from "../../CommunityPage";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  return communityMetadata("events", (await params).id);
}
export default async function Page({ params }: Props) {
  return <CommunityPage kind="events" id={(await params).id} />;
}
