# MG_HACHIMI · CS2 兼容修复版

MG_HACHIMI 是一张把 CS2 射击和节奏游戏结合起来的地图。选一首歌，跟着节拍射击沿轨道移动的靶子。这个社区 fork 恢复了新版 CS2 中失效的音符、选曲栏和进度条，保留原版的谱面、判定时间窗和计分规则，并加入聊天选曲。

MG_HACHIMI is a rhythm-shooting map for Counter-Strike 2. This community fork restores moving targets, the song selector, and the progress bar on newer CS2 versions, and adds chat commands for song selection.

原作由 GEEKiDoS 制作。感谢歌曲、图像和谱面的原作者及投稿者。[原项目](https://github.com/GEEKiDoS/mg_hachimi) · [Steam 创意工坊](https://steamcommunity.com/sharedfiles/filedetails/?id=3850475600)

## 游玩

在 Steam 创意工坊订阅地图，从 CS2 的创意工坊地图入口启动。可以射击场景里的选曲栏，或使用聊天命令。选好后按地图内的开始按钮。

- `!songs` 显示带编号的歌单。
- `!song 2` 选择第 2 首。把 `2` 换成你想选的编号。

### 命中诊断（默认关闭）

- `!hitdiag normal` 显示靶子的引擎碰撞线框，命中后保留倒地动画。控制台记录命中部位、判定结果和时间偏差。
- `!hitdiag clear` 让被有效命中的靶子立即消失，用于对照排查密集音符的遮挡。
- `!hitdiag off` 关闭诊断。调试线框和命中点的显示取决于游戏的调试环境。

## 从源码构建

需要 Node.js、npm 和 CS2 Workshop Tools。

1. 将仓库的地图及资源目录放到 Workshop Tools addon 的 `content/csgo_addons/<addon>/`。从包含 `package.json` 和 `rollup.config.js` 的项目根目录运行下面的命令。

   ```powershell
   npm install
   npm run build
   ```

2. Rollup 将 `scripts/src/` 和 `cfg/maps/mg_hachimi_charts/` 打包到 `maps/scripts/main.vjs`。如果在另一处构建，将生成的脚本同步到 addon 中相同的相对路径。
3. 在 Hammer 打开 `maps/mg_hachimi.vmap`，编译并运行。发布前检查 addon 的编译产物，确认歌曲、声音事件、音符模型、选曲栏和进度条都能加载，再用普通 CS2 的订阅版验证。

## 反馈

本 fork 维护 CS2 兼容性和影响游玩的故障，采用固定歌单。遇到问题时可在地图的 Steam 创意工坊条目留言，并附上复现步骤、曲目编号和相关控制台日志（如果有）。
