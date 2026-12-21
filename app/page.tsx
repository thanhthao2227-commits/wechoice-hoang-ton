'use client';

import { useEffect, useMemo, useState } from "react";

type Tab = "vote" | "achievements" | "leaderboard" | "admin";
type MemberStatus = "pending" | "approved" | "rejected";
type Member = {
  email: string;
  name: string;
  group: string;
  status: MemberStatus;
  requestedAt: string;
};
type Report = {
  id: number;
  category: string;
  detail: string;
  time: string;
  status: string;
  reporter?: string;
};

const VOTE_URL = "https://weyoung.vn/hang-muc/weyoung-artist-26";
const ADMIN_PASS = "thanhthao2227";
const GROUP_OPTIONS = ["Chưa chia nhóm", "Nhóm 1", "Nhóm 2", "Nhóm 3", "Nhóm 4"];

export default function Home() {
  const [tab, setTab] = useState<Tab>("vote");

  // Quản lý thành viên & đăng nhập
  const [members, setMembers] = useState<Member[]>([]);
  const [currentEmail, setCurrentEmail] = useState<string>("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginName, setLoginName] = useState("");

  // Quản lý Admin
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminInput, setAdminInput] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({});

  // Dữ liệu bình chọn & báo cáo
  const [voteCount, setVoteCount] = useState(0);
  const [aim, setAim] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [category, setCategory] = useState("Không truy cập được đường link");
  const [detail, setDetail] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [notice, setNotice] = useState("");

  const flash = (msg: string, ms = 2800) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), ms);
  };

  useEffect(() => {
    const savedVotes = localStorage.getItem("wc-demo-votes");
    if (savedVotes) setVoteCount(Number(savedVotes));

    const savedReports = localStorage.getItem("wc-demo-reports");
    if (savedReports) setReports(JSON.parse(savedReports));

    const savedMembers = localStorage.getItem("wc-demo-members");
    if (savedMembers) {
      const parsed: Member[] = JSON.parse(savedMembers);
      setMembers(parsed);
      const drafts: Record<string, string> = {};
      parsed.forEach((m) => {
        drafts[m.email] = m.group || "Chưa chia nhóm";
      });
      setGroupDrafts(drafts);
    }

    const savedEmail = localStorage.getItem("wc-demo-current-email");
    if (savedEmail) setCurrentEmail(savedEmail);

    const savedAdmin = localStorage.getItem("wc-demo-is-admin");
    if (savedAdmin === "true") setIsAdmin(true);
  }, []);

  const currentMember = useMemo(
    () => members.find((m) => m.email.toLowerCase() === currentEmail.toLowerCase()),
    [members, currentEmail]
  );

  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === "pending"),
    [members]
  );

  const remaining = useMemo(() => Math.max(0, 200 - aim), [aim]);

  function saveMembers(next: Member[]) {
    setMembers(next);
    localStorage.setItem("wc-demo-members", JSON.stringify(next));
    setGroupDrafts((prev) => {
      const updated = { ...prev };
      next.forEach((m) => {
        if (!updated[m.email]) updated[m.email] = m.group || "Chưa chia nhóm";
      });
      return updated;
    });
  }

  function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const email = loginEmail.trim().toLowerCase();
    const name = loginName.trim();
    if (!name) {
      flash("Vui lòng nhập tên bạn muốn hiển thị!");
      return;
    }
    if (!email || !email.includes("@")) {
      flash("Vui lòng nhập đúng định dạng email!");
      return;
    }

    const existing = members.find((m) => m.email.toLowerCase() === email);
    if (!existing) {
      const next: Member[] = [
        {
          email,
          name,
          group: "Chưa chia nhóm",
          status: "pending",
          requestedAt: new Date().toLocaleString("vi-VN"),
        },
        ...members,
      ];
      saveMembers(next);
      flash("Đã gửi yêu cầu tham gia! Vui lòng chờ Admin duyệt và chia nhóm.");
    } else {
      const next = members.map((m) =>
        m.email.toLowerCase() === email ? { ...m, name } : m
      );
      saveMembers(next);
      if (existing.status === "approved") {
        flash(`Chào mừng ${name} quay lại!`);
      } else if (existing.status === "pending") {
        flash("Email này đang chờ Admin duyệt.");
      } else {
        flash("Email này đã bị Admin từ chối.");
      }
    }

    setCurrentEmail(email);
    localStorage.setItem("wc-demo-current-email", email);
    setLoginEmail("");
    setLoginName("");
  }

  function handleLogout() {
    setCurrentEmail("");
    localStorage.removeItem("wc-demo-current-email");
    setTab("vote");
    flash("Đã đăng xuất.");
  }

  function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (adminInput === ADMIN_PASS) {
      setIsAdmin(true);
      localStorage.setItem("wc-demo-is-admin", "true");
      setShowAdminLogin(false);
      setAdminInput("");
      setTab("admin");
      flash("Đăng nhập Admin thành công!");
    } else {
      flash("Sai mật khẩu Admin!");
    }
  }

  function handleAdminLogout() {
    setIsAdmin(false);
    localStorage.removeItem("wc-demo-is-admin");
    setTab("vote");
    flash("Đã thoát chế độ Admin.");
  }

  function updateMemberStatus(email: string, status: MemberStatus) {
    const next = members.map((m) => (m.email === email ? { ...m, status } : m));
    saveMembers(next);
    flash(
      status === "approved"
        ? `Đã duyệt ${email}`
        : status === "rejected"
        ? `Đã từ chối ${email}`
        : `Đã chuyển ${email} về chờ duyệt`
    );
  }

  function saveMemberGroup(email: string) {
    const nextGroup = (groupDrafts[email] || "Chưa chia nhóm").trim() || "Chưa chia nhóm";
    const next = members.map((m) => (m.email === email ? { ...m, group: nextGroup } : m));
    saveMembers(next);
    flash(`Đã gán ${email} vào "${nextGroup}"`);
  }

  function deleteMember(email: string) {
    const next = members.filter((m) => m.email !== email);
    saveMembers(next);
    if (currentEmail.toLowerCase() === email.toLowerCase()) {
      handleLogout();
    }
    flash(`Đã xóa ${email}`);
  }

  function copyLink() {
    navigator.clipboard?.writeText(VOTE_URL);
    flash("Đã copy link bình chọn!");
  }

  function markComplete() {
    const next = Math.min(200, aim + 1);
    setAim(next);
    setVoteCount(voteCount + 1);
    localStorage.setItem("wc-demo-votes", String(voteCount + 1));
    flash("Đã ghi nhận một lượt hoàn thành trên thiết bị này.");
  }

  function submitReport(e: React.FormEvent) {
    e.preventDefault();
    const next = [
      {
        id: Date.now(),
        category,
        detail,
        time: new Date().toLocaleString("vi-VN"),
        status: "Chờ admin xem",
        reporter: currentMember
          ? `${currentMember.name} (${currentMember.group || "Chưa chia nhóm"} · ${currentMember.email})`
          : "Thành viên",
      },
      ...reports,
    ];
    setReports(next);
    localStorage.setItem("wc-demo-reports", JSON.stringify(next));
    setDetail("");
    setReportOpen(false);
    flash("Báo cáo đã được ghi nhận để Admin kiểm tra.");
  }

  function markReportDone(id: number) {
    const next = reports.map((r) => (r.id === id ? { ...r, status: "Đã xử lý" } : r));
    setReports(next);
    localStorage.setItem("wc-demo-reports", JSON.stringify(next));
    flash("Đã đánh dấu xử lý báo cáo.");
  }

  const canAccessMain = isAdmin || currentMember?.status === "approved";

  if (!canAccessMain) {
    return (
      <main className="shell">
        <section className="card panel" style={{ marginTop: "32px" }}>
          <div className="eyebrow">WECHOICE · HOÀNG TÔN</div>
          {!currentMember ? (
            <>
              <h1>Đăng nhập thành viên</h1>
              <p className="muted">
                Tự chọn tên hiển thị và nhập email để gửi yêu cầu. Sau khi Admin duyệt và chia nhóm, bạn mới vào trang chính.
              </p>
              <form
                onSubmit={handleLoginSubmit}
                className="report-form"
                style={{ marginTop: "16px", padding: 0, border: "none", background: "transparent" }}
              >
                <label>Tên hiển thị (do bạn tự chọn)</label>
                <input
                  type="text"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  placeholder="Nhập tên của bạn..."
                  required
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", marginBottom: "10px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
                />
                <label>Email</label>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="ban@gmail.com"
                  required
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", marginBottom: "14px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
                />
                <button className="btn btn-primary full" type="submit">
                  Đăng nhập / Gửi yêu cầu duyệt
                </button>
              </form>
            </>
          ) : currentMember.status === "pending" ? (
            <>
              <h1>⏳ Đang chờ Admin duyệt</h1>
              <p className="muted">
                Tài khoản <b>{currentMember.name}</b> ({currentMember.email}) đã gửi yêu cầu lúc {currentMember.requestedAt}.
              </p>
              <p className="muted" style={{ marginTop: "8px" }}>
                Nhóm hiện tại: <b>{currentMember.group || "Chưa chia nhóm"}</b>. Vui lòng chờ Admin duyệt và phân nhóm.
              </p>
              <button className="btn btn-outline full" style={{ marginTop: "16px" }} onClick={handleLogout}>
                Đăng xuất / Đổi email khác
              </button>
            </>
          ) : (
            <>
              <h1>❌ Yêu cầu bị từ chối</h1>
              <p className="muted">
                Rất tiếc, email <b>{currentMember.email}</b> chưa được Admin duyệt vào chiến dịch.
              </p>
              <button className="btn btn-outline full" style={{ marginTop: "16px" }} onClick={handleLogout}>
                Quay lại / Thử email khác
              </button>
            </>
          )}
        </section>

        <section style={{ textAlign: "center", marginTop: "16px" }}>
          <button
            className="btn btn-outline"
            style={{ fontSize: "12px", opacity: 0.8 }}
            onClick={() => setShowAdminLogin(!showAdminLogin)}
          >
            {showAdminLogin ? "Đóng khung Admin" : "🛡️ Đăng nhập Admin"}
          </button>
          {showAdminLogin && (
            <form onSubmit={handleAdminLogin} className="card" style={{ marginTop: "12px", padding: "14px", textAlign: "left" }}>
              <label style={{ display: "block", marginBottom: "6px", fontSize: "13px" }}>Mật khẩu Admin</label>
              <input
                type="password"
                value={adminInput}
                onChange={(e) => setAdminInput(e.target.value)}
                placeholder="Nhập mật khẩu Admin..."
                style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", marginBottom: "10px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
              />
              <button className="btn btn-primary full" type="submit">Vào trang Admin</button>
            </form>
          )}
        </section>

        {notice && <div className="toast" role="status">{notice}</div>}
        <footer>WECHOICE · HOÀNG TÔN <span>Cổng xác thực thành viên</span></footer>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="profile card">
        <div>
          <div className="profile-name">
            {isAdmin ? "🛡️ Admin" : currentMember?.name}
          </div>
          <div className="muted">
            {isAdmin
              ? "Quản trị viên chiến dịch"
              : `${currentMember?.group || "Chưa chia nhóm"} · ${currentMember?.email}`}
          </div>
        </div>
        <button
          className="btn btn-outline"
          onClick={isAdmin ? handleAdminLogout : handleLogout}
        >
          Đăng xuất
        </button>
      </header>

      <nav className="tabs card" aria-label="Điều hướng">
        <button className={tab === "vote" ? "tab active" : "tab"} onClick={() => setTab("vote")}>
          Vote &amp; thông tin
        </button>
        <button className={tab === "achievements" ? "tab active" : "tab"} onClick={() => setTab("achievements")}>
          🏆 Thành tích
        </button>
        <button className={tab === "leaderboard" ? "tab active" : "tab"} onClick={() => setTab("leaderboard")}>
          🥇 Bảng vàng
        </button>
        {isAdmin && (
          <button className={tab === "admin" ? "tab active" : "tab"} onClick={() => setTab("admin")}>
            🛡️ Admin ({pendingMembers.length})
          </button>
        )}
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
          {reportOpen && (
            <form className="card report-form" onSubmit={submitReport}>
              <label>Loại sự cố</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>Không truy cập được đường link</option>
                <option>Trang bình chọn gặp lỗi</option>
                <option>Không ghi nhận kết quả</option>
                <option>Vấn đề khác</option>
              </select>
              <label>Mô tả (không nhập mật khẩu hoặc thông tin đăng nhập)</label>
              <textarea value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Mô tả ngắn gọn sự cố..." rows={3} />
              <button className="btn btn-primary full" type="submit">Gửi báo cáo</button>
            </form>
          )}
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

      {tab === "admin" && isAdmin && (
        <section className="card panel">
          <div className="eyebrow">QUẢN TRỊ HỆ THỐNG</div>
          <h1>Duyệt thành viên &amp; chia nhóm</h1>
          {members.length === 0 ? (
            <p className="muted">Chưa có thành viên nào gửi yêu cầu đăng ký.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "12px" }}>
              {members.map((m) => (
                <div
                  key={m.email}
                  className="card"
                  style={{ padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{m.name}</div>
                      <div className="muted" style={{ fontSize: "13px" }}>{m.email}</div>
                      <div className="muted" style={{ fontSize: "12px" }}>
                        Nhóm: <b>{m.group || "Chưa chia nhóm"}</b> · Trạng thái:{" "}
                        <b>
                          {m.status === "approved"
                            ? "✅ Đã duyệt"
                            : m.status === "pending"
                            ? "⏳ Chờ duyệt"
                            : "❌ Từ chối"}
                        </b>{" "}
                        · {m.requestedAt}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {m.status !== "approved" && (
                        <button className="btn btn-primary" onClick={() => updateMemberStatus(m.email, "approved")}>
                          Duyệt
                        </button>
                      )}
                      {m.status !== "rejected" && (
                        <button className="btn btn-outline" onClick={() => updateMemberStatus(m.email, "rejected")}>
                          Từ chối
                        </button>
                      )}
                      <button className="btn btn-outline" onClick={() => deleteMember(m.email)}>
                        Xóa
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <select
                      value={groupDrafts[m.email] ?? m.group ?? "Chưa chia nhóm"}
                      onChange={(e) =>
                        setGroupDrafts((prev) => ({ ...prev, [m.email]: e.target.value }))
                      }
                      style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
                    >
                      {GROUP_OPTIONS.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={groupDrafts[m.email] ?? m.group ?? ""}
                      onChange={(e) =>
                        setGroupDrafts((prev) => ({ ...prev, [m.email]: e.target.value }))
                      }
                      placeholder="Hoặc gõ tên nhóm riêng..."
                      style={{ flex: 1, minWidth: "150px", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
                    />
                    <button className="btn btn-outline" onClick={() => saveMemberGroup(m.email)}>
                      Lưu nhóm
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <h2 style={{ marginTop: "24px" }}>Báo cáo sự cố ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="muted">Chưa có báo cáo sự cố nào.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
              {reports.map((r) => (
                <div key={r.id} className="card" style={{ padding: "12px" }}>
                  <div style={{ fontWeight: 700 }}>{r.category}</div>
                  <div className="muted" style={{ fontSize: "13px", margin: "4px 0" }}>{r.detail || "(Không có mô tả)"}</div>
                  <div className="muted" style={{ fontSize: "12px" }}>
                    {r.reporter} · {r.time} · <b>{r.status}</b>
                  </div>
                  {r.status !== "Đã xử lý" && (
                    <button className="btn btn-outline" style={{ marginTop: "8px" }} onClick={() => markReportDone(r.id)}>
                      Đánh dấu đã xử lý
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {notice && <div className="toast" role="status">{notice}</div>}
      <footer>
        WECHOICE · HOÀNG TÔN <span>Phiên bản giao diện thử nghiệm</span>
      </footer>
    </main>
  );
}
