import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/site";
import { BRAND } from "@/lib/brand";
import "@/figma/index.css";
import "@/figma/styles/v6-social.css";
import "@/figma/styles/v6-work.css";
import "@/figma/styles/v6-public.css";
import "@/figma/styles/v6-fixes.css";
import "@/figma/styles/social-shell.css";
import "@/figma/styles/public-refresh.css";
import "@/figma/styles/member-refresh.css";
import "@/figma/styles/navigation.css";
import "@/figma/styles/boards.css";
import "@/figma/styles/files.css";
import "@/figma/styles/office.css";
import "@/figma/styles/github.css";
import "@/figma/styles/apps.css";
import "@/figma/styles/work.css";
import "@/figma/styles/section-rail.css";
import "@/figma/styles/people-pages.css";
import "@/figma/styles/files-office-suite.css";
import "@/figma/styles/projects-github-suite.css";
import "@/figma/styles/collab-suite.css";
import "@/figma/styles/jobs-work-2.css";
import "@/figma/styles/v4.css";
import "@/figma/styles/fb-shell.css";
import "@/figma/styles/visual.css";
import "@/figma/styles/motion.css";
import { THEME_BOOT_SCRIPT } from "@/figma/theme_boot";
import { Providers } from "./providers";


export const metadata: Metadata = {
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: "Remote AI Platform — remote jobs, freelance work and hiring",
  description:
    "Find remote jobs and freelance projects from leading companies, get AI-matched to roles, hire professionals and run projects together. Free to join.",
  // One preferred address for the home page (www/http copies point here).
  alternates: { canonical: "/" },
  openGraph: {
    title: "Remote AI Platform",
    description: "Remote jobs, freelance work and hiring in one place. Free to join.",
    url: "/",
    siteName: "Remote AI Platform",
    type: "website",
    locale: "en",
  },
  twitter: { card: "summary_large_image", title: "Remote AI Platform", description: BRAND.tagline },
  applicationName: BRAND.name,
};

export const viewport: Viewport = { themeColor: BRAND.blue };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" style={{ colorScheme: "light" }} suppressHydrationWarning>
      <head>
        {/* Paints a signed-in member's saved theme before hydration (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="rap-body">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
