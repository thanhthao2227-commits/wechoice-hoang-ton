'use client';

import { useCallback, useEffect, useMemo, useState } from "react";

type Tab = "vote" | "achievements" | "leaderboard" | "admin";
type MemberStatus = "pending" | "approved" | "rejected";
type Member = {
  email: string;
  name: string;
  group: string;
  status: MemberStatus;
  vote_count: number;
  created_at?: string;
};
type MailAccount = {
  id: string;
  email: string;
  password: string;
  status: "available" | "assigned" | "cooldown" | "reported";
  assigned_to?: string | null;
  cooldown_until?: number | null;
};
type Report = {
  id: number;
  category: string;
  detail: string;
  created_at?: string;
  status: string;
  reporter?: string;
  mail_email?: string | null;
};

const VOTE_URL = "https://weyoung.vn/hang-muc/weyoung-artist-26";
const ADMIN_PASS = "thanhthao2227";
const GROUP_OPTIONS = ["Chưa chia nhóm", "Nhóm 1", "Nhóm 2", "Nhóm 3", "Nhóm 4"];
const COOLDOWN_MS = 60 * 60 * 1000; // 1 giờ

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

async function sbFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("vote");
  const [now, setNow] = useState<number>(Date.now());
  const [loading, setLoading] = useState(true);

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

  // Báo cáo & thông báo
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMailEmail, setReportMailEmail] = useState("");
  const [category, setCategory] = useState("Sai mật khẩu / Không đăng nhập được");
  const [detail, setDetail] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [notice, setNotice] = useState("");

  const flash = useCallback((msg: string, ms = 2800) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), ms);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      setLoading(false);
      return;
    }
    try {
      const [mData, pData, rData] = await Promise.all([
        sbFetch("members?select=*&order=vote_count.desc,created_at.desc"),
        sbFetch("mail_pool?select=*&order=created_at.desc"),
        sbFetch("reports?select=*&order=created_at.desc"),
      ]);

      const memberList: Member[] = mData || [];
      setMembers(memberList);
      setGroupDrafts((prev) => {
        const next = { ...prev };
        memberList.forEach((m) => {
          if (next[m.email] === undefined) next[m.email] = m.group || "Chưa chia nhóm";
        });
        return next;
      });

      const currentTime = Date.now();
      const poolList: MailAccount[] = pData || [];
      // Tự động giải phóng mail hết 1h cooldown lên database
      const expiredIds = poolList
        .filter((a) => a.status === "cooldown" && a.cooldown_until && currentTime >= a.cooldown_until)
        .map((a) => a.id);

      if (expiredIds.length > 0) {
        await Promise.all(
          expiredIds.map((id) =>
            sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, {
              method: "PATCH",
              body: JSON.stringify({ status: "available", assigned_to: null, cooldown_until: null }),
            })
          )
        );
        setMailPool(
          poolList.map((a) =>
            expiredIds.includes(a.id)
              ? { ...a, status: "available", assigned_to: null, cooldown_until: null }
              : a
          )
        );
      } else {
        setMailPool(poolList);
      }

      setReports(rData || []);
    } catch (err) {
      if (!silent) flash("Không tải được dữ liệu từ Supabase.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [flash]);

  useEffect(() => {
    const savedEmail = localStorage.getItem("wc-current-email");
    if (savedEmail) setCurrentEmail(savedEmail);
    const savedAdmin = localStorage.getItem("wc-is-admin");
    if (savedAdmin === "true") setIsAdmin(true);
    loadAll();
  }, [loadAll]);

  // Đồng bộ tự động mỗi 15 giây & cập nhật đồng hồ đếm ngược
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      loadAll(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const currentMember = useMemo(
    () => members.find((m) => m.email.toLowerCase() === currentEmail.toLowerCase()),
    [members, currentEmail]
  );

  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === "pending"),
    [members]
  );

  const approvedLeaderboard = useMemo(
    () =>
      members
        .filter((m) => m.status === "approved")
        .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)),
    [members]
  );

  const totalTeamVotes = useMemo(
    () => members.reduce((sum, m) => sum + (m.vote_count || 0), 0),
    [members]
  );

  const myVoteCount = currentMember?.vote_count || 0;
  const remaining = useMemo(() => Math.max(0, 200 - myVoteCount), [myVoteCount]);

  const myAssignedAccount = useMemo(
    () =>
      mailPool.find(
        (acc) =>
          acc.status === "assigned" &&
          acc.assigned_to?.toLowerCase() === (currentEmail || "admin").toLowerCase()
      ),
    [mailPool, currentEmail]
  );

  const poolStats = useMemo(() => {
    const available = mailPool.filter(
      (a) => a.status === "available" || (a.status === "cooldown" && a.cooldown_until && now >= a.cooldown_until)
    ).length;
    const assigned = mailPool.filter((a) => a.status === "assigned").length;
    const cooldown = mailPool.filter(
      (a) => a.status === "cooldown" && a.cooldown_until && now < a.cooldown_until
    ).length;
    const reported = mailPool.filter((a) => a.status === "reported").length;
    return { total: mailPool.length, available, assigned, cooldown, reported };
  }, [mailPool, now]);

  function formatCooldown(until?: number | null) {
    if (!until) return "";
    const diff = Math.max(0, until - now);
    const mins = Math.floor(diff / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return `${mins}p ${secs}s`;
  }

  // ===== ĐĂNG NHẬP / ĐĂNG KÝ THÀNH VIÊN =====
  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const email = loginEmail.trim().toLowerCase();
    const name = loginName.trim();
    if (!name || !email.includes("@")) {
      flash("Vui lòng nhập tên và đúng định dạng email!");
      return;
    }

    try {
      const existing = members.find((m) => m.email.toLowerCase() === email);
      if (!existing) {
        await sbFetch("members", {
          method: "POST",
          body: JSON.stringify({
            email,
            name,
            group: "Chưa chia nhóm",
            status: "pending",
            vote_count: 0,
          }),
        });
        flash("Đã gửi yêu cầu tham gia! Vui lòng chờ Admin duyệt và chia nhóm.");
      } else {
        await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
        flash(
          existing.status === "approved"
            ? `Chào mừng ${name} quay lại!`
            : existing.status === "pending"
            ? "Email này đang chờ Admin duyệt."
            : "Email này đã bị Admin từ chối."
        );
      }
      setCurrentEmail(email);
      localStorage.setItem("wc-current-email", email);
      setLoginEmail("");
      setLoginName("");
      await loadAll(true);
    } catch {
      flash("Có lỗi khi đăng nhập. Hãy kiểm tra lại kết nối.");
    }
  }

  function handleLogout() {
    setCurrentEmail("");
    localStorage.removeItem("wc-current-email");
    setTab("vote");
    flash("Đã đăng xuất.");
  }

  // ===== ADMIN =====
  function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (adminInput === ADMIN_PASS) {
      setIsAdmin(true);
      localStorage.setItem("wc-is-admin", "true");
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
    localStorage.removeItem("wc-is-admin");
    setTab("vote");
    flash("Đã thoát chế độ Admin.");
  }

  async function updateMemberStatus(email: string, status: MemberStatus) {
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadAll(true);
    flash(status === "approved" ? `Đã duyệt ${email}` : `Đã từ chối ${email}`);
  }

  async function saveMemberGroup(email: string) {
    const nextGroup = (groupDrafts[email] || "Chưa chia nhóm").trim() || "Chưa chia nhóm";
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
      method: "PATCH",
      body: JSON.stringify({ group: nextGroup }),
    });
    await loadAll(true);
    flash(`Đã gán ${email} vào "${nextGroup}"`);
  }

  async function deleteMember(email: string) {
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
      method: "DELETE",
    });
    if (currentEmail.toLowerCase() === email.toLowerCase()) handleLogout();
    await loadAll(true);
    flash(`Đã xóa ${email}`);
  }

  // ===== KHO MAIL =====
  async function handleBulkUpload(e: React.FormEvent) {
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
    const toInsert: MailAccount[] = [];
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
      toInsert.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        email,
        password,
        status: "available",
      });
    }

    if (toInsert.length === 0) {
      flash("Không thêm được mail nào (sai định dạng hoặc bị trùng).");
      return;
    }

    try {
      await sbFetch("mail_pool", {
        method: "POST",
        body: JSON.stringify(toInsert),
      });
      setBulkInput("");
      await loadAll(true);
      flash(`Đã tải ${toInsert.length} tài khoản lên kho${skipped > 0 ? ` (bỏ qua ${skipped} dòng)` : ""}!`);
    } catch {
      flash("Lỗi khi tải danh sách lên Supabase.");
    }
  }

  async function resetAccountToAvailable(id: string) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "available", assigned_to: null, cooldown_until: null }),
    });
    await loadAll(true);
    flash("Đã đưa tài khoản về trạng thái rảnh.");
  }

  async function deleteAccount(id: string) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadAll(true);
    flash("Đã xóa tài khoản khỏi kho.");
  }

  async function clearAllMailPool() {
    await sbFetch("mail_pool?id=neq.__none__", { method: "DELETE" });
    await loadAll(true);
    flash("Đã xóa toàn bộ kho tài khoản.");
  }

  // ===== NHẬN MAIL / ĐÃ VOTE / SKIP / BÁO CÁO =====
  async function requestAccount() {
    if (myAssignedAccount) {
      flash("Bạn đang giữ 1 tài khoản, hãy xử lý trước!");
      return;
    }

    await loadAll(true);
    const free = mailPool.find((a) => a.status === "available");
    if (!free) {
      flash("Kho mail hiện tạm hết tài khoản rảnh. Chờ 1h hoặc báo Admin!");
      return;
    }

    const targetEmail = currentEmail || "admin";
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(free.id)}&status=eq.available`, {
      method: "PATCH",
      body: JSON.stringify({ status: "assigned", assigned_to: targetEmail }),
    });
    await loadAll(true);
    flash(`Đã cấp tài khoản: ${free.email}`);
  }

  async function handleVotedAccount() {
    if (myAssignedAccount) {
      await sbFetch(`mail_pool?id=eq.${encodeURIComponent(myAssignedAccount.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "cooldown",
          assigned_to: null,
          cooldown_until: Date.now() + COOLDOWN_MS,
        }),
      });
    }
    if (currentMember) {
      await sbFetch(`members?email=eq.${encodeURIComponent(currentMember.email)}`, {
        method: "PATCH",
        body: JSON.stringify({ vote_count: (currentMember.vote_count || 0) + 1 }),
      });
    }
    await loadAll(true);
    flash("Đã tick Đã vote! Đã cộng điểm và giữ mail nghỉ 1 giờ.");
  }

  async function handleSkipAccount() {
    if (!myAssignedAccount) return;
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(myAssignedAccount.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "available", assigned_to: null, cooldown_until: null }),
    });
    await loadAll(true);
    flash(`Đã skip ${myAssignedAccount.email}. Tài khoản đã quay về kho!`);
  }

  function openReportForCurrentMail() {
    if (!myAssignedAccount) return;
    setReportMailEmail(myAssignedAccount.email);
    setCategory("Sai mật khẩu / Không đăng nhập được");
    setReportOpen(true);
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    const mailToFlag = reportMailEmail.trim();
    await sbFetch("reports", {
      method: "POST",
      body: JSON.stringify({
        id: Date.now(),
        category,
        detail,
        status: "Chờ admin xem",
        reporter: currentMember
          ? `${currentMember.name} (${currentMember.group || "Chưa chia nhóm"} · ${currentMember.email})`
          : "Thành viên",
        mail_email: mailToFlag || null,
      }),
    });

    if (mailToFlag) {
      await sbFetch(`mail_pool?email=eq.${encodeURIComponent(mailToFlag)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "reported", assigned_to: null, cooldown_until: null }),
      });
    }

    setDetail("");
    setReportMailEmail("");
    setReportOpen(false);
    await loadAll(true);
    flash("Đã gửi báo cáo sự cố cho Admin xử lý!");
  }

  async function markReportDone(id: number) {
    await sbFetch(`reports?id=eq.${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Đã xử lý" }),
    });
    await loadAll(true);
    flash("Đã đánh dấu xử lý báo cáo.");
  }

  function copyText(text: string, label: string) {
    navigator.clipboard?.writeText(text);
    flash(`Đã copy ${label}!`);
  }

  const canAccessMain = isAdmin || currentMember?.status === "approved";

  if (loading) {
    return (
      <main className="shell">
        <section className="card panel" style={{ marginTop: "40px", textAlign: "center" }}>
          <div className="eyebrow">WECHOICE · HOÀNG TÔN</div>
          <p className="muted">Đang kết nối dữ liệu...</p>
        </section>
      </main>
    );
  }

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
                Tài khoản <b>{currentMember.name}</b> ({currentMember.email}) đã gửi yêu cầu. Vui lòng chờ Admin duyệt và chia nhóm.
              </p>
              <button className="btn btn-primary full" style={{ marginTop: "14px" }} onClick={() => loadAll()}>
                🔄 Kiểm tra lại
              </button>
              <button className="btn btn-outline full" style={{ marginTop: "8px" }} onClick={handleLogout}>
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
        <footer>WECHOICE · HOÀNG TÔN <span>Hệ thống bình chọn chính thức</span></footer>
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
              ? `Quản trị viên · Toàn đội: ${totalTeamVotes} lượt`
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
            <div className="stat card"><strong>{isAdmin ? totalTeamVotes : myVoteCount}</strong><span>{isAdmin ? "tổng lượt toàn đội" : "lượt của bạn"}</span></div>
            <div className="stat card highlight"><strong>{myVoteCount}/200</strong><span>mục tiêu cá nhân</span></div>
            <div className="stat card"><strong>{poolStats.available}</strong><span>mail đang rảnh trong kho</span></div>
          </section>

          <section className="card action">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px", alignItems: "start" }}>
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
                    ? "Đã vote sẽ giữ mail nghỉ 1h; Skip trả ngay về kho; Báo cáo gửi Admin."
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
            <p className="muted">Còn {remaining} lượt nữa để đạt mốc cá nhân 200 lượt.</p>
            <a className="btn btn-primary full" href={VOTE_URL} target="_blank" rel="noreferrer">Mở trang bình chọn</a>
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
          <h1>{myVoteCount} lượt hoàn thành</h1>
          <p className="muted">Tổng toàn chiến dịch hiện tại: <b>{totalTeamVotes}</b> lượt.</p>
          <div className="progress"><span style={{ width: `${Math.min(100, myVoteCount / 2)}%` }} /></div>
          <div className="achievement-row"><span>🌱</span><div><b>Khởi động chiến dịch</b><small>Ghi nhận lượt hoàn thành đầu tiên.</small></div></div>
          <div className="achievement-row"><span>⭐</span><div><b>Đồng hành cùng Hoàng Tôn</b><small>Tiếp tục tham gia chiến dịch cùng toàn đội.</small></div></div>
        </section>
      )}

      {tab === "leaderboard" && (
        <section className="card panel">
          <div className="eyebrow">BẢNG VÀNG</div>
          <h1>Ghi nhận đóng góp</h1>
          {approvedLeaderboard.length === 0 ? (
            <div className="empty">🏆<b>Chưa có dữ liệu xếp hạng</b><span>Các thành viên được duyệt sẽ xuất hiện tại đây.</span></div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
              {approvedLeaderboard.map((m, idx) => (
                <div
                  key={m.email}
                  className="card"
                  style={{ padding: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`} {m.name}
                    </div>
                    <div className="muted" style={{ fontSize: "12px" }}>{m.group || "Chưa chia nhóm"}</div>
                  </div>
                  <strong style={{ fontSize: "18px" }}>{m.vote_count || 0}</strong>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "admin" && isAdmin && (
        <section className="card panel">
          <div className="eyebrow">QUẢN TRỊ HỆ THỐNG</div>

          <h1>Kho tài khoản ({poolStats.total})</h1>
          <p className="muted">
            Rảnh: <b>{poolStats.available}</b> · Đang cấp: <b>{poolStats.assigned}</b> · Chờ hồi 1h: <b>{poolStats.cooldown}</b> · Báo lỗi: <b>{poolStats.reported}</b>
          </p>
          <form onSubmit={handleBulkUpload} style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
            <label style={{ fontSize: "13px" }}>
              Dán danh sách mỗi dòng 1 tài khoản (<code>email|matkhau</code> hoặc <code>email:matkhau</code>)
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
                const isCooling = acc.status === "cooldown" && acc.cooldown_until && now < acc.cooldown_until;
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
                        {acc.status === "assigned" && <b>📌 Đang cấp cho {acc.assigned_to}</b>}
                        {isCooling && <b>⏳ Back về kho sau {formatCooldown(acc.cooldown_until)}</b>}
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
                        Nhóm: <b>{m.group || "Chưa chia nhóm"}</b> · Vote: <b>{m.vote_count || 0}</b> ·{" "}
                        <b>
                          {m.status === "approved"
                            ? "✅ Đã duyệt"
                            : m.status === "pending"
                            ? "⏳ Chờ duyệt"
                            : "❌ Từ chối"}
                        </b>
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
                  {r.mail_email && (
                    <div style={{ fontSize: "13px", marginTop: "2px" }}>
                      Mail lỗi: <code>{r.mail_email}</code>
                    </div>
                  )}
                  <div className="muted" style={{ fontSize: "13px", margin: "4px 0" }}>{r.detail || "(Không có mô tả)"}</div>
                  <div className="muted" style={{ fontSize: "12px" }}>
                    {r.reporter} · <b>{r.status}</b>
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
        WECHOICE · HOÀNG TÔN <span>Hệ thống bình chọn chính thức</span>
      </footer>
    </main>
  );
}
