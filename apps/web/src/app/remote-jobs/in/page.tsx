import { RemoteHub, hubMetadata } from "../../RemoteHub";

// Rebuilt at least hourly, so the month in the title follows the calendar (F093).
export const revalidate = 3600;

export const generateMetadata = () => hubMetadata("countries");

export default function CountriesPage() {
  return <RemoteHub kind="countries" />;
}
