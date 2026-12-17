window.rollbackMobileImport = async function () {
  if (!confirm("恢复为上一次导入前的 Pages 浏览器资料？")) return;
  try {
    await api("/backup/mobile/rollback", { method: "POST" });
    go("dashboard");
    toast("已恢复导入前的 Pages 浏览器资料");
  } catch (e) { toast(e.message); }
};
