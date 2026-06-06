# Prysmilo

Prysmilo 是一个本地部署的 OpenAI 兼容 AI 图片工作台。它提供干净的 Web 界面和 FastAPI 后端，用于文生图、图生图、图片管理、调用日志、用户密钥、备份，以及多个上游服务的统一管理与切换。

项目适合作为第三方 OpenAI 兼容 API 的本地工作台。浏览器请求会访问本地 `/api/*` 和 `/v1/*` 路由，图片与文本生成请求由后端转发到你在页面中配置的上游服务。
<img width="2560" height="1271" alt="image" src="https://github.com/user-attachments/assets/e9a1ec4d-0ab3-40c8-b743-3a5762385fb0" />

## 主要功能

- 文生图与图生图任务，支持 OpenAI 兼容图片接口。
- 在线提示词示例库，内置 PromptFrame 示例快照和图片缓存，可搜索、筛选、复制提示词、填入输入框，并把示例图加入参考图。
- 多上游配置，支持 `base_url`、`api_key`、默认图片模型、默认文本模型、启用/禁用、连通测试和主动切换。
- OpenAI 兼容接口：`/v1/models`、`/v1/images/generations`、`/v1/images/edits`、`/v1/chat/completions`、`/v1/responses`。
- 异步图片任务接口：`/api/image-tasks/*`，前端通过轮询查看任务状态。
- 本地图库，支持图片预览、标签、删除和下载。
- 调用日志，记录模型、耗时、状态、错误信息和生成图片预览。
- 管理员登录、用户密钥管理、基础设置和可选备份能力。

## 最新更新

当前版本：`1.1.9`

本次更新重点是图片会话历史的服务端持久化，以及提示词示例图片缓存从 Git 仓库拆分到 Release 图片包：

- 图片工作台历史会话改为保存到服务端 `data/image_conversations.db`。
- 同一登录用户在不同浏览器中可以看到同一份图片会话历史。
- 首次打开图片页时会自动把旧浏览器 IndexedDB 历史迁移到服务端。
- 备份中的“图片任务记录”会同时包含 SQLite 会话历史库。
- `promptData/prompt_example_images/` 不再提交到 Git，避免拉取代码时下载数百 MB 示例图片。
- 管理员可在示例弹窗中点击“同步本地图片”，从 GitHub Release 分包下载完整图片缓存并解压到本地。
- 示例图片展示默认仍优先使用远程图片地址，本地同步后的图片作为离线和远程失败时的兜底缓存。

完整说明见 [1.1.9.md](1.1.9.md)。

## 技术栈

- 后端：Python 3.13、FastAPI、Uvicorn、curl-cffi、httpx
- 前端：Next.js、React、TypeScript、Tailwind CSS、Radix UI
- 存储：默认本地 JSON + SQLite，用户密钥支持 JSON、SQLite、Postgres、Git 后端

## 快速开始

推荐新用户优先使用 Docker 运行。Docker 会在容器里安装 Python 和 Node 依赖，最不容易受本机环境影响。

本文默认以 Windows PowerShell 为主要使用环境。macOS / Linux 命令会放在对应小节中作为补充。

### 1. 准备配置

在项目根目录打开 PowerShell，复制配置模板：

```powershell
Copy-Item config.example.json config.json
```

macOS / Linux 可使用：

```bash
cp config.example.json config.json
```

然后设置管理员登录密钥。Windows 用户任选一种方式：

- 编辑 `config.json`，把 `"auth-key": ""` 改成自己的登录密钥。
- 或者用环境变量覆盖 `config.json`。

临时环境变量方式：

```powershell
$env:PRYSMILO_AUTH_KEY="your_admin_login_key"
```

macOS / Linux 可使用：

```bash
export PRYSMILO_AUTH_KEY="your_admin_login_key"
```

`auth-key` 是首次进入页面时使用的管理员登录密钥。没有设置时，后端会拒绝启动。

### 2. Windows Docker 运行，推荐

先确认 Docker Desktop 已经启动，然后在项目根目录执行：

```powershell
docker compose up -d --build
```

