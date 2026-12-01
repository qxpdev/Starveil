# 更新记录 / Changelog

历史条目描述对应版本的行为；当前使用方式以 README 和使用指南为准。更早版本见 GitHub Releases。
Historical entries describe each version at the time. See the README for current behavior and GitHub Releases for earlier versions.

## 1.17.2

- 修复 1.17.1 主界面与设置切换响应慢的问题。移除每次切换时的截图、临时覆盖页和绘制等待；设置在后台加载一次，之后在原窗口中直接切换已加载的页面。
- 保留设置分类与滚动位置，主界面和设置双向同步配置；显示器、存储和历史信息在显示后刷新，不阻塞页面切换。
- 补齐缓存设置页的窗口控制、外观预览和历史／缓存操作权限；连续切换复用同一页面，关闭主窗口时释放，设置进程异常后可重新进入。
- 斗鱼在本次送礼触发可播放的官方大动画时，使用同一画面作为可见弹幕卡和礼物卡的背景。播放与礼物金额无关，保留礼物位原有动效与卡片间距。
- 钻粉使用普通礼物卡片样式，区分平台提供的实付价和官方常规标价。高能弹幕显示官方提供的鱼翅价格，并移除左侧黄线。
- 主窗口和托盘显示「星幕」。更新检查区分 GitHub 访问被拒和请求限流。

English: Home and settings stay loaded in the same native window for faster switching. Playable official gift effects can animate the shared card background without a price threshold. Diamond subscriptions use the gift card layout and distinguish confirmed payments from listed prices. High-energy chat shows the official price when available. The Windows window and tray show 星幕, and the update checker distinguishes access denial from rate limiting.

### 从 1.10.4 升级 / Upgrading from 1.10.4

- 可以直接运行 1.17.2。新增的 ZIP 便携版完整解压后即可运行，无需在每次启动时解包。
- 直播工作台支持查询近期互动和核对礼物价格；官方玩法的投入和奖励分别展示，统计可在今日累计与本次运行之间切换。
- 设置已按使用场景重新分组，弹幕、礼物和统计栏的外观可分别调整。

English: You can upgrade directly from 1.10.4. Newer versions add an extract-once portable ZIP, a live workbench for reviewing interactions and gift prices, today/session statistics, and separate appearance controls for chat, gifts, and statistics.

## 1.17.1

- 修复潘多拉魔盒与浪漫花束在旧格式广播中分成两张卡片的问题。根据官方奖池与礼物目录中一致的名称和图片自动关联礼物 ID 与道具 ID；目录晚到也会重新合并，明确普通送礼及来源有歧义的情况保持独立。
- 修复主界面与设置往返时的闪动。保留原页面画面，等目标页配置、字体和布局准备完成后再显示，移除跨页面重复淡入；连续导航按最后一次选择处理。

English: Links legacy gift IDs to official reward prop IDs using matching names and artwork, allowing Pandora inputs and rose rewards to share one card. Holds the previous frame until the destination page is ready to prevent flashing between the home and settings pages.

## 1.17.0

- 玩法卡片改为左右等宽排版：左侧观众与投入礼物，右侧奖品名称、数量与实际奖品图标；投入和奖励金额分别居中，最多展示两种奖品。
- 修复钻粉动画固定倍数放大造成的遮挡。依据官方透明通道和动态内容范围适配，保留徽章与昵称横幅；动画区域高度稳定。
- 新增“礼物最短展示”，默认 6 秒，可调 2–30 秒。空间不足时按顺序排队并显示剩余组数，聊天不再挤掉尚未读完的礼物；连击和玩法奖励继续更新原卡片。
- 动画加载和播放期间延后退场，最长保护 35 秒。缩小窗口时放不下的礼物回到队列；展示容量受限，统计和已启用的历史保存继续独立处理。

English: Adds symmetric gameplay cards with actual reward artwork, content-aware diamond animation framing, and a gift display queue with a configurable six-second minimum. New gifts wait for space while existing combos update in place; animation playback is protected within a bounded time.

