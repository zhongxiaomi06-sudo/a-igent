import assert from 'node:assert/strict'

export const url = 'http://127.0.0.1:4876/maoe/'
export const title = '新建项目'
export const narrow = 390
// 示例项目也有正文。仅新建项目的首版提供“整理成完整初稿”。
export const success = '#paper article.doc:has([data-do="draft"]) #part0 .textBlock'

export default async function test(page) {
  const name = '校园旧书交换角'
  const source = '让同学按课程查找闲置教材，约好时间到图书馆门口交换。'
  const create = page.getByRole('button', { name: '新建项目', exact: true })
  if (!await create.isVisible()) {
    await page.getByRole('button', { name: '打开项目栏', exact: true }).click()
  }
  await create.click()
  const form = page.getByRole('dialog', { name: '新建项目' })
  await form.getByLabel('项目名称').fill(name)
  await form.getByLabel('先说说你的想法').fill(source)
  await form.getByRole('button', { name: '开始梳理' }).click()

  await page.locator(success).waitFor({ state: 'visible' })
  assert.equal(await form.isVisible(), false)
  assert.equal(await page.locator('#nav .project b').innerText(), name)
  assert.equal(await page.locator('#paper h1').innerText(), name)
  assert.equal(await page.locator('#part0 h2').innerText(), '项目目标')
  assert.equal(await page.locator(success).innerText(), source)
  assert.equal(await page.locator('#bar .saved').innerText(), '本机已保存')
}
