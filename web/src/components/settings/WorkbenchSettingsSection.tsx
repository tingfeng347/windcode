import { useWorkbenchSettingsStore } from '@/stores/workbenchSettingsStore'
import { useUIStore } from '@/stores/uiStore'
import {
  SettingsButton,
  SettingsGroup,
  SettingsRange,
  SettingsRow,
  SettingsSelector,
  SettingsSwitch,
} from './SettingsPrimitives'

const THEMES = [
  ['dsh', '跟随 DSH'],
  ['dark', '深色'],
  ['light', '浅色'],
  ['eyecare', '护眼'],
] as const

const DEFAULT_BROWSERS = [
  ['builtin', '内置浏览器'],
  ['system', '系统浏览器'],
] as const

const REVIEW_MODES = [
  ['all', '审阅全部改动'],
  ['latest', '审阅最新改动'],
  ['none', '无需审阅'],
] as const

const OPEN_MODES = [
  ['current', '当前窗口'],
  ['floating', '浮动窗口'],
] as const

const MARKDOWN_VIEWS = [
  ['preview', '预览'],
  ['source', '源码'],
] as const

const DIFF_STYLES = [
  ['ribbon', 'IDEA / PyCharm（默认）'],
  ['classic', 'VS Code'],
] as const

const COMMIT_DETAILS = [
  ['concise', '简洁'],
  ['standard', '标准'],
  ['detailed', '详细'],
] as const

const COMMIT_LANGUAGES = [
  ['auto', '跟随最近提交'],
  ['zh', '中文'],
  ['en', 'English'],
] as const

const INLINE_COMPLETION_MODES = [
  ['off', '关闭'],
  ['manual', '仅手动触发'],
  ['auto', '自动补全'],
] as const