## 1.16.4

- 修复旅行箱连续参与后，防晒帽等奖品因“奖励批次不明”仍单独占卡的问题。悬浮窗按同房间、同观众、同玩法累计投入与奖励；连击冷却到期或次数重置不再拆卡，相邻投入超过三分钟另起累计。
- 卡片标注“玩法累计”，奖品更新在同一张卡片内。互动明细继续保留具体批次的核对依据，普通礼物、跨房间、跨观众和来源不明的奖励保持独立。

English: Aggregates repeated inputs and verified rewards for the same viewer and gameplay into one overlay card, including when combo counts reset or cooldowns expire. Keeps round attribution in interaction details and starts a new activity total after a three-minute input gap.

## 1.16.3

- 新增“统计并记录免费礼物”设置，默认关闭。之后收到的免费礼物不计入今日／本次统计，不新增近期互动和礼物历史；已有历史记录保留。
- 与“显示免费礼物”独立控制，可只在悬浮弹幕中显示而不记录。未知价格继续待确认，目录补齐后按收到时的开关状态处理，不误排除玩法投入。

English: Adds an independent, disabled-by-default option to count and record free gifts. Applies to newly received gifts while preserving existing history and independent overlay display. Late catalog classification respects the option at reception time.

## 1.16.2

- 接入官方 fantasyIsLand 趣味礼物奖池目录，自动读取其中全部活动投入与奖励 ID，补齐旅行箱与躺平卡等奖品的关联。更换活动名称、投入或奖励 ID 后随目录刷新跟进。
- 奖励未携带来源时，依据官方奖池、同房间同观众的唯一近期投入合并为一张卡片；目录晚到也会重新关联保留的分项。普通来源、跨房间、跨观众和多轮歧义继续保留原有核对限制。
- 奖池贡献值不作为金额，躺平卡按独立道具接口的 6 元计价。趣味奖池接口失败会显示来源异常并自动重试。

English: Loads the official fantasyIsLand reward catalog so suitcase inputs and verified rewards can share one card, including when reward broadcasts omit the source gift. Keeps ambiguous matches separate and prices rewards through the prop API.

## 1.16.1

- 官方趣味玩法类型（23）与变幻礼物类型（17）均自动识别为活动投入。修复旅行箱被当作普通礼物累计的问题；同类活动更换名称、ID 后无需逐个适配或等待月度配置更新。
- 未取得奖池规则时保留未知，不从名称、角标、贡献值或普通背包广播猜测抽奖。官方分类补齐后重新核算投入与实际奖励，避免重复计价。
- 完整目录自动更新间隔从一小时缩短为五分钟；部分活动来源失败也会重试。V2 业务错误或格式变化明确显示来源异常，避免误报加载成功。

English: Automatically recognizes official type-23 gameplay inputs alongside type-17 transforming gifts, including new names and IDs. Keeps unverified reward rules unknown, refreshes the catalog every five minutes, and retries failed classification sources.

## 1.16.0

- 统计默认显示当前房间的今日累计，按电脑本地日期在零点切换；支持切换本次运行累计。主界面与悬浮统计栏同步显示范围，贵宾数始终为当前人数。重启读入已保存的今日记录，关闭历史保存后仍可在本次运行中按日累计。
- 礼物基础字号、头像、昵称、礼物信息、图标和钻粉动画区域高度独立可调；金额支持缩小，活动投入与奖励也使用金额比例。普通弹幕的文字设置不再放大礼物卡片。
- 消息、礼物和统计栏贴齐窗口左右边界，去掉重复叠加的内外边距，区域间使用统一间距；边缘模式仍保留用户设置的底部留白。
- 官方礼物条融合到整张卡片背景，保留素材比例并在阅读侧渐隐；钻粉区域默认缩小，播放结束保持高度。切换统计范围或跨日不显示误导性的负增长。
- 重新加载目录时保留今日礼物已确认的平台价，撤销手动补价后回到待确认。修复窄窗口历史表辅助标签造成的页面横向溢出。

