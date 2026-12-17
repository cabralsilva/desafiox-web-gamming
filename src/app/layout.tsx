import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Gantari } from "next/font/google";
import { AuthDialogHost } from "@/components/auth-dialog";
import { SectionContent } from "@/components/section-content";
import { SessionProvider } from "@/components/session-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const gantari = Gantari({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-gantari",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "DESAFIOX",
    template: "%s · DESAFIOX",
  },
  description: "Sobreviva. Vença. Leve tudo.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" className={gantari.variable} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col font-body">
        <SessionProvider>
          <AuthDialogHost>
            <SiteHeader />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
              <SectionContent>{children}</SectionContent>
            </main>
            <SiteFooter />
          </AuthDialogHost>
        </SessionProvider>
      </body>
    </html>
  );
}
