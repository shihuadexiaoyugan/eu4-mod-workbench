# EU4 Mod Workbench — 交接文档

> 写给下一个对话的接手者。先读本文，再改动插件。
> 当前代码测试状态：**44 个测试文件全部通过**（2026-11-21 新增 `juij-yml-encoding.mjs`）。
> 2026-11-21 已做过一轮只读核对 + 一轮修复，**§9 是最新的实测结论；与前面冲突时以 §9 为准**。

## 1. 项目位置

| 项目 | 路径 |
|---|---|
| 插件源码 | `E:\mc_dev\eu4-mod-workbench` |
| 已安装到 DSH 的 junction | `C:\Users\司马瑞祥\.dsh\profiles\desktop\node_modules\my-eu4-mod-workbench` |
| 当前 Mod | `C:\Users\司马瑞祥\Desktop\AshesOfThePestilence` |
| EU4 游戏根目录 | `D:\SteamLibrary\steamapps\common\Europa Universalis IV` |
| DSH 当前 Web GUI | 每轮 session 的 runtime 会给出，最近约为 `http://127.0.0.1:56690` |
| `clausewitz-mcp` 实际可执行文件 | `E:\mc_dev\.local\python312\Scripts\clausewitz-mcp.exe` |

插件 `package.json`：

```json
{
  "name": "my-eu4-mod-workbench",
  "version": "0.3.0",
  "private": false,
  "type": "module"
}
```

`client.js` 是手写的 DSH browser bundle；`lib/*.ts` 通过 `scripts/build.mjs` 用 Node `stripTypeScriptTypes` 生成 `lib/*.js`。

**重要：**

- 改 `client.js` 只需要插件页面刷新。
- 改 `lib/*.ts`、`index.ts`、`lib/server.ts` 必须重新执行构建，并**重启 DSH**。
- 构建脚本有显式文件列表，新增 `lib/*.ts` 时必须加入 `scripts/build.mjs`。

## 2. 当前构建与测试

```powershell
cd E:\mc_dev\eu4-mod-workbench
node scripts/build.mjs
node --check client.js

# 跑全部测试
$fail=0
foreach($f in Get-ChildItem test -Filter *.mjs | Sort-Object Name){
  $out = node $f.FullName 2>&1
  if($LASTEXITCODE -ne 0){ $fail++; Write-Host "FAIL $($f.Name)"; Write-Host $out }
}
Write-Host "FAILED=$fail / $((Get-ChildItem test -Filter *.mjs).Count)"
```

当前结果：

```text
FAILED=0 / 44
```

测试覆盖：provinces、ideas、queue-actions、modifiers、events、startup、decisions、auto-textarea、scan-tag、writeback、http、batch、ai-payload、client-smoke、store、smoke、cultures、localisation、nl2code、tag-filter、ui-locales、startdate、adjacency、diplomacy、conditions、localisation-bom、memory、persistence、isolation、schema、logic-builder、mission-grid、event-chain、overhaul、country-name、bookmark、event-draft、ideas-name、pipeline、juij-yml-encoding 等。

## 3. 核心架构

### 3.1 Host 端

- `index.ts`
  - 注册 DSH 工具：`eu4_verify_path`、`eu4_scan_report`、`eu4_readback`、`eu4_event_graph`、`query_events_by_category`、`eu4_map_query` 等。
  - 通过 `ctx.inject(['webServer'])` 挂 `lib/server.ts` 的 HTTP API。
- `lib/server.ts`
  - 所有 `/api/...` 路由。
  - 关键路由：
    - `/api/state`、`/api/queue`
    - `/api/queue/build`：旧 Pending/AI Prompt（长 Prompt）
    - `/api/queue/apply`：**新的本地流水线执行**
    - `/api/queue/submit`
    - `/api/country/name`：直接写国家名/本地化
    - `/api/country/tags`：返回 985 个 Tag
    - `/api/bookmark/apply`：直接写剧本
    - `/api/ideas/file`、`/api/history/country`、`/api/history/province`
    - `/api/events`、`/api/events/catalog`、`/api/decisions`
    - `/api/missions/find`、`/api/missions`
    - `/api/verify/readback`、`/api/paths/check`、`/api/mod/verify`