English: Adds local-calendar daily statistics with an optional session total, independent gift sizing, aligned overlay surfaces, and full-card official banner integration. Daily values restore saved records; current noble counts remain live. Midnight rollover does not appear as negative growth.

## 1.15.0

- 普通弹幕、礼物与统计栏统一圆角和边距。官方动画放进完整卡片背景，保留素材比例；钻粉不再叠加重复礼物条，播放结束保持卡片高度。
- 新增 0–100% 文字阴影强度，实时应用于消息、金额和统计栏。礼物背景透明度独立于文字及前景特效。
- 边缘沉浸关闭穿透后可拖动和缩放，普通模式与边缘模式分别保存窗口位置。
- 设置下拉菜单统一主题，支持键盘选择、取消与视口边界定位。“历史与导出”新增“清除全部历史”，确认后清除统计、正文及恢复备份。
- 活动卡片使用紧凑的投入与奖励金额行、有限奖品摘要；未收到奖励时显示“投入已记录”，不再持续等待。区分条件返奖、变幻礼物和未知规则，不把缺少结果当作未中奖。
- “多轮待核对”改为“奖励批次不明”，记录依据新增用户昵称、官方文字说明及候选投入。奖励保留在统计中，不强行关联到最近一轮。
- Windows 主程序与桌面状态辅助程序统一使用“星慕”文件名和产品描述；沿用原有配置与历史目录。

English: Unifies chat, gifts and statistics surfaces; adds adjustable text shadow, draggable edge mode with separate position memory, themed keyboard-accessible selects and confirmed history clearing. Activity cards are more compact and no longer imply guaranteed rewards. Ambiguous batches show candidate inputs and viewer names. Windows executables use the name 星慕 while preserving existing user data.

## 1.14.1

- 移除已无运行时引用的 Motion 动画依赖及相应许可说明；现有界面和消息动效继续使用原生动画实现。
- 删除无调用的旧礼物原文解析入口，清理单行礼物、旧调色器、旧礼物资料布局的残留样式和重复动画规则。
- 删除 README 中已过时的演示动图与引用，更新依赖和产品说明。
- 开启 TypeScript 未使用变量与参数检查，并清理现有未使用导入，防止废弃代码再次累积。

English: Removes the unused Motion dependency, an obsolete gift parsing entry point, stale styles and outdated demo assets. Enables TypeScript unused-code checks while preserving the current native animations and configuration migrations.

## 1.14.0

- 删除主界面外观预览、示例消息与礼物，以及专用同步代码和样式；设置预览与模拟弹幕继续保持删除。
- 重新组织工作台：直播间输入与开启/关闭操作相邻，常用开关显示实际状态；随后展示连接统计和近期互动。有需核对记录时显示直接入口，官方资料按需展开。
- 统一界面动效：页面快速淡入、导航选中背景连续移动、开关短促反馈、弹层进出与展开收起自然减速。快速切换响应最新选择，按钮与点击区域保持原位；界面节奏独立于消息动效参数。
- 工作台、互动记录和设置分类分别记住滚动位置；从设置返回恢复互动搜索与筛选，退出设置搜索回到原位置。调色器与详情关闭后恢复焦点。
- 窄窗口保留导航文字，连接区域、统计与工具栏按可用宽度调整。全局关闭动效或系统减少动态效果时立即结束过渡。

English: Removes the main preview and its dedicated code, reorganizes the workbench around connection and real activity, and unifies navigation, controls, popovers and disclosure motion. Preserves scroll positions and interaction filters across navigation, with responsive layouts and reduced-motion support.

## 1.13.1

- 删除设置中的动效预览、示例弹幕与礼物卡片，以及重播进场、追加连击和奖励演示按钮；清理专用渲染代码、计时器和样式。
- “动效与预览”更名为“消息动效”，使用完整内容宽度展示平滑 / 克制风格和节奏参数。保留自动保存、实时应用到桌面弹幕、数字动画及系统减少动态效果支持。

