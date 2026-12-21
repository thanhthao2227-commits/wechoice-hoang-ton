'use client';

import { useEffect, useMemo, useState } from "react";

type Tab = "vote" | "achievements" | "leaderboard";
type Report = { id: number; category: string; detail: string; time: string; status: string };

const VOTE_URL = "https://weyoung.vn/hang-muc/weyoung-artist-26";

export default function Home() {
  const [tab, setTab] = useState<Tab>("vote");
  const [user] = useState("Thanh Thảo (mo_olum)");
  const [voteCount, setVoteCount] = useState(0);
  const [aim, setAim] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [category, setCategory] = useState("Không truy cập được đường link");
  const [detail, setDetail] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("wc-demo-votes");
    if (saved) setVoteCount(Number(saved));
    const savedReports = localStorage.getItem("wc-demo-reports");
    if (savedReports) setReports(JSON.parse(savedReports));
  }, []);

  const remaining = useMemo(() => Math.max(0, 200 - aim), [aim]);

  function copyLink() {
    navigator.clipboard?.writeText(VOTE_URL);
    setNotice("Đã copy link bình chọn!");
    window.setTimeout(() => setNotice(""), 2500);
  }

  function markComplete() {
    const next = Math.min(200, aim + 1);
    setAim(next);
    setVoteCount(voteCount + 1);
    localStorage.setItem("wc-demo-votes", String(voteCount + 1));
    setNotice("Đã ghi nhận một lượt hoàn thành trên thiết bị này.");
    window.setTimeout(() => setNotice(""), 3000);
  }

  function submitReport(e: React.FormEvent) {
    e.preventDefault();
    const next = [{ id: Date.now(), category, detail, time: new Date().toLocaleString("vi-VN"), status: "Chờ admin xem" }, ...reports];
    setReports(next);
    localStorage.setItem("wc-demo-reports", JSON.stringify(next));
    setDetail("");
    setReportOpen(false);
    setNotice("Báo cáo đã được ghi nhận trên bản demo.");
    window.setTimeout(() => setNotice(""), 3000);
  }

  return (
    <main className="shell">
      <header className="profile card">
        <div>
          <div className="profile-name">{user}</div>
          <div className="muted">· GAI CON đoàn kết</div>
        </div>
        <button className="btn btn-outline" onClick={() => setNotice("Bản demo chưa tích hợp đăng nhập.")}>Đăng xuất</button>
      </header>

      <nav className="tabs card" aria-label="Điều hướng">
        <button className={tab === "vote" ? "tab active" : "tab"} onClick={() => setTab("vote")}>Vote &amp; thông tin</button>
        <button className={tab === "achievements" ? "tab active" : "tab"} onClick={() => setTab("achievements")}>🏆 Thành tích</button>
        <button className={tab === "leaderboard" ? "tab active" : "tab"} onClick={() => setTab("leaderboard")}>🥇 Bảng vàng</button>
      </nav>

      {tab === "vote" && (
        <>
          <section className="stats">
            <div className="stat card"><strong>{voteCount}</strong><span>lượt hoàn thành hôm nay</span></div>
            <div className="stat card highlight"><strong>{aim}/200</strong><span>mục tiêu hôm nay</span></div>
            <div className="stat card"><strong>{remaining}</strong><span>chỉ tiêu còn lại</span></div>
          </section>

          <section className="link-card card">
            <a href={VOTE_URL} target="_blank" rel="noreferrer">{VOTE_URL}</a>
            <button className="btn btn-outline" onClick={copyLink}>Copy link</button>
          </section>

          <section className="action card">
            <h2>Chiến dịch bình chọn Hoàng Tôn</h2>
            <p className="muted">Mở trang bình chọn chính thức để xem thể lệ và tự thực hiện bình chọn theo quy định của chương trình.</p>
            <a className="btn btn-primary full" href={VOTE_URL} target="_blank" rel="noreferrer">Mở trang bình chọn</a>
            <button className="btn btn-soft full" onClick={markComplete}>Ghi nhận lượt hoàn thành</button>
            <p className="fine">Bản demo chỉ ghi nhận tiến độ do thành viên tự xác nhận; không lưu hoặc phân phối mật khẩu email.</p>
          </section>

          <section className="report card">
            <div><h3>Báo cáo sự cố</h3><p className="muted">Gửi vấn đề để admin kiểm tra sau.</p></div>
            <button className="btn btn-outline" onClick={() => setReportOpen(!reportOpen)}>{reportOpen ? "Đóng" : "Tạo báo cáo"}</button>
          </section>
          {reportOpen && <form className="card report-form" onSubmit={submitReport}>
            <label>Loại sự cố</label>
            <select value={category} onChange={e => setCategory(e.target.value)}>
              <option>Không truy cập được đường link</option>
              <option>Trang bình chọn gặp lỗi</option>
              <option>Không ghi nhận kết quả</option>
              <option>Vấn đề khác</option>
            </select>
            <label>Mô tả (không nhập mật khẩu hoặc thông tin đăng nhập)</label>
            <textarea value={detail} onChange={e => setDetail(e.target.value)} placeholder="Mô tả ngắn gọn sự cố..." rows={3} />
            <button className="btn btn-primary full" type="submit">Gửi báo cáo</button>
          </form>}
        </>
      )}

      {tab === "achievements" && (
        <section className="card panel">
          <div className="eyebrow">THÀNH TÍCH CỦA BẠN</div>
          <h1>{voteCount} lượt hoàn thành</h1>
          <p className="muted">Tiến độ được lưu trên trình duyệt của thiết bị này trong bản demo.</p>
          <div className="progress"><span style={{ width: `${Math.min(100, voteCount / 2)}%` }} /></div>
          <div className="achievement-row"><span>🌱</span><div><b>Khởi động chiến dịch</b><small>Ghi nhận lượt hoàn thành đầu tiên.</small></div></div>
          <div className="achievement-row"><span>⭐</span><div><b>Đồng hành cùng Hoàng Tôn</b><small>Tiếp tục tham gia chiến dịch một cách minh bạch.</small></div></div>
        </section>
      )}

      {tab === "leaderboard" && (
        <section className="card panel">
          <div className="eyebrow">BẢNG VÀNG</div>
          <h1>Ghi nhận đóng góp</h1>
          <p className="muted">Bảng xếp hạng sẽ hiển thị khi website được kết nối cơ sở dữ liệu và có dữ liệu thành viên.</p>
          <div className="empty">🏆<b>Chưa có dữ liệu xếp hạng</b><span>Admin có thể bật bảng vàng sau khi triển khai hệ thống.</span></div>
        </section>
      )}

      {notice && <div className="toast" role="status">{notice}</div>}
      <footer>WECHOICE · HOÀNG TÔN <span>Phiên bản giao diện thử nghiệm</span></footer>
    </main>
  );
}