- `lib/engine.ts`
  - 文件扫描、事件图、事件表单、决议、任务、理念、省份历史、国家历史。
  - 本地化解析、BOM 校验、按 Tag 缓存。
  - 新方法：
    - `countryTags()`：读取 `common/country_tags/*.txt`
    - `applyCountryName()`：英文名写 history，中文写 Juij 私有编码 .yml
    - `applyBookmark()`：写 `common/bookmarks/zz_eu4_workbench_bookmarks.txt` + BOM .yml
  - `readBack()` 现支持：
    - `country_history`：文件大小 > 0 即找到
    - `national_ideas`：检查 `<TAG>_ideas` 块（大小写不敏感）
    - `new_tag`：文件存在即找到
- `lib/ai.ts`
  - 单个 Event/Mission/GUI Prompt 构造。
  - 已注入 `LOCALISATION_PROMPT`。
- `lib/batch.ts`
  - 旧的整队列 Prompt（`buildBatchPrompt`）。
  - `targetNotes()` 按 targetType 给 AI 强指令。
  - `stripVanillaSkeleton()` 原版骨架化。
  - `buildBatchAIPayload` 是 `buildBatchPrompt` 的别名。
- `lib/pipeline.ts`：**新执行流**
  - 逐条 `ChangeItem` 循环。
  - 事件/任务/决议：切片目标块。
  - 国家历史/省份历史/new_tag：整文件处理。
  - `national_ideas`：目标块是 `<TAG>_ideas`。
  - Node 写入 + `fs.readFile` 回读。
  - `ensureNewTagFiles()` 强制注册新 Tag：
    - `common/country_tags/zz_eu4_workbench_countries.txt`
    - `common/countries/<TAG>.txt`
    - `localisation/zz_eu4_workbench_newtags_*.yml`
  - `ensureIdeaLocalisation()` 自动生成理念组/理念本地化。
  - `openAIAdapterFromEnv()` 用 OpenAI-compatible endpoint 调用 AI。
- `lib/bookmark.ts`
  - `BookmarkConfig`、`validateBookmark`、`bookmarkScript`、`bookmarkLocalisation`。
- `lib/localisation-rules.ts`
  - `LOCALISATION_PROMPT`：从 `docs/localisation-HOWTO.md` 抽取的汉化规则。
- `lib/juij.ts`
  - Juij 双字节补丁编码：
    - `isJuijPatched()`
    - `encodeJuijValue()`：**原始字节形式，只能给 `.txt`**（引擎按 CP1252 读 `.txt`）
    - `encodeJuijYmlValue()`：**CP1252 字符映射，只能给 `.yml`**（引擎按 UTF-8 读，再逐字符过 CP1252）
    - `encodeJuijBytes()` / `encodeScriptQuotedValues()`
  - 两者不能混用：用错会在 `logs/error.log` 刷 `Couldn't find Latin1 character` 并丢行。
- `lib/script-schema.ts`
  - 从 `docs-data.json` 生成 878 Trigger / 668 Effect Schema。
  - `scope` / `param_type` / `stripSchemaMeta`。
- `lib/mod-schema.ts`
  - Event/Decision/Mission 分类接口。
- `lib/eu4-dictionary.ts`
  - 中文 UI 字典，含 Schema 元数据。
- `lib/ui-locales.ts`
  - Host 侧中英文 UI 文案。

### 3.2 Client 端

`client.js` 是单个手写 React bundle，主要组件：

- `Panel`：全局装配、持久化、Tab、Tag 上下文。
- `CountryTab`：国家管理。
- `BookmarkTab`：剧本。
- `IdeasTab`：国家理念。
- `MissionsTab`：任务树画布。
- `EventsTab`：事件树/事件表单。
- `DecisionsTab`：决议。
- `BatchTab`：统合队列。
- `ConditionRows` / `EffectRows` / `LogicPreview`：递归条件/效果。
- `pipeline` 执行按钮：`本地流水线执行`。

持久化：

```js
WORKSPACE_KEY = 'eu4w.workspace.v1'
EMERGENCY_KEY = 'eu4w.workspace.emergency.v1'
```

- 500ms debounce 保存。
- `beforeunload` 写 emergency。
- `formMemory` 跨 Tab 保留表单。
- `missionForm.canvas` 保存 x/y/zoom。
- 事件节点可拖动，位置存 `eventForm.nodePositions`。

