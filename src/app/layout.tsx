import "@fontsource-variable/manrope";
import "./globals.css";
import WalletConnect from "@/components/WalletConnect";
export const metadata = {
  title: "Bidora | Procurement workspace",
  description: "Private bids. Verifiable procurement.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletConnect>{children}</WalletConnect>
      </body>
    </html>
  );
}
