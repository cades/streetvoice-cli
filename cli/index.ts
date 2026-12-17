#!/usr/bin/env node
import { createAccount } from '../core/account.ts'
import { closePrograms, nodeAbilities } from './node-host.ts'
import { startUi } from './ui.ts'

const USAGE = `在終端機聽 StreetVoice 街聲

  streetvoice-cli              打開播放器
  streetvoice-cli 茄子蛋       打開播放器，直接搜尋
  streetvoice-cli logout       登出，刪掉鑰匙圈裡的登入憑證`

const signOut = async () => {
  const account = createAccount(nodeAbilities)
  await account.signOut()
  if ((await account.cookie()) !== null) throw new Error('登入憑證刪不掉，請到「鑰匙圈存取」刪除 streetvoice-mod')
}

const wanted = process.argv.slice(2).join(' ').trim()

if (wanted === '--help' || wanted === '-h') {
  console.log(USAGE)
} else if (wanted === 'logout') {
  await signOut()
  console.log('已登出街聲')
} else {
  process.once('exit', closePrograms)
  startUi(nodeAbilities, wanted)
}