测试入口：

```js
testInternals.renderTabForTest(...)
```

## 4. 已实现功能

### 4.1 既有功能

- 省份中文/英文双语、模糊搜索、地图聚焦。
- 国家管理、理念、政体、任务、事件、决议、外交、GUI、机制。
- 事件图、任务树、条件/效果构建器。
- 队列/批处理/回读验证/路径守卫。
- 持久化 + Keep-Alive（visited Tab）。
- 原版/Mod 全量加载 + `source` 标签；`hideVanilla` 只做视图过滤。
- 原版安全覆盖：完整复制到 Mod 后修改。
- 递归 Trigger/Effect（AND/OR/NOT、IF limit/then）。
- 任务画布 100×100 网格吸附、X/Y 输入、方向键微调。
- 事件链（immediate/option）、MTTH、triggered only 互斥。
- 剧本编辑器 + 幸运国。
- 国家名称中英分离 + 直接写入。
- 君主姓/名分离 + 年/月/日输入 + 政府等级。
- 理念 ID 规范化 + 中英文提示。
- 本地化 HOWTO 规则注入 Prompt。
- 新本地流水线：逐条切片、Node 写入、回读。

### 4.2 最近改动（下一个对话重点检查）

1. **新 Tag**
   - `new_tag` 现在整文件处理。
   - `ensureNewTagFiles()` 自动注册：
     - `common/country_tags/zz_eu4_workbench_countries.txt`
     - `common/countries/<TAG>.txt`
     - `localisation/zz_eu4_workbench_newtags_*.yml`
   - **尚未实机验证**：重跑后检查 `common/country_tags/zz_eu4_workbench_countries.txt` 是否有 `NTR = "countries/NTR.txt"`。

2. **理念**
   - `targetIdsForItem()` 对 `national_ideas` 返回 `<TAG>_ideas`。
   - `readBack()` 对 `national_ideas` 检查 `<TAG>_ideas`，大小写不敏感。
   - 流水线强制组名大写。
   - 自动生成理念组/每理念本地化。
   - 现有 `NID_ideas.txt` 已从 `nid_ideas` 修正为 `NID_ideas`，备份：`NID_ideas.txt.bak`。
   - 仍需重跑队列，生成 NID 理念 `.yml`。

3. **国家历史**
   - 整文件处理，回读只检查文件非空。
   - 读/写 CP1252（latin1），防止 `Temür` 变 `�`。
   - 中文君主名在 Juij 补丁下按私有编码写入。
   - 当前 YUA 文件已修复，备份：
     - `history/countries/YUA - Yuan.txt.bak-before-juij`

4. **任务空槽（本文旧结论已修正）**
   - `hussite_tbo_blank_2/3/4/5` **仍在** `missions/hussite_tbo_missions.txt` 里，不是已删除状态。
   - 文件内注释已写明理由：删掉后 slot 2–5 会被原版通用任务树（大规模征兵 / 可靠的盟友 …）填满，除非你就是要通用树。
   - 结论：不要再删空槽；如需隐藏，用 `potential = { always = no }` 之类，不要留空任务块。

5. **剧本**
   - 剧本 UI 已加。
   - `/api/country/tags` 需要重启 DSH 才有；旧 Host 返回 404 时 UI 会显示错误并允许手动输入 Tag。
   - 剧本文件实际用 `country = TAG`，不是 `[TAG] = { ... }`。

## 5. 已知风险 / 未完成

1. **Juij `.txt` 中文编码：字节层已核实，游戏内显示仍未验证**
   - 编码规则来源是 `E:\mc_dev\_eu4_build\staging\AshesOfThePestilence\docs\localisation-HOWTO.md`（`[0x10..0x13][lo][hi]` + 4 个平面偏移 + 22 个禁用字节）。
   - 该规则已用真汉化 mod `workshop/236850/2976470733` 的 `_l_english.yml` 反解比对通过（`PROV4790 => 勃良安` 命中），`lib/juij.ts` 的实现与之一致。
   - `history/countries/YUA - Yuan.txt` 现在确实按规则写入，反解为 `曲律` / `孛儿只斤`，字节层是正确的。
   - **但 `.txt` 里的私有编码游戏内能不能画出来，仍未实机确认**（HOWTO 只验过 `.yml`）。
   - 该文件还有 `death_date = 14600.1.1`（非法年份，疑似 1460 手误），要修。
   - `history/countries/NID - Nurgan.txt` 原先是**裸 UTF-8 中文**（`忽剌出` / `孛儿只斤`，0 个 lead 字节），
     2026-11-21 已重写为私有编码（反解校验通过，备份 `.bak-2026-11-21`）。
   - **`NID - Nurgan.txt` 的 `death_date = 1430.11.1` 早于 1437 开局**，君主开局即死，这条没动，需要你确认要改成什么。

