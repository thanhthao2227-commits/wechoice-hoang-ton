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
type MailAccount = {
  id: string;
  email: string;
  password: string;
  status: "available" | "assigned" | "cooldown" | "reported";
  assignedTo?: string;
  cooldownUntil?: number; // timestamp ms
};
type Report = {
  id: number;
  category: string;
  detail: string;
  time: string;
  status: string;
  reporter?: string;
  mailEmail?: string;
};

const VOTE_URL = "https://weyoung.vn/hang-muc/weyoung-artist-26";
const ADMIN_PASS = "thanhthao2227";
const GROUP_OPTIONS = ["Chưa chia nhóm", "Nhóm 1", "Nhóm 2", "Nhóm 3", "Nhóm 4"];
const COOLDOWN_MS = 60 * 60 * 1000; // 1 giờ

export default function Home() {
  const [tab, setTab] = useState<Tab>("vote");
  const [now, setNow] = useState<number>(Date.now());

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

  // Kho mail & phân phát
  const [mailPool, setMailPool] = useState<MailAccount[]>([]);
  const [bulkInput, setBulkInput] = useState("");

  // Dữ liệu bình chọn & báo cáo
  const [voteCount, setVoteCount] = useState(0);
  const [aim, setAim] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMailEmail, setReportMailEmail] = useState("");
  const [category, setCategory] = useState("Sai mật khẩu / Không đăng nhập được");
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

    const savedMailPool = localStorage.getItem("wc-demo-mail-pool");
    if (savedMailPool) {
      setMailPool(JSON.parse(savedMailPool));
    }

    const savedEmail = localStorage.getItem("wc-demo-current-email");
    if (savedEmail) setCurrentEmail(savedEmail);

    const savedAdmin = localStorage.getItem("wc-demo-is-admin");
    if (savedAdmin === "true") setIsAdmin(true);
  }, []);

  // Cập nhật đồng hồ mỗi 15 giây & tự động hoàn trả mail đã hết 1h cooldown
  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setMailPool((prev) => {
        let changed = false;
        const next = prev.map((acc) => {
          if (acc.status === "cooldown" && acc.cooldownUntil && currentTime >= acc.cooldownUntil) {
            changed = true;
            return { ...acc, status: "available" as const, assignedTo: undefined, cooldownUntil: undefined };
          }
          return acc;
        });
        if (changed) {
          localStorage.setItem("wc-demo-mail-pool", JSON.stringify(next));
          return next;
        }
        return prev;
      });
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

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

  function saveMailPool(next: MailAccount[]) {
    setMailPool(next);
    localStorage.setItem("wc-demo-mail-pool", JSON.stringify(next));
  }

  const currentMember = useMemo(
    () => members.find((m) => m.email.toLowerCase() === currentEmail.toLowerCase()),
    [members, currentEmail]
  );

  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === "pending"),
    [members]
  );

  const myAssignedAccount = useMemo(
    () =>
      mailPool.find(
        (acc) =>
          acc.status === "assigned" &&
          acc.assignedTo?.toLowerCase() === (currentEmail || "admin").toLowerCase()
      ),
    [mailPool, currentEmail]
  );

  const poolStats = useMemo(() => {
    const available = mailPool.filter(
      (a) => a.status === "available" || (a.status === "cooldown" && a.cooldownUntil && now >= a.cooldownUntil)
    ).length;
    const assigned = mailPool.filter((a) => a.status === "assigned").length;
    const cooldown = mailPool.filter(
      (a) => a.status === "cooldown" && a.cooldownUntil && now < a.cooldownUntil
    ).length;
    const reported = mailPool.filter((a) => a.status === "reported").length;
    return { total: mailPool.length, available, assigned, cooldown, reported };
  }, [mailPool, now]);

  const remaining = useMemo(() => Math.max(0, 200 - aim), [aim]);

  function formatCooldown(until?: number) {
    if (!until) return "";
    const diff = Math.max(0, until - now);
    const mins = Math.floor(diff / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return `${mins}p ${secs}s`;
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

  // ===== TẢI HÀNG LOẠT EMAIL & MẬT KHẨU =====
  function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault();
    const lines = bulkInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      flash("Vui lòng dán ít nhất 1 dòng email|matkhau!");
      return;
    }

    const existingEmails = new Set(mailPool.map((m) => m.email.toLowerCase()));
    const added: MailAccount[] = [];
    let skipped = 0;

    for (const line of lines) {
      const parts = line.split(/[|:;,\t]+/).map((p) => p.trim());
      if (parts.length < 2) {
        skipped++;
        continue;
      }
      const email = parts[0].toLowerCase();
      const password = parts.slice(1).join(" ").trim();
      if (!email.includes("@") || !password || existingEmails.has(email)) {
        skipped++;
        continue;
      }
      existingEmails.add(email);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        email,
        password,
        status: "available",
      });
    }

    if (added.length === 0) {
      flash("Không thêm được mail nào (sai định dạng hoặc bị trùng).");
      return;
    }

    saveMailPool([...added, ...mailPool]);
    setBulkInput("");
    flash(`Đã thêm ${added.length} tài khoản${skipped > 0 ? ` (bỏ qua ${skipped} dòng lỗi/trùng)` : ""}!`);
  }

  function resetAccountToAvailable(id: string) {
    const next = mailPool.map((a) =>
      a.id === id
        ? { ...a, status: "available" as const, assignedTo: undefined, cooldownUntil: undefined }
        : a
    );
    saveMailPool(next);
    flash("Đã đưa tài khoản về trạng thái rảnh.");
  }

  function deleteAccount(id: string) {
    saveMailPool(mailPool.filter((a) => a.id !== id));
    flash("Đã xóa tài khoản khỏi kho.");
  }

  function clearAllMailPool() {
    saveMailPool([]);
    flash("Đã xóa toàn bộ kho tài khoản.");
  }

  // ===== PHÂN PHÁT MAIL & HÀNH ĐỘNG ĐÃ VOTE / SKIP / BÁO CÁO =====
  function requestAccount() {
    if (myAssignedAccount) {
      flash("Bạn đang giữ 1 tài khoản, hãy xử lý (Đã vote / Skip / Báo cáo) trước!");
      return;
    }

    const currentTime = Date.now();
    const refreshed = mailPool.map((a) =>
      a.status === "cooldown" && a.cooldownUntil && currentTime >= a.cooldownUntil
        ? { ...a, status: "available" as const, assignedTo: undefined, cooldownUntil: undefined }
        : a
    );

    const freeIdx = refreshed.findIndex((a) => a.status === "available");
    if (freeIdx === -1) {
      flash("Kho mail hiện tạm hết tài khoản rảnh. Vui lòng chờ 1 giờ hoặc báo Admin!");
      saveMailPool(refreshed);
      return;
    }

    const targetEmail = currentEmail || "admin";
    refreshed[freeIdx] = {
      ...refreshed[freeIdx],
      status: "assigned",
      assignedTo: targetEmail,
    };
    saveMailPool(refreshed);
    flash(`Đã cấp tài khoản: ${refreshed[freeIdx].email}`);
  }

  function handleVotedAccount() {
    const nextAim = Math.min(200, aim + 1);
    setAim(nextAim);
    setVoteCount(voteCount + 1);
    localStorage.setItem("wc-demo-votes", String(voteCount + 1));

    if (myAssignedAccount) {
      const nextPool = mailPool.map((a) =>
        a.id === myAssignedAccount.id
          ? {
              ...a,
              status: "cooldown" as const,
              assignedTo: undefined,
              cooldownUntil: Date.now() + COOLDOWN_MS,
            }
          : a
      );
      saveMailPool(nextPool);
      flash("Đã tick Đã vote! Mail được giữ và tự back về kho sau 1 giờ.");
    } else {
      flash("Đã ghi nhận một lượt hoàn thành.");
    }
  }

  function handleSkipAccount() {
    if (!myAssignedAccount) return;
    const nextPool = mailPool.map((a) =>
      a.id === myAssignedAccount.id
        ? {
            ...a,
            status: "available" as const,
            assignedTo: undefined,
            cooldownUntil: undefined,
          }
        : a
    );
    saveMailPool(nextPool);
    flash(`Đã skip ${myAssignedAccount.email}. Tài khoản đã quay về kho!`);
  }

  function openReportForCurrentMail() {
    if (!myAssignedAccount) return;
    setReportMailEmail(myAssignedAccount.email);
    setCategory("Sai mật khẩu / Không đăng nhập được");
    setReportOpen(true);
    flash("Vui lòng mô tả lỗi và bấm Gửi báo cáo để Admin xử lý.");
  }

  function copyText(text: string, label: string) {
    navigator.clipboard?.writeText(text);
    flash(`Đã copy ${label}!`);
  }

  function submitReport(e: React.FormEvent) {
    e.preventDefault();
    const mailToFlag = reportMailEmail.trim();
    const nextReports = [
      {
        id: Date.now(),
        category,
        detail,
        time: new Date().toLocaleString("vi-VN"),
        status: "Chờ admin xem",
        reporter: currentMember
          ? `${currentMember.name} (${currentMember.group || "Chưa chia nhóm"} · ${currentMember.email})`
          : "Thành viên",
        mailEmail: mailToFlag || undefined,
      },
      ...reports,
    ];
    setReports(nextReports);
    localStorage.setItem("wc-demo-reports", JSON.stringify(nextReports));

    if (mailToFlag) {
      const nextPool = mailPool.map((a) =>
        a.email.toLowerCase() === mailToFlag.toLowerCase()
          ? {
              ...a,
              status: "reported" as const,
              assignedTo: undefined,
              cooldownUntil: undefined,
            }
          : a
      );
      saveMailPool(nextPool);
    }

    setDetail("");
    setReportMailEmail("");
    setReportOpen(false);
    flash("Đã gửi báo cáo sự cố cho Admin xử lý!");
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
            <div className="stat card"><strong>{poolStats.available}</strong><span>mail đang rảnh trong kho</span></div>
          </section>

          <section className="card action">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px", alignItems: "start" }}>
              {/* CỘT TRÁI: NHẬN MAIL */}
              <div>
                <h2>Nhận tài khoản vote</h2>
                {myAssignedAccount ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                    <div className="link-card" style={{ margin: 0, padding: "10px 12px" }}>
                      <span style={{ wordBreak: "break-all" }}><b>Email:</b> {myAssignedAccount.email}</span>
                      <button className="btn btn-outline" onClick={() => copyText(myAssignedAccount.email, "email")}>Copy</button>
                    </div>
                    <div className="link-card" style={{ margin: 0, padding: "10px 12px" }}>
                      <span style={{ wordBreak: "break-all" }}><b>Pass:</b> {myAssignedAccount.password}</span>
                      <button className="btn btn-outline" onClick={() => copyText(myAssignedAccount.password, "mật khẩu")}>Copy</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="muted" style={{ marginTop: "6px" }}>
                      Kho còn <b>{poolStats.available}/{poolStats.total}</b> mail rảnh.
                    </p>
                    <button className="btn btn-primary full" style={{ marginTop: "8px" }} onClick={requestAccount}>
                      Nhận mail
                    </button>
                  </>
                )}
              </div>

              {/* CỘT PHẢI: ĐÃ VOTE / SKIP / BÁO CÁO */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <h2>Thao tác tài khoản</h2>
                <button
                  className="btn btn-primary full"
                  disabled={!myAssignedAccount}
                  onClick={handleVotedAccount}
                  style={{ opacity: myAssignedAccount ? 1 : 0.45 }}
                >
                  ✅ Đã vote (Giữ 1h)
                </button>
                <button
                  className="btn btn-soft full"
                  disabled={!myAssignedAccount}
                  onClick={handleSkipAccount}
                  style={{ opacity: myAssignedAccount ? 1 : 0.45 }}
                >
                  ⏭️ Skip (Trả về kho)
                </button>
                <button
                  className="btn btn-outline full"
                  disabled={!myAssignedAccount}
                  onClick={openReportForCurrentMail}
                  style={{ opacity: myAssignedAccount ? 1 : 0.45 }}
                >
                  ⚠️ Báo cáo lỗi mail
                </button>
                <p className="fine">
                  {myAssignedAccount
                    ? "Đã vote sẽ giữ mail nghỉ 1h; Skip trả ngay về kho; Báo cáo gửi Admin kiểm tra."
                    : "Hãy bấm Nhận mail ở cột bên cạnh để bật 3 nút thao tác."}
                </p>
              </div>
            </div>
          </section>

          <section className="link-card card">
            <a href={VOTE_URL} target="_blank" rel="noreferrer">{VOTE_URL}</a>
            <button className="btn btn-outline" onClick={() => copyText(VOTE_URL, "link bình chọn")}>Copy link</button>
          </section>

          <section className="action card">
            <h2>Chiến dịch bình chọn Hoàng Tôn</h2>
            <p className="muted">Mở trang bình chọn chính thức để xem thể lệ và tự thực hiện bình chọn theo quy định của chương trình.</p>
            <a className="btn btn-primary full" href={VOTE_URL} target="_blank" rel="noreferrer">Mở trang bình chọn</a>
            <button className="btn btn-soft full" onClick={handleVotedAccount}>Ghi nhận lượt hoàn thành</button>
          </section>

          <section className="report card">
            <div><h3>Báo cáo sự cố</h3><p className="muted">Gửi vấn đề để admin kiểm tra và xử lý.</p></div>
            <button className="btn btn-outline" onClick={() => setReportOpen(!reportOpen)}>{reportOpen ? "Đóng" : "Tạo báo cáo"}</button>
          </section>
          {reportOpen && (
            <form className="card report-form" onSubmit={submitReport}>
              {reportMailEmail && (
                <div style={{ marginBottom: "8px", fontSize: "13px" }}>
                  Email báo cáo: <b>{reportMailEmail}</b>
                </div>
              )}
              <label>Loại sự cố</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>Sai mật khẩu / Không đăng nhập được</option>
                <option>Tài khoản bị khóa / cần xác minh</option>
                <option>Không truy cập được đường link</option>
                <option>Trang bình chọn gặp lỗi</option>
                <option>Vấn đề khác</option>
              </select>
              <label>Mô tả</label>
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

          {/* KHO MAIL */}
          <h1>Kho tài khoản ({poolStats.total})</h1>
          <p className="muted">
            Rảnh: <b>{poolStats.available}</b> · Đang cấp: <b>{poolStats.assigned}</b> · Chờ hồi 1h: <b>{poolStats.cooldown}</b> · Báo lỗi: <b>{poolStats.reported}</b>
          </p>
          <form onSubmit={handleBulkUpload} style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
            <label style={{ fontSize: "13px" }}>
              Dán danh sách mỗi dòng 1 tài khoản (định dạng: <code>email|matkhau</code> hoặc <code>email:matkhau</code>)
            </label>
            <textarea
              value={bulkInput}
              onChange={(e) => setBulkInput(e.target.value)}
              rows={4}
              placeholder={"mail1@gmail.com|pass123\nmail2@gmail.com|pass456"}
              style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.2)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
            />
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button className="btn btn-primary" type="submit">Tải danh sách lên kho</button>
              {mailPool.length > 0 && (
                <button className="btn btn-outline" type="button" onClick={clearAllMailPool}>
                  Xóa hết kho
                </button>
              )}
            </div>
          </form>

          {mailPool.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "14px", maxHeight: "260px", overflowY: "auto" }}>
              {mailPool.map((acc) => {
                const isCooling = acc.status === "cooldown" && acc.cooldownUntil && now < acc.cooldownUntil;
                return (
                  <div
                    key={acc.id}
                    className="card"
                    style={{ padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "13px" }}>{acc.email}</div>
                      <div className="muted" style={{ fontSize: "12px" }}>
                        Pass: <code>{acc.password}</code> ·{" "}
                        {acc.status === "available" && <b>✅ Rảnh</b>}
                        {acc.status === "assigned" && <b>📌 Đang cấp cho {acc.assignedTo}</b>}
                        {isCooling && <b>⏳ Back về kho sau {formatCooldown(acc.cooldownUntil)}</b>}
                        {acc.status === "reported" && <b>⚠️ Đang bị báo lỗi</b>}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "6px" }}>
                      {acc.status !== "available" && (
                        <button className="btn btn-outline" onClick={() => resetAccountToAvailable(acc.id)}>
                          Reset rảnh
                        </button>
                      )}
                      <button className="btn btn-outline" onClick={() => deleteAccount(acc.id)}>
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* DUYỆT THÀNH VIÊN */}
          <h2 style={{ marginTop: "28px" }}>Duyệt thành viên &amp; chia nhóm</h2>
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

          {/* BÁO CÁO SỰ CỐ */}
          <h2 style={{ marginTop: "24px" }}>Báo cáo sự cố ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="muted">Chưa có báo cáo sự cố nào.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
              {reports.map((r) => (
                <div key={r.id} className="card" style={{ padding: "12px" }}>
                  <div style={{ fontWeight: 700 }}>{r.category}</div>
                  {r.mailEmail && (
                    <div style={{ fontSize: "13px", marginTop: "2px" }}>
                      Mail lỗi: <code>{r.mailEmail}</code>
                    </div>
                  )}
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
