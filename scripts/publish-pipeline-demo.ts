/**
 * 演示：模仿 SyncCaster publish-engine 的数据侧流水线（无需浏览器扩展）。
 *
 * 运行：npx tsx scripts/publish-pipeline-demo.ts
 */
import {
  buildPublishPlan,
  normalizeMarkdownImageUrls,
  PLATFORM_EDITOR_URLS,
} from '../src/synccaster/publishPipeline.ts'

const samplePost = {
  id: 'demo-1',
  title: '示例：跨平台发布流水线',
  body_md: `# 标题

正文 ![](https://example.com/a. jpeg) 故意带空格的 URL 会被规范化。

- 列表项
`,
}

function main() {
  console.log('=== SyncCaster 风格发布流水线（纯逻辑演示）===\n')

  console.log('1) normalizeMarkdownImageUrls')
  const normalized = normalizeMarkdownImageUrls(samplePost.body_md)
  console.log(normalized.slice(0, 200) + (normalized.length > 200 ? '...' : ''))
  console.log('')

  for (const platformId of ['juejin', 'wechat', 'bilibili'] as const) {
    console.log(`--- 平台: ${platformId} ---`)
    const plan = buildPublishPlan(samplePost, platformId)
    console.log('editorOpenUrl:', plan.editorOpenUrl ?? '(微信走 md-editor，无单一外链)')
    console.log('wechatDeferredToMdEditor:', plan.wechatDeferredToMdEditor)
    plan.steps.forEach((s, i) => {
      console.log(`  ${i + 1}. [${s.key}] ${s.label}`)
      if (s.detail) console.log(`     → ${s.detail}`)
    })
    console.log('payload keys:', Object.keys(plan.payload).join(', '))
    console.log('note:', plan.fillCompleteNote)
    console.log('')
  }

  console.log('PLATFORM_EDITOR_URLS 条目数:', Object.keys(PLATFORM_EDITOR_URLS).length)
}

main()
