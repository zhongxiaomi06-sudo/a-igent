import assert from 'node:assert/strict'

// Match the app's actual controls, independent of the recorded selectors.
const button = name => page => page.getByRole('button', {name})

export const steps = [
  button(/Night drive/i),
  button(/Make a loop/i),
  button(/Afterimage/i),
  button(/Keep this take/i),
  button(/Bring the drums/i),
  button(/Save this loop/i)
]

export async function verify(page) {
  const result = page.getByRole('region', {name:'Finished loop', exact:true})
  await result.waitFor({state:'visible'})
  assert.equal(await result.locator('.result-art span').innerText(), 'Hard Reset')
  assert.equal(await result.locator('.result-head span').last().innerText(), '104 BPM')
  assert.match(await result.locator('.result-meta').innerText(), /00:15/)
}
