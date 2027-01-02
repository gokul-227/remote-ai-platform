import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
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
import "@/figma/styles/look.css";
import "@/figma/styles/jobs-journey.css";
import "@/figma/styles/hiring-journey.css";
import "@/figma/styles/start-journey.css";
import "@/figma/styles/people-journey.css";
import "@/figma/styles/profile-journey.css";
import "@/figma/styles/feed-journey.css";
import "@/figma/styles/contract-journey.css";
import "@/figma/styles/freelance-journey.css";
import "@/figma/styles/jobmore-journey.css";
import "@/figma/styles/account-journey.css";
import "@/figma/styles/notify-journey.css";
import "@/figma/styles/office-collab-journey.css";
import "@/figma/styles/inbox-journey.css";
import "@/figma/styles/community-journey.css";
import "@/figma/styles/assistant-journey.css";
import "@/figma/styles/meetings-journey.css";
import "@/figma/styles/workplace-journey.css";
import "@/figma/styles/files-journey.css";
import "@/figma/styles/tools-journey.css";
import "@/figma/styles/projects-journey.css";
import "@/figma/styles/code-journey.css";
import "@/figma/styles/employer-journey.css";
import "@/figma/styles/states-journey.css";
import "@/figma/styles/heads-journey.css";
import "@/figma/styles/welcome-journey.css";
import "@/figma/styles/together-journey.css";
import "@/figma/styles/motion-journey.css";
import { THEME_BOOT_SCRIPT } from "@/figma/theme_boot";
import { Providers } from "./providers";


// Self-hosted OFL fonts (licences beside the files). Inter is the text face and the one preloaded file;
// Inter Tight sets titles. next/font adds size-adjusted Arial fallbacks so swapping does not shift layout.
const inter = localFont({
  src: "./fonts/InterVariable-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--rap-font-inter",
  preload: true,
});
const interTight = localFont({
  src: "./fonts/InterTight-latin.woff2",
  weight: "500 800",
  display: "swap",
  variable: "--rap-font-inter-tight",
  preload: false,
});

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
    <html lang="en" className={`${inter.variable} ${interTight.variable}`} data-theme="light" style={{ colorScheme: "light" }} suppressHydrationWarning>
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
