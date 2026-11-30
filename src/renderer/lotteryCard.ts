import type { AppConfig } from '../shared/config'
import type { DanmakuPayload, LotteryGiftSummary } from '../shared/types'
import { interactionStatus } from '../shared/interactionStatus'
import { icon } from './icons'
import { numberSpan } from './presentationMotion'

function span(parent: HTMLElement, className: string, text: string): HTMLSpanElement {
  const item = document.createElement('span'); item.className = className; item.textContent = text; parent.appendChild(item); return item
}

export function appendLotteryEquation(parent: HTMLElement, summary: LotteryGiftSummary, config: AppConfig, payload?: DanmakuPayload): void {
  const formula = document.createElement('div')
  formula.className = 'lottery-equation'
  formula.dataset.layout = config.lotteryLayout
  formula.setAttribute('aria-label', '投入金额与已收到的奖励金额')
  const currency = config.lotteryShowCurrency ? '¥' : ''
  const input = span(formula, 'lottery-metric lottery-input', '')
  span(input, 'lottery-metric__label', '投入')
  if (summary.inputValue != null && summary.inputCount > 0) numberSpan(input, 'lottery-metric__amount', summary.inputValue, currency)
  else span(input, 'lottery-metric__pending', summary.inputCount ? '价格未确认' : '未收到投入')
  const connector = span(formula, 'lottery-connector', '')
  connector.append(icon('arrow-right'))
  connector.setAttribute('aria-hidden', 'true')
  const reward = span(formula, 'lottery-metric lottery-output', '')
  span(reward, 'lottery-metric__label', '开出')
  const priced = summary.rewardCount > summary.unpricedRewardCount
  if (priced) numberSpan(reward, 'lottery-metric__amount', summary.rewardValue, currency, summary.unpricedRewardCount ? '+' : '')
  else span(reward, 'lottery-metric__pending', summary.rewardCount ? '价格未确认' : '未收到')
  parent.appendChild(formula)
  const footer = span(parent, 'lottery-state', '')
  span(footer, 'lottery-state__dot', '')
  const status = interactionStatus(payload || { nick: '', text: '', lotterySummary: summary })
  span(footer, 'lottery-state__text', status.needsReview ? status.label : summary.rewardCount ? `已收到 ${summary.rewardCount} 件奖励` : summary.rewardMode === 'conditional' ? '参与不保证返奖' : '投入已记录')
  footer.dataset.state = summary.rewardCount ? 'received' : 'recorded'
  if (config.lotteryShowReturn && summary.inputValue != null && summary.inputValue > 0 && summary.rewardCount && !summary.unpricedRewardCount) {
    numberSpan(footer, 'lottery-return', summary.rewardValue / summary.inputValue * 100, '奖励 / 投入 ', '%', 1)
  }
  footer.title = status.description
}
