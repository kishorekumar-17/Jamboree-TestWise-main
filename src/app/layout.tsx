import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TestWise AI",
  description:
    "Autonomous test scope discovery and test case generation powered by code diffs and help documentation.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
