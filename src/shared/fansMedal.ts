import type { DanmakuPayload } from './types'

type ImageTable = Record<string, string>

/** 斗鱼 dy-fan-medal 组件使用的 Web 素材，按协议中的房间号和权益编号查找。 */
export interface FansMedalCatalog {
  backgrounds?: ImageTable
  superHeads?: ImageTable
  roomHeads?: ImageTable
  specialHeads?: ImageTable
  headProperties?: Record<string, string>
  superProperties?: string[]
  customBackgrounds?: Record<string, { normal?: string; long?: string }>
  clubIcons?: ImageTable
  diamondRights?: ImageTable
  roomDiamonds?: ImageTable
  defaultDiamond?: string
}

const DEFAULT_DIAMOND = 'https://sta-op.douyucdn.cn/butterfly-java/2024/03/28/a9873a646ad6a1c74ad7e83a372e6733.png'
const DEFAULT_CLUB = 'https://sta-op.douyucdn.cn/butterfly-java/2025/03/25/0fa6774637449ce763ef1b9b62dbd50b.png'

export function resolveFansMedalArt(catalog: FansMedalCatalog | null | undefined, payload: DanmakuPayload, level: number):
  { background?: string; prefix?: string; suffix?: string } {
  const medal = payload.fansMedal
  const room = medal?.roomId
  const attributes = medal?.attributeIds ?? []
  const isDiamond = payload.isDiamond || medal?.diamondProtected
  let suffix: string | undefined
  if (isDiamond) {
    const rightsIcon = medal?.diamondIconId && catalog?.diamondRights?.[medal.diamondIconId]
    const roomIcon = room && catalog?.roomDiamonds?.[room]
    suffix = rightsIcon || roomIcon || catalog?.defaultDiamond || DEFAULT_DIAMOND
  } else if (medal?.clubId) {
    suffix = catalog?.clubIcons?.[medal.clubId] || DEFAULT_CLUB
  }

  const superHead = level >= 61 ? catalog?.superHeads?.[level] : undefined
  const roomHead = room ? catalog?.roomHeads?.[room] : undefined
  let prefix = roomHead ?? superHead
  const background = catalog?.backgrounds?.[`${suffix ? 'lbg' : 'bg'}_${level}`]

  // 官网按权益上报顺序挑选头饰、底图。超级牌的优先展示权益只覆盖房间头饰。
  let specialHead: string | undefined
  let customBackground: string | undefined
  for (const id of attributes) {
    if (catalog?.superProperties?.includes(id)) {
      if (superHead) prefix = superHead
    } else {
      const key = catalog?.headProperties?.[id]
      if (key) specialHead ??= catalog?.specialHeads?.[key]
    }
    if (level < 61) {
      const custom = catalog?.customBackgrounds?.[id]
      customBackground ??= suffix ? custom?.long : custom?.normal
    }
  }
  return { background: customBackground ?? background, prefix: specialHead ?? prefix, suffix }
}