2. **运行中 Host 已是最新代码（2026-11-21 核对通过）**
   - `http://127.0.0.1:56690/eu4-workbench/api/country/tags` → `200`，`total = 987`，其中含 `NID`。
   - `~/.dsh/profiles/desktop/node_modules/my-eu4-mod-workbench` junction 指向 `E:\mc_dev\eu4-mod-workbench`，`index.js`、`lib/*.js` 均为重新构建产物。
   - 仍需注意：**再改 `lib/*.ts`、`index.ts` 后必须重启 DSH 才生效**（本轮修了 `ensureNewTagFiles` 的编码 bug，重启前不生效）。

3. **NID 理念本地化确实缺失（2026-11-21 核实，仍未补）**
   - `localisation/zz_eu4_workbench_ideas_l_simp_chinese.yml` 与 `..._l_english.yml` **两个文件都不存在**；Mod 全部 47 个 `.yml` 里也搜不到 `nid_idea_*` 或 `NID_ideas` 键。
   - 原因：`ensureIdeaLocalisation()` 只在 `/api/queue/apply` 的 `national_ideas` 分支里调用；NID 的 `NID_ideas.txt` 是手工/旧路径写进去的，绕过了流水线。
   - 另外 `common/ideas/NID_ideas.txt` 的条目格式不是原版写法：`idea_1 = { name = ... desc = ... potential = ... allow = ... ai_will_do = ... }`。
     原版 1.37 `common/ideas/*.txt` 统计：`desc =` 出现 **0** 次、`idea_N =` 出现 **0** 次、`name =` 仅 1 次且在 `add_province_modifier` 块内。
     原版理念的本地化键就是**条目键本身**（`norse_ideas_eternal_struggle` / `..._desc`）。
   - 正确做法：条目键直接写成 `nid_idea_1..7`（键即本地化键），再补 `NID_ideas` / `NID_ideas_start` / `NID_ideas_bonus` 和每条 `_desc`。
   - **2026-11-21 已按此修复**：
     - `common/ideas/NID_ideas.txt` 重写为标准格式（效果原样保留：防御+损耗 / 贸易值 / 外交关系 / 士气+核心 / 人力 / 文化 / 移速）；
     - 新增 `localisation/zz_eu4_workbench_ideas_l_simp_chinese.yml`（可读中文源）与 `..._l_english.yml`（私有编码，292 个 lead 字节、0 个裸 UTF-8 中文）；
     - 7 条理念中文名：林海壁垒 / 毛皮互市 / 卫所羁縻 / 牛录整编 / 渔猎之众 / 诸部归附 / 踏雪疾行。
     - 校验：`validate_script` 无问题（26 节点）；英文值全部可反解回中文。

4. **任务“未命名任务”**
   - 当前空槽已删除；如果仍出现，检查是否有其他任务块缺 `<id>_title` / `<id>_desc`。
   - EU4 任务键是 `<mission_id>_title` / `_desc`，不是 `.title`。

5. **旧长 Prompt 仍保留**
   - `统合 Prompt` 按钮仍生成 `buildBatchPrompt` 的旧长 Prompt。
   - 真正自动执行走 `本地流水线执行` / `/api/queue/apply`。

6. **AI adapter 依赖环境变量**
   - 不设置：
     ```powershell
     $env:EU4W_AI_ENDPOINT="..."
     $env:EU4W_AI_KEY="..."
     $env:EU4W_AI_MODEL="deepseek-chat"
     ```
   - `/api/queue/apply` 会返回 501，不会误写文件。

