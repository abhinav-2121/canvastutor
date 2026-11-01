import "./globals.css";

export const metadata = {
  title: "Canvas Tutor",
  description: "Practise maths and science by hand. An AI tutor writes the questions and quietly checks your working.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#161616" },
  ],
};

// Apply the saved theme before first paint so dark-mode users never see
// a white flash.
const themeScript = `try{var s=JSON.parse(localStorage.getItem("tutor.settings")||"{}");var d=s.theme?s.theme==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
