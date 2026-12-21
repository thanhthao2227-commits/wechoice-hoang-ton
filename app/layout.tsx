import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WECHOICE · Hoàng Tôn",
  description: "Cổng thông tin chiến dịch bình chọn Hoàng Tôn",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
