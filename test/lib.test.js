const { getPlaylist, getM3u8Url } = require('../src/lib');

const isPlayableSong = song => Number.isInteger(song.id) && song.name.length > 0;

describe('getPlaylist', () => {
  When('result', () => getPlaylist())
  Then($ => Array.isArray($.result))
  And($ => $.result.length === 50)
  And($ => $.result.every(isPlayableSong))
})

describe('getM3u8Url', () => {
  context('song exists', () => {
    When('m3u8Url', () => getM3u8Url(392681))
    When('m3u8Content', $ => fetch($.m3u8Url).then(res => res.text()))
    Then($ => $.m3u8Content.startsWith('#EXTM3U'))
  })

  context('song does not exist', () => {
    When('result', () => getM3u8Url(0))
    Then($ => $.result instanceof Error)
    And($ => $.result.message.includes('404'))
  })
})