English: Removes the settings preview cards, demo actions and their rendering code. Motion settings keep smooth/minimal presets, timing controls, automatic saving and immediate application to the actual overlay.

## 1.13.0

- 重新设计工作台与设置：浅色侧栏、固定页头、分组导航和更清晰的分隔线。侧栏按下不再位移，移除横向溢出和滚动条箭头，并禁用中键四向自动滚动。
- 动效收敛为“平滑”和“克制”，风格选择旁直接展示效果。移除重复的“进场风格”下拉，旧丝滑 / 弹性预设自动迁移为平滑，过渡时长调整为 180–480ms。
- 修复奖励预览中途切换页面后无法恢复的问题；房间号保存失败时显示错误，不再误重连到旧房间。设置说明中的分组入口与保留时间同步修正。
- 消息进场与消息流位移使用独立坐标；连续追加保留运动轨迹，横向 / 下落保留子像素。边缘消息同帧统一排版，阅读时间从完整显示后开始计算，修复减少动态效果下不退场及静态重建误播进场的问题。
- 礼物统一卡片布局，删除单行排版选项。普通消息、礼物和官方礼物条共享圆角；底色按官方条透明轮廓裁切，前景素材保持完整。
- 合并礼物底色和官方条的不透明度。调为 0 时隐藏整个背景层，仍显示文字、头像、礼物图片与官方特效；旧设置保留两层中较高的背景可见度。
- 修复荧光棒等普通背包道具被误标为“玩法未识别”。仅在确认官方玩法来源或奖池成员后，才进入投入与奖励归属流程。
- 补齐钻粉开通 / 续费的月数、头像、受赠主播与官方效果资料。悬浮窗和互动详情显示“官方标价”，不把未确认的实付金额推算为消费；支持已验证的钻粉官方 VAPX 动态素材合成，缺少必要资料或格式不支持时保留静态官方条。

English: Redesigns the workbench and settings, removes duplicate layout and motion controls, fixes stream jitter and reduced-motion behavior, and unifies chat/gift corners and background opacity. Ordinary free backpack props no longer receive false gameplay warnings. Diamond subscriptions show months, clearly labeled official reference prices and supported official VAPX effects without treating reference prices as actual spending.

## 1.12.1

- 删除模拟弹幕开关、发送间隔、定时消息生成器和示例用户 / 礼物目录；同时移除首页、互动记录和实时统计的模拟模式分支。
- 旧配置中的模拟字段在读取时移除；此前开启模拟模式的配置升级后保持未连接，保留原房间和外观，用户可重新开启真实直播间连接。原有真实连接开关保持不变。
- 统计说明、历史空状态、设置导航和使用文档同步更新。保留独立的样式与动效预览，预览不进入弹幕流、互动记录或统计。

English: Removes the simulated message generator, settings and source branches. Retires legacy simulation fields without automatically connecting former preview sessions to a real room. Local appearance and motion previews remain separate from received messages and statistics.

## 1.12.0

- 主界面改为直播工作台：集中显示当前连接统计、桌面弹幕预览、常用开关、近期互动与各玩法资料状态。增加独立“互动记录”入口、观众 / 玩法 / 礼物搜索、“需核对”筛选和可用键盘操作的详情窗口。
- 接入大话三国、异域商人、梦想巴士的官方独立玩法配置，以及当月活动的投入礼物配置；修复普通类型投入和拾月笺类型 23 未被通用变幻礼物识别的问题。活动 ID 与奖池从官方资料动态读取，奖品仍按独立道具目录查价。
- 区分未收到投入、未知玩法、缺少用户、多个来源、多轮待核对和间隔较长。拾月笺没有官方可验证奖池时，只依据明确来源关联。连续投入跨越三分钟仍按最后一次投入等待奖励，奖励先到也可在等待窗口内补齐投入。
- 近期记录独立于礼物显示过滤，同房间重连保留，换房间 / 模拟来源或退出后清空；最多 160 组、5,000 条原始礼物事件，容量按整组裁剪。聊天仅更新活动时间，不额外保存正文。
- 统一 Lucide 图标、工作台与设置的色彩和导航。系统界面移除装饰表情符号；观众发送的原文与平台内容素材保留。将“待开奖 / 待补价”等文案改为“尚未收到奖励 / 价格未确认”，避免把接收状态写成平台结算状态。
- 继续保留已有外观、连击、动效、等式 / 分栏、历史查询和更新设置；新便携版沿用已有配置与历史数据。

