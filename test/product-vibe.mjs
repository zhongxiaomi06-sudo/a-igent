import assert from 'node:assert/strict'

export const steps = [
  page => page.locator('.home-page .mode-switch').getByRole('button', {name:'文字创作', exact:true}),
  page => page.locator('.home-page textarea.prompt-textarea'),
  page => page.locator('.home-page .hero-actions').getByRole('button', {name:'开始文字创作', exact:true}),
]

export async function verify(page, text) {
  const workspace = page.locator('.workspace-page')
  const editor = workspace.locator('textarea.workspace-textarea')
  await editor.waitFor({state:'visible'})
  assert.equal(await workspace.locator('.workspace-command-main strong').innerText(), '文字输入中')
  assert.equal(await editor.inputValue(), text)
  assert.equal(await workspace.locator('.workspace-command-main p').textContent(), text)
}