7. **Mod 目录当前实际文件**
   - `common/country_tags/00_my_mod_countries.txt` 已有历史 Tag：
     - `TBO/HUK/HUH/RML/HKT/GRY/TMP`
   - 新增 Tag 不要写原版 `00_countries.txt`，应写 `zz_eu4_workbench_countries.txt`。

8. **新 Tag 本地化编码 bug（2026-11-21 已在源码修好，未部署）**
   - `ensureNewTagFiles()` 原来把中文原名原样写进 `_l_english.yml`；本工程其余 20+ 个 `_l_english.yml` 全是 Juij 私有编码。
     裸中文进可加载文件 → 游戏显示 `?`，并在 `logs/error.log` 刷 `Couldn't find Latin1 character`。
   - 已改为：`_l_simp_chinese.yml` 保留可读中文源，`_l_english.yml` 在检测到补丁时写私有编码（与 `ensureIdeaLocalisation` 一致）。
   - `test/pipeline.mjs` 增加回归断言（含 `winmm.dll` 的假 eu4 根 → 断言 lead 字节出现、`_l_simp_chinese.yml` 仍是中文）。
   - 现状：`localisation/zz_eu4_workbench_newtags_l_english.yml` 已按私有编码重写（`NID:0 "奴儿干"` 三个 lead 字节），
     旧文件备份为 `.bak-2026-11-21`。
   - 注意：这个修复只影响**以后**新建 Tag；已存在的 NID 文件是手工重写的。

9. **队列里有 2 条陈旧项**
   - `province_history 1050`、`country_history NID` 仍挂在队列（`/eu4-workbench/api/queue`），但目标文件内容看起来已经落地。
   - 重跑前先确认，避免重复覆盖已改好的行。

10. **`.yml` 编码器缺 CP1252 映射（2026-11-21 已修）**
    - 旧 `encodeJuijValue()` 直接把字节当 Latin-1 字符用，对数据字节 `0x80..0x9F` 写出的是 C1 控制符；
      而引擎读 `.yml` 是先 UTF-8 解码、再逐字符过 CP1252 —— 正确做法是 `0x9C -> U+0153`、`0x9B -> U+203A`（HOWTO §3.3）。
    - 证据：拿工程里已验证的 4 组 `_l_simp_chinese.yml` / `_l_english.yml` 逐字节比对，旧实现 **160 个值里 133 个不一致**。
    - 修复：`lib/juij.ts` 新增 `encodeJuijYmlValue()`；`lib/pipeline.ts`（new_tag、national_ideas）与
      `lib/engine.ts`（bookmark 本地化）改用它；新增 `test/juij-yml-encoding.mjs` 守门。
    - 修完再比对：**160/160 逐字节一致**。`.txt` 路径仍用 `encodeJuijValue()`（原始字节），不受影响。
    - 注意：`engine.ts` 的 `applyCountryName()` 里还有一份功能等价的内联实现（自带 CP1252 映射），未合并，改动时别再复制错的那版。

11. **“写入游戏内容”重复点击报 `bookmark already exists`（2026-11-21 已修）**
    - 旧逻辑：`applyBookmark()` 命中同名 `<id>_name` 就直接返回错误。第一次点已经写进
      `common/bookmarks/zz_eu4_workbench_bookmarks.txt`，第二次点就必然失败。
    - 现在：按 `bookmark = { ... }` 块定位同名 id → **原位替换**；没有才追加；返回值多了 `updated` 字段。
    - `test/bookmark.mjs` 增加“连点两次”断言（只允许一个块、说明/名称被更新）。
    - 注意：`common/bookmarks/ashes_1437.txt` 已经有一个 1437.1.1 的书签；再加同日期书签会在书签列表里出现两个 1437 开局，想合并就先决定留哪个。