English: Adds a live workbench and searchable recent interactions with separate association and pricing explanations. Reads official configs for Three Kingdoms, Exotic Merchant, Dream Bus and seasonal inputs, fixes long-combo and reward-first grouping, isolates rooms, and unifies the interface with Lucide icons. Recent records are bounded and temporary; existing saved history and preferences are preserved.

## 1.11.0

- 启动时先创建可操作窗口，再逐日异步恢复统计历史；真实弹幕连接与历史查询等待恢复完成，保留跨日去重与备份保护。新增 ZIP 便携包，完整解压后可直接运行，免去单文件 EXE 每次启动的解包等待。
- 设置整理为“屏幕与消息 / 礼物与动效 / 数据与应用”三组、11 个分类，增加页内分组跳转；保留跨分类搜索、自动保存和旧分类入口。
- 接入礼物专属皮肤、SVGA v1/v2、节能/均衡/高清画质与实际送礼数量档位；高能、房管、自选 UID 和关键词可突出显示，各项动效可独立关闭。
- 修复中文应用名造成官方媒体请求失败的问题；SVGA 播放器按需加载，关闭开关、窗口隐藏或系统减少动态效果时停止相关动画并释放资源。
- 新增“动效工作室”：丝滑、弹性、克制三组风格，可独立调整过渡时长、动效幅度、数字平滑更新、礼物辉光与卡片圆角。内置进场、连击和 100 = 6 预览，不计入直播统计。
- 统一消息、礼物、设置与主面板的过渡节奏。连击保留原卡片、图片与官方动画，数量和金额平滑更新；关闭动效或系统减少动态效果时使用静态显示。
- 礼物追加优先读取斗鱼目录的 `hitInterval` 毫秒冷却，随最后一次投入续时，冷却到期或 `hits` 回退时开启新一轮；官方缺失时可设置 1–120 秒备用时间，也可使用自定义冷却。数量只累计实际广播，不乘累计 hits。
- 抽奖卡片按“投入金额 = 已开出奖励金额”展示，支持等式 / 分栏、人民币符号、奖品明细与已开 / 投入比例。没有奖励时显示待开奖，缺价显示待补价；开奖不刷新投入冷却，多轮归属不明确的奖励单独保留。
- 新增“版本更新”页：检查正式版本、查看发布说明、下载便携版、忽略与恢复提醒；支持启动检查和每 1 / 6 / 24 小时检查，主面板提示及静音桌面通知。
- 更新检查固定使用 Starveil 公开仓库，沿用系统代理，区分网络错误、请求限流与发布服务不可用。移除更新来源设置和旧配置中的自定义地址，客户端不保存访问令牌，网络失败不会误报为已是最新。

English: Adds asynchronous history recovery, an extracted ZIP option, reorganized settings, gift skins, SVGA playback and quality controls, highlighted chat, a motion studio, platform-aware gift combos, lottery cards, and release notifications. Fixes official media requests with a Chinese app name. Portable upgrades keep existing settings and records.

## 1.10.4

- 英文名称确定为 **Starveil**，保留中文名“星幕”。统一主面板、设置、托盘、统计导出和 Windows 程序名称。
- 程序继续读取原配置、历史和缓存目录；保留 1.10.3 中确认的内置默认设置，兼容早期中文名称的配置位置。
- Windows 便携包使用 `Starveil-1.10.4-win-x64.exe` 文件名，同时生成 SHA-256 校验文件。
- 整理中英文 README、演示图片、使用与发布说明，明确 douyu-danmaku-overlay 和 douyu-monitor/remix 两个来源，保留原作者版权与完整 MIT 许可，并核验 Windows 程序内的许可文件。
- 增加 Windows 自动检查、构建产物和手动创建 GitHub Release 草稿的流程；更新地址统一读取项目仓库元数据。
- 使用独立的 `qxpdev/Starveil` 发布仓库，更新项目首页、反馈入口和程序更新地址。
- 补齐全新安装与已有依赖布局的打包映射，核验 Excel 导出所需的嵌套依赖。

