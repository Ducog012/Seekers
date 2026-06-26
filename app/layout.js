import "./globals.css";

export const metadata = {
  title: "Seekers — UAE Job Search",
  description: "Find UAE jobs across every major board, apply by email, and track your whole search.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