export function WorkbenchSettingsSection() {
  const pushToast = useUIStore(s => s.pushToast)
  const settings = useWorkbenchSettingsStore()

  return (
    <div className="dvw-set-page">
      <SettingsGroup title="外观">
        <SettingsRow
          title="颜色主题"
          description="跟随 DSH 时随宿主在深色、浅色和护眼主题之间自动切换。"
        >
          <SettingsSelector
            label="工作台颜色主题"
            value={settings.theme}
            options={THEMES}
            onChange={settings.setTheme}
          />
        </SettingsRow>
        <SettingsRow
          title="编辑器字号"
          description="影响 Monaco 编辑器、差异视图和 Markdown 源码。"
        >
          <SettingsRange
            label="工作台编辑器字号"
            min={11}
            max={20}
            unit="px"
            value={settings.fontSize}
            onChange={settings.setFontSize}
          />
        </SettingsRow>
        <SettingsRow
          title="代码缩略图"
          description="在编辑器右侧显示整份文件的缩略图，点击或拖动滑块可快速定位。关闭后只保留滚动条，差异视图不受影响。"
        >
          <SettingsSwitch
            label="代码缩略图"
            checked={settings.minimap}
            onChange={settings.setMinimap}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="浏览器">
        <SettingsRow
          title="默认浏览器"
          description="打开网页链接和 HTML 文件时使用的浏览器。"
        >
          <SettingsSelector
            label="默认浏览器"
            value={settings.defaultBrowser}
            options={DEFAULT_BROWSERS}
            onChange={settings.setDefaultBrowser}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="AI 改动审阅">
        <SettingsRow
          title="代码审阅模式"
          description="审阅全部改动会保留每轮待处理差异；审阅最新改动会在新任务开始时接受上一任务；无需审阅会自动接受全部改动。"
        >
          <SettingsSelector
            label="代码审阅模式"
            value={settings.reviewMode}
            options={REVIEW_MODES}
            onChange={settings.setReviewMode}
          />
        </SettingsRow>
        {settings.reviewMode !== 'none' && (
          <SettingsRow
            title="自动跟随 AI 修改"
            description="收到新修改时更新原文件；输入、滚动或操作指针期间不会抢焦点。"
          >
            <SettingsSwitch
              label="自动跟随 AI 修改"
              checked={settings.reviewFollow}
              onChange={settings.setReviewFollow}
            />
          </SettingsRow>
        )}
      </SettingsGroup>

      <SettingsGroup title="窗口">
        <SettingsRow
          title="打开方式"
          description="工作台铺满窗口，或浮在 DSH 页面上；切换后立即生效。浮动窗口可以拖动、缩放，点全屏按钮会进入系统全屏，按 Esc 退出。"
        >
          <SettingsSelector
            label="工作台打开方式"
            value={settings.openMode}
            options={OPEN_MODES}
            onChange={settings.setOpenMode}
          />
        </SettingsRow>
        {settings.openMode === 'floating' && (
          <SettingsRow
            title="重置浮动窗口"
            description="把窗口恢复到屏幕中央的默认大小；内嵌最大化状态也会一并清除。"
          >
            <SettingsButton
              onClick={() => {
                settings.resetFloatWindow()
                pushToast('已重置浮动窗口位置与大小', 'success')
              }}
            >
              重置位置与大小
            </SettingsButton>
          </SettingsRow>
        )}
      </SettingsGroup>

      <SettingsGroup title="布局">
        <SettingsRow
          title="显示左侧视图"
          description="资源管理器、搜索和源代码管理所在的边栏。"
        >
          <SettingsSwitch
            label="显示左侧视图"
            checked={settings.primarySideVisible}
            onChange={settings.setPrimarySideVisible}
          />
        </SettingsRow>
        <SettingsRow
          title="显示 DSH 对话栏"
          description="右侧的 Windcode 对话面板，可以随时用 Ctrl+Alt+B 切换。"
        >
          <SettingsSwitch
            label="显示 DSH 对话栏"
            checked={settings.chatVisible}
            onChange={settings.setChatVisible}
          />
        </SettingsRow>
        <SettingsRow
          title="对话轮次导航"
          description="在 DSH 对话左侧显示轮次刻度，悬停预览问题与回复，点击跳转到对应轮次。"
        >
          <SettingsSwitch
            label="对话轮次导航"
            checked={settings.conversationNavigation}
            onChange={settings.setConversationNavigation}
          />
        </SettingsRow>
        <SettingsRow title="显示底部状态栏">
          <SettingsSwitch
            label="显示底部状态栏"
            checked={settings.statusVisible}
            onChange={settings.setStatusVisible}
          />
        </SettingsRow>
        <SettingsRow
          title="Markdown 默认视图"
          description="打开 .md 文件时默认进入预览还是源码。"
        >
          <SettingsSelector
            label="Markdown 默认视图"
            value={settings.markdownView}
            options={MARKDOWN_VIEWS}
            onChange={settings.setMarkdownView}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Git 与 AI 辅助">
        <SettingsRow
          title="Git 对比样式"
          description="IDEA / PyCharm 使用并排差异、改动连线和联动滚动。VS Code 使用经典内联差异。"
        >
          <SettingsSelector
            label="Git 对比样式"
            value={settings.gitDiffStyle}
            options={DIFF_STYLES}
            onChange={settings.setGitDiffStyle}
          />
        </SettingsRow>
        <SettingsRow
          title="逐行提交信息"
          description="点击文件编辑器或 Git 对比中的代码行，在代码行尾显示提交作者、时间和摘要。"
        >
          <SettingsSwitch
            label="逐行提交信息"
            checked={settings.gitLineBlame}
            onChange={settings.setGitLineBlame}
          />
        </SettingsRow>
        <SettingsRow
          title="提交信息详细程度"
          description="详细模式会生成标题和 2–4 条说明；简洁模式限制标题长度，标准模式保持单行约定式提交。"
        >
          <SettingsSelector
            label="提交信息详细程度"
            value={settings.commitDetail}
            options={COMMIT_DETAILS}
            onChange={settings.setCommitDetail}
          />
        </SettingsRow>
        <SettingsRow
          title="提交信息语言"
          description="自动模式跟随最近提交的语言。"
        >
          <SettingsSelector
            label="提交信息语言"
            value={settings.commitLanguage}
            options={COMMIT_LANGUAGES}
            onChange={settings.setCommitLanguage}
          />
        </SettingsRow>
        <SettingsRow
          title="AI 行内代码补全"
          description="在 Monaco 编辑器中按光标位置请求 Windcode 模型生成行内幽灵补全建议。"
        >
          <SettingsSelector
            label="AI 行内代码补全"
            value={settings.inlineCompletionMode}
            options={INLINE_COMPLETION_MODES}
            onChange={settings.setInlineCompletionMode}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  )
}
