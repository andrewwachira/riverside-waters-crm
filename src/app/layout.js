import { Inter } from "next/font/google";
import localFont from "next/font/local";
import {SessionProvider} from "next-auth/react";
import "@/css/globals.css"
import { NextSSRPlugin } from "@uploadthing/react/next-ssr-plugin";
import { extractRouterConfig } from "uploadthing/server";
import { allFilesRouter } from "@/app/api/uploadthing/core";
import { Toaster } from "react-hot-toast";

const inter = Inter({ subsets: ["latin"] });
export const satoshi = localFont({
  src: [
    {
      path: './fonts/satoshi/Satoshi-Regular.woff',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/satoshi/Satoshi-Medium.woff',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/satoshi/Satoshi-Bold.woff',
      weight: '800',
      style: 'normal',
    },
    {
      path: './fonts/satoshi/Satoshi-Light.woff',
      weight: '200',
      style: 'normal',
    },
  ]
})
export const deroseFont = localFont({
  src: "./fonts/derose/derose-medium.ttf"
})
export const metadata = {
  title: "Admin Panel",
  description: "Landing page for Riverside waters",
};

export default function RootLayout({ children }) {
  // The browser asks for the session itself. Reading it here would make the server build every page again
  // on every click, and no page could be loaded ahead of one.
  return (
    <SessionProvider>
      <html lang="en">
        {/* the dashboard's theme adds a class to body before React starts */}
        <body className={satoshi.className} suppressHydrationWarning>
        <NextSSRPlugin routerConfig={extractRouterConfig(allFilesRouter)} />
        <Toaster position="bottom-center"/>
        {children}</body>
      </html>
    </SessionProvider>
  );
}