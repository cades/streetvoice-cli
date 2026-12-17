const { getPlaylist, getM3u8Url } = require('./lib');
const player = require('./player')();
const UI = require('./ui');

(async () => {
  const playlist = await getPlaylist();

  player.launch();

  const { setTime, showPlayError } = UI.setup({
    songNameList: playlist.map(song => song.name),
    onSongSelect: async songName => {
      const song = playlist.find(song => song.name === songName);
      try {
        const m3u8Url = await getM3u8Url(song.id);
        player.play(m3u8Url);
      } catch (error) {
        showPlayError(songName, error);
      }
    },
    onTogglePause: () => {
      player.togglePause();
    },
    onSeek: (n) => {
      player.seek(n);
    },
    onQuit: () => {
      player.quit();
      return process.exit(0);
    }
  });

  player.on('stateChange', setTime);
})();