默认访问：

```text
http://127.0.0.1:3000
```

查看运行日志：

```powershell
docker compose logs -f app
```

停止服务：

```powershell
docker compose down
```

`docker-compose.yml` 会把本地 `./data` 和 `./config.json` 挂载到容器中。图片、调用日志、用户密钥等运行数据会保存在本地 `data/` 目录。

仓库内的 `promptData/` 会被复制进镜像，用于内置提示词示例库。仓库默认只包含示例列表快照 `prompt_examples_cache.json`，不再提交完整示例图片缓存。管理员可以在“示例”弹窗中点击“同步本地图片”，从 GitHub Release 分包下载图片缓存到 `promptData/prompt_example_images/`。

## 提示词示例库图片来源

示例列表默认读取本地快照 `promptData/prompt_examples_cache.json`。每个示例仍保留远程图片地址，同时后端会返回本地代理地址 `/api/prompt-examples/image/{id}`。

当前展示逻辑是远程优先：普通浏览示例时，前端先加载远程缩略图或原图；如果远程图片加载失败，才回退到本地缓存图。点击“同步本地图片”后，后台会下载 GitHub Release 中的 `prompt-example-images-1.1.8-part01.zip` 到 `part13.zip`，校验并解压到 `promptData/prompt_example_images/`，用于离线访问或远程图片不可用时兜底。

“加入参考图”接口默认使用 `source=auto`：后端会先尝试远程下载并写入本地缓存；远程失败时再读取本地缓存。也就是说，本地图片包不会改变默认展示优先级，它主要用于提升可用性和离线兜底。

如果 3000 端口被占用，可以修改 `docker-compose.yml` 中的端口映射，例如把 `"3000:80"` 改成 `"8000:80"`，然后访问 `http://127.0.0.1:8000`。

## 本机运行

本机运行适合开发或不想使用 Docker 的场景。Windows 用户需要提前安装：