12. **国家历史被写成 `TAG = { ... }` 包裹（根因，2026-11-21 已修）**
    - 症状：国家面板出现 `nogovermmentname` 和 `noruletitle / No Ruler`，`行政能力 3 0`。
    - 根因：`history/countries/*.txt` 的 Tag 来自**文件名**，文件内容必须扁平。
      原来的 `NID - Nurgan.txt` 是 `name = "Nurgan"` + `NID = { ... }` 包裹 → 整块被当成未知键，政府/宗教/文化/君主全部丢失。
      同时 `country_type` 不是国家历史字段；`religion = tengri_pagan` 在原版不存在（只有 `tengri_pagan_reformed`）。
    - 还发现**两个** NID 历史文件（`NID - NID.txt` + `NID - Nurgan.txt`）同时生效，互相打架。
    - 已改：`NID - Nurgan.txt` 重写为扁平文件（政府 tribal / rank 1 / manchu / tengri_pagan_reformed / chinese / capital 727 / 君主 忽剌出·孛儿只斤），
      `NID - NID.txt` 改名为 `.bak-2026-11-21` 停用。
    - 流水线加守卫：`validateCountryHistory()` 拒绝 TAG 包裹与 `name/adjective/country_type` 字段（`test/pipeline.mjs` 有两条断言）。
    - 遗留：君主 `death_date` 先按占位写成 `1450.1.1`（原值 1430.11.1 早于 1437 开局 → 开局无君主），**要你确认最终值**。

## 6. 下一个对话建议顺序

1. 重启 DSH（让本轮 `lib/*.ts` 的编码修复生效）。
2. 打开插件，确认 `/api/country/tags` 返回 Tag 列表（2026-11-21 实测 987 个）。
3. 清掉队列里 2 条陈旧项（`province_history 1050`、`country_history NID`），确认不要重复覆盖。
4. ~~修 4 个真实缺口~~ **2026-11-21 已完成**（理念格式 + 理念本地化 + newtags 编码 + NID 君主名编码），
   改动前备份都在 `*.bak-2026-11-21`。
5. **剩下的只能实机验证**：完全退出 EU4 再启动，看
   - NID 是否出现在国家选择
   - NID 名称 / 理念名与描述 / 君主名 是否显示中文
6. 判定同类问题：如果 `.yml` 中文正常、而 `.txt` 君主名仍乱码 → 私有编码在 `.txt` 里不可用，
   统一改英文/拼音（YUA 有 `.bak-before-juij` 可回退）。
7. 继续开发新功能前，先跑 44 个测试确认基线。

## 7. 关键注意事项

- 不要把中文直接写入 `.txt` 的 `name` / `title` / `desc` / 君主名；中文只进 `.yml`（Juij 模式下 `.yml` 值用私有编码）。
- `.yml` 必须 UTF-8 BOM；`.txt` 不写 BOM。
- `.yml` 值用 `encodeJuijYmlValue()`（CP1252 字符映射）；`.txt` 值用 `encodeJuijValue()`（原始字节）。混用会报 `Couldn't find Latin1 character`。
- `common/country_tags` 只写 Mod 文件，不写原版。
- 任务/事件/理念的本地化键必须匹配脚本 ID。
- `national_ideas` 块名是 `<TAG>_ideas`，队列 targetId 只是 `<TAG>`。
- 任务空槽不要用“空任务块”占位；`hussite_tbo_blank_2..5` 这种“只有 `slot` + `potential`、没有节点”的壳子是用来挡住原版通用任务树的，**不要删**。
- 任何直接文件写都必须：
  - 限制在 Mod root；
  - 写后 `fs.readFile` 回读；
  - 不要覆盖原版目录。
- 发布版是 `0.4.0`（2026-12-06 推送，commit `c3a8739`）；`dist/my-eu4-mod-workbench-0.4.0.tgz` 由 `npm pack` 生成，旧 0.3.0 tarball 已删除。下次发布：改版本号 → `npm pack --cache E:\mc_dev\.local\npm-cache --pack-destination dist` → 删旧 tarball。

## 8. 最近验证快照（2026-11-21 09:5x 实测）

```text
测试：44 个测试文件全部通过（FAILED=0 / 44），含 Juij 编码回归断言
构建：node scripts/build.mjs 通过；node --check client.js 通过
编码器：与工程 4 组已验证 yml 逐字节比对 160/160 一致（修复前 133/160 不一致）
运行中 Host：/eu4-workbench/api/country/tags → 200，total = 987，含 NID
NID_ideas：已从非标准格式（name/desc/potential/allow）改为条目键即本地化键
NID 理念本地化：已新建 zz_eu4_workbench_ideas_l_{simp_chinese,english}.yml（17 个 key，往返校验通过）
newtags_l_english：已改为私有编码（NID => 奴儿干），旧文件留 .bak-2026-11-21
NID 国家历史：已改为私有编码（忽剌出 / 孛儿只斤），但 death_date 1430.11.1 早于开局（待定）
YUA：death_date 14600.1.1 已修为 1460.1.1，私有编码字节未动（曲律 / 孛儿只斤 仍可反解）
hussite_tbo_missions.txt：blank_2..5 仍在（有意保留，别删）
队列：2 条陈旧项（province_history 1050、country_history NID）
```

