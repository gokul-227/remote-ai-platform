import type { Metadata } from "next";
import "./globals.css";
import "./v4.css";
import "./energy.css";
import "./look.css";
import "./staff-journey.css";
import { ErrorReporting } from "./ErrorReporting";

export const metadata: Metadata = {
  title: "Remote AI Platform — Operations console",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ErrorReporting />
        {children}
      </body>
    </html>
  );
}
