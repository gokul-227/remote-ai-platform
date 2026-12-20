import { CommunityPage, communityMetadata } from "../../CommunityPage";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  return communityMetadata("groups", (await params).id);
}
export default async function Page({ params }: Props) {
  return <CommunityPage kind="groups" id={(await params).id} />;
}