English: Introduces the Starveil name, keeps existing settings and storage compatible, and prepares Windows packages, checksums, documentation and GitHub build/release workflows.

## 1.10.3

- 将当前保存的整套配置设为程序内置默认值：右侧边缘沉浸、18px 字号、30px 头像、1.0 行高、8 条同屏、440px 阅读宽度、距底部 7%、消息间距 10px，统计栏在底部常驻。
- 礼物默认采用当前双行卡片、透明底色、斗鱼官方礼物条与动画；消息保留 6 秒、礼物顶部额外停留 4 秒，滚动速度 100%。房间号、窗口位置、过滤与统计等设置一并沿用当前保存的值。
- 首次启动或缺少配置时采用内置默认值，“恢复默认排版”使用同一套字号与间距。已有配置继续优先读取，后续保存的修改在重开后保留；同步更新相关设置的默认回退值。

## 1.10.2

- 优化由下而上的弹幕流：柔和起步、中段推进、末段减速，普通消息流与边缘沉浸使用同一套非线性上移动画。
- 连续新消息到来时延续现有速度和加速度，避免反复急起步；先推进当前轨迹再处理本帧新消息。短暂掉帧按实际时间推进，调速、目标反向与停止均避免回弹。
- 边缘横向入场同步采用柔和起步，协调上移与进场节奏，减少新旧文字在动画前段的交叠。
- 保留现有滚动速度设置、关闭动效和系统减少动态效果支持。边缘模式仍从底部即时进入、按顺序一起上移，礼物顶部额外停留独立计时。

## 1.10.1

- 边缘沉浸恢复按接收顺序从底部进入、已有消息一起平滑上移。新消息不等待旧消息的保留时间或离场动画，满屏直接让顶部旧消息退出，不积压待显示队列。
- 移除按文字长短计算阅读时间及对应控件，统一使用“消息保留时间”，默认 6 秒，支持 2–20 秒。
- 恢复“礼物顶部额外停留”，默认 4 秒，支持 0–60 秒。礼物到顶部后独立计时，下方消息继续进入和上移；最多保留一条顶部礼物，后续礼物到顶时接替，不排队。单条显示或空间不足时优先展示最新消息。
- 礼物与弹幕继续按实际高度紧密排列，不预留固定空白。纵向上移和横向进退场分别处理，持续新消息、补价和设置调整不会反复重启动画。
- 保留透明礼物栏、醒目总金额、高能正文接入和与普通弹幕共用排版的粉丝牌升级。旧版礼物顶部停留设置可继续使用，1.10.0 的自动阅读参数在加载时移除。

## 1.10.0

- 边缘沉浸取消待显示队列和礼物顶部追加停留。新消息直接进入空位，满屏时替换最早消息；已显示消息保持原位、各自到期向侧边退出，不因其他消息的阅读时间停住。
- 阅读时长按文字长度估算，可设置最短时间、长文字阅读速度和最长时间。默认至少 6 秒、每秒 7 个中文字符、最长 30 秒；完整进场后才计时。满屏替换优先保持直播即时性，统计与已开启的正文保存仍逐条采集。
- 礼物总金额默认加大、加粗并增加描边，透明底色保留。新增“礼物金额大小”设置，支持 100%–180% 实时调整；抽奖仍明确区分投入和已收到的奖励。
- 粉丝牌升级复用普通弹幕的头像、身份、昵称和正文排版，不增加聊天条数或礼物消费。
- 接入斗鱼官方高能广播 voice_trlt / anchor_voice_trlt。新增记录缺少正文时，按记录 ID 请求官方 batchVoiceDetail 接口的 content，作为带“高能”标记的普通消息显示，可随正文记录保存和按用户查询。忽略初始快照、审核与撤下通知；高能消息不受普通弹幕的 dms 缺失过滤。
- 高能详情请求只使用内存中的访客校验信息，不存登录资料或额外磁盘缓存。只有实际收到新增广播且斗鱼返回正文时才能显示；接口不开放或失败时不生成虚构正文，不重复计入礼物消费。

