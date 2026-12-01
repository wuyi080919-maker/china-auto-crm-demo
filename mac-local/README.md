# Mac 本地版 China Auto Export CRM

此目录保存 Mac 本地版的前端和 FastAPI 后端源代码。它使用本机 SQLite 数据库；GitHub Pages 演示版位于仓库根目录，两者互不连接。

## 本地运行

需要 Python 3.11 或更新版本。

```bash
cd backend
python3 -m venv ../.venv
source ../.venv/bin/activate
pip install -r requirements.txt
export ADMIN_USERNAME='你的登录用户名'
export ADMIN_PASSWORD='你设置的强密码'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

首次启动时设置的用户名和密码会创建本地管理员账户。数据库会保存在 `backend/crm.db`，运行时密钥保存在 `backend/.secret_key`。这两类文件只应留在自己的电脑上，勿提交到 GitHub。

访问 `http://127.0.0.1:8000` 可在 Mac 使用；同一 Wi-Fi 下的其他设备可使用 Mac 的局域网 IP 地址访问。

## 数据与隐私

此仓库只保存程序源码和静态图片，不含客户数据库、桌面备份、移动数据包、Excel 导出文件、登录密钥或本地虚拟环境。Mac 客户数据保存在本机 `backend/crm.db` 和桌面备份目录中，不会通过提交代码上传。

`.gitignore` 已排除常见数据库、备份、密钥和数据包文件。提交前仍请检查待提交文件，确保没有客户资料。
