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

    const failed = [mRes, pRes, rRes, lRes].find((r) => r.status === "rejected") as
      | PromiseRejectedResult
      | undefined;
    if (failed && !silent) {
      flash("Lỗi tải dữ liệu", 3500);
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
  },
