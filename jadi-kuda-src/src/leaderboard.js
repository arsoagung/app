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

// Perkiraan peringkat sebelum nama diisi (dihitung dari 10 besar yang ada).
export function previewMessage(rows, score, time) {
  const n = (v) => Number(v).toLocaleString('id-ID');
  const ahead = rows.filter((r) => r.score > score || (r.score === score && r.time < time)).length;
  const rank = ahead + 1;
  if (rows.length < 10 || rank <= 10) return `Dengan skor ${n(score)}, kamu di peringkat #${rank}. Masuk 10 besar!`;
  const last = rows[rows.length - 1];
  return `Skor ${n(score)} belum masuk 10 besar. Skor peringkat 10 saat ini ${n(last.score)}.`;
}
