import "@fontsource/anton/latin-400.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/nunito-sans/latin-800.css";
import "./globals.css";
export const metadata = {
  title: "Nagpur Patang League",
  description: "Fly, duel and celebrate Makar Sankranti on Nagpur rooftops.",
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
