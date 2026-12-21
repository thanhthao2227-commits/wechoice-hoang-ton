'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  assigned_until?: number | null;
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
const ASSIGN_HOLD_MS = 70 * 60 * 1000; // Giữ mail 70 phút rồi trả về kho
const COOLDOWN_MS = 60 * 60 * 1000; // Sau khi vote nghỉ 60 phút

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

function formatCountdownMMSS(until?: number | null, now = Date.now()) {
  if (!until) return "70:00";
  const diff = Math.max(0, until - now);
  const totalSecs = Math.floor(diff / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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

  const releasingRef = useRef(false);

  const flash = useCallback((msg: string, ms = 2600) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), ms);
  }, []);

  const releaseExpiredMails = useCallback(
    async (ids: string[], notify = false) => {
      if (!ids.length || releasingRef.current) return;
      releasingRef.current = true;
      try {
        await Promise.allSettled(
          ids.map((id) =>
            sbFetch(`mail_pool?id=eq.${encodeURIComponent(id)}`, {
              method: "PATCH",
              body: JSON.stringify({
                status: "available",
                assigned_to: null,
                assigned_until: null,
                cooldown_until: null,
              }),
            })
          )
        );
        setMailPool((prev) =>
          prev.map((a) =>
            ids.includes(a.id)
              ? {
                  ...a,
                  status: "available",
                  assigned_to: null,
                  assigned_until: null,
                  cooldown_until: null,
                }
              : a
          )
        );
        if (notify) {
          flash(`Đã trả ${ids.length} mail hết hạn về kho`, 3200);
        }
      } finally {
        releasingRef.current = false;
      }
    },
    [flash]
  );

  const loadAll = useCallback(
    async (silent = false) => {
      if (!SUPABASE_URL || !SUPABASE_KEY) {
        setLoading(false);
        return;
      }
      const [mRes, pRes, rRes, lRes] = await Promise.allSettled([
        sbFetch("members?select=*"),
        sbFetch("mail_pool?select=*"),
        sbFetch("reports?select=*"),
        sbFetch("vote_logs?select=*&order=voted_at.desc"),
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
          .filter((a) => {
            const cooldownExpired =
              a.status === "cooldown" && a.cooldown_until && currentTime >= a.cooldown_until;
            const holdExpired =
              a.status === "assigned" && a.assigned_until && currentTime >= a.assigned_until;
            return Boolean(cooldownExpired || holdExpired);
          })
          .map((a) => a.id);

        setMailPool(
          poolList.map((a) =>
            expiredIds.includes(a.id)
              ? {
                  ...a,
                  status: "available",
                  assigned_to: null,
                  assigned_until: null,
                  cooldown_until: null,
                }
              : a
          )
        );

        if (expiredIds.length > 0) {
          await releaseExpiredMails(expiredIds, false);
        }
      }

      if (rRes.status === "fulfilled") setReports(rRes.value || []);
      if (lRes.status === "fulfilled") {
        const logs: VoteLog[] = lRes.value || [];
        logs.sort((a, b) => new Date(b.voted_at).getTime() - new Date(a.voted_at).getTime());
        setVoteLogs(logs);
      }

      const failed = [mRes, pRes, rRes, lRes].find((r) => r.status === "rejected") as
        | PromiseRejectedResult
        | undefined;
      if (failed && !silent) {
        flash("Lỗi tải dữ liệu", 3500);
      }
      setLoading(false);
    },
    [flash, releaseExpiredMails]
  );

  useEffect(() => {
    const savedEmail = localStorage.getItem("wc-current-email");
    if (savedEmail) setCurrentEmail(savedEmail);
    const savedAdmin = localStorage.getItem("wc-is-admin");
    if (savedAdmin === "true") setIsAdmin(true);
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setMailPool((prev) => {
        const expiredIds = prev
          .filter((a) => {
            const holdExpired =
              a.status === "assigned" && a.assigned_until && currentTime >= a.assigned_until;
            const cooldownExpired =
              a.status === "cooldown" && a.cooldown_until && currentTime >= a.cooldown_until;
            return Boolean(holdExpired || cooldownExpired);
          })
          .map((a) => a.id);

        if (expiredIds.length > 0) {
          void releaseExpiredMails(expiredIds, true);
        }
        return prev;
      });
    }, 1000);

    const sync = window.setInterval(() => {
      void loadAll(true);
    }, 15000);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(sync);
    };
  }, [loadAll, releaseExpiredMails]);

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
        (acc) =>
          acc.status === "assigned" &&
          acc.assigned_to?.toLowerCase() === actorKey &&
          (!acc.assigned_until || now < acc.assigned_until)
      ),
    [mailPool, actorKey, now]
  );

  const poolStats = useMemo(() => {
    const available = mailPool.filter((a) => {
      if (a.status === "available") return true;
      if (a.status === "cooldown" && a.cooldown_until && now >= a.cooldown_until) return true;
      if (a.status === "assigned" && a.assigned_until && now >= a.assigned_until) return true;
      return false;
    }).length;
    const assigned = mailPool.filter(
      (a) => a.status === "assigned" && (!a.assigned_until || now < a.assigned_until)
    ).length;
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
    () =>
      isAdmin
        ? voteLogs
        : voteLogs.filter((l) => (l.member_email || "").toLowerCase() === actorKey),
    [voteLogs, isAdmin, actorKey]
  );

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
      body: JSON.stringify({
        status: "available",
        assigned_to: null,
        assigned_until: null,
        cooldown_until: null,
      }),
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
    const currentTime = Date.now();
    const freeList = mailPool
      .filter(
        (a) =>
          a.status === "available" ||
          (a.status === "assigned" && a.assigned_until && currentTime >= a.assigned_until) ||
          (a.status === "cooldown" && a.cooldown_until && currentTime >= a.cooldown_until)
      )
      .slice(0, count);

    if (!freeList.length) {
      flash("Hết mail rảnh");
      return;
    }

    const assignedUntil = currentTime + ASSIGN_HOLD_MS;
    await Promise.all(
      freeList.map((acc) =>
        sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "assigned",
            assigned_to: actorKey,
            assigned_until: assignedUntil,
            cooldown_until: null,
          }),
        })
      )
    );
    await loadAll(true);
    flash(`Đã nhận ${freeList.length} mail (giữ 70:00)`);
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

  async function submitMailBatch(batch: MailAccount[], label: string) {
    if (!batch.length) return;
    const cooldownUntil = Date.now() + COOLDOWN_MS;
    await Promise.all(
      batch.map((acc) =>
        sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "cooldown",
            assigned_to: null,
            assigned_until: null,
            cooldown_until: cooldownUntil,
          }),
        })
      )
    );
    if (currentMember) {
      await sbFetch(`members?email=eq.${encodeURIComponent(currentMember.email)}`, {
        method: "PATCH",
        body: JSON.stringify({ vote_count: (currentMember.vote_count || 0) + batch.length }),
      });
    }
    await Promise.all(batch.map((acc) => recordVoteLog(acc.email)));
    await loadAll(true);
    flash(label);
  }

  async function handleVotedSingle(acc: MailAccount) {
    await submitMailBatch([acc], "Đã ghi nhận");
  }

  async function handleConfirm10Mails() {
    if (myAssignedMails.length < 10) return;
    await submitMailBatch(myAssignedMails.slice(0, 10), "Đã xác nhận 10 mail");
  }

  async function handleSubmitAllMails() {
    if (myAssignedMails.length === 0) return;
    await submitMailBatch(myAssignedMails, `Đã nộp tất cả ${myAssignedMails.length} mail`);
  }

  async function handleSkipSingle(acc: MailAccount) {
    await sbFetch(`mail_pool?id=eq.${encodeURIComponent(acc.id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "available",
        assigned_to: null,
        assigned_until: null,
        cooldown_until: null,
      }),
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
        body: JSON.stringify({
          status: "reported",
          assigned_to: null,
          assigned_until: null,
          cooldown_until: null,
        }),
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

  function copyText(text: string, label = "Đã copy") {
    navigator.clipboard?.writeText(text);
    flash(label);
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
        <section className="wc-card">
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
            <form onSubmit={handleAdminLogin} className="wc-card wc-stack" style={{ marginTop: 10 }}>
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
          <div className="wc-title">{isAdmin ? "Admin" : currentMember?.name}</div>
          <div className="wc-sub">
            {isAdmin
              ? `${totalTeamVotes} vote`
              : `${currentMember?.group || "Chưa chia nhóm"} · ${currentMember?.vote_count || 0} vote`}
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
            <div className="wc-card wc-kpi">
              <strong>{totalTeamVotes}</strong>
              <span>Tổng vote</span>
            </div>
            <div className="wc-card wc-kpi">
              <strong>{myAssignedMails.length}</strong>
              <span>Mail đang giữ (70:00)</span>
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
                <button
                  className="wc-btn wc-violet"
                  disabled={myAssignedMails.length === 0}
                  onClick={handleSubmitAllMails}
                >
                  Nộp tất cả
                </button>
              </div>
            </div>

            {myAssignedMails.length === 0 ? (
              <div className="wc-empty">Chưa có mail</div>
            ) : (
              <div className="wc-stack">
                {myAssignedMails.map((acc) => {
                  const isExpiringSoon =
                    acc.assigned_until && acc.assigned_until - now <= 5 * 60 * 1000;
                  return (
                    <div key={acc.id} className="wc-mail-row">
                      <div className="wc-mail-info">
                        <div className="wc-mail-meta">
                          <span className="wc-mail-addr">{acc.email}</span>
                          <span className={isExpiringSoon ? "wc-timer warn" : "wc-timer"}>
                            {formatCountdownMMSS(acc.assigned_until, now)}
                          </span>
                        </div>
                        <div className="wc-mail-pass">{acc.password}</div>
                      </div>
                      <div className="wc-actions-inline">
                        <button className="wc-btn wc-copy" onClick={() => copyText(acc.email, "Đã copy mail")}>Copy mail</button>
                        <button className="wc-btn wc-copy" onClick={() => copyText(acc.password, "Đã copy pass")}>Copy pass</button>
                        <button className="wc-btn wc-primary" onClick={() => handleVotedSingle(acc)}>Đã vote</button>
                        <button className="wc-btn wc-ghost" onClick={() => handleSkipSingle(acc)}>Skip</button>
                        <button className="wc-btn wc-danger" onClick={() => openReportForMail(acc.email)}>Báo cáo</button>
                      </div>
                    </div>
                  );
                })}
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
              <div className="wc-hero-num">{totalTeamVotes}</div>
              <div className="wc-sub">Tổng tất cả vote mọi ngày</div>
              <div className="wc-stack">
                {allRankings.map((m, i) => (
                  <div key={m.email} className="wc-list-row">
                    <span>#{i + 1} · {m.name}</span>
                    <strong>{m.vote_count || 0}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {achTab === "rankings" && (
            <div className="wc-two-col">
              <div className="wc-card wc-stack">
                <h2 className="wc-h2">Toàn bộ</h2>
                {allRankings.length === 0 ? (
                  <div className="wc-empty">Chưa có dữ liệu</div>
                ) : (
                  allRankings.map((m, i) => (
                    <div key={m.email} className="wc-list-row">
                      <span>#{i + 1} · {m.name}</span>
                      <strong>{m.vote_count || 0}</strong>
                    </div>
                  ))
                )}
              </div>
              <div className="wc-card wc-stack">
                <h2 className="wc-h2">Trong team</h2>
                {teamRankings.length === 0 ? (
                  <div className="wc-empty">Chưa có thành viên</div>
                ) : (
                  teamRankings.map((m, i) => (
                    <div key={m.email} className="wc-list-row">
                      <span>#{i + 1} · {m.name}</span>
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
                    <strong>{count}</strong>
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
            <div className="wc-stack">
              {goldenBoardMembers.map((m) => (
                <div key={m.email} className="wc-list-row">
                  <span>{m.name}</span>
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
                const holding =
                  acc.status === "assigned" && acc.assigned_until && now < acc.assigned_until;
                const cooling =
                  acc.status === "cooldown" && acc.cooldown_until && now < acc.cooldown_until;
                return (
                  <div key={acc.id} className="wc-list-row">
                    <div>
                      <div className="wc-mail-addr">{acc.email}</div>
                      <div className="wc-sub">
                        {acc.status === "available" && "Sẵn sàng"}
                        {holding && `${acc.assigned_to} · giữ ${formatCountdownMMSS(acc.assigned_until, now)}`}
                        {acc.status === "assigned" && !holding && "Hết hạn giữ (đang trả kho)"}
                        {cooling && `Chờ ${formatCountdownMMSS(acc.cooldown_until, now)}`}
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
  body {
    margin: 0;
    background: linear-gradient(180deg, #eff6ff 0%, #f8fbff 55%, #fefce8 100%);
    color: #0f172a;
    font-family: system-ui, -apple-system, sans-serif;
    min-height: 100vh;
  }
  .wc-shell {
    max-width: 960px;
    margin: 0 auto;
    padding: 18px 14px 52px;
  }
  .wc-card {
    background: #ffffff;
    border: 1px solid #bfdbfe;
    border-radius: 14px;
    padding: 14px;
    box-shadow: 0 2px 8px rgba(37, 99, 235, 0.06);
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
  .wc-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
  .wc-brand { font-size: 12px; letter-spacing: 0.08em; color: #1d4ed8; font-weight: 700; margin-bottom: 8px; }
  .wc-title { font-size: 18px; font-weight: 700; color: #0f172a; }
  .wc-h1 { margin: 0; font-size: 22px; color: #0f172a; }
  .wc-h2 { margin: 0; font-size: 16px; color: #0f172a; }
  .wc-sub { font-size: 12px; color: #475569; }
  .wc-mono { font-size: 12px; color: #1e3a8a; font-variant-numeric: tabular-nums; }
  .wc-center { text-align: center; }
  .wc-empty { text-align: center; padding: 20px; color: #64748b; font-size: 13px; }
  .wc-nav {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    margin-bottom: 12px;
    padding-bottom: 2px;
  }
  .wc-tab, .wc-subtab {
    border: 1px solid #93c5fd;
    background: #eff6ff;
    color: #1e3a8a;
    border-radius: 10px;
    padding: 8px 12px;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }
  .wc-tab.active, .wc-subtab.active {
    background: #2563eb;
    color: #ffffff;
    border-color: #2563eb;
    font-weight: 600;
  }
  .wc-subtabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .wc-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .wc-kpis-2 { grid-template-columns: repeat(2, 1fr); }
  .wc-kpi {
    text-align: center;
    background: linear-gradient(180deg, #ffffff 0%, #fef9c3 100%);
    border-color: #fde047;
  }
  .wc-kpi strong { display: block; font-size: 23px; color: #1d4ed8; }
  .wc-kpi span { font-size: 12px; color: #854d0e; font-weight: 600; }
  .wc-hero-num { font-size: 38px; font-weight: 800; line-height: 1.1; color: #1d4ed8; }
  .wc-mail-row, .wc-list-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: #f8fbff;
    border: 1px solid #dbeafe;
    flex-wrap: wrap;
  }
  .wc-mail-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .wc-mail-addr { font-size: 13px; font-weight: 600; color: #0f172a; word-break: break-all; }
  .wc-mail-pass { font-size: 12px; color: #475569; margin-top: 2px; }
  .wc-timer {
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 2px 8px;
    border-radius: 999px;
    background: #dbeafe;
    color: #1e40af;
    border: 1px solid #93c5fd;
  }
  .wc-timer.warn {
    background: #fef08a;
    color: #854d0e;
    border-color: #facc15;
  }
  .wc-member-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: #f8fbff;
    border: 1px solid #dbeafe;
  }
  .wc-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  @media (max-width: 700px) { .wc-two-col { grid-template-columns: 1fr; } }
  .wc-input {
    width: 100%;
    box-sizing: border-box;
    padding: 9px 11px;
    border-radius: 10px;
    border: 1px solid #93c5fd;
    background: #ffffff;
    color: #0f172a;
    font-size: 13px;
  }
  .wc-btn {
    border: 1px solid transparent;
    border-radius: 9px;
    padding: 7px 11px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .wc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .wc-primary { background: #2563eb; color: #ffffff; }
  .wc-amber { background: #fef08a; color: #713f12; border-color: #facc15; }
  .wc-violet { background: #eab308; color: #ffffff; }
  .wc-copy { background: #dbeafe; color: #1e40af; border-color: #93c5fd; }
  .wc-ghost { background: #f0f9ff; color: #0f172a; border-color: #bae6fd; }
  .wc-danger { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
  .wc-toast {
    position: fixed;
    bottom: 18px;
    left: 50%;
    transform: translateX(-50%);
    background: #1d4ed8;
    color: #fef9c3;
    border: 1px solid #fde047;
    padding: 8px 16px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 700;
    z-index: 50;
  }
`;