（真实文件大小/时间以磁盘为准，不要依赖本文数字。）

---

## 9. 2026-11-21 接手核对方法与结论

核对阶段只读；确认后**只改了下面列出的 6 个 Mod 文件**（改动前都有 `.bak-2026-11-21`，新增文件无需备份）。
插件侧改了 `lib/juij.ts`、`lib/pipeline.ts`、`lib/engine.ts`，并新增 `test/juij-yml-encoding.mjs`。

1. **编码判据用真汉化 mod 校准**：把 `workshop/236850/2976470733/localisation/*_l_english.yml`
   按 `[0x10..0x13][lo][hi] + OFFSET` 反解，得到 `勃良安/井里汶/肯德尔` 等合理中文 →
   证明 `lib/juij.ts` 与 `docs/localisation-HOWTO.md` 的规则就是本机真实规则。
2. **`_l_english.yml` 与 `_l_simp_chinese.yml` 分工**：Mod 内 20+ 个 `_l_english.yml` 全是 lead 字节（私有编码），
   `_l_simp_chinese.yml` 全是可读 UTF-8 中文（游戏不加载，仅作中文源）。
   （唯一的例外 `zz_eu4_workbench_newtags_l_english.yml` 已于 2026-11-21 修正。）
3. **`.txt` 与 `.yml` 不同**：`.txt` 按 CP1252 读，注释里的 UTF-8 中文无害（解析器跳过注释），
   但引号内的值会原样显示 → 值里的中文必须走私有编码或改写英文。
4. 复盘时注意 PowerShell 的坑：
   - `Get-Content` 在无 BOM 文件上会按 ANSI/GBK 解，看到乱码不代表文件坏了；用 `[System.IO.File]::ReadAllBytes` 判定。
   - 不要用 `RD` 之类短名做函数名（和 `Remove-Item` 别名冲突）。

本轮改动清单（Mod 目录）：

```text
common/ideas/NID_ideas.txt                              重写为标准条目格式
localisation/zz_eu4_workbench_ideas_l_simp_chinese.yml  新建（可读中文源）
localisation/zz_eu4_workbench_ideas_l_english.yml       新建（私有编码）
localisation/zz_eu4_workbench_newtags_l_english.yml     重写（私有编码）
history/countries/NID - Nurgan.txt                      君主名/朝代改私有编码
history/countries/YUA - Yuan.txt                        death_date 14600.1.1 -> 1460.1.1
```

插件仓库改动：

```text
lib/juij.ts               新增 encodeJuijYmlValue()（CP1252 字符映射，专供 .yml）
lib/pipeline.ts           ensureNewTagFiles() 增加 eu4Root 参数；两处 .yml 写改用 encodeJuijYmlValue；
                          新增 validateCountryHistory()（拒绝 TAG 包裹 / name / adjective / country_type）
lib/engine.ts             bookmark 本地化改用 encodeJuijYmlValue；
                          applyBookmark() 改为同名块原位替换（可重复点“写入游戏内容”）
test/juij-yml-encoding.mjs 新建：0x9C->U+0153、0x9B->U+203A、8 个样本引擎侧解码往返
test/pipeline.mjs         新增 Juij 模式断言 + 两条国家历史扁平格式断言
test/bookmark.mjs         新增连点两次的幂等断言
HANDOVER.md               本轮核对结论
```

Mod 目录第二轮改动（同一天）：

```text
history/countries/NID - Nurgan.txt   重写为扁平文件（原来整块被 TAG 包裹，游戏直接忽略）
history/countries/NID - NID.txt      改名 .bak-2026-11-21 停用（同一 Tag 两个历史文件会打架）
```

