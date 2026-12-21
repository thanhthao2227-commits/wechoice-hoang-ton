'use client';

import { useCallback, useEffect, useMemo, useState } from "react";

type Tab = "vote" | "achievements" | "leaderboard" | "admin";
type AchTab = "overview" | "rankings" | "by_day" | "history";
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

type VoteLog = {
  id: string;
  member_email: string;
  member_name: string;
  member_group: string;
  mail_email?: string | null;
  vote_date: string;
  voted_at: string;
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

const ADMIN_PASS = "thanhthao2227";
const GROUP_OPTIONS = ["Chưa chia nhóm", "Nhóm 1", "Nhóm 2", "Nhóm 3", "Nhóm 4"];
const COOLDOWN_MS = 60 * 60 * 1000;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function formatDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateTimeHMS(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  return `${date} · ${time}`;
}

function rankBadge(index: number) {
  if (index === 0) return "🥇";
  if (index === 1) return "🥈";
  if (index === 2) return "🥉";
  return `#${index + 1}`;
}

async function sbFetch(path: string, options: RequestInit = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Thiếu cấu hình Supabase");
  }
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
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `HTTP ${res.status}`);
  }
  return text ? JSON.parse(text) : null;
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("vote");
  const [achTab, setAchTab] = useState<AchTab>("overview");
  const [now, setNow] = useState<number>(Date.now());
  const [loading, setLoading] = useState(true);

  const [members, setMembers] = useState<Member[]>([]);
  const [currentEmail, setCurrentEmail] = useState<string>("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginName, setLoginName] = useState("");

  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminInput, setAdminInput] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({});

  const [mailPool, setMailPool] = useState<MailAccount[]>([]);
  const [bulkInput, setBulkInput] = useState("");
  const [voteLogs, setVoteLogs] = useState<VoteLog[]>([]);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportMailEmail, setReportMailEmail] = useState("");
  const [category, setCategory] = useState("Sai mật khẩu");
  const [detail, setDetail] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [notice, setNotice] = useState("");

  const flash = useCallback((msg: string, ms = 2600) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), ms);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      setLoading(false);
      return;
    }
    const [mRes, pRes, rRes, lRes] = await Promise.allSettled([
      sbFetch("members?select=*"),
      sbFetch("mail_pool?select=*"),
      sbFetch("reports?select=*"),
      sbFetch("vote_logs?select=*"),
    ]);

    if (mRes.status === "fulfilled") {
      const list: Member[] = mRes.value || [];
      setMembers(list);
      setGroupDrafts((prev) => {
        const next = { ...prev };
        list.forEach((m) => {
          if (next[m.email] === undefined) next[m.email] = m.group || "Chưa chia nhóm";
        });
        return next;
      });
    }

    if (pRes.status === "fulfilled") {
      const currentTime = Date.now();
      const poolList: MailAccount[] = pRes.value || [];
      const expiredIds = poolList
        .filter((a) => a.status === "cooldown" && a.cooldown_until && currentTime >= a.cooldown_until)
        .map((a) => a.id);

      if (expiredIds.length > 0) {
        await Promise.allSettled(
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
    }

    if (rRes.status === "fulfilled") setReports(rRes.value || []);
    if (lRes.status === "fulfilled") {
      const logs: VoteLog[] = lRes.value || [];
      logs.sort((a, b) => new Date(b.voted_at).getTime() - new Date(a.voted_at).getTime());
      setVoteLogs(logs);
    }

    const failed = [mRes, pRes, rRes].find((r) => r.status === "rejected") as
      | PromiseRejectedResult
      | undefined;
    if (failed && !silent) {
      flash("Không tải được dữ liệu", 3500);
    }
    setLoading(false);
  }, [flash]);

  useEffect(() => {
    const savedEmail = localStorage.getItem("wc-current-email");
    if (savedEmail) setCurrentEmail(savedEmail);
    const savedAdmin = localStorage.getItem("wc-is-admin");
    if (savedAdmin === "true") setIsAdmin(true);
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      loadAll(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const actorKey = (currentEmail || "admin").toLowerCase();

  const currentMember = useMemo(
    () => members.find((m) => m.email.toLowerCase() === currentEmail.toLowerCase()),
    [members, currentEmail]
  );

  const actorName = isAdmin ? "Admin" : currentMember?.name || currentEmail || "Thành viên";

  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === "pending"),
    [members]
  );

  const totalTeamVotes = useMemo(
    () => members.reduce((sum, m) => sum + (m.vote_count || 0), 0),
    [members]
  );

  const myAssignedMails = useMemo(
    () =>
      mailPool.filter(
        (acc) => acc.status === "assigned" && acc.assigned_to?.toLowerCase() === actorKey
      ),
    [mailPool, actorKey]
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

  const allRankings = useMemo(
    () =>
      members
        .filter((m) => m.status === "approved")
        .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)),
    [members]
  );

  const teamRankings = useMemo(() => {
    const myGroup = currentMember?.group || "Chưa chia nhóm";
    return allRankings.filter((m) => (m.group || "Chưa chia nhóm") === myGroup);
  }, [allRankings, currentMember]);

  const goldenBoardMembers = useMemo(
    () => members.filter((m) => (m.vote_count || 0) > 0),
    [members]
  );

  const votesByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of voteLogs) {
      map.set(log.vote_date, (map.get(log.vote_date) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [voteLogs]);

  const myHistory = useMemo(
    () => (isAdmin ? voteLogs : voteLogs.filter((l) => l.member_email.toLowerCase() === actorKey)),
    [voteLogs, isAdmin, actorKey]
  );

  function formatCooldown(until?: number | null) {
    if (!until) return "";
    const diff = Math.max(0, until - now);
    const mins = Math.floor(diff / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return `${mins}p ${secs}s`;
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const email = loginEmail.trim().toLowerCase();
    const name = loginName.trim();
    if (!name || !email.includes("@")) return;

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
        flash("Đã gửi yêu cầu");
      } else {
        await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
      }
      setCurrentEmail(email);
      localStorage.setItem("wc-current-email", email);
      setLoginEmail("");
      setLoginName("");
      await loadAll(true);
    } catch {
      flash("Lỗi đăng nhập");
    }
  }

  function handleLogout() {
    setCurrentEmail("");
    localStorage.removeItem("wc-current-email");
    setTab("vote");
  }

  function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (adminInput === ADMIN_PASS) {
      setIsAdmin(true);
      localStorage.setItem("wc-is-admin", "true");
      setShowAdminLogin(false);
      setAdminInput("");
      setTab("admin");
    } else {
      flash("Sai mật khẩu");
    }
  }

  function handleAdminLogout() {
    setIsAdmin(false);
    localStorage.removeItem("wc-is-admin");
    setTab("vote");
  }

  async function updateMemberStatus(email: string, status: MemberStatus) {
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadAll(true);
  }

  async function saveMemberGroup(email: string) {
    const nextGroup = (groupDrafts[email] || "Chưa chia nhóm").trim() || "Chưa chia nhóm";
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, {
      method: "PATCH",
      body: JSON.stringify({ group: nextGroup }),
    });
    await loadAll(true);
    flash("Đã lưu");
  }

  async function deleteMember(email: string) {
    await sbFetch(`members?email=eq.${encodeURIComponent(email)}`, { method: "DELETE" });
    if (currentEmail.toLowerCase() === email.toLowerCase()) handleLogout();
    await loadAll(true);
  }

  async function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault();
    const lines = bulkInput.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;

    const existing = new Set(mailPool.map((m) => m.email.toLowerCase()));
    const rows: MailAccount[] = [];
    for (const line of lines) {
      const parts = line.split(/[|:;,\t]+/).map((p) => p.trim());
      if (parts.length < 2) continue;
      const email = parts[0].toLowerCase();
      const password = parts.slice(1).join(" ").trim();
      if (!email.includes("@") || !password || existing.has(email)) continue;
      existing.add(email);
      rows.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        email,
        password,
        status: "available",
      });
    }
    if (!rows.length) return;
    await sbFetch("mail_pool", { method: "POST", body: JSON.stringify(rows) });
    setBulkInput("");
    await loadAll(true);
    flash(`Đã thêm ${rows.length} mail`);
  }

  async function resetAccountToAvailable(id: string) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "available", assigned_to: null, cooldown_until: null }),
    });
    await loadAll(true);
  }

  async function deleteAccount(id: string) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadAll(true);
  }

  async function clearAllMailPool() {
    await sbFetch("mail_pool?id=neq.__none__", { method: "DELETE" });
    await loadAll(true);
  }

  async function requestMailBatch(count = 1) {
    await loadAll(true);
    const freeList = mailPool.filter((a) => a.status === "available").slice(0, count);
    if (!freeList.length) {
      flash("Hết mail rảnh");
      return;
    }
    await Promise.all(
      freeList.map((acc) =>
        sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}&status=eq.available`, {
          method: "PATCH",
          body: JSON.stringify({ status: "assigned", assigned_to: actorKey }),
        })
      )
    );
    await loadAll(true);
    flash(`Đã nhận ${freeList.length} mail`);
  }

  async function recordVoteLog(mailEmail: string) {
    const nowIso = new Date().toISOString();
    await sbFetch("vote_logs", {
      method: "POST",
      body: JSON.stringify({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        member_email: actorKey,
        member_name: actorName,
        member_group: currentMember?.group || "Chưa chia nhóm",
        mail_email: mailEmail,
        vote_date: formatDateKey(new Date(nowIso)),
        voted_at: nowIso,
      }),
    });
  }

  async function handleVotedSingle(acc: MailAccount) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "cooldown",
        assigned_to: null,
        cooldown_until: Date.now() + COOLDOWN_MS,
      }),
    });
    if (currentMember) {
      await sbFetch(`members?email=eq.${encodeURIComponent(currentMember.email)}`, {
        method: "PATCH",
        body: JSON.stringify({ vote_count: (currentMember.vote_count || 0) + 1 }),
      });
    }
    await recordVoteLog(acc.email);
    await loadAll(true);
    flash("Đã ghi nhận");
  }

  async function handleConfirm10Mails() {
    if (myAssignedMails.length < 10) return;
    const batch = myAssignedMails.slice(0, 10);
    const cooldownUntil = Date.now() + COOLDOWN_MS;
    await Promise.all(
      batch.map((acc) =>
        sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "cooldown",
            assigned_to: null,
            cooldown_until: cooldownUntil,
          }),
        })
      )
    );
    if (currentMember) {
      await sbFetch(`members?email=eq.${encodeURIComponent(currentMember.email)}`, {
        method: "PATCH",
        body: JSON.stringify({ vote_count: (currentMember.vote_count || 0) + 10 }),
      });
    }
    await Promise.all(batch.map((acc) => recordVoteLog(acc.email)));
    await loadAll(true);
    flash("Đã xác nhận 10 mail");
  }

  async function handleSkipSingle(acc: MailAccount) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "available", assigned_to: null, cooldown_until: null }),
    });
    await loadAll(true);
  }

  function openReportForMail(mailEmail: string) {
    setReportMailEmail(mailEmail);
    setCategory("Sai mật khẩu");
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
        status: "Chờ xử lý",
        reporter: currentMember
          ? `${currentMember.name} · ${currentMember.email}`
          : "Admin",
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
    flash("Đã gửi");
  }

  async function markReportDone(id: number) {
    await sbFetch(`reports?id=eq.${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Đã xử lý" }),
    });
    await loadAll(true);
  }

  function copyText(text: string) {
    navigator.clipboard?.writeText(text);
    flash("Đã copy");
  }

  const canAccessMain = isAdmin || currentMember?.status === "approved";

  if (loading) {
    return (
      <main className="wc-shell">
        <div className="wc-card wc-center">Đang tải</div>
        <style jsx global>{styles}</style>
      </main>
    );
  }

  if (!canAccessMain) {
    return (
      <main className="wc-shell">
        <section className="wc-card wc-auth">
          <div className="wc-brand">WECHOICE · HOÀNG TÔN</div>
          {!currentMember ? (
            <form onSubmit={handleLoginSubmit} className="wc-stack">
              <h1 className="wc-h1">Đăng nhập</h1>
              <input
                className="wc-input"
                type="text"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                placeholder="Tên hiển thị"
                required
              />
              <input
                className="wc-input"
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Email"
                required
              />
              <button className="wc-btn wc-primary" type="submit">Gửi yêu cầu</button>
            </form>
          ) : currentMember.status === "pending" ? (
            <div className="wc-stack">
              <h1 className="wc-h1">Đang chờ duyệt</h1>
              <div className="wc-sub">{currentMember.name} · {currentMember.email}</div>
              <button className="wc-btn wc-primary" onClick={() => loadAll()}>Kiểm tra lại</button>
              <button className="wc-btn wc-ghost" onClick={handleLogout}>Đổi tài khoản</button>
            </div>
          ) : (
            <div className="wc-stack">
              <h1 className="wc-h1">Bị từ chối</h1>
              <button className="wc-btn wc-ghost" onClick={handleLogout}>Quay lại</button>
            </div>
          )}
        </section>

        <div className="wc-center" style={{ marginTop: 14 }}>
          <button className="wc-btn wc-ghost" onClick={() => setShowAdminLogin(!showAdminLogin)}>
            Admin
          </button>
          {showAdminLogin && (
            <form onSubmit={handleAdminLogin} className="wc-card wc-stack wc-auth" style={{ marginTop: 10 }}>
              <input
                className="wc-input"
                type="password"
                value={adminInput}
                onChange={(e) => setAdminInput(e.target.value)}
                placeholder="Mật khẩu"
              />
              <button className="wc-btn wc-primary" type="submit">Vào</button>
            </form>
          )}
        </div>

        {notice && <div className="wc-toast">{notice}</div>}
        <style jsx global>{styles}</style>
      </main>
    );
  }

  return (
    <main className="wc-shell">
      <header className="wc-card wc-top">
        <div>
          <div className="wc-brand" style={{ marginBottom: 3 }}>WECHOICE · HOÀNG TÔN</div>
          <div className="wc-title">{isAdmin ? "Admin" : currentMember?.name}</div>
          <div className="wc-sub">
            {isAdmin ? `${totalTeamVotes} vote` : `${currentMember?.group || "Chưa chia nhóm"} · ${currentMember?.vote_count || 0} vote`}
          </div>
        </div>
        <button className="wc-btn wc-ghost" onClick={isAdmin ? handleAdminLogout : handleLogout}>
          Đăng xuất
        </button>
      </header>

      <nav className="wc-nav">
        <button className={tab === "vote" ? "wc-tab active" : "wc-tab"} onClick={() => setTab("vote")}>
          Vote
        </button>
        <button className={tab === "achievements" ? "wc-tab active" : "wc-tab"} onClick={() => setTab("achievements")}>
          Thành tích
        </button>
        <button className={tab === "leaderboard" ? "wc-tab active" : "wc-tab"} onClick={() => setTab("leaderboard")}>
          Bảng vàng
        </button>
        {isAdmin && (
          <button className={tab === "admin" ? "wc-tab active" : "wc-tab"} onClick={() => setTab("admin")}>
            Admin {pendingMembers.length > 0 ? `· ${pendingMembers.length}` : ""}
          </button>
        )}
      </nav>

      {tab === "vote" && (
        <section className="wc-stack">
          <div className="wc-kpis wc-kpis-2">
            <div className="wc-card wc-kpi accent-teal">
              <strong>{totalTeamVotes}</strong>
              <span>Tổng vote</span>
            </div>
            <div className="wc-card wc-kpi accent-amber">
              <strong>{myAssignedMails.length}</strong>
              <span>Mail đang giữ</span>
            </div>
          </div>

          <div className="wc-card wc-stack">
            <div className="wc-row-between">
              <h2 className="wc-h2">Danh sách mail</h2>
              <div className="wc-actions-inline">
                <button className="wc-btn wc-ghost" onClick={() => requestMailBatch(1)}>Nhận 1 mail</button>
                <button className="wc-btn wc-ghost" onClick={() => requestMailBatch(10)}>Nhận 10 mail</button>
                <button
                  className="wc-btn wc-amber"
                  disabled={myAssignedMails.length < 10}
                  onClick={handleConfirm10Mails}
                >
                  Xác nhận nộp 10 mail
                </button>
              </div>
            </div>

            {myAssignedMails.length === 0 ? (
              <div className="wc-empty">Chưa có mail</div>
            ) : (
              <div className="wc-stack">
                {myAssignedMails.map((acc) => (
                  <div key={acc.id} className="wc-mail-row">
                    <div className="wc-mail-info">
                      <div className="wc-mail-addr">{acc.email}</div>
                      <div className="wc-mail-pass">{acc.password}</div>
                    </div>
                    <div className="wc-actions-inline">
                      <button className="wc-btn wc-ghost" onClick={() => copyText(acc.email)}>Copy</button>
                      <button className="wc-btn wc-primary" onClick={() => handleVotedSingle(acc)}>Đã vote</button>
                      <button className="wc-btn wc-ghost" onClick={() => handleSkipSingle(acc)}>Skip</button>
                      <button className="wc-btn wc-danger" onClick={() => openReportForMail(acc.email)}>Báo cáo</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="wc-card wc-row-between">
            <span className="wc-sub">Sự cố</span>
            <button className="wc-btn wc-ghost" onClick={() => setReportOpen(!reportOpen)}>
              {reportOpen ? "Đóng" : "Báo cáo"}
            </button>
          </div>

          {reportOpen && (
            <form className="wc-card wc-stack" onSubmit={submitReport}>
              {reportMailEmail && <div className="wc-mail-addr">{reportMailEmail}</div>}
              <select className="wc-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>Sai mật khẩu</option>
                <option>Bị khóa / xác minh</option>
                <option>Lỗi trang bình chọn</option>
                <option>Khác</option>
              </select>
              <textarea
                className="wc-input"
                rows={2}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder="Chi tiết"
              />
              <button className="wc-btn wc-primary" type="submit">Gửi</button>
            </form>
          )}
        </section>
      )}

      {tab === "achievements" && (
        <section className="wc-card wc-stack">
          <div className="wc-subtabs">
            <button className={achTab === "overview" ? "wc-subtab active" : "wc-subtab"} onClick={() => setAchTab("overview")}>
              Tổng quan
            </button>
            <button className={achTab === "rankings" ? "wc-subtab active" : "wc-subtab"} onClick={() => setAchTab("rankings")}>
              BXH tổng
            </button>
            <button className={achTab === "by_day" ? "wc-subtab active" : "wc-subtab"} onClick={() => setAchTab("by_day")}>
              Theo ngày
            </button>
            <button className={achTab === "history" ? "wc-subtab active" : "wc-subtab"} onClick={() => setAchTab("history")}>
              Lịch sử
            </button>
          </div>

          {achTab === "overview" && (
            <div className="wc-stack">
              <div className="wc-hero-box">
                <div className="wc-hero-num">{totalTeamVotes}</div>
                <div className="wc-sub">Tổng tất cả vote mọi ngày</div>
              </div>
              <div className="wc-stack">
                {allRankings.map((m, i) => (
                  <div key={m.email} className={`wc-list-row ${i < 3 ? "top-row" : ""}`}>
                    <span><b className="wc-rank">{rankBadge(i)}</b> {m.name}</span>
                    <strong>{m.vote_count || 0}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {achTab === "rankings" && (
            <div className="wc-two-col">
              <div className="wc-panel-sub wc-stack">
                <h3 className="wc-h3">Toàn bộ</h3>
                {allRankings.length === 0 ? (
                  <div className="wc-empty">Chưa có dữ liệu</div>
                ) : (
                  allRankings.map((m, i) => (
                    <div key={m.email} className={`wc-list-row ${i < 3 ? "top-row" : ""}`}>
                      <span><b className="wc-rank">{rankBadge(i)}</b> {m.name}</span>
                      <strong>{m.vote_count || 0}</strong>
                    </div>
                  ))
                )}
              </div>
              <div className="wc-panel-sub wc-stack">
                <h3 className="wc-h3">Trong team</h3>
                {teamRankings.length === 0 ? (
                  <div className="wc-empty">Chưa có thành viên</div>
                ) : (
                  teamRankings.map((m, i) => (
                    <div key={m.email} className={`wc-list-row ${i < 3 ? "top-row" : ""}`}>
                      <span><b className="wc-rank">{rankBadge(i)}</b> {m.name}</span>
                      <strong>{m.vote_count || 0}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {achTab === "by_day" && (
            <div className="wc-stack">
              {votesByDay.length === 0 ? (
                <div className="wc-empty">Chưa có dữ liệu</div>
              ) : (
                votesByDay.map(([day, count]) => (
                  <div key={day} className="wc-list-row">
                    <span>{day}</span>
                    <strong className="wc-teal">{count}</strong>
                  </div>
                ))
              )}
            </div>
          )}

          {achTab === "history" && (
            <div className="wc-stack">
              {myHistory.length === 0 ? (
                <div className="wc-empty">Chưa có lịch sử</div>
              ) : (
                myHistory.map((log) => (
                  <div key={log.id} className="wc-list-row">
                    <div>
                      <div className="wc-mail-addr">{log.member_name}</div>
                      <div className="wc-sub">{log.mail_email || ""}</div>
                    </div>
                    <span className="wc-mono">{formatDateTimeHMS(log.voted_at)}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {tab === "leaderboard" && (
        <section className="wc-card wc-stack">
          <h2 className="wc-h2">Bảng vàng</h2>
          {goldenBoardMembers.length === 0 ? (
            <div className="wc-empty">Chưa có thành viên đã vote</div>
          ) : (
            <div className="wc-gold-grid">
              {goldenBoardMembers.map((m) => (
                <div key={m.email} className="wc-gold-chip">
                  <span className="wc-gold-name">{m.name}</span>
                  <span className="wc-sub">{m.group || "Chưa chia nhóm"}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "admin" && isAdmin && (
        <section className="wc-stack">
          <div className="wc-card wc-stack">
            <h2 className="wc-h2">Kho mail · {poolStats.total}</h2>
            <div className="wc-sub">
              Sẵn sàng {poolStats.available} · Đang giữ {poolStats.assigned} · Chờ {poolStats.cooldown} · Lỗi {poolStats.reported}
            </div>
            <form onSubmit={handleBulkUpload} className="wc-stack">
              <textarea
                className="wc-input"
                rows={4}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder={"mail1@gmail.com|pass1\nmail2@gmail.com|pass2"}
              />
              <div className="wc-actions-inline">
                <button className="wc-btn wc-primary" type="submit">Tải lên</button>
                {mailPool.length > 0 && (
                  <button className="wc-btn wc-ghost" type="button" onClick={clearAllMailPool}>Xóa hết</button>
                )}
              </div>
            </form>

            <div className="wc-stack" style={{ maxHeight: 260, overflowY: "auto" }}>
              {mailPool.map((acc) => {
                const cooling = acc.status === "cooldown" && acc.cooldown_until && now < acc.cooldown_until;
                return (
                  <div key={acc.id} className="wc-list-row">
                    <div>
                      <div className="wc-mail-addr">{acc.email}</div>
                      <div className="wc-sub">
                        {acc.status === "available" && "Sẵn sàng"}
                        {acc.status === "assigned" && acc.assigned_to}
                        {cooling && formatCooldown(acc.cooldown_until)}
                        {acc.status === "reported" && "Lỗi"}
                      </div>
                    </div>
                    <div className="wc-actions-inline">
                      {acc.status !== "available" && (
                        <button className="wc-btn wc-ghost" onClick={() => resetAccountToAvailable(acc.id)}>Reset</button>
                      )}
                      <button className="wc-btn wc-danger" onClick={() => deleteAccount(acc.id)}>Xóa</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="wc-card wc-stack">
            <h2 className="wc-h2">Thành viên</h2>
            {members.map((m) => (
              <div key={m.email} className="wc-member-card">
                <div className="wc-row-between">
                  <div>
                    <div className="wc-mail-addr">{m.name}</div>
                    <div className="wc-sub">{m.email} · {m.status} · {m.vote_count || 0}</div>
                  </div>
                  <div className="wc-actions-inline">
                    {m.status !== "approved" && (
                      <button className="wc-btn wc-primary" onClick={() => updateMemberStatus(m.email, "approved")}>Duyệt</button>
                    )}
                    {m.status !== "rejected" && (
                      <button className="wc-btn wc-ghost" onClick={() => updateMemberStatus(m.email, "rejected")}>Từ chối</button>
                    )}
                    <button className="wc-btn wc-danger" onClick={() => deleteMember(m.email)}>Xóa</button>
                  </div>
                </div>
                <div className="wc-actions-inline">
                  <select
                    className="wc-input"
                    style={{ width: "auto" }}
                    value={groupDrafts[m.email] ?? m.group ?? "Chưa chia nhóm"}
                    onChange={(e) => setGroupDrafts((prev) => ({ ...prev, [m.email]: e.target.value }))}
                  >
                    {GROUP_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <button className="wc-btn wc-ghost" onClick={() => saveMemberGroup(m.email)}>Lưu nhóm</button>
                </div>
              </div>
            ))}
          </div>

          <div className="wc-card wc-stack">
            <h2 className="wc-h2">Báo cáo</h2>
            {reports.map((r) => (
              <div key={r.id} className="wc-list-row">
                <div>
                  <div className="wc-mail-addr">{r.category}</div>
                  <div className="wc-sub">{r.mail_email || ""} · {r.detail || ""} · {r.status}</div>
                </div>
                {r.status !== "Đã xử lý" && (
                  <button className="wc-btn wc-ghost" onClick={() => markReportDone(r.id)}>Xong</button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {notice && <div className="wc-toast">{notice}</div>}
      <style jsx global>{styles}</style>
    </main>
  );
}

const styles = `
  :root {
    --bg: #090c12;
    --surface: #111622;
    --surface-2: #0c1019;
    --border: #232b3d;
    --text: #eef2f8;
    --muted: #8f9bb3;
    --teal: #2dd4bf;
    --teal-ink: #042f2e;
    --amber: #f59e0b;
    --amber-ink: #2b1900;
    --indigo: #818cf8;
    --danger-bg: #271319;
    --danger-border: #632735;
    --danger-ink: #fda4af;
  }
  body {
    margin: 0;
    background: radial-gradient(circle at 15% 0%, #152136 0%, var(--bg) 52%);
    color: var(--text);
    font-family: system-ui, -apple-system, sans-serif;
    min-height: 100vh;
  }
  .wc-shell {
    max-width: 960px;
    margin: 0 auto;
    padding: 18px 14px 56px;
  }
  .wc-auth { max-width: 420px; margin: 28px auto 0; }
  .wc-card {
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 15px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  }
  .wc-panel-sub {
    background: var(--surface-2);
    border: 1px solid #1d2434;
    border-radius: 14px;
    padding: 12px;
  }
  .wc-stack { display: flex; flex-direction: column; gap: 10px; }
  .wc-row-between {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .wc-actions-inline { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .wc-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .wc-brand { font-size: 11px; letter-spacing: 0.12em; color: var(--teal); font-weight: 700; margin-bottom: 8px; }
  .wc-title { font-size: 19px; font-weight: 700; }
  .wc-h1 { margin: 0; font-size: 22px; }
  .wc-h2 { margin: 0; font-size: 16px; }
  .wc-h3 { margin: 0; font-size: 14px; color: #cbd5e1; }
  .wc-sub { font-size: 12px; color: var(--muted); }
  .wc-teal { color: var(--teal); }
  .wc-mono { font-size: 12px; color: #cbd5e1; font-variant-numeric: tabular-nums; }
  .wc-center { text-align: center; }
  .wc-empty { text-align: center; padding: 20px; color: var(--muted); font-size: 13px; }
  .wc-nav {
    display: flex;
    gap: 7px;
    overflow-x: auto;
    margin-bottom: 12px;
    padding-bottom: 2px;
  }
  .wc-tab, .wc-subtab {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted);
    border-radius: 11px;
    padding: 8px 14px;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }
  .wc-tab.active {
    background: linear-gradient(135deg, var(--teal), #38bdf8);
    color: var(--teal-ink);
    border-color: transparent;
    font-weight: 700;
  }
  .wc-subtabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .wc-subtab.active {
    background: #1e293b;
    color: var(--text);
    border-color: #475569;
    font-weight: 600;
  }
  .wc-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
  .wc-kpis-2 { grid-template-columns: repeat(2, 1fr); }
  .wc-kpi { text-align: center; position: relative; overflow: hidden; }
  .wc-kpi strong { display: block; font-size: 24px; }
  .wc-kpi span { font-size: 12px; color: var(--muted); }
  .accent-teal { border-top: 3px solid var(--teal); }
  .accent-amber { border-top: 3px solid var(--amber); }
  .wc-hero-box {
    background: linear-gradient(135deg, rgba(45, 212, 191, 0.14), rgba(56, 189, 248, 0.08));
    border: 1px solid rgba(45, 212, 191, 0.35);
    border-radius: 14px;
    padding: 18px;
    text-align: center;
  }
  .wc-hero-num { font-size: 40px; font-weight: 800; line-height: 1.05; color: var(--teal); }
  .wc-mail-row, .wc-list-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 11px;
    background: var(--surface-2);
    border: 1px solid #1c2434;
    flex-wrap: wrap;
  }
  .top-row { border-color: rgba(245, 158, 11, 0.35); background: rgba(245, 158, 11, 0.06); }
  .wc-rank { margin-right: 4px; color: var(--amber); }
  .wc-mail-addr { font-size: 13px; font-weight: 600; word-break: break-all; }
  .wc-mail-pass { font-size: 12px; color: var(--muted); }
  .wc-member-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 11px 12px;
    border-radius: 11px;
    background: var(--surface-2);
    border: 1px solid #1c2434;
  }
  .wc-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  @media (max-width: 720px) { .wc-two-col { grid-template-columns: 1fr; } }
  .wc-gold-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; }
  .wc-gold-chip {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 11px 12px;
    border-radius: 12px;
    background: linear-gradient(145deg, rgba(245, 158, 11, 0.14), rgba(17, 22, 34, 0.9));
    border: 1px solid rgba(245, 158, 11, 0.32);
  }
  .wc-gold-name { font-size: 14px; font-weight: 700; color: #fde68a; }
  .wc-input {
    width: 100%;
    box-sizing: border-box;
    padding: 9px 11px;
    border-radius: 10px;
    border: 1px solid #2b354b;
    background: #090d14;
    color: var(--text);
    font-size: 13px;
  }
  .wc-btn {
    border: 1px solid transparent;
    border-radius: 10px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .wc-btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .wc-primary { background: var(--teal); color: var(--teal-ink); }
  .wc-amber { background: var(--amber); color: var(--amber-ink); }
  .wc-ghost { background: #192132; color: var(--text); border-color: #2c3852; }
  .wc-danger { background: var(--danger-bg); color: var(--danger-ink); border-color: var(--danger-border); }
  .wc-toast {
    position: fixed;
    bottom: 18px;
    left: 50%;
    transform: translateX(-50%);
    background: var(--text);
    color: var(--bg);
    padding: 8px 16px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 700;
    z-index: 50;
  }
`;
