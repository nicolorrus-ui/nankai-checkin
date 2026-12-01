# 大会 · 签到选桌演示

首次打开会载入 200 名虚构人员及 20 张空桌，每桌 10 席。应用使用 React、TypeScript 和 Vite，所有前端资源随构建部署。

## 本地启动

需要 Node.js 24 LTS 和 npm。在本目录执行：

```sh
npm ci
npm run dev
```

打开终端提示的地址。工作人员和管理入口使用 Hash 路由；桌号查询使用独立页面。

| 地址后缀 | 用途 |
| --- | --- |
| `#/staff` | 工作人员签到、选桌与查看各桌名单 |
| `#/staff?tablet=A`、`B`、`C` | 在同一浏览器的三个标签页模拟平板 |
| `query.html` | 校友个人查桌。已使用的 `#/query` 地址会自动跳转到此页 |
| `#/admin` | 管理名单、桌位、签到、备份及二维码 |
| `#/lab` | 在独立数据库中执行三项并发实验 |

## 演示操作

1. 在签到页点击圆桌、搜索姓名或人员 ID、选中名单中的人员，点击「确认签到」。
2. 点击「签到平板A」「签到平板B」「签到平板C」，在同一个浏览器的三个标签页查看提交后的变化。页面会在重新获得焦点时重新读取数据库，浏览器没有 BroadcastChannel 时采用定时刷新。
3. 在「管理后台 → 导出、备份与日志」初始化完整的演示数据。其中 01 号桌有 9 人，02 号桌满员。可在「并发测试」分别验证抢最后一席、重复签到和同时换桌。三项实验使用真实 IndexedDB 的独立连接，执行后校验最终记录。
4. 手机进入查询页后，点击「体验固定示例」，输入「王若宁」可查到 01 号桌。用「王明」和「DEMO-001」体验重名核验。固定示例独立于本机签到数据库。
5. 在「查询二维码」下载 PNG 或打印页面。公网 HTTPS 环境自动取当前部署地址。本地开发时可输入已经发布的站点首页地址。

## 现场配置与数据

- 名单导入支持 UTF-8 CSV（可带 BOM）和 XLSX 第一个工作表。标准表头为「唯一ID、姓名、毕业年份、院系、备注」。唯一 ID 和姓名必填。Excel 中带前导零的 ID 应保存为文本。重名允许，名单文件内重复 ID 会阻止提交；已有 ID 按预览更新资料，并保留签到记录。
- 桌位的容量可设为 1–10。圆桌坐标、舞台及通道以从左上角起算的宽高百分比表示。恢复默认布局会恢复舞台、通道及前 20 张现有桌子的圆桌位置。
- 圆桌外圈按比例显示席位占用。管理员可在「人员名单」或「签到记录」为未签到人员分桌并签到，或为已签到人员换桌。在「签到记录」还可按桌筛选和撤销签到。同一人员只有一条登记记录。容量、重复签到和换桌冲突均由 IndexedDB 写事务判断，人数统计从签到记录推导。
- 「导出、备份与日志」支持分别导出完整、已签到、未签到、按桌及操作日志的 XLSX / CSV。通过 JSON 备份转移一份完整的本地数据库；恢复对当前库执行原子替换，并追加一条恢复日志。备份可能包含导入的个人资料。
- 这里的同步范围是同一浏览器配置下共享 IndexedDB 的同源标签页。不同物理设备、浏览器配置或无痕会话使用各自的数据库。扫描二维码能打开页面，跨设备签到记录需要正式版后端。演示后台开放访问，请只使用虚构数据。清除站点存储会移除本机数据。
- 页面没有外部 CDN 运行依赖。中国大陆访问 GitHub Pages 的速度和稳定性需要以实际网络测试为准。

## 检查与测试

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Linux 上若缺少 Chromium 的系统依赖，可使用 `npx playwright install --with-deps chromium`。已有可用 Chromium 或 Google Chrome 时，可以将 `PLAYWRIGHT_CHROME_PATH` 设为其可执行文件的绝对路径再运行浏览器测试。

浏览器测试在 `/nankai-demo/` 下运行生产构建，覆盖 Hash 路由、独立查询页、刷新和资源路径。并发用例会同时从两个同源页面提交请求并读取最终数据库。测试还覆盖签到、换桌、撤销、导入导出、备份恢复、查询、二维码及平板和手机尺寸。临时 HTTP 服务只供测试使用。

## 免费部署到 GitHub Pages

1. 在 GitHub 建立新的公开仓库。解压后将本项目目录的内容上传到仓库根目录，包括隐藏的 `.github/workflows/pages.yml`，保留 `package-lock.json`。排除 `node_modules`、`dist` 和测试产物。
2. 推送到 `main`。在仓库打开 **Settings → Pages → Build and deployment → Source → GitHub Actions**。若首次推送时 Pages 尚未启用，请配置后到 **Actions** 手动运行「测试并部署 GitHub Pages」。
3. 工作流先执行类型检查、单元测试和真实 Chromium 测试，通过后读取 Pages 基础路径并构建，然后使用官方 Pages Actions 发布。可在 **Actions** 的部署任务或 **Settings → Pages** 取得实际 URL。
4. 打开发布 URL，在后台二维码页检查查询地址是否带有仓库路径。用手机扫描并测试固定示例。

以命令行第一次上传为例，在已解压的项目根目录运行以下命令，并将示例地址替换成你的新仓库。

```sh
git init -b main
git add .
git commit -m "Add alumni check-in demo"
git remote add origin https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git
git push -u origin main
```

参考 GitHub 的 [Pages 发布来源配置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)和 [自定义 Pages 工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。

## 继续开发

统一数据接口位于 `src/data/repository.ts`，浏览器存储实现位于 `src/data/indexedDb.ts`。正式版的后端设计与切换路径见 [MIGRATION.md](MIGRATION.md)。

