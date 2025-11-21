export const metadata = {
  title: 'Sentry instanceof Reproduction',
  description: 'Reproducing instanceof issue with custom errors in Sentry server-side',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
