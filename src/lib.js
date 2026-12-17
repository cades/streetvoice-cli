const API_ROOT = 'https://streetvoice.com/api';

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`StreetVoice responded ${res.status} for ${url}`);
  return res.json();
}

async function getPlaylist() {
  const { results } = await fetchJson(`${API_ROOT}/v5/chart/realtime/all/?limit=50`);
  return results.map(({ song }) => ({ id: song.id, name: song.name }));
}

async function getM3u8Url(songId) {
  const { file } = await fetchJson(`${API_ROOT}/v4/song/${songId}/hls/file/`, { method: 'POST' });
  return file;
}

module.exports = {
  getPlaylist,
  getM3u8Url
};