## 1.9.0

- 边缘沉浸的礼物和弹幕共用一列，按实际到达顺序从底部侧边进入，再一起平滑上移。移除独立礼物区域和固定留白，使用统一的消息间距与同屏总数。
- 礼物到达消息列最上方后，完成正常阅读，再追加停留，默认 4 秒，可设为 0–60 秒。追加停留期间礼物仍占一个位置，后续消息按序等待；新礼物或开奖可延长阅读，仅补价不重播退场。
- 普通礼物默认使用紧凑单行，可切换双行卡片。礼物整体、透明底色和官方礼物条各自有独立不透明度，拖动实时生效；抽奖仍显示投入、已开金额和奖品明细。
- 新增边缘统计栏：隐藏、有消息时显示、始终显示三种方式，可固定在阅读区域顶部或底部。统计栏单独设置字号、整体与底色不透明度，不随消息移动。
- 设置重新整理为显示与窗口、外观与排版、边缘沉浸、消息组成、礼物与抽奖、统计栏、内容过滤、每日统计、存储与缓存、测试与关于。移除的样式预览不再加入设置页。
- 支持选择缓存位置，在所选文件夹内创建专用 `xingmu-cache` 子目录。保存后重启生效，旧缓存位置仍可在确认后清理；不迁移配置、统计和正文。位置不可用时本次回退默认目录并提示，保留已保存的选择。
- 清理确认框列出当前与已知旧缓存位置、各类可删内容和保留数据。自定义路径验证目录归属，拒绝目录链接及已有其他数据的目标，清理只处理明确的缓存类别。

## 1.8.0

- 边缘沉浸采用方案 A：新消息在底部侧边进入，已有消息按时间顺序平滑上移，最旧的一条从阅读列顶部向侧边退出。先腾出位置再进场，横向与纵向动画互不覆盖。
- 进场完成后才开始计算完整停留时间，高峰不再强制缩短到 2.4 秒，也不丢弃仅排队 4 秒的消息。显示队列最多保留最近 200 条；主进程统计与已启用的正文保存独立，不受显示队列容量影响。
- 普通弹幕和礼物分区排队，礼物不占普通弹幕同屏条数。礼物区固定在阅读列下方，最多两条，并按实际可用高度适配；礼物到来不会挤走普通弹幕。普通窗口的“最多条数”不再误裁剪边缘队列。
- 礼物改用紧凑的官方动态图与两行文字。默认沿用透明礼物栏，新增可选“斗鱼官方礼物条”；按广播 `bnidv2` 匹配官方皮肤，不按金额伪造平台等级。
- 支持由广播 `eic` 实际触发的官方 VAP 透明 MP4 特效，以真实 RGB/Alpha 矩形解码，静音且同时只播一个。同一卡片不因连击、补价或调整外观反复播放。SVGA、Spine、VAPX 和未取得专属目录的皮肤继续显示礼物图片。
- 官方动画单项限制 16 MB / 15 秒，按需下载，只使用最多 32 MB 内存缓存，不增加视频磁盘文件。播放结束释放当前 Blob、视频与 GPU，清理或退出时释放内存缓存。图片与礼物条沿用 Chromium 128 MB 预算；清理确认框列明各类资源，配置与历史仍保留。

## 1.7.1

