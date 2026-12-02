import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { SplashScreen } from "@/components/brand/splash-screen";
import { NavigationLoader } from "@/components/brand/navigation-loader";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker";
import { siteConfig } from "@/lib/site";
import "./globals.css";

export const dynamic = "force-dynamic";

const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  category: "finance",
  keywords: [
    "daily savings",
    "savings Nigeria",
    "financial discipline",
    "credit eligibility",
    "1kDaily",
  ],
  authors: [{ name: "1kDaily" }],
  openGraph: {
    type: "website",
    locale: "en_NG",
    siteName: siteConfig.name,
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    url: siteConfig.url,
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
  },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false, address: false, email: false },
  appleWebApp: { capable: true, title: siteConfig.name, statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f8fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1739" },
  ],
};

export default async function RootLayout({ children }: { readonly children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en-NG" className={inter.variable} suppressHydrationWarning>
      <head>
        <link rel="preload" as="image" href="/brand/logo-loader.webp" fetchPriority="high" />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var d=localStorage.getItem('kd-theme')==='dark';document.documentElement.classList.toggle('dark',d);}catch(e){}})();",
          }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-body antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        {children}
        <NavigationLoader />
        <SplashScreen />
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
