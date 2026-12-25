async function load() {
  const [users, list] = await Promise.all([api("/users"), api("/donations"), showStats()]);
  $("users").innerHTML = users.map((u) => `<div class="card"><b>${esc(u.name)}</b><br>${esc(u.email)}<br>${u.role}<br>
    ${button("verify", u.id, u.verified ? "Verification hatayein" : "Verify karein")}</div>`).join("") || empty;
  $("list").innerHTML = list.map((d) => card(d)).join("") || empty;
}
$("users").onclick = async (e) => {
  if (!e.target.dataset.id) return;
  await api(`/users/${e.target.dataset.id}/verify`, {});
  load();
};
guard("admin").then((me) => me && load());
guard("admin").then(async (me) => {
  if (!me) return;
  const rows = await api("/messages");
  $("messages").innerHTML = rows.map((m) =>
    `<div class="card"><b>${esc(m.name)}</b><br>${esc(m.email)}<p>${esc(m.message)}</p></div>`).join("") || empty;
});

if ($("csv")) $("csv").onclick = async (e) => {
  e.preventDefault();
  const cols = ["id", "donor", "food", "quantity", "location", "status", "volunteer"];
  const cell = (v) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const rows = (await api("/donations")).map((d) => cols.map((c) => cell(d[c])).join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([[cols.join(","), ...rows].join("\n")], { type: "text/csv" }));
  link.download = "report.csv";
  link.click();
};
