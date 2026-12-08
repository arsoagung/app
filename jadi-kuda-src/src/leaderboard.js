// Leaderboard lewat Supabase (project yang sama dengan app pribadi lainnya).
// Key di bawah adalah anon key (publik by design); tabel dilindungi RLS dan
// hanya bisa diakses lewat fungsi jadikuda_submit / jadikuda_top.
const URL_BASE = 'https://kkrphmvdxxpzdglljoqa.supabase.co';
const KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtrcnBobXZkeHhwemRnbGxqb3FhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NDExODIsImV4cCI6MjEwNzAxNzE4Mn0.eN7KzESeMbd2y-ZGq16G9WvFsYuvFOeHSAC72WPyGR0';

async function rpc(fn, body) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 10000);
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(to);
  }
}

export const submitScore = ({ name, score, time, distance }) =>
  rpc('jadikuda_submit', { p_name: name, p_score: Math.round(score), p_time: +time.toFixed(2), p_distance: +distance.toFixed(2) });

export const fetchTop = () => rpc('jadikuda_top', {});

// Teks info peringkat setelah skor dikirim.
export function rankMessage(r) {
  const n = (v) => Number(v).toLocaleString('id-ID');
  if (r.improved) {
    if (r.in_top) return `Skor tercatat. Kamu peringkat #${r.rank}, masuk 10 besar!`;
    const need = r.cutoff_score != null ? ` 10 besar mulai dari skor ${n(r.cutoff_score)}.` : '';
    return `Skor tercatat. Peringkat kamu #${r.rank} dari ${r.total}.${need}`;
  }
  const where = r.in_top ? `Kamu tetap di 10 besar, peringkat #${r.rank}.` : `Peringkat kamu #${r.rank} dari ${r.total}.`;
  return `Skor terbaikmu (${n(r.best_score)}) lebih tinggi, jadi tidak diganti. ${where}`;
}
