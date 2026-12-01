// Pages 版本使用浏览器本地存储；隐藏只适用于 Mac 本地服务器的操作。
window.openAccountMenu = function () {
  $("modal-title").textContent = "设置 · Pages 本地数据";
  $("modal-body").innerHTML = '<p class="muted">数据只保存在当前 Safari 浏览器中。此处的移动数据包用于和 Mac 本地 CRM 手动交接；导入会替换本机 Pages 当前资料，请先导出需要保留的数据。</p><div class="modal-actions mobile-data-actions"><button type="button" class="outline" onclick="closeModal()">返回</button><button type="button" class="outline" onclick="document.getElementById(\'mobile-data-file\').click()">导入移动数据包</button><button type="button" onclick="exportMobileDataPackage()">导出移动数据包</button></div><input id="mobile-data-file" type="file" accept=".crmdata,.json,application/json" hidden onchange="importMobileDataPackage(this)"><p class="muted">如果刚才导入了错误的数据包，可以恢复导入前保存在本机浏览器中的资料。</p><div class="modal-actions"><button type="button" class="outline" onclick="rollbackMobileImport()">撤销上次导入</button></div>';
  showModal();
};

window.rollbackMobileImport = async function () {
  if (!confirm("恢复为上一次导入前的 Pages 浏览器资料？")) return;
  try {
    await api("/backup/mobile/rollback", { method: "POST" });
    closeModal();
    go("dashboard");
    toast("已恢复导入前的 Pages 浏览器资料");
  } catch (e) { toast(e.message); }
};