- Python 3.13+
- [uv](https://docs.astral.sh/uv/)
- Node.js 22+，或 Bun

安装完成后，在 PowerShell 中确认命令可用：

```powershell
python --version
uv --version
node --version
npm --version
```

### Windows PowerShell

```powershell
uv sync
cd web
npm install
npm run build
cd ..
if (Test-Path web_dist) { Remove-Item -Recurse -Force web_dist }
New-Item -ItemType Directory -Force web_dist | Out-Null
Copy-Item -Recurse -Force web/out/* web_dist/
uv run uvicorn main:app --host 127.0.0.1 --port 8001
```

也可以把前端构建命令替换成 Bun：

```powershell
cd web
bun install
bun run build
cd ..
```

### macOS / Linux 补充

```bash
uv sync
cd web
npm install
npm run build
cd ..
rm -rf web_dist
mkdir -p web_dist
cp -R web/out/. web_dist/
uv run uvicorn main:app --host 127.0.0.1 --port 8001
```

打开：

```text
http://127.0.0.1:8001
```

首次进入后，用 `auth-key` 登录，然后在“上游配置”页面添加 OpenAI 兼容服务的 `base_url`、`api_key` 和默认模型。

## 验证是否启动成功

Windows PowerShell 中，服务启动后可以访问版本接口：

```powershell
Invoke-RestMethod http://127.0.0.1:8001/version
```

Docker 默认端口是 3000：

```powershell
Invoke-RestMethod http://127.0.0.1:3000/version
```

正常会返回类似：

```text
{"version":"1.1.7"}
```

如果首页能打开，但生成图片失败，通常是还没有配置上游服务，或上游服务的 `base_url`、`api_key`、模型名不正确。

## 常用配置

可用环境变量：

- `PRYSMILO_AUTH_KEY`：管理员登录密钥，会覆盖 `config.json` 中的 `auth-key`
- `PRYSMILO_BASE_URL`：返回本地图片 URL 时使用的公网基础地址
- `PRYSMILO_UPSTREAM_BASE_URL`：环境变量级别的上游地址
- `PRYSMILO_UPSTREAM_API_KEY`：环境变量级别的上游密钥
- `STORAGE_BACKEND`：用户密钥存储后端，可选 `json`、`sqlite`、`postgres`、`git`
- `DATABASE_URL`：SQLite/Postgres 存储连接串
- `GIT_REPO_URL`、`GIT_TOKEN`、`GIT_BRANCH`、`GIT_AUTH_KEYS_FILE_PATH`：Git 存储后端配置

页面中也可以直接管理上游服务。页面配置会写入本地 `config.json`，因此该文件不应该提交到公开仓库。

## 常见问题

### 启动时报 `auth-key 未设置`

说明没有设置管理员登录密钥。编辑 `config.json`：

```json
{
  "auth-key": "your_admin_login_key"
}
```

或者设置环境变量 `PRYSMILO_AUTH_KEY` 后重新启动服务。

### 端口被占用

本机运行可以换端口：

```powershell
uv run uvicorn main:app --host 127.0.0.1 --port 8002
```

Docker 运行可以修改 `docker-compose.yml` 的端口映射，例如 `"8000:80"`。

### 打开页面是 404 或空白

确认前端已经构建并复制到 `web_dist/`：

```powershell
cd web
npm install
npm run build
cd ..
if (Test-Path web_dist) { Remove-Item -Recurse -Force web_dist }
New-Item -ItemType Directory -Force web_dist | Out-Null
Copy-Item -Recurse -Force web/out/* web_dist/
```

macOS / Linux 使用：

```bash
cd web
npm install
npm run build
cd ..
rm -rf web_dist
mkdir -p web_dist
cp -R web/out/. web_dist/
```

### Docker 构建慢或失败

先确认 Docker Desktop 或兼容的容器运行时已经启动，然后重新执行：

```powershell
docker compose up -d --build
docker compose logs -f app
```

如果本机网络无法下载 npm 或 Python 依赖，需要配置对应的镜像源或代理。

## 项目结构

```text
api/                  FastAPI 路由
services/             核心业务服务、上游代理、日志、图片任务、备份和存储
utils/                通用工具函数
web/                  Next.js 前端源码
scripts/              辅助脚本
docs/                 文档
promptData/           内置提示词示例列表快照
config.example.json   可提交的配置模板
```

运行时会产生以下目录或文件：

```text
config.json           本地真实配置，可能包含登录 key 和上游 key
data/                 图片、缩略图、任务记录、调用日志、用户密钥数据
logs/                 服务日志
server*.log           本地启动日志
web/.next/            前端构建缓存
web/out/              前端静态导出产物
web_dist/             复制给 FastAPI 挂载的前端静态产物
.venv/                Python 虚拟环境
promptData/.downloads/             示例图片分包临时下载目录
promptData/prompt_example_images/  同步后的示例图片本地缓存
```

这些运行产物已经在 `.gitignore` 中排除。

提示词示例库的列表快照在 `promptData/prompt_examples_cache.json` 中，是仓库内容；同步后的示例图片缓存属于运行时数据，不提交到 Git。运行时产生的普通图片、任务和日志仍保存在 `data/` 与 `logs/`。

## 历史会话说明

当前图片工作台的会话历史保存在服务端 SQLite 文件 `data/image_conversations.db` 中，并按登录用户隔离。同一个用户换浏览器登录后，可以看到同一份历史会话。

旧版本保存在浏览器 IndexedDB 中的历史会在首次进入图片页时自动迁移到服务端。迁移成功后，后续读写都以服务端 SQLite 为准。

## 安全说明

仓库只应该包含源码、模板和文档。请不要提交：

- API Key、Token、Cookie、登录密钥
- `config.json`
- `.env`、`.env.local`
- 生成图片、缩略图、提示词、任务历史
- 调用日志、错误日志
- 用户密钥数据

公开发布前建议执行一次敏感信息扫描。

## 致谢

感谢 [basketikun/chatgpt2api](https://github.com/basketikun/chatgpt2api) 的开源工作。Prysmilo 的整理和开源受益于社区项目带来的启发，也感谢所有愿意开放工具与经验的作者。