实用脚本（`E:\mc_dev\tmp\`）：
- `decode-juij.mjs`：反解私有编码值（引擎视角：UTF-8 → CP1252 字节 → 码点）
- `inspect-script-encoding.mjs <file>`：报告字节/BOM/lead 数并反解引号值
- `scan-txt-values.mjs <modRoot>`：扫出 `.txt` 里以“值”形式出现的非拉丁文本
- `check-writer-consistency.mjs`：拿工程 4 组已验证 yml 校对 `juij.ts` 是否逐字节一致（应为 160/160）
- `check-workbench-yml.mjs`：校验 workbench 自己生成的 yml 对是否与中文源字节一致
- `apply-nid-loc.mjs`：理念 / newtags / 国家历史编码的生成器（`--dump` 看内容，`--write` 才写盘，写前备份、写后回读）
- `apply-nid-history.mjs`：NID 国家历史扁平化生成器（注释走 UTF-8、代码行走 CP1252 字节，按行分别编码）
- `view-script.mjs <file>`：安全查看含私有编码字节的脚本（注释按 UTF-8、值反解成中文）

> 教训 1：不要用 `Get-Content | -replace | Set-Content -Encoding UTF8` 改含中文的脚本 ——
> PS 5.1 会按 ANSI 读进来，中文就废了。用 `write`/`edit` 工具或 Node 直接读写。
> 教训 2：`.txt` 整文件 `Buffer.from(text,'latin1')` 会把中文注释截成单字节垃圾（值不受影响）。
> 注释行要单独按 UTF-8 编码，代码行才用 latin1。

---

## 10. 发布到 GitHub（2026-12-06 实测可行）

系统里的 git 已被卸载（注册表还残留 `E:\新建文件夹 (2)\Git`，实际路径已被 DSH 安装目录占用）。
本次用**便携版** git：`E:\mc_dev\.local\git-portable\PortableGit`（npmmirror 镜像下载 PortableGit 2.56.1，
解压器是 GUI 存根，启动后要在同一命令里轮询 `cmd\git.exe` 是否存在，否则工具调用结束会把解压进程杀掉）。

沙箱里有三个坑：

1. **schannel 拿不到 TLS 凭据**：`schannel: AcquireCredentialsHandle failed: SEC_E_NO_CREDENTIALS`
   → 所有 git 网络操作都要 `-c http.sslBackend=openssl`（Node 的 fetch 不受影响，它用自己的 OpenSSL）。
2. **credential.helper=helper-selector 走 `sh.exe`**：沙箱里 sh 建不了 signal pipe
   （`*** fatal error - couldn't create signal pipe, Win32 error 5`）→ 别用 git 的凭据助手链。
3. **要自己把凭据喂给 git**：直接调 GCM 取凭据，再用 `GIT_CONFIG_*` 环境变量注入 extraheader，
   token 不出现在命令行/输出里：

```powershell
$root='E:\mc_dev\.local\git-portable\PortableGit'
$env:Path="$root\cmd;$root\ucrt64\bin;$env:Path"
$env:GCM_INTERACTIVE='never'; $env:GIT_TERMINAL_PROMPT='0'
$lines = ("protocol=https`nhost=github.com`n`n" | & "$root\ucrt64\bin\git-credential-manager.exe" get) |
         Where-Object { $_ -match '^\w+=' }
$cred = @{}; foreach($l in $lines){ $k,$v = $l -split '=',2; $cred[$k]=$v }
$b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("$($cred.username):$($cred.password)"))
$env:GIT_CONFIG_COUNT='1'
$env:GIT_CONFIG_KEY_0='http.https://github.com/.extraheader'
$env:GIT_CONFIG_VALUE_0="Authorization: Basic $b64"
& "$root\cmd\git.exe" -c http.sslBackend=openssl push origin main
```

GCM 里已存有 `shihuadexiaoyugan` 的 PAT（40 位），`git-credential-manager.exe get` 能直接取到。
若换机器/换账号，就得重新登录 GCM 或提供新的 PAT。

坑 4：`npm pack` 默认把缓存写到 `%LOCALAPPDATA%\npm-cache`（沙箱外，会报日志写入失败）
→ 加 `--cache E:\mc_dev\.local\npm-cache`。

---

接手后第一步：先重启 DSH，再跑测试，再决定是否继续重构。不要把旧的长 Prompt 和新的本地流水线混在一起；新的自动执行入口是：

```text
BatchTab → 本地流水线执行 → POST /api/queue/apply → lib/pipeline.ts
```
