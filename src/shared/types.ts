/** 飘屏窗口中的聊天、礼物和进场消息。 */
export type DanmakuPayloadKind = 'danmaku' | 'gift' | 'welcome' | 'fans'

/** 斗鱼礼物广播的分类。 */
export type DouyuGiftKind = 'gift' | 'diamond' | 'noble' | 'fans' | 'unknown'

/** gpf=0 使用礼物 gfid；gpf=1 使用道具 pid。两套编号不能混用。 */
export type GiftCatalogType = 'gift' | 'prop'

/** 官方效果编号来自本次广播 eic，不按礼物价值或数量猜测触发效果。 */
export interface OfficialGiftEffect {
  video?: string
  videoLow?: string
  videoMid?: string
  svga?: string
  banner?: string
  bannerId?: string
}
/** 只把礼物自身 skinIds / defaultSkinId 声明的皮肤放入其目录。 */
export interface OfficialGiftSkin {
  id: string
  name?: string
  image?: string
  staticImage?: string
  borderColor?: string
  effects?: Record<string, OfficialGiftEffect>
  batchTiers?: Record<string, string>
}
export type GiftBannerCatalog = Record<string, string>

/** 佩戴的粉丝牌在斗鱼素材目录中的标识。 */
export interface FansMedalIdentity {
  roomId?: string
  clubId?: string
  attributeIds?: string[]
  diamondMonths?: number
  diamondProtected?: boolean
  diamondIconId?: string
}

/** 推送到飘屏窗口的单条弹幕或礼物消息 */
export interface DanmakuPayload {
  /** 未提供时按普通弹幕处理，兼容旧版配置/消息。 */
  kind?: DanmakuPayloadKind
  /** 斗鱼 uid；用于人数去重、用户送礼归属和历史弹幕查证。 */
  userId?: string
  /** 收到消息的房间；不同房间的玩法记录不能互相归属。 */
  roomId?: string
  nick: string
  text: string
  /** 经官方高能广播或其公开详情取得的文字。 */
  isHighEnergy?: boolean
  /** 斗鱼高能详情的鱼翅金额，0 表示免费。 */
  highEnergyPriceFishFin?: number
  /** 斗鱼弹幕颜色等级（`col` 字段），如 "1"～"6" */
  col?: string
  /** 斗鱼用户头像标识（`ic` 字段），也可直接传入完整头像 URL */
  avatar?: string
  /** 斗鱼用户等级（`level` 字段） */
  level?: string
  /** 粉丝牌名称（`bnn` 字段） */
  fansName?: string
  /** 粉丝牌等级（`bl` 字段） */
  fansLevel?: string
  fansMedal?: FansMedalIdentity
  /** 用户身份标记 */
  isDiamond?: boolean
  isNoble?: boolean
  /** 斗鱼贵族等级（`nl` 字段，1～9）；用于显示原生贵族图标。 */
  nobleLevel?: number
  isRoomAdmin?: boolean
  isSuper?: boolean
  isVip?: boolean
  /** 礼物名称（斗鱼 dgb/gfn 等字段）；kind 为 gift 时使用。 */
  giftName?: string
  /** 普通礼物、钻粉、贵族、粉丝牌升级或未知礼物。 */
  giftKind?: DouyuGiftKind
  /** 本次礼物数量；kind 为 gift 时使用。 */
  giftCount?: number
  /** 折叠后仍保留最近一次真实广播的批量，用于官方数量档位展示。 */
  giftBatchCount?: number
  /** 斗鱼连击累计次数（hits 字段）。 */
  giftHits?: number
  /** 官方礼物目录 hitInterval，单位毫秒；0 表示不支持连击。 */
  giftComboWindowMs?: number
  /** 礼物 ID，便于调试或后续补充礼物图片。 */
  giftId?: string
  fallbackGiftId?: string
  giftCatalogType?: GiftCatalogType
  /** 道具广播原始 gfid，仅用于核对抽奖来源，绝不用于奖励查价。 */
  sourceGiftId?: string
  /** 若协议提供礼物图片地址则使用，否则渲染器显示内置礼物图标。 */
  giftImage?: string
  giftStaticImage?: string
  giftEffectId?: string
  giftBannerId?: string
  giftSkinId?: string
  /** 只接受官方目录中与本次广播对应的素材。 */
  giftVideo?: string
  giftVideoLow?: string
  giftVideoMid?: string
  giftSvga?: string
  giftBanner?: string
  /** 皮肤图与配色独立保存，显示开关变化时无需重写历史消息。 */
  giftSkinImage?: string
  giftSkinStaticImage?: string
  giftSkinColor?: string
  /** 本款礼物的官方单次赠送档位；不代表平台已触发相应特效。 */
  giftBatchTiers?: Record<string, string>
  /** 礼物单价（元）；来自斗鱼房间礼物清单，用于高亮礼物卡片。 */
  giftPrice?: number
  giftPriceSource?: 'platform' | 'manual'
  /** 钻粉广播 mn 的开通/续费月数，不是礼物件数。 */
  giftSubscriptionMonths?: number
  giftSubscriptionAction?: 'open' | 'renew'
  /** 钻粉广播中的受赠主播资料，用于官方开通动画的头像和文字槽。 */
  giftRecipientName?: string
  giftRecipientAvatar?: string
  giftRecipientRoomId?: string
  /** 是否在当前房间展示为另一主播代开；由主进程对照连接房间判定。 */
  giftForOtherRoom?: boolean
  /** 本次月数对应的官方标准总价（元），不代表实付金额，不参与消费统计。 */
  giftReferencePrice?: number
  /** 是否已确认免费；来源于同一礼物目录并不代表免费。 */
  giftIsFree?: boolean
  /** 抽奖道具本身不计价值，等待实际开出的奖励广播。 */
  giftIsLottery?: boolean
  /** 展示层的连续开奖汇总；原始奖励仍逐条进入统计和历史。 */
  lotterySummary?: LotteryGiftSummary
  /** 已知奖池里的奖励，但本次没有足够依据关联具体投入。 */
  lotteryUnmatched?: boolean
  /** 归属失败的具体原因，与价格是否已确认无关。 */
  lotteryMatchReason?: LotteryMatchReason
  /** 官方玩法名称，和投入礼物名称分别保留。 */
  lotteryActivityName?: string
  /** 仅记录候选投入的事实，不猜测哪个批次中奖。 */
  lotteryCandidates?: { receivedAt: number; inputCount: number; giftName: string }[]
}