- 所有显示方式均可调整滚动速度：100% 为标准速度，控制连续飘屏、消息流移动和边缘进退场，阅读停留时间独立。边缘进场中调速会从当前位置继续，不重新播放动画。
- 边缘模式增加“边缘上下位置”，拖动即可调整距底部的留白并实时移动，松开保存；左右位置和普通窗口位置继续独立保存。
- 移除设置内的样式预览及专用脚本、样式，保留恢复默认排版和实际弹幕窗口的实时调整。
- 礼物栏与礼物条目使用透明背景，移除填充色块与外框，以金额和细色线表示价值等级。

## 1.7.0

- 新增“边缘沉浸”显示方式：每条弹幕和礼物从屏幕左侧或右侧滑入，平滑减速后停留，再加速退回边缘。空闲时完全透明，自动穿透鼠标，始终隐藏窗口底色与常驻统计栏。
- 在“外观与排版 → 滚动与动效 → 显示方式”选择“边缘沉浸”，可调整左右边缘、2–20 秒停留、1–8 条同屏上限与 280–640px 显示宽度。宽度滑杆支持拖动时实时预览、松开保存。
- 消息按实际高度使用独立空位，退出完成后才补入下一条，已有条目不因增删而上下挤动。高峰会在完整进场及短暂阅读后逐条腾出空位，并跳过过时的显示队列；接收统计和已启用的正文记录照常逐条保存。
- 普通窗口位置与边缘显示宽度独立保存，退出沉浸模式恢复原窗口；继续适配所选显示器、Windows 缩放与任务栏工作区。关闭柔和动效或系统要求减少动态效果时，保留停留与自动消失，取消位移动画。

## 1.6.1

- 礼物卡片改为紧凑的两行布局：昵称与金额、礼物与数量。抽奖投入放在礼物行，已开金额放在昵称行，奖品明细保留在下方，移除大金额区和箭头。
- 头像与整条弹幕垂直居中，身份标识、昵称、正文与表情保持行内居中，设置页的样式预览同步采用相同对齐。
- 外观滑杆拖动时按画面帧率预览，松开后保存；预览只改变外观，不切换房间或统计设置。保存失败时回到已保存的外观，较早保存完成也不会覆盖较新的拖动值。

## 1.6.0

- 修复启动后弹幕窗口不显示：隐藏窗口初始化不再依赖 `requestAnimationFrame`，配置与页面都就绪后才显示，退出前先隐藏。保持已保存的飘屏开关状态；关闭时主页明确提示点击“启动飘屏”。
- 新增斗鱼普通表情、旧数字编码、钻粉梗、钻粉及房间表情显示。普通目录包含 343 项映射；钻粉与房间目录通过官网接口更新。84452 房间已核对 15 个钻粉梗表情。
- “消息与礼物”增加“显示斗鱼表情”开关，默认开启。图片固定尺寸占位，重复弹幕折叠和颜色更新保留已有图片节点；未知编码和加载失败回退原文。
- 新增“存储与缓存”页，显示缓存类别、占用、目录与已保存的统计和弹幕占用。清理前弹出 Windows 确认框，列出可删除内容和始终保留的内容，默认选中取消。
- 缓存集中在账户数据目录的 `cache` 下。图片资源由 Chromium 按需缓存，预算 128 MB；主播头像最多 8 MB / 64 个，表情目录最多 4 MB / 32 个房间。头像和目录保留不超过 7 天，表情目录每 6 小时检查更新，接口暂不可用时保留已有目录。
- 只清理明确列出的缓存文件，拒绝目录链接、越界路径和扫描后发生变更的文件。占用中的文件会跳过并反馈实际结果。Windows 下旧 `Cache` 与新 `cache` 同名，旧网页缓存仅清理 `Cache/Cache_Data`。
- 配置、备份、手动补价、统计、用户与礼物记录、保存的弹幕正文、导出的 Excel 和其他非缓存文件不在清理范围内。
- 移除非 Windows 运行分支和独立的 Remix 参考项目，保留第三方许可。构建仅输出 Windows 便携程序，成功打包后自动清理打包中间目录。
- 构建前清除旧的哈希脚本与样式，避免反复构建后把旧代码一同打包；中文项目路径也会核验清理结果。