export type LotteryMatchReason = 'missing-user' | 'unknown-source' | 'missing-input' | 'multiple-sources' | 'multiple-rounds' | 'outside-window'

export interface LotteryGiftSummary {
  /** 悬浮展示可累计同一玩法的多轮投入，不表示奖励已归到具体批次。 */
  aggregation?: 'activity'
  rewardMode?: 'conditional' | 'transform' | 'unknown'
  ruleText?: string
  inputCount: number
  inputValue: number | null
  rewardCount: number
  rewardValue: number
  unpricedRewardCount: number
  rewards: { name: string; count: number; value: number | null; image?: string }[]
}

export interface GiftMetadata {
  id: string
  catalogType?: GiftCatalogType
  name: string
  image: string
  staticImage?: string
  effects?: Record<string, OfficialGiftEffect>
  defaultSkinId?: string
  skins?: Record<string, OfficialGiftSkin>
  batchTiers?: Record<string, string>
  /** 斗鱼礼物目录的连击冷却 hitInterval，保留 0 与缺失的区别。 */
  comboWindowMs?: number
  /** 特殊开通广播的标准价独立于礼物单价，避免把优惠或赠送当成实付。 */
  subscription?: { kind: 'diamond'; monthlyPriceYuan: number | null }
  /** 未提供真实价格时为 null，不把占位值或缺失值当作免费。 */
  priceYuan: number | null
  isFree: boolean
  /** 官方配置确认的玩法投入，不把购买价作为奖励价值。 */
  isLottery?: boolean
  /** 投入单价独立保存，不混入主播收到的奖励价值。 */
  lotteryPriceYuan?: number | null
  /** 从官方玩法配置取得的奖励 pid，用于识别缺少来源 gfid 的结果。 */
  lotteryRewardIds?: string[]
  /** 官方奖池与旧礼物目录以相同名称、相同素材确认的双 ID 对应关系。 */
  lotteryRewardAliases?: { giftId: string; propId: string }[]
  lotteryRewardReferences?: { propId: string; name: string; images: string[] }[]
  lotteryActivityName?: string
  lotterySource?: 'pandora' | 'fantasy-island' | 'dream-bus' | 'three-kingdoms' | 'exotic-merchant' | 'seasonal'
  lotteryRewardMode?: 'conditional' | 'transform' | 'unknown'
  lotteryRuleText?: string
  /** 未标注时来自平台；手动补价不会覆盖平台确认的价格。 */
  priceSource?: 'platform' | 'manual'
}

export interface GiftPricingItem {
  id: string
  catalogType?: GiftCatalogType
  name: string
  count: number
  priceYuan: number | null
  source: 'unknown' | 'manual' | 'platform'
}

export interface GiftPricePatch {
  giftId: string
  catalogType?: GiftCatalogType
  name?: string
  /** null 删除手动补价；0 明确表示免费。 */
  priceYuan: number | null
}

export interface GiftCatalogStatus {
  state: 'idle' | 'loading' | 'ready' | 'error'
  roomId: string
  count: number
  pricedCount: number
  manualCount: number
  pendingCount: number
  updatedAt: number | null
  detail: string
  pricing: GiftPricingItem[]
  gameplaySources?: GameplaySourceStatus[]
}

export interface GameplaySourceStatus {
  name: string
  state: 'ready' | 'unavailable' | 'error'
  inputCount: number
}

/** 当前房间的有限近期记录；与持久化历史统计独立。 */
export interface InteractionRecord {
  key: string
  receivedAt: number
  updatedAt: number
  payload: DanmakuPayload
}

export interface InteractionSnapshot {
  revision: number
  roomId: string
  lastMessageAt: number | null
  stats: OverlayStatsPayload
  records: InteractionRecord[]
  limit: number
}

export interface WindowChromeState { maximized: boolean }

/**
 * 底部状态栏数据。
 *
 * 这些值来自斗鱼 WebSocket 数据：noble_num_info/oni、chatmsg 和
 * dgb；不再调用其他房间信息接口补在线数或关注数。
 */
export interface OverlayStatsPayload {
  scope?: 'today' | 'session'
  date?: string
  roomId?: string
  noble: number | null
  danmakuUsers: number
  danmakuCount: number
  giftCount: number
  giftValue: number
  unknownGiftCount?: number
  unidentifiedChatCount?: number
  startedAt?: number
}
